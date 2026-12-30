import seed from '../sample-data/stand-ins/policy-system.json'
import hazards from '../sample-data/stand-ins/hazard-lookup.json'
import { q } from './db'
import type { Staff } from './types'

/** Stand-in for Tarnfield's policy system. It only creates and reads records, because Dana could not confirm updates. */
export const staff = seed.staff as Staff[]
export const brokers = seed.brokers
export const broker = (id: string) => brokers.find((b) => b.id === id)
export type PastRecord = {
  fein: string
  insured: string
  received: string
  broker: string
  decision: string
  decided_by: string
  decided_on: string
  reason: string
}

const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(llc|inc|corp|co|lp|pllc|the)\b|[^a-z0-9 ]/g, '')
    .trim()
/** Past decisions for a business. A fresh copy of a sample sees only decisions made in its own group. */
export async function searchRecords(
  { fein, name }: { fein?: string | null; name?: string | null },
  group: string,
): Promise<PastRecord[]> {
  const created = (await q('select record from policy_records where copy_group=$1 order by id', [group])).map(
    (r) => r.record as PastRecord,
  )
  const first = name ? key(name).split(/\s+/).slice(0, 2).join(' ') : ''
  return [...(seed.past_records as PastRecord[]), ...created].filter(
    (r) => (fein && r.fein === fein) || (first && key(r.insured).startsWith(first)),
  )
}
export const createRecord = (record: PastRecord, group: string) =>
  q('insert into policy_records (created_at, record, copy_group) values ($1,$2,$3)', [
    new Date().toISOString(),
    JSON.stringify(record),
    group,
  ])
export const hazard = (zip: string) => (hazards.by_zip as Record<string, unknown>)[zip] ?? null
