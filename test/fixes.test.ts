import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
process.env.LOCAL_DB = 'memory://'
process.env.DAILY_AGENT_STEPS = '9999'
delete process.env.DATABASE_URL
const { receiveEmail, getSubmission, runNext } = await import('../lib/pipeline')
const { addDocument, approveMessage, correctFact, decide } = await import('../lib/people')
const { history, q } = await import('../lib/db')
const { tooBig } = await import('../lib/labels')
const { staff } = await import('../lib/policy-system')
const { play } = await import('./fixtures')

const dir = 'sample-data/submissions/',
  as = (id: string) => staff.find((s) => s.id === id)!,
  why = 'Reviewed the file and agree with this.',
  text = (s: string) => new TextEncoder().encode(s)
const get = async (id: string) => (await getSubmission(id))!
/** Where a file stands: its status and whose queue it is in. */
const at = async (id: string) => {
  const s = await get(id)
  return `${s.status}, ${s.assigned}`
}
const fact = async (id: string, field: string) => (await get(id)).data.facts.find((f) => f.field === field)!

test('a file over the limit is refused with a plain message', () => {
  assert.equal(tooBig(4 * 1024 * 1024), null)
  assert.match(tooBig(4 * 1024 * 1024 + 1)!, /over 4 MB/)
})

// Every test starts from the nine untouched samples.
beforeEach(async () => {
  await q('truncate events, files, policy_records, submissions cascade')
  for (const d of readdirSync(dir).sort()) await receiveEmail(readFileSync(`${dir}${d}/email.eml`))
})

test('a raw API error never reaches the screen or the record', async (t) => {
  const inServerLog = t.mock.method(console, 'error', () => {})
  const broken = {
    messages: { create: () => Promise.reject(new Error('400 Your credit balance is too low')) },
  }
  await assert.rejects(runNext('SUB-001', broken), /could not finish this step/)
  const seen = JSON.stringify([await get('SUB-001'), await history('SUB-001')])
  assert.doesNotMatch(seen, /credit balance/)
  assert.match(String(inServerLog.mock.calls[0].arguments[1]), /credit balance/)
})

test('running the agents on a submission that does not exist says so', async () => {
  await assert.rejects(runNext('SUB-999'), /does not exist/)
})

test('a corrected date must be a real date', async () => {
  await play('SUB-001')
  const { id } = await fact('SUB-001', 'effective_date')
  for (const bad of ['next month', '2027-13-01', '2027-02-30'])
    await assert.rejects(correctFact('SUB-001', as('UA-1'), id, bad, 'Broker phoned'), /real date/)
  await correctFact('SUB-001', as('UA-1'), id, '2027-02-15', 'Broker phoned')
  assert.equal((await fact('SUB-001', 'effective_date')).value, '2027-02-15')
})

test('a referral survives a correction and a new document', async () => {
  await play('SUB-001')
  await decide('SUB-001', as('UW-1'), 'refer', why)
  await correctFact('SUB-001', as('UA-1'), (await fact('SUB-001', 'employees')).id, '59', 'Broker phoned')
  await play('SUB-001', 'investigate')
  assert.equal(await at('SUB-001'), 'referred, senior_underwriter')
  await assert.rejects(decide('SUB-001', as('UW-1'), 'quote', why), /Senior underwriter/)

  await addDocument('SUB-001', as('UA-1'), 'note.txt', text('Extra information'))
  assert.equal((await get('SUB-001')).status, 'new') // back to be prepared
  await play('SUB-001')
  assert.equal(await at('SUB-001'), 'referred, senior_underwriter')
})
test('a referral keeps the level it was sent to, and rises if the rules now need more', async () => {
  await play('SUB-003')
  await decide('SUB-003', as('UW-2'), 'refer', why) // the rules need only a senior underwriter
  await correctFact('SUB-003', as('UA-1'), (await fact('SUB-003', 'employees')).id, '210', 'Broker phoned')
  await play('SUB-003', 'investigate')
  assert.equal(await at('SUB-003'), 'referred, cuo')

  await play('SUB-001')
  await decide('SUB-001', as('UW-1'), 'refer', why)
  const bigger = readFileSync(`${dir}SUB-008-kestrel-ridge-plastics/schedule-of-values.xlsx`) // $64M
  await addDocument('SUB-001', as('UA-1'), 'schedule-of-values.xlsx', bigger)
  await play('SUB-001')
  assert.equal(await at('SUB-001'), 'referred, cuo')
})
test('waiting for the broker survives a correction, but a new document brings the file back', async () => {
  await play('SUB-002')
  await approveMessage('SUB-002', as('UA-1'), { subject: 'Three items', body: 'Please send these.' })
  await correctFact('SUB-002', as('UA-1'), (await fact('SUB-002', 'employees')).id, '70', 'Broker phoned')
  await play('SUB-002', 'investigate')
  assert.equal((await get('SUB-002')).status, 'waiting_broker')
  await addDocument('SUB-002', as('UA-1'), 'note.txt', text('The two missing years'))
  await play('SUB-002')
  assert.equal((await get('SUB-002')).status, 'ready')
})
