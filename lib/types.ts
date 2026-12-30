/** An error whose message is safe to show to the person using the app. */
export class Problem extends Error {}

export type Step = 'quote' | 'decline' | 'refer' | 'clarify'
export type Level = 'underwriter' | 'senior_underwriter' | 'cuo'
export type Source = { file: string; quote: string; check: 'matched' | 'scan' | 'not_found' }
export type Fact = {
  id: string
  field: string
  value: string | number | null
  source: Source | null
  corrected?: {
    from: string | number | null
    by: string
    reason: string
    read_since?: { value: string | number; source: Source } // a later document gives a third value
  }
}
export type Location = {
  row: number
  address: string
  city: string
  state: string
  zip: string
  occupancy: string
  year_built: number | null
  construction: string | null
  sprinklered: string | null
  roof_updated: number | null
  wiring_updated: number | null
  total: number
}
export type Schedule = {
  file: string
  locations: Location[]
  total: number
  largest: number
  stated_total: number | null
}
export type Losses = {
  file: string
  valuation_date: string
  years: { from: string; premium: number }[]
  claims: { date: string; line: string; description: string; incurred: number; status: string }[]
  stated_total: number
  total_incurred: number
  total_premium: number
  check: Source['check']
}
export type Hit = { id: string; name: string; outcome: Exclude<Step, 'quote'>; why: string }
export type Rules = {
  guide_version: string
  hits: Hit[]
  step: Step
  authority: Level
  loss_ratio: number | null
}
export type Finding = {
  id: string
  title: string
  detail: string
  severity: 'blocker' | 'important' | 'note'
  needs_broker: boolean
  found_by: 'agent' | 'check'
  see?: string // another submission to open
  sources: Source[]
}
export type Message = { subject: string; body: string }
export type Recommendation = {
  step: Step
  summary: string
  for: { text: string; refs: string[] }[]
  against: { text: string; refs: string[] }[]
  unknowns: string[]
}
export type Data = {
  facts: Fact[]
  losses?: Losses
  schedule?: Schedule
  rules?: Rules
  findings: Finding[]
  lookups: { tool: string; input: unknown; result: string }[]
  message?: Message | null
  recommendation?: Recommendation
  stale?: string
  referred_to?: Level // set when a person refers the file, and kept until it is decided
}
export type Submission = {
  id: string
  received: string
  broker_id: string
  subject: string
  status: Status
  stage: Stage
  assigned: Level
  data: Data
  holder: string | null // who is working on it now, see lib/lock.ts
  alive_at: string | null
  note: string | null // something that happened elsewhere, for the next holder to deal with
  copy_of: string | null // the sample this is a fresh copy of
  copy_group: string // files only see others in their own group. Empty for everything that arrived by email
  error: string | null
}
export type Status = 'new' | 'ready' | 'waiting_broker' | 'referred' | 'quoted' | 'declined'
export type Stage = 'intake' | 'investigate' | 'recommend' | 'done'
export type FileText = {
  kind: 'pdf' | 'sheet' | 'text'
  text: string
  scan: boolean
  tiny: string[]
  sheets?: { name: string; rows: (string | number | null)[][] }[]
}
export type Doc = { id: number; name: string; sha256: string; read: FileText }
export type Event = {
  n: number
  at: string
  actor: string
  kind: string
  payload: any
  prev_hash: string
  hash: string
}
export type Staff = { id: string; name: string; role: 'assistant' | 'compliance' | Level }
