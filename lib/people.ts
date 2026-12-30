import { history, log } from './db'
import { FIELD, isDate, LEVEL, LEVELS } from './labels'
import { save } from './lock'
import {
  addCopy,
  addFile,
  asHolder,
  duplicatesOf,
  getDocs,
  getSubmission,
  leakIn,
  Problem,
  refreshRules,
} from './pipeline'
import { broker, createRecord, type NewRecord } from './policy-system'
import type { Level, Message, Staff, Submission } from './types'

/** Everything a person can do. Agents have no route to any of these functions. */
const who = (u: Staff) => `${u.name}, ${LEVEL[u.role]}`
/** How much someone really wrote. Spaces do not count as a reason. */
const written = (s: string) => s.replace(/\s+/g, '').length
const rank = (r: string) => LEVELS.indexOf(r as Level)
/** One change at a time. Nobody can act while the agents are working, and they cannot start halfway through a change. */
const change = (id: string, work: (s: Submission, holder: string) => Promise<void>) =>
  asHolder(id, async (holder) => {
    const s = (await getSubmission(id))!
    if (s.status === 'quoted' || s.status === 'declined')
      throw new Problem('This submission has already been decided.')
    await work(s, holder)
  })

export async function decide(id: string, u: Staff, choice: string, reason: string, hasLetter = false) {
  if (rank(u.role) < 0) throw new Problem('Only an underwriter can decide.')
  if (!['quote', 'decline', 'refer'].includes(choice)) throw new Problem('Choose quote, decline or refer.')
  if (written(reason) < 12) throw new Problem('Give your reason in a sentence. It goes on the record.')
  await change(id, async (s, holder) => {
    const { recommendation: r, rules } = s.data
    if (s.stage !== 'done' || !r || !rules || s.data.stale)
      throw new Problem('The recommendation is not up to date. Run the agents first.')
    const needed = Math.max(rank(rules.authority), rank(s.data.referred_to ?? 'underwriter'))
    if (choice === 'quote' && rank(u.role) < needed)
      throw new Problem(`Quoting this needs a ${LEVEL[LEVELS[needed]]}. Refer it instead.`)
    if (s.status === 'referred' && rank(u.role) < rank(s.assigned))
      throw new Problem(`This was referred to a ${LEVEL[s.assigned]}.`)
    if (choice === 'refer' && u.role === 'cuo') throw new Problem('There is no higher authority to refer to.')
    const twins = choice === 'quote' ? await duplicatesOf(s) : [],
      quoted = twins.find((t) => t.status === 'quoted')
    if (quoted)
      throw new Problem(
        `The same business from ${broker(quoted.broker_id)?.name} (${quoted.id}) has already been quoted. Only one broker can have terms.`,
      )
    if (twins.length && !hasLetter)
      throw new Problem(
        'Two brokers sent this business. Confirm you have the signed broker of record letter before you quote.',
      )
    const to = choice === 'refer' ? LEVELS[Math.max(needed, rank(u.role) + 1)] : null
    const before = s.status
    // A recommended referral is met once it is decided by someone a referral would have reached.
    const reached = r.step === 'refer' && rank(u.role) >= Math.max(needed, rank('senior_underwriter'))
    const differs = choice !== r.step && !reached
    s.status = choice === 'quote' ? 'quoted' : choice === 'decline' ? 'declined' : 'referred'
    if (to) s.assigned = to
    if (to) s.data.referred_to = to
    await save(s, holder)
    // Looked at again after saving, in case both brokers' files were being quoted at the same moment.
    if (choice === 'quote' && (await duplicatesOf(s)).some((t) => t.status === 'quoted')) {
      s.status = before
      await save(s, holder)
      throw new Problem('Someone was quoting the other broker at the same moment. Reload, then try again.')
    }
    await log(id, who(u), 'decision', {
      choice,
      reason: reason.trim(),
      referred_to: to && LEVEL[to],
      recommended: r.step,
      differs_from_recommendation: differs,
      decided_while: before,
      ...(twins.length ? { broker_of_record_letter: 'Confirmed by the person deciding' } : {}),
      authority_needed_to_quote: rules.authority,
      information_used: {
        documents: (await getDocs(id)).map((d) => ({ name: d.name, sha256: d.sha256 })),
        facts: s.data.facts,
        losses: s.data.losses,
        total_insured_value: s.data.schedule?.total,
        schedule: s.data.schedule,
        rules,
        lookups: s.data.lookups,
        findings: s.data.findings,
        recommendation: r,
        broker_message: s.data.message ?? null,
        broker_messages_approved: (await history(id)).events
          .filter((e) => e.kind === 'broker_message_approved')
          .map((e) => ({ at: e.at, by: e.actor, subject: e.payload.subject, body: e.payload.body })),
      },
    })
    if (to) return // still open, so there is nothing to file yet
    const record = policyRecord(s, u, choice, reason.trim())
    const number = await createRecord(record, s.copy_group)
    await log(id, 'System', 'policy_record_created', { number, record })
  })
}
/** One record, created once the decision is final, because we cannot count on updating it later. */
function policyRecord(s: Submission, u: Staff, choice: string, reason: string): NewRecord {
  const { facts, schedule, losses, rules } = s.data,
    value = (field: string) => facts.find((f) => f.field === field)?.value ?? null,
    words = (field: string) => String(value(field) ?? ''),
    amount = (field: string) => (value(field) === null ? null : Number(value(field)))
  return {
    submission: s.id,
    fein: words('fein'),
    insured: words('insured'),
    naics: words('naics'),
    operations: words('operations'),
    states: words('states'),
    broker: s.broker_id,
    received: s.received.slice(0, 10),
    effective_date: words('effective_date'),
    limits: words('limits'),
    current_insurer: words('current_insurer'),
    revenue: amount('revenue'),
    employees: amount('employees'),
    locations: schedule?.locations.length ?? 0,
    total_insured_value: schedule?.total ?? null,
    largest_location: schedule?.largest ?? null,
    claims_years: losses?.years.length ?? 0,
    claims: losses?.claims.length ?? 0,
    total_incurred: losses?.total_incurred ?? null,
    total_premium: losses?.total_premium ?? null,
    claims_valued_on: losses?.valuation_date ?? '',
    rules_triggered: rules!.hits.map((h) => h.id).join(', '),
    guide_version: rules!.guide_version,
    decision: choice,
    decided_by: u.id,
    decided_on: new Date().toISOString().slice(0, 10),
    reason,
  }
}
export async function approveMessage(id: string, u: Staff, m: Message) {
  if (u.role === 'compliance') throw new Problem('Compliance can read the record but not act on it.')
  if (!m.subject.trim() || !m.body.trim()) throw new Problem('The message needs a subject and some text.')
  await change(id, async (s, holder) => {
    if (s.stage !== 'done' || s.data.stale)
      throw new Problem('Run the agents first, so the message matches the current details.')
    const leak = await leakIn(s, m)
    if (leak)
      throw new Problem(
        `The message mentions "${leak}". Take out anything about other brokers or submissions, then approve it.`,
      )
    const draft = s.data.message
    s.data.message = m
    if (s.status === 'ready') s.status = 'waiting_broker'
    await save(s, holder)
    await log(id, who(u), 'broker_message_approved', {
      ...m,
      edited: draft?.body !== m.body || draft?.subject !== m.subject,
      agent_draft: draft,
      delivery: 'Demo only. No email was sent.',
    })
  })
}
export async function correctFact(id: string, u: Staff, factId: string, raw: string, reason: string) {
  if (u.role === 'compliance') throw new Problem('Compliance can read the record but not change it.')
  if (written(reason) < 4) throw new Problem('Say why you are correcting this.')
  await change(id, async (s, holder) => {
    const f = s.data.facts.find((x) => x.id === factId)
    if (!f) throw new Problem('That detail does not exist.')
    if (s.stage === 'intake') throw new Problem('Wait for the intake agent to finish.')
    const numeric = ['revenue', 'employees', 'losses_claimed'].includes(f.field),
      value = numeric ? Number(raw.replace(/[$,\s]/g, '')) : raw.trim()
    if (value === '' || (numeric && !Number.isFinite(value)))
      throw new Problem(numeric ? 'Enter a number.' : 'Enter a value.')
    if (f.field === 'effective_date' && !isDate(String(value)))
      throw new Problem('Enter a real date as YYYY-MM-DD, for example 2027-02-15.')
    if (value === f.value) throw new Problem('That is already the value.')
    const from = f.value
    f.corrected = { from, by: who(u), reason: reason.trim() }
    f.value = value
    await log(id, who(u), 'fact_corrected', { field: FIELD[f.field], from, to: value, reason: reason.trim() })
    await refreshRules(s, 'A detail was corrected')
    s.data.stale = `${FIELD[f.field]} was corrected`
    s.stage = 'investigate'
    await save(s, holder)
  })
}
export async function addDocument(id: string, u: Staff, name: string, bytes: Uint8Array) {
  if (u.role === 'compliance') throw new Problem('Compliance can read the record but not change it.')
  await change(id, async (s, holder) => {
    const file = await addFile(id, name, bytes)
    s.stage = 'intake'
    s.status = 'new'
    s.data.stale = `${name} was added`
    await save(s, holder)
    await log(id, who(u), 'file_added', file)
  })
}
/** Lets the next person try a sample again. The original and its record are left alone. */
export const copySample = (id: string, u: Staff) => addCopy(id, who(u))
