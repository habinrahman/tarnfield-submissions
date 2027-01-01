import guide from '../sample-data/stand-ins/appetite-guide.json'
import { LEVELS, short } from './labels'
import type { Level } from './types'

const WHO: Record<Level, string> = {
  underwriter: 'an underwriter',
  senior_underwriter: 'a senior underwriter',
  cuo: 'the Chief Underwriting Officer',
}
/** The most an underwriter and a senior underwriter may quote, straight from the guide. */
export const LIMITS = guide.authority.flatMap((a) => a.max_total_insured_value ?? [])
const byValue = (total: number) => LEVELS[LIMITS.filter((l) => total > l).length]

/** The broker's own total, but only when it is visibly different from what the rows add up to. */
export const statedGap = (total: number, stated: number | null) =>
  stated !== null && short(stated) !== short(total) ? stated : null

/** The sentence under the value bar. Value is only one reason for needing more authority, so it says so. */
export function valueText(total: number, stated: number | null, authority: Level) {
  const gap = statedGap(total, stated),
    now = byValue(total)
  const text =
    gap === null
      ? `By value, ${short(total)} needs ${WHO[now]}.`
      : byValue(gap) === now
        ? `By value, both totals need ${WHO[now]}.`
        : `By value, ${short(gap)} needs ${WHO[byValue(gap)]}. ${short(total)} needs ${WHO[now]}.`
  return LEVELS.indexOf(authority) > LEVELS.indexOf(now)
    ? `${text} A rule raises it to ${WHO[authority]}.`
    : text
}
