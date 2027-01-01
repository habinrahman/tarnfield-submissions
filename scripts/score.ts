import { readFileSync } from 'node:fs'
import { listSubmissions } from '../lib/pipeline'
// Compares what the agents produced with the answer key. "unseen" uses the key for the six unseen files.
const set = process.argv.includes('unseen') ? 'unseen/' : ''
const expected = JSON.parse(readFileSync(`sample-data/${set}expected.json`, 'utf8')),
  subs = (await listSubmissions()).filter((s) => !s.copy_of).sort((a, b) => a.id.localeCompare(b.id))
let right = 0,
  all = 0,
  steps = 0,
  wrongDirection = 0
for (const e of expected) {
  const s = subs.find(
    (x) =>
      x.data.facts.some((f) => f.field === 'fein' && f.value === e.fields.fein) &&
      x.broker_id === e.fields.broker_id,
  )
  if (!s?.data.recommendation || !s.data.rules) {
    console.log(e.id, 'not processed')
    continue
  }
  const f = (k: string) => s.data.facts.find((x) => x.field === k)?.value,
    l = s.data.losses,
    c = s.data.schedule
  const got: Record<string, unknown> = {
    insured: f('insured'),
    fein: f('fein'),
    naics: String(f('naics')),
    revenue: f('revenue'),
    employees: f('employees'),
    effective_date: f('effective_date'),
    locations: c?.locations.length,
    total_insured_value: c?.total,
    largest_location: c?.largest,
    loss_valuation_date: l?.valuation_date,
    loss_years: l?.years.length,
    claims: l?.claims.length,
    total_incurred: l?.total_incurred,
    total_premium: l?.total_premium,
  }
  const wrong = Object.entries(got).filter(([k, v]) => v !== e.fields[k])
  all += Object.keys(got).length
  right += Object.keys(got).length - wrong.length
  const step = s.data.recommendation.step,
    ok = step === e.next_step
  steps += +ok
  wrongDirection += +(step === 'quote' && !ok)
  const rules = s.data.rules.hits
    .map((h) => h.id)
    .sort()
    .join(',')
  console.log(
    `\n${e.id} ${ok ? 'step ok' : `STEP ${step}, expected ${e.next_step}`} | rules ${rules === [...e.rules].sort().join(',') ? 'ok' : `${rules}, expected ${e.rules}`} | authority ${s.data.rules.authority === e.authority ? 'ok' : s.data.rules.authority}`,
  )
  for (const [k, v] of wrong) console.log(`  wrong ${k}: ${v}, expected ${e.fields[k]}`)
  console.log(`  expected findings: ${e.findings.join(', ') || 'none'}`)
  for (const x of s.data.findings) console.log(`  found (${x.found_by}): ${x.title}`)
}
console.log(
  `\nDetails right: ${right} of ${all}. Next step right: ${steps} of ${expected.length}. Quotes recommended that should not be: ${wrongDirection}.`,
)
process.exit(0)
