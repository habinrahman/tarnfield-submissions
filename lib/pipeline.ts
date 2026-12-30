import PostalMime from 'postal-mime'
import { intake } from './agents/intake'
import { investigate } from './agents/investigator'
import { recommend } from './agents/recommender'
import type { Client } from './agents/loop'
import { log, q, sha } from './db'
import { FIELD, higher, money } from './labels'
import { broker, brokers, hazard, searchRecords } from './policy-system'
import { readFile, squash } from './read-files'
import { evaluate } from './rules'
import { Problem, type Data, type Doc, type Fact, type Finding, type Submission } from './types'

export { Problem }

export const getSubmission = async (id: string): Promise<Submission | undefined> =>
  (await q('select * from submissions where id=$1', [id]))[0]
export const listSubmissions = (): Promise<Submission[]> =>
  q('select * from submissions order by received desc') as any
export const getDocs = (id: string): Promise<Doc[]> =>
  q('select id, name, sha256, read from files where submission_id=$1 and not superseded order by id', [
    id,
  ]) as any
const save = (s: Submission) =>
  q('update submissions set status=$2, stage=$3, assigned=$4, data=$5 where id=$1', [
    s.id,
    s.status,
    s.stage,
    s.assigned,
    JSON.stringify(s.data),
  ])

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
    JSON.stringify(read),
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
async function nextId() {
  const [{ next }] = await q(`select coalesce(max(substring(id from 5)::int),0)+1 as next from submissions`)
  return `SUB-${String(next).padStart(3, '0')}`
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
  const id = await nextId(),
    received = new Date(mail.date ?? Date.now()).toISOString()
  await q('insert into submissions (id, message_id, received, broker_id, subject) values ($1,$2,$3,$4,$5)', [
    id,
    mail.messageId,
    received,
    known.id,
    mail.subject ?? '',
  ])
  const files = [await addFile(id, 'covering-note.txt', new TextEncoder().encode(mail.text ?? ''))],
    skipped: string[] = []
  for (const a of mail.attachments) {
    const name = (a.filename ?? 'attachment').replace(/[^\w. -]/g, '_')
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
}

/**
 * Adds an untouched copy of a submission, as it first arrived, so more than one person can try a sample.
 * If two brokers sent the business, both files are copied. The copies see each other and nothing else.
 */
export async function addCopy(id: string, by: string): Promise<{ id: string; ids: string[] }> {
  const asked = await getSubmission(id)
  if (!asked) throw new Problem('That submission does not exist.')
  const original = (await getSubmission(asked.copy_of ?? id))!
  const set = [original, ...(await duplicatesOf(original))].sort((a, b) => a.id.localeCompare(b.id))
  const group = await nextId(),
    ids: string[] = []
  let opened = ''
  for (const o of set) {
    const copy = await nextId()
    const [arrived] = await q(`select payload from events where submission_id=$1 and kind='received'`, [o.id])
    const { files, ...email } = JSON.parse(arrived.payload)
    await q(
      `insert into submissions (id, message_id, received, broker_id, subject, copy_of, copy_group)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [copy, `${o.id} copied as ${copy}`, o.received, o.broker_id, o.subject, o.id, group],
    )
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
function checks(d: Data, docs: Doc[], earlier?: Submission): Finding[] {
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
  return out.map((f, i) => ({ ...f, id: `K${i + 1}` }))
}
/** Re-runs the rules in code. If the results move, the recommendation is marked out of date. */
export async function refreshRules(s: Submission, because: string) {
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
    ...checks(s.data, await getDocs(s.id), first),
    ...s.data.findings.filter((f) => f.found_by === 'agent'),
  ]
  const sig = (r?: Data['rules']) =>
    JSON.stringify([r?.hits.map((h) => [h.id, h.outcome, h.why]), r?.authority])
  if (before && sig(before) !== sig(s.data.rules)) {
    await log(s.id, 'Rules (code)', 'rules_changed', {
      because,
      before: before.hits.map((h) => h.id),
      after: s.data.rules,
    })
    if (s.data.recommendation) s.data.stale = because
  }
  return others
}

const COULD_NOT_FINISH =
  'The agents could not finish this step. Finished steps are saved, so try again in a few minutes.'
const STALE_MS = 6 * 60_000
/** Runs the next agent for a submission. Each call does one step, so no request runs for long. */
export async function runNext(id: string, client?: Client): Promise<{ done: boolean; stage: string }> {
  if (!(await getSubmission(id))) throw new Problem('That submission does not exist.')
  const cap = Number(process.env.DAILY_AGENT_STEPS ?? 90)
  const [{ used }] = await q(
    `select count(*)::int as used from events where kind like 'agent_%' and at > $1`,
    [new Date().toISOString().slice(0, 10)],
  )
  if (used >= cap)
    throw new Problem(
      'The daily limit on agent runs for this demo has been reached. It resets at midnight UTC.',
    )
  const [claimed] = await q(
    'update submissions set running_since=$2, error=null where id=$1 and (running_since is null or running_since < $3) returning id',
    [id, new Date().toISOString(), new Date(Date.now() - STALE_MS).toISOString()],
  )
  if (!claimed) throw new Problem('The agents are already working on this submission.')
  const s = (await getSubmission(id))!
  try {
    if (!client && !process.env.ANTHROPIC_API_KEY)
      throw new Problem('The agents are not connected yet. Set ANTHROPIC_API_KEY.')
    if (s.stage === 'done') return { done: true, stage: 'done' }
    const docs = await getDocs(id),
      b = broker(s.broker_id)!
    if (s.stage === 'intake') {
      const bytes = await q('select id, bytes from files where submission_id=$1 and not superseded', [id])
      const { out, trace } = await intake(
        docs.map((d) => ({ ...d, bytes: bytes.find((x) => x.id === d.id)!.bytes })),
        client,
      )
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
      const others = await refreshRules(s, 'Documents read')
      s.stage = 'investigate'
      s.assigned = higher(s.data.rules!.authority, referred_to)
      await save(s)
      await log(id, 'Intake agent', 'agent_intake', {
        trace,
        files: docs.map((d) => ({ name: d.name, sha256: d.sha256 })),
        facts: s.data.facts,
        losses: s.data.losses,
        schedule: s.data.schedule,
        rules: s.data.rules,
      })
      for (const t of others)
        if (t.data.rules && !['quoted', 'declined'].includes(t.status)) {
          const fresh = (await getSubmission(t.id))!
          await refreshRules(fresh, `${id} arrived for the same business`)
          if (fresh.data.stale) {
            fresh.stage = 'investigate'
            if (fresh.status === 'waiting_broker') fresh.status = 'ready' // there is something new to ask
          }
          await save(fresh)
        }
    } else if (s.stage === 'investigate') {
      await refreshRules(s, 'Checked again before investigating')
      const twins = await duplicatesOf(s)
      const { out, trace } = await investigate(
        s.data,
        docs,
        {
          received: s.received,
          broker: b,
          hiddenNames: twins.flatMap((t) => {
            const o = broker(t.broker_id)!
            return [
              t.id,
              o.name,
              o.contact,
              factOf(t.data, 'insured') !== factOf(s.data, 'insured')
                ? String(factOf(t.data, 'insured'))
                : o.name,
            ]
          }),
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
      s.data.findings = [...s.data.findings.filter((f) => f.found_by === 'check'), ...out.findings]
      s.data.message = out.message
      s.data.lookups = trace.calls.filter((c) => c.ok && c.tool !== 'submit_findings')
      s.stage = 'recommend'
      await save(s)
      await log(id, 'Investigator agent', 'agent_investigate', {
        trace,
        findings: s.data.findings,
        message: out.message,
      })
    } else {
      const { out, trace } = await recommend(s.data, client)
      s.data.recommendation = out
      delete s.data.stale
      s.stage = 'done'
      // A referral stands until it is decided, and a correction does not end the wait for a broker.
      if (s.data.referred_to) s.status = 'referred'
      else if (s.status !== 'waiting_broker') s.status = 'ready'
      s.assigned = higher(s.data.rules!.authority, s.data.referred_to)
      await save(s)
      await log(id, 'Recommender agent', 'agent_recommend', {
        trace,
        recommendation: out,
        rules: s.data.rules,
      })
    }
    return { done: s.stage === 'done', stage: s.stage }
  } catch (e: any) {
    // The real cause goes to the server log only. It can hold account details, such as an unpaid balance.
    if (!(e instanceof Problem)) console.error(`${id}, ${s.stage} step failed:`, e?.stack ?? e)
    const message = e instanceof Problem ? e.message : COULD_NOT_FINISH
    await q('update submissions set error=$2 where id=$1', [id, message])
    await log(id, 'System', 'agent_failed', { stage: s.stage, message })
    throw new Problem(message)
  } finally {
    await q('update submissions set running_since=null where id=$1', [id])
  }
}
