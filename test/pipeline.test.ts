import assert from 'node:assert/strict'
import { readdirSync, readFileSync, rmSync } from 'node:fs'
import { before, test } from 'node:test'
process.env.LOCAL_DB = 'memory://'
process.env.DAILY_AGENT_STEPS = '9999'
delete process.env.DATABASE_URL
const { receiveEmail, runNext, getSubmission } = await import('../lib/pipeline')
const { decide, correctFact, approveMessage } = await import('../lib/people')
const { history, q } = await import('../lib/db')
const { staff } = await import('../lib/policy-system')
const { CASES, intakeScript, play } = await import('./fixtures')
const { scripted } = await import('./scripted')
const expected = JSON.parse(readFileSync('sample-data/expected.json', 'utf8')),
  dir = 'sample-data/submissions/'
const as = (id: string) => staff.find((s) => s.id === id)!,
  reason = 'Reviewed the file and agree with this.'

before(async () => {
  for (const d of readdirSync(dir).sort()) await receiveEmail(readFileSync(`${dir}${d}/email.eml`))
  for (const id of Object.keys(CASES)
    .sort()
    .filter((i) => i !== 'SUB-006'))
    if (id !== 'SUB-005') await play(id)
  await runNext('SUB-005', scripted(await intakeScript('SUB-005')))
  await play('SUB-006')
  await play('SUB-005', 'investigate')
})
for (const e of expected)
  test(`${e.id}: facts, rules, authority and next step match the answer key`, async () => {
    const s = (await getSubmission(e.id))!,
      d = s.data
    assert.equal(d.schedule!.total, e.fields.total_insured_value)
    assert.equal(d.schedule!.largest, e.fields.largest_location)
    assert.equal(d.losses!.total_incurred, e.fields.total_incurred)
    assert.equal(d.losses!.total_premium, e.fields.total_premium)
    assert.deepEqual(d.rules!.hits.map((h) => h.id).sort(), [...e.rules].sort())
    assert.equal(d.rules!.step, e.next_step)
    assert.equal(d.rules!.authority, e.authority)
    assert.equal(d.recommendation!.step, e.next_step)
  })
test('nothing is logged as a rule change when nothing changed', async () =>
  assert.ok(!(await history('SUB-003')).events.some((e) => e.kind === 'rules_changed')))
test('the same email twice opens one submission', async () =>
  assert.equal(await receiveEmail(readFileSync(`${dir}${readdirSync(dir).sort()[0]}/email.eml`)), 'SUB-001'))
test('an invented quote, a leaked broker name and a rule-breaking quote are all sent back', async () => {
  await q(`update submissions set stage='intake' where id='SUB-006'`)
  const script = await intakeScript('SUB-006'),
    bad = structuredClone(script[1]) as any
  bad[0][1].facts[0].quote = 'Named insured Somebody Else'
  const one = scripted([script[0], bad, script[1]])
  await runNext('SUB-006', one)
  assert.match(JSON.stringify(one.sent[2].messages.at(-1)), /quote is not in application.pdf/)
  const c = CASES['SUB-006'],
    leak = { ...c.message, body: c.message.body + ' Larkmoor Risk Partners sent it too.' }
  const two = scripted([
    [['search_policy_system', { fein: '00-8812476', name: null }]],
    [['submit_findings', { findings: c.findings, broker_message: leak }]],
    [['submit_findings', { findings: c.findings, broker_message: c.message }]],
  ])
  await runNext('SUB-006', two)
  assert.match(JSON.stringify(two.sent[2].messages.at(-1)), /Larkmoor/)
  const three = scripted([
    [['submit_recommendation', { ...c.rec, step: 'quote' }]],
    [['submit_recommendation', c.rec]],
  ])
  await runNext('SUB-006', three)
  assert.match(JSON.stringify(three.sent[1].messages.at(-1)), /do not allow/)
})
test('authority is enforced, exceptions go up, and a decision is final', async () => {
  await assert.rejects(decide('SUB-001', as('UA-1'), 'quote', reason), /Only an underwriter/)
  await assert.rejects(decide('SUB-001', as('CMP'), 'quote', reason), /Only an underwriter/)
  await assert.rejects(decide('SUB-008', as('UW-2'), 'quote', reason), /Chief Underwriting Officer/)
  await assert.rejects(decide('SUB-007', as('UW-1'), 'quote', reason), /Senior underwriter/)
  await assert.rejects(decide('SUB-001', as('UW-1'), 'quote', 'ok'), /reason/)
  await decide('SUB-001', as('UW-1'), 'refer', reason)
  await assert.rejects(decide('SUB-001', as('UW-1'), 'quote', reason), /Senior underwriter/)
  await decide('SUB-001', as('UW-2'), 'quote', reason)
  await assert.rejects(decide('SUB-001', as('CUO'), 'decline', reason), /already been decided/)
  const d = (await history('SUB-001')).events.filter((e) => e.kind === 'decision')
  assert.equal(d.length, 2)
  assert.equal(d[0].payload.differs_from_recommendation, true)
  assert.equal(d[1].payload.information_used.facts.length, 12)
})
test('correcting a detail re-runs the rules and blocks a decision until the agents run again', async () => {
  const f = (await getSubmission('SUB-009'))!.data.facts.find((x) => x.field === 'naics')!
  await correctFact('SUB-009', as('UA-1'), f.id, '722410', 'Broker confirmed by phone')
  const s = (await getSubmission('SUB-009'))!
  assert.equal(s.data.rules!.step, 'decline')
  assert.ok(s.data.stale)
  await assert.rejects(decide('SUB-009', as('CUO'), 'quote', reason), /not up to date/)
})
test('the record cannot be edited, and tampering shows', async () => {
  await approveMessage('SUB-002', as('UA-1'), { subject: 'Three items', body: 'Edited by a person.' })
  assert.equal((await history('SUB-002')).intact, true)
  await assert.rejects(q(`update events set payload='{}' where submission_id='SUB-002'`), /append-only/)
  await q('alter table events disable trigger append_only')
  await q(`update events set payload='{}' where submission_id='SUB-002' and n=2`)
  assert.equal((await history('SUB-002')).intact, false)
})
