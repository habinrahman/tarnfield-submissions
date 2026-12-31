import guide from '../sample-data/stand-ins/appetite-guide.json'
import { LEVELS, money } from './labels'
import type { Data, Hit, Level, Rules, Step } from './types'

const rule = (id: string) => guide.rules.find((r) => r.id === id) as any
const days = (a: string, b: string) =>
  Math.floor((Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 864e5)

export type Context = {
  received: string
  duplicates: { id: string; broker: string; total: number | null }[]
  past: { decision: string; decided_on: string; reason: string }[]
}

/** The appetite guide and authority limits. No AI here: the same submission always gets the same answer. */
export function evaluate(d: Data, ctx: Context): Rules {
  const hits: Hit[] = []
  const hit = (id: string, why: string, outcome?: Hit['outcome']) =>
    hits.push({ id, name: rule(id).name, outcome: outcome ?? rule(id).outcome, why })
  const fact = (f: string) => d.facts.find((x) => x.field === f)?.value ?? null
  const { schedule, losses } = d,
    locs = schedule?.locations ?? [],
    naics = String(fact('naics') ?? '')
  const rows = (xs: { row: number }[]) => {
    const r = xs.map((x) => x.row)
    return `row${r.length > 1 ? 's' : ''} ${r.slice(0, 8).join(', ')}${r.length > 8 ? ` and ${r.length - 8} more` : ''} of the schedule`
  }

  if (rule('A1').naics[naics])
    hit('A1', `NAICS ${naics}, ${rule('A1').naics[naics].toLowerCase()}, is outside appetite.`)
  if (rule('A2').naics[naics])
    hit('A2', `NAICS ${naics}, ${rule('A2').naics[naics].toLowerCase()}, must go to higher authority.`)
  const no = locs.filter((l) => rule('A3').decline_states.includes(l.state)),
    ref = locs.filter((l) => rule('A3').refer_states.includes(l.state))
  if (no.length) hit('A3', `Location in ${no[0].state}, a state we do not write (${rows(no)}).`, 'decline')
  else if (ref.length)
    hit('A3', `Location in ${ref[0].state}, a state that must be referred (${rows(ref)}).`, 'refer')
  const dry = locs.filter(
    (l) => l.total > rule('A4').location_value_over && /^no?$/i.test(l.sprinklered ?? ''),
  )
  if (dry.length) hit('A4', `${money(dry[0].total)} location without sprinklers (${rows(dry)}).`)
  const ratio = losses?.total_premium ? losses.total_incurred / losses.total_premium : null
  if (ratio !== null && ratio > rule('A5').ratio_over)
    hit(
      'A5',
      `Losses of ${money(losses!.total_incurred)} against premium of ${money(losses!.total_premium)} is ${Math.round(ratio * 100)}%. The limit is ${rule('A5').ratio_over * 100}%.`,
    )
  const year = Number(ctx.received.slice(0, 4))
  const old = locs.filter(
    (l) =>
      l.year_built &&
      year - l.year_built > rule('A6').age_over_years &&
      Math.min(l.roof_updated ?? l.year_built, l.wiring_updated ?? l.year_built) <
        year - rule('A6').update_older_than_years,
  )
  if (old.length)
    hit(
      'A6',
      `Building over ${rule('A6').age_over_years} years old without recent roof and wiring updates (${rows(old)}).`,
    )
  // The whole entry has to match, because "Metal frame" is not wood.
  const wood = locs.filter(
    (l) =>
      l.total > rule('A7').location_value_over &&
      rule('A7').construction.includes(l.construction?.trim().toLowerCase()),
  )
  if (wood.length) hit('A7', `${money(wood[0].total)} wood-frame location (${rows(wood)}).`)

  const missing = [
    !schedule && 'schedule of locations and values',
    !losses && 'claims history',
    !fact('insured') && 'application',
  ].filter(Boolean)
  if (missing.length) hit('C1', `Not received or not readable: ${missing.join(', ')}.`)
  if (losses && losses.years.length < rule('C2').min_years)
    hit('C2', `${losses.years.length} years supplied. We need ${rule('C2').min_years}.`)
  const age = losses ? days(ctx.received, losses.valuation_date) : 0
  if (age > rule('C3').max_days_before_receipt)
    hit(
      'C3',
      `Claims history was valued ${age} days before we received it. The limit is ${rule('C3').max_days_before_receipt}.`,
    )
  // Names exactly what is blank, so the message to the broker asks for nothing we already have.
  const blank = [
    { what: 'Year built is', where: locs.filter((l) => l.year_built === null) },
    { what: 'Construction is', where: locs.filter((l) => !l.construction) },
    { what: 'Sprinkler details are', where: locs.filter((l) => !l.sprinklered) },
  ].filter((x) => x.where.length)
  if (blank.length) hit('C4', blank.map((x) => `${x.what} blank in ${rows(x.where)}.`).join(' '))
  const unsprinklered = locs.filter((l) => /^no?$/i.test(l.sprinklered ?? ''))
  if (fact('all_sprinklered') === 'yes' && unsprinklered.length)
    hit(
      'C5',
      `The application says every location is sprinklered. The schedule says no in ${rows(unsprinklered)}.`,
    )
  if (ctx.duplicates.length)
    hit('D1', `Same FEIN as ${ctx.duplicates.map((x) => `${x.id} from ${x.broker}`).join(', ')}.`)
  const declined = ctx.past.find((p) => {
    const before = days(ctx.received, p.decided_on) // negative if we decided after this email arrived
    return p.decision === 'decline' && before >= 0 && before < rule('D2').within_months * 30.44
  })
  if (declined) hit('D2', `Declined on ${declined.decided_on}: ${declined.reason}`)

  const step: Step =
    (['decline', 'clarify', 'refer'] as const).find((s) => hits.some((h) => h.outcome === s)) ?? 'quote'
  let level = guide.authority.findIndex(
    (a) => a.max_total_insured_value === null || (schedule?.total ?? 0) <= a.max_total_insured_value,
  )
  if (hits.some((h) => h.outcome === 'refer' || h.outcome === 'decline')) level = Math.max(level, 1) // any exception goes up, whatever its size
  return { guide_version: guide.version, hits, step, authority: LEVELS[level] as Level, loss_ratio: ratio }
}
/** Which recommendations the rules leave open. The agent can be more careful than the rules, never less. */
export function allowedSteps(rules: Rules, blockers: boolean): Step[] {
  const has = (o: Step) => rules.hits.some((h) => h.outcome === o)
  if (has('decline')) return ['decline', 'refer']
  if (has('refer')) return ['refer', 'clarify'] // an exception: whether to decline it is for the senior person
  if (has('clarify') || blockers) return ['clarify', 'refer', 'decline']
  return ['quote', 'clarify', 'refer', 'decline']
}
