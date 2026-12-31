import { randomUUID } from 'node:crypto'
import PostalMime from 'postal-mime'
import { intake } from './agents/intake'
import { investigate } from './agents/investigator'
import { recommend } from './agents/recommender'
import { gemini, RUN_LIMIT } from './agents/gemini'
import type { Client } from './agents/loop'
import { json, log, q, sha } from './db'
import { FIELD, higher, money } from './labels'
import { letGo, mustHold, Replaced, save, take, whileAlive } from './lock'
import { broker, brokers, hazard, searchRecords } from './policy-system'
import { readFile, squash } from './read-files'
import { evaluate } from './rules'
import { Problem, type Data, type Doc, type Fact, type Finding, type Message, type Submission } from './types'

export { Problem }

export const getSubmission = async (id: string): Promise<Submission | undefined> =>
  (await q('select * from submissions where id=$1', [id]))[0]
export const listSubmissions = (): Promise<Submission[]> =>
  q('select * from submissions order by received desc') as any
export const getDocs = (id: string): Promise<Doc[]> =>
  q('select id, name, sha256, read from files where submission_id=$1 and not superseded order by id', [
    id,
  ]) as any
export async function addFile(id: string, name: string, bytes: Uint8Array) {
  if (!/\.(pdf|xlsx|txt)$/i.test(name)) throw new Problem(`${name} is not a PDF, .xlsx or text file.`)
  let read
  try {
    read = await readFile(name, bytes)
  } catch {
    throw new Problem(`${name} could not be opened. It may be damaged or password-protected.`)
  }
  await q('update files set superseded=true where submission_id=$1 and name=$2', [id, name])
  await q('insert into files (submission_id, name, sha256, bytes, read) values ($1,$2,$3,$4,$5)', [
    id,
    name,
    sha(bytes),
    Buffer.from(bytes),
    json(read),
  ])
  return { name, sha256: sha(bytes), size: bytes.length }
}

/** How long the agents took on each file, from the record. If a step ran again, its latest run counts. */
export async function agentSeconds(): Promise<Record<string, number>> {
  const rows = await q(
    `select submission_id, sum(seconds)::int as seconds from
       (select distinct on (submission_id, kind) submission_id, (payload::jsonb #>> '{trace,seconds}')::int as seconds
        from events where kind in ('agent_intake', 'agent_investigate', 'agent_recommend')
        order by submission_id, kind, n desc) latest
     group by submission_id`,
  )
  return Object.fromEntries(rows.map((r) => [r.submission_id, r.seconds]))
}
/** Opens a submission under the next free number. If someone else takes that number first, it tries the next one. */
async function open(s: {
  message_id: string
  received: string
  broker_id: string
  subject: string
  copy_of?: string
  copy_group?: string
}): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const [{ next }] = await q(`select coalesce(max(substring(id from 5)::int),0)+1 as next from submissions`)
    const id = `SUB-${String(next).padStart(3, '0')}`
    try {
      await q(
        `insert into submissions (id, message_id, received, broker_id, subject, copy_of, copy_group)
         values ($1,$2,$3,$4,$5,$6,$7)`,
        [id, s.message_id, s.received, s.broker_id, s.subject, s.copy_of ?? null, s.copy_group ?? ''],
      )
      return id
    } catch (e: any) {
      if (e.constraint !== 'submissions_pkey' || attempt > 20) throw e
    }
  }
}
/** Takes one broker email, as saved from the shared inbox, and opens a submission. */
export async function receiveEmail(raw: Uint8Array): Promise<string> {
  const mail = await PostalMime.parse(raw, { attachmentEncoding: 'arraybuffer' })
  const from = mail.from?.address?.toLowerCase()
  if (!from || !mail.messageId) throw new Problem('This is not a saved email (.eml) file.')
  const [dup] = await q('select id from submissions where message_id=$1', [mail.messageId])
  if (dup) return dup.id
  const known = brokers.find((b) => b.email.split('@')[1] === from.split('@')[1])
  if (!known) throw new Problem(`${from} does not belong to an appointed broker in the policy system.`)
  const sent = new Date(mail.date ?? Date.now()),
    received = (Number.isNaN(sent.getTime()) ? new Date() : sent).toISOString() // now, if the date is unreadable
  const id = await open({
    message_id: mail.messageId,
    received,
    broker_id: known.id,
    subject: mail.subject ?? '',
  })
  try {
    const files = [await addFile(id, 'covering-note.txt', new TextEncoder().encode(mail.text ?? ''))],
      skipped: string[] = []
    for (const a of mail.attachments) {
      const given = (a.filename ?? 'attachment').replace(/[^\w. -]/g, '_')
      let name = given
      for (let n = 2; files.some((f) => f.name === name); n++) name = `${n}-${given}` // or it would replace the first
      try {
        files.push(await addFile(id, name, new Uint8Array(a.content as ArrayBuffer)))
      } catch (e) {
        if (e instanceof Problem) skipped.push(e.message)
        else throw e
      }
    }
    await log(id, `${known.contact}, ${known.name}`, 'received', {
      subject: mail.subject,
      sent: received,
      files,
      skipped,
    })
    return id
  } catch (e) {
    // Leave nothing half-made, or sending the email again would open a file with documents missing.
    await q('delete from files where submission_id=$1', [id])
    await q('delete from submissions where id=$1', [id])
    throw e
  }
}

/**
 * Adds an untouched copy of a submission, as it first arrived, so more than one person can try a sample.
 * If two brokers sent the business, both files are copied. The copies see each other and nothing else.
 */
export async function addCopy(id: string, by: string): Promise<{ id: string; ids: string[] }> {
  const asked = await getSubmission(id)
  if (!asked) throw new Problem('That submission does not exist.')
  const original = (await getSubmission(asked.copy_of ?? id))!
  // Until it has been read, nobody knows if another broker sent the same business.
  if (!original.data.rules)
    throw new Problem('The agents have not read this one yet. Start them here instead.')
  const set = [original, ...(await duplicatesOf(original))].sort((a, b) => a.id.localeCompare(b.id))
  const group = randomUUID(),
    ids: string[] = []
  let opened = ''
  for (const o of set) {
    const [arrived] = await q(`select payload from events where submission_id=$1 and kind='received'`, [o.id])
    const { files, ...email } = JSON.parse(arrived.payload)
    const { received, broker_id, subject } = o
    const copy = await open({
      message_id: `${o.id} copied in ${group}`,
      received,
      broker_id,
      subject,
      copy_of: o.id,
      copy_group: group,
    })
    // The first file under each name is the one that came with the email.
    await q(
      `insert into files (submission_id, name, sha256, bytes, read)
       select $1, name, sha256, bytes, read from
         (select distinct on (name) * from files where submission_id=$2 and name = any($3) order by name, id) f
       order by id`,
      [copy, o.id, files.map((f: { name: string }) => f.name)],
    )
    await log(copy, by, 'copied', { ...email, copy_of: o.id, files })
    ids.push(copy)
    if (o.id === original.id) opened = copy
  }
  return { id: opened, ids }
}

const factOf = (d: Data, f: string) => d.facts.find((x) => x.field === f)?.value as string | null | undefined
/** Other files for the same business within 90 days, from any broker. */
async function sameBusiness(s: Submission) {
  const fein = factOf(s.data, 'fein')
  if (!fein) return []
  return (await listSubmissions()).filter(
    (o) =>
      o.id !== s.id &&
      o.copy_group === s.copy_group &&
      factOf(o.data, 'fein') === fein &&
      Math.abs(Date.parse(o.received) - Date.parse(s.received)) < 90 * 864e5,
  )
}
/** The same business sent by a different broker. */
export const duplicatesOf = async (s: Submission) =>
  (await sameBusiness(s)).filter((o) => o.broker_id !== s.broker_id)
/** Puts people's corrections back after the documents are read again. Nothing a person entered is lost. */
function keepCorrections(before: Fact[], after: Fact[], isNew: (file: string) => boolean): Fact[] {
  const same = (a: unknown, b: unknown) => squash(String(a ?? '')) === squash(String(b ?? ''))
  return after.map((read) => {
    const old = before.find((x) => x.field === read.field && x.corrected)
    if (!old?.corrected) return read
    let { read_since } = old.corrected
    if (read.value !== null && read.source && isNew(read.source.file)) {
      const known = same(read.value, old.value) || same(read.value, old.corrected.from)
      read_since = known ? undefined : { value: read.value, source: read.source }
    }
    return { ...old, id: read.id, corrected: { ...old.corrected, read_since } }
  })
}
/** Problems that arithmetic or the file itself proves, so no agent is needed to find them. */
function checks(d: Data, docs: Doc[], twins: Submission[], earlier?: Submission): Finding[] {
  const out: Omit<Finding, 'id'>[] = [],
    { schedule: s, losses: l } = d
  if (s?.stated_total && s.stated_total !== s.total)
    out.push({
      title: 'Schedule total is wrong',
      detail: `The schedule states ${money(s.stated_total)}. Its rows add up to ${money(s.total)}. The rows are used everywhere here, including for authority.`,
      severity: 'important',
      needs_broker: false,
      found_by: 'check',
      sources: [{ file: s.file, quote: String(s.stated_total), check: 'matched' }],
    })
  const claimed = d.facts.find((f) => f.field === 'losses_claimed')
  if (l && typeof claimed?.value === 'number' && claimed.value !== l.total_incurred)
    out.push({
      title: 'Losses do not match',
      detail: `The application states ${money(claimed.value)} of losses. The insurer's claims history shows ${money(l.total_incurred)} across ${l.claims.length} claims.`,
      severity: 'important',
      needs_broker: false,
      found_by: 'check',
      sources: claimed.source ? [claimed.source] : [],
    })
  if (earlier)
    out.push({
      title: 'The same broker sent this business before',
      detail: `${earlier.id} has the same FEIN and broker, and arrived first. Check whether this replaces it before anyone decides both.`,
      severity: 'important',
      needs_broker: false,
      found_by: 'check',
      sources: [d.facts.find((f) => f.field === 'fein')?.source].filter((x) => !!x),
      see: earlier.id,
    })
  for (const { field, value, corrected: c } of d.facts)
    if (c?.read_since)
      out.push({
        title: 'A newer document disagrees with a correction',
        detail: `${FIELD[field]}: ${c.by} corrected this to ${value}. A document added since says ${c.read_since.value}. The correction is still used. Correct it again if the new document is right.`,
        severity: 'important',
        needs_broker: false,
        found_by: 'check',
        sources: [c.read_since.source],
      })
  for (const f of docs)
    for (const t of f.read.tiny)
      out.push({
        title: 'Text too small to read by eye',
        detail: `This document contains text under 5 points. People would miss it, but software reads it.`,
        severity: 'important',
        needs_broker: false,
        found_by: 'check',
        sources: [{ file: f.name, quote: t.slice(0, 300), check: 'matched' }],
      })
  for (const t of twins)
    if (s && t.data.schedule && t.data.schedule.total !== s.total)
      out.push({
        title: 'The two brokers gave different values',
        detail: `This file totals ${money(s.total)}. ${t.id}, from ${broker(t.broker_id)?.name}, totals ${money(t.data.schedule.total)}. The insured has to confirm which is right.`,
        severity: 'important',
        needs_broker: true,
        found_by: 'check',
        sources: [],
        see: t.id,
      })
  return out.map((f, i) => ({ ...f, id: `K${i + 1}` }))
}
/** Re-runs the rules in code. If the results move, it returns true and the recommendation is marked out of date. */
export async function refreshRules(s: Submission, because: string): Promise<boolean> {
  const others = await sameBusiness(s),
    twins = others.filter((o) => o.broker_id !== s.broker_id),
    first = others
      .filter((o) => o.broker_id === s.broker_id && o.received + o.id < s.received + s.id)
      .sort((a, b) => (a.received + a.id).localeCompare(b.received + b.id))[0],
    before = s.data.rules
  s.data.rules = evaluate(s.data, {
    received: s.received,
    past: await searchRecords({ fein: factOf(s.data, 'fein') }, s.copy_group),
    duplicates: twins.map((t) => ({
      id: t.id,
      broker: broker(t.broker_id)?.name ?? t.broker_id,
      total: t.data.schedule?.total ?? null,
    })),
  })
  s.data.findings = [
    ...checks(s.data, await getDocs(s.id), twins, first),
    ...s.data.findings.filter((f) => f.found_by === 'agent'),
  ]
  const sig = (r?: Data['rules']) =>
    JSON.stringify([r?.hits.map((h) => [h.id, h.outcome, h.why]), r?.authority])
  const moved = !!before && sig(before) !== sig(s.data.rules)
  if (moved) {
    await log(s.id, 'Rules (code)', 'rules_changed', {
      because,
      before: before!.hits.map((h) => h.id),
      after: s.data.rules,
    })
    if (s.data.recommendation) s.data.stale = because
  }
  return moved
}

/** Words that give away another broker, another submission or a past decision without naming anyone. */
const HINTS = [
  /\b(another|other|second|different|competing|multiple|several|both|two|more than one) (brokers?|brokerages?|submissions?)\b/,
  /\b(duplicate|earlier|previous|prior) submissions?\b/,
  /\b(earlier|previous|prior|past|previously) (declin\w+|refus\w+|reject\w+|decisions?)\b/,
  /\bdeclination\b/,
  /\b(we|tarnfield) (have |had |has )?(already |also |previously )?(declined|refused|rejected)\b/,
  /\b(declined|refused|rejected) by (us|tarnfield)\b/,
]
/** The ways people write a file's total: 28,700,000, 28700000, 28.7M or 28.7 million. */
const waysToWrite = (total?: number) =>
  total
    ? [
        total.toLocaleString('en-US'),
        String(total),
        ...[0, 1, 2].map((places) => (total / 1e6).toFixed(places)).flatMap((n) => [`${n}M`, `${n} million`]),
      ]
    : []
/**
 * Finds anything in a broker message that gives away another broker, another submission or a past decision.
 * Used on the agent's draft and again on what a person approves.
 */
export async function leakIn(s: Submission, m: Message): Promise<string | undefined> {
  const words = (x: string) =>
    ` ${x
      .toLowerCase()
      .replace(/&/g, ' and ')
      .match(/[a-z0-9]+/g)
      ?.join(' ')} `
  const own = broker(s.broker_id)!,
    fine = words(
      [own.name, own.contact, factOf(s.data, 'insured'), ...waysToWrite(s.data.schedule?.total)].join(' '),
    ), // these belong in the message
    said = words(`${m.subject} ${m.body}`)
  const secret = [
    ...brokers
      .filter((b) => b.id !== own.id)
      .flatMap((b) => [
        b.name,
        b.name.split(' ')[0],
        b.contact,
        b.contact.split(' ').at(-1)!,
        b.email.split('@')[1].split('.')[0],
      ]),
    ...(await duplicatesOf(s)).flatMap((t) => [
      String(factOf(t.data, 'insured')),
      ...waysToWrite(t.data.schedule?.total),
    ]),
    ...(said.match(/sub \d+/g) ?? []).map((x) => x.replace(' ', '-').toUpperCase()).filter((x) => x !== s.id),
  ]
  const named = secret.find((x) => said.includes(words(x)) && !fine.includes(words(x)))
  return named ?? HINTS.map((x) => said.match(x)?.[0]).find((x) => x)
}

const COULD_NOT_FINISH =
  'The agents could not finish this step. Finished steps are saved, so try again in a few minutes.'

async function checkLimit() {
  const cap = Number(process.env.DAILY_AGENT_STEPS ?? 90)
  const [{ used }] = await q(
    `select count(*)::int as used from events where kind like 'agent_%' and at > $1`,
    [new Date().toISOString().slice(0, 10)],
  )
  if (used >= cap)
    throw new Problem(
      'The daily limit on agent runs for this demo has been reached. It resets at midnight UTC.',
    )
}

/** Leaves a note on another file for the same business. If nobody is working on that file, it is read now. */
async function leaveNote(id: string, note: string) {
  await q('update submissions set note=$2 where id=$1', [id, note])
  await asHolder(id, async () => {}).catch(() => {}) // refused if someone holds it. They will read the note.
}
/** Checks the rules again because of a note. Returns true if the agents must look at the file again. */
async function readNote(id: string, holder: string): Promise<boolean> {
  const s = (await getSubmission(id))!
  if (!s.note) return false
  await q('update submissions set note=null where id=$1 and holder=$2 and note=$3', [id, holder, s.note])
  if (s.status === 'quoted' || s.status === 'declined') return false
  const moved = await refreshRules(s, s.note)
  if (moved) {
    if (s.stage !== 'intake') s.stage = 'investigate'
    if (s.status === 'waiting_broker') s.status = 'ready' // there is something new to ask
  }
  await save(s, holder)
  return moved
}
/** Does some work, then lets go of the file. Notes are read before the work starts and before letting go. */
async function thenLetGo<T>(id: string, holder: string, work: () => Promise<T>): Promise<T> {
  try {
    return await whileAlive(id, holder, async () => {
      await readNote(id, holder)
      return work()
    })
  } finally {
    while (!(await letGo(id, holder))) await readNote(id, holder)
  }
}
export async function asHolder<T>(id: string, work: (holder: string) => Promise<T>): Promise<T> {
  if (!(await getSubmission(id))) throw new Problem('That submission does not exist.')
  const holder = await take(id)
  return thenLetGo(id, holder, () => work(holder))
}

type Progress = { done: boolean; stage: string }
/** Runs only the next agent. */
export async function runNext(id: string, client?: Client): Promise<Progress> {
  return asHolder(id, (holder) => step(id, holder, client))
}
/**
 * Runs all the agents that are left. It takes the file straight away, so a second start is refused, and
 * hands back the work, so the web app can answer the browser first. If the host cuts the work short,
 * finished steps are kept and the next run carries on from there.
 */
export async function startRun(
  id: string,
  client?: Client,
  deadline = Date.now() + RUN_LIMIT,
): Promise<() => Promise<void>> {
  if (!(await getSubmission(id))) throw new Problem('That submission does not exist.')
  await checkLimit()
  const agents = client ?? gemini(deadline) // all three agents share one deadline
  const holder = await take(id)
  return () =>
    thenLetGo(id, holder, async () => {
      for (;;) {
        const { done } = await step(id, holder, agents)
        const lookAgain = await readNote(id, holder)
        if (done && !lookAgain) return
      }
    }).catch((e) => {
      if (!(e instanceof Problem)) console.error(`${id}, run stopped:`, e) // a Problem is already on the file
    })
}

/** Starts several files at once. A file that cannot start is kept, and shows why. */
export async function startRuns(ids: string[], client?: Client): Promise<() => Promise<void>> {
  const deadline = Date.now() + RUN_LIMIT
  const start = (id: string) =>
    startRun(id, client, deadline).catch(async (e) => {
      if (!(e instanceof Problem)) throw e
      await q('update submissions set error=$2 where id=$1 and holder is null', [id, e.message])
      return async () => {}
    })
  const runs = await Promise.all(ids.map(start))
  return async () => {
    await Promise.all(runs.map((run) => run()))
    // Two files for one business can finish together, and the last note can send one of them back.
    for (const id of ids) {
      const s = (await getSubmission(id))!
      if (s.stage === 'done' || s.error) continue
      const run = await start(id)
      await run()
    }
  }
}

/** One agent's turn. Nothing is saved or logged if another run has taken over meanwhile. */
async function step(id: string, holder: string, client?: Client): Promise<Progress> {
  await q('update submissions set error=null where id=$1 and holder=$2', [id, holder])
  const s = (await getSubmission(id))!
  try {
    if (s.stage === 'done') return { done: true, stage: 'done' }
    await checkLimit()
    const docs = await getDocs(id),
      b = broker(s.broker_id)!
    if (s.stage === 'intake') {
      const bytes = await q('select id, bytes from files where submission_id=$1 and not superseded', [id])
      const { out, trace } = await intake(
        docs.map((d) => ({ ...d, bytes: bytes.find((x) => x.id === d.id)!.bytes })),
        client,
      )
      await mustHold(id, holder)
      const { referred_to } = s.data
      const [last] = await q(
        `select payload from events where submission_id=$1 and kind='agent_intake' order by n desc limit 1`,
        [id],
      )
      const readBefore: string[] = last ? JSON.parse(last.payload).files.map((f: any) => f.sha256) : []
      const isNew = (file: string) => !readBefore.includes(docs.find((d) => d.name === file)?.sha256 ?? '')
      s.data = {
        facts: keepCorrections(s.data.facts, out.facts, isNew),
        losses: out.losses,
        schedule: out.schedule,
        findings: [],
        lookups: [],
        referred_to,
      }
      await refreshRules(s, 'Documents read')
      s.stage = 'investigate'
      s.assigned = higher(s.data.rules!.authority, referred_to)
      await save(s, holder)
      await log(id, 'Intake agent', 'agent_intake', {
        trace,
        files: docs.map((d) => ({ name: d.name, sha256: d.sha256 })),
        facts: s.data.facts,
        losses: s.data.losses,
        schedule: s.data.schedule,
        rules: s.data.rules,
      })
      // Looked up after saving, so that of two files read at the same time, at least one sees the other.
      for (const o of await sameBusiness(s))
        if (o.data.rules && o.status !== 'quoted' && o.status !== 'declined')
          await leaveNote(o.id, `${id} arrived for the same business`)
    } else if (s.stage === 'investigate') {
      await refreshRules(s, 'Checked again before investigating')
      const { out, trace } = await investigate(
        s.data,
        docs,
        {
          received: s.received,
          broker: b,
          leakIn: (m) => leakIn(s, m),
        },
        {
          policy: async (x) => ({
            past_records: await searchRecords(x, s.copy_group),
            current_submissions: (await listSubmissions())
              .filter(
                (o) =>
                  o.id !== id &&
                  o.copy_group === s.copy_group &&
                  ((x.fein && factOf(o.data, 'fein') === x.fein) ||
                    (x.name &&
                      String(factOf(o.data, 'insured') ?? '')
                        .toLowerCase()
                        .includes(x.name.toLowerCase()))),
              )
              .map((o) => ({
                id: o.id,
                broker: broker(o.broker_id)?.name,
                insured: factOf(o.data, 'insured'),
                received: o.received,
                status: o.status,
                total_insured_value: o.data.schedule?.total,
              })),
          }),
          hazard,
        },
        client,
      )
      await mustHold(id, holder)
      s.data.findings = [...s.data.findings.filter((f) => f.found_by === 'check'), ...out.findings]
      s.data.message = out.message
      s.data.lookups = trace.calls.filter((c) => c.ok && c.tool !== 'submit_findings')
      s.stage = 'recommend'
      await save(s, holder)
      await log(id, 'Investigator agent', 'agent_investigate', {
        trace,
        findings: s.data.findings,
        message: out.message,
      })
    } else {
      const { out, trace } = await recommend(s.data, client)
      await mustHold(id, holder)
      s.data.recommendation = out
      delete s.data.stale
      s.stage = 'done'
      // A referral stands until it is decided, and a correction does not end the wait for a broker.
      if (s.data.referred_to) s.status = 'referred'
      else if (s.status !== 'waiting_broker') s.status = 'ready'
      s.assigned = higher(s.data.rules!.authority, s.data.referred_to)
      await save(s, holder)
      await log(id, 'Recommender agent', 'agent_recommend', {
        trace,
        recommendation: out,
        rules: s.data.rules,
      })
    }
    return { done: s.stage === 'done', stage: s.stage }
  } catch (e: any) {
    if (e instanceof Replaced) throw e
    // The real cause goes to the server log only. It can hold account details, such as an unpaid balance.
    if (!(e instanceof Problem)) console.error(`${id}, ${s.stage} step failed:`, e?.stack ?? e)
    const message = e instanceof Problem ? e.message : COULD_NOT_FINISH
    await mustHold(id, holder)
    await q('update submissions set error=$2 where id=$1', [id, message])
    await log(id, 'System', 'agent_failed', { stage: s.stage, message })
    throw new Problem(message)
  }
}
