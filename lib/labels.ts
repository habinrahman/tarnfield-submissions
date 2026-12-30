import type { Level, Step } from './types'

export const STEP: Record<string, string> = {
  quote: 'Quote',
  decline: 'Decline',
  refer: 'Refer',
  clarify: 'Ask broker first',
}
export const LEVEL: Record<string, string> = {
  assistant: 'Underwriting assistant',
  underwriter: 'Underwriter',
  senior_underwriter: 'Senior underwriter',
  cuo: 'Chief Underwriting Officer',
  compliance: 'Compliance lead',
}
export const STATUS: Record<string, string> = {
  new: 'Being prepared',
  ready: 'Ready',
  waiting_broker: 'Waiting for broker',
  referred: 'Referred',
  quoted: 'Quoted',
  declined: 'Declined',
}
export const FIELD: Record<string, string> = {
  insured: 'Named insured',
  fein: 'FEIN',
  naics: 'NAICS code',
  operations: 'Operations',
  states: 'States on application',
  revenue: 'Annual revenue',
  employees: 'Employees',
  effective_date: 'Effective date',
  limits: 'Limits and deductible',
  all_sprinklered: 'Application says all locations are sprinklered',
  losses_claimed: 'Losses stated on application',
  current_insurer: 'Current insurer',
}
export const EVENT: Record<string, string> = {
  received: 'Submission received',
  copied: 'Fresh copy of a sample added',
  file_added: 'Document added',
  agent_intake: 'Intake agent finished',
  agent_investigate: 'Investigator agent finished',
  agent_recommend: 'Recommender agent finished',
  agent_failed: 'Agent step failed',
  rules_changed: 'Rule results changed',
  fact_corrected: 'Detail corrected',
  broker_message_approved: 'Broker message approved',
  decision: 'Decision made',
  policy_record_created: 'Policy record created',
}
export const LEVELS = ['underwriter', 'senior_underwriter', 'cuo'] as const
export const higher = (a: Level, b?: Level): Level => (b && LEVELS.indexOf(b) > LEVELS.indexOf(a) ? b : a)
/**
 * Whether a choice goes against the recommendation. A recommended referral is met once the decision is made
 * by someone a referral would have reached. The screen and the record both use this.
 */
export const differs = (choice: string, recommended: Step, decider: number, needed: number) =>
  choice !== recommended && !(recommended === 'refer' && decider >= Math.max(needed, 1))
export const money = (n: number | null | undefined) =>
  n == null ? 'Not given' : '$' + Math.round(n).toLocaleString('en-US')
export const short = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : money(n))
export const day = (s: string) =>
  new Date(s.length === 10 ? s + 'T12:00:00Z' : s).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'America/New_York',
  })
export const time = (s: string) =>
  new Date(s).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
  }) + ' ET'
/** True only for a real calendar date written YYYY-MM-DD. */
export const isDate = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`)
  return /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}
/** The largest file the web app takes. The host refuses requests a little above this size. */
export const MAX_MB = 4
export const tooBig = (bytes: number) =>
  bytes > MAX_MB * 1024 * 1024 ? `That file is over ${MAX_MB} MB, which is the limit for this demo.` : null
export const took = (seconds: number) =>
  seconds < 1
    ? 'under a second'
    : seconds < 60
      ? `${seconds} sec`
      : `${Math.floor(seconds / 60)} min ${seconds % 60} sec`
