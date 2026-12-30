import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
process.env.LOCAL_DB = 'memory://'
process.env.DAILY_AGENT_STEPS = '9999'
delete process.env.DATABASE_URL
const { agentSeconds, receiveEmail, getSubmission, runNext } = await import('../lib/pipeline')
const { addDocument, approveMessage, copySample, correctFact, decide } = await import('../lib/people')
const { evaluate } = await import('../lib/rules')
const { history, log, q } = await import('../lib/db')
const { took, tooBig } = await import('../lib/labels')
const { staff } = await import('../lib/policy-system')
const { intakeScript, play } = await import('./fixtures')
const { scripted } = await import('./scripted')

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

/** The two hotel files, both prepared, each knowing about the other. */
async function playHotels() {
  await runNext('SUB-005', scripted(await intakeScript('SUB-005')))
  await play('SUB-006')
  await play('SUB-005', 'investigate')
}
/** Reads the documents again, as if a new file gave this number of employees. */
async function readAgain(id: string, file: string, employees: number) {
  await addDocument(id, as('UA-1'), file, text(`Employees ${employees}`))
  const script = await intakeScript(id)
  const { facts } = script[1][0][1] as { facts: any[] }
  Object.assign(
    facts.find((f) => f.field === 'employees'),
    { value: employees, file, quote: `Employees ${employees}` },
  )
  await runNext(id, scripted(script))
}
const disagreements = async (id: string) =>
  (await get(id)).data.findings.filter((f) => f.title === 'A newer document disagrees with a correction')

test('a correction survives when the documents are read again', async () => {
  await play('SUB-002')
  await correctFact('SUB-002', as('UA-1'), (await fact('SUB-002', 'employees')).id, '70', 'Broker phoned')
  await addDocument('SUB-002', as('UA-1'), 'note.txt', text('The two missing years'))
  await play('SUB-002') // the application still says 64
  const kept = await fact('SUB-002', 'employees')
  assert.equal(kept.value, 70)
  assert.equal(kept.corrected!.by, 'Marisol Trent, Underwriting assistant')
  assert.equal((await disagreements('SUB-002')).length, 0)
})
test('a third value from a new document becomes a finding, and the correction stays', async () => {
  await play('SUB-002')
  await correctFact('SUB-002', as('UA-1'), (await fact('SUB-002', 'employees')).id, '70', 'Broker phoned')
  await readAgain('SUB-002', 'update.txt', 75)
  assert.equal((await fact('SUB-002', 'employees')).value, 70)
  const [found] = await disagreements('SUB-002')
  assert.match(found.detail, /corrected this to 70.*says 75/)
  assert.equal(found.sources[0].file, 'update.txt')

  // It stays through another read, and goes once a person settles it.
  await addDocument('SUB-002', as('UA-1'), 'note.txt', text('Something unrelated'))
  await runNext('SUB-002', scripted(await intakeScript('SUB-002')))
  assert.equal((await disagreements('SUB-002')).length, 1)
  await correctFact('SUB-002', as('UA-1'), (await fact('SUB-002', 'employees')).id, '75', 'New document')
  assert.equal((await disagreements('SUB-002')).length, 0)
})

test('when two brokers send the same business, a quote needs the letter, and only one can be quoted', async () => {
  await playHotels()
  const senior = as('UW-2')
  await assert.rejects(decide('SUB-005', senior, 'quote', why), /signed broker of record letter/)
  await decide('SUB-005', senior, 'quote', why, true)
  const { events } = await history('SUB-005')
  assert.match(events.at(-1)!.payload.broker_of_record_letter, /Confirmed/)
  await assert.rejects(decide('SUB-006', senior, 'quote', why, true), /already been quoted/)
  await decide('SUB-006', senior, 'decline', why) // declining the other file is still possible
})
test('a file from only one broker needs no letter', async () => {
  await play('SUB-001')
  await decide('SUB-001', as('UW-1'), 'quote', why)
  assert.equal((await get('SUB-001')).status, 'quoted')
})

test('declining SUB-001 leaves a fresh copy as a clean quote', async () => {
  await play('SUB-001')
  await addDocument('SUB-001', as('UA-1'), 'note.txt', text('Added by a person'))
  await play('SUB-001')
  await decide('SUB-001', as('UW-1'), 'decline', why)

  const { id } = await copySample('SUB-001', as('UW-1'))
  assert.equal(id, 'SUB-010')
  await play(id, 'intake', 'SUB-001')
  const { status, data } = await get(id)
  assert.equal(status, 'ready')
  assert.deepEqual(data.rules!.hits, [])
  assert.equal(data.recommendation!.step, 'quote')
  // The policy search the agent made found neither the decline nor the original file.
  assert.equal(data.lookups[0].result, '{"past_records":[],"current_submissions":[]}')
  const names = await q('select name from files where submission_id=$1', [id])
  assert.equal(names.length, 4) // only what came with the email
  await decide(id, as('UW-1'), 'quote', why)
})
test('the two hotel files are copied as a pair, and the originals do not change', async () => {
  await playHotels()
  const originals = async () =>
    JSON.stringify([
      await get('SUB-005'),
      await get('SUB-006'),
      await history('SUB-005'),
      await history('SUB-006'),
    ])
  const before = await originals()

  const { id, ids } = await copySample('SUB-006', as('UW-2'))
  assert.deepEqual(ids, ['SUB-010', 'SUB-011'])
  assert.equal(id, 'SUB-011') // the copy of the file that was asked for
  await runNext('SUB-010', scripted(await intakeScript('SUB-010')))
  await play('SUB-011', 'intake', 'SUB-006')
  await play('SUB-010', 'investigate', 'SUB-005')

  const d1 = (await get('SUB-010')).data.rules!.hits.find((h) => h.id === 'D1')!
  assert.match(d1.why, /SUB-011 from Dunmore/)
  assert.doesNotMatch(d1.why, /SUB-00[56]/)
  await decide('SUB-010', as('UW-2'), 'quote', why, true)
  assert.equal(await originals(), before)
  await decide('SUB-006', as('UW-2'), 'quote', why, true) // the quoted copy does not block the original
})
test('rule D2 ignores a decline dated after the email was received', () => {
  const hits = (decided_on: string) =>
    evaluate(
      { facts: [], findings: [], lookups: [] },
      {
        received: '2026-12-28T13:42:00Z',
        duplicates: [],
        past: [{ decision: 'decline', decided_on, reason: '' }],
      },
    ).hits.map((h) => h.id)
  assert.ok(hits('2024-11-12').includes('D2'))
  assert.ok(!hits('2026-12-29').includes('D2'))
  assert.ok(!hits('2023-11-12').includes('D2')) // more than 36 months before
})

test('the same broker sending the same business again is flagged, with a link to the first file', async () => {
  await play('SUB-001')
  const email = readFileSync(`${dir}SUB-001-halden-office-supply/email.eml`, 'utf8')
  const again = await receiveEmail(text(email.replace('<sub-001@', '<sub-001-again@')))
  await play(again, 'intake', 'SUB-001')
  const flagged = async (id: string) =>
    (await get(id)).data.findings.filter((f) => f.title === 'The same broker sent this business before')
  assert.equal((await flagged(again))[0].see, 'SUB-001')
  assert.equal((await flagged('SUB-001')).length, 0) // the first one is not the repeat

  const { id } = await copySample('SUB-001', as('UW-1'))
  await play(id, 'intake', 'SUB-001')
  assert.equal((await flagged(id)).length, 0) // a fresh copy is not a repeat
})

test('the time shown is the latest run of each agent, added up from the record', async () => {
  const ran = (kind: string, seconds: number) => log('SUB-001', 'Agent', kind, { trace: { seconds } })
  await ran('agent_intake', 30)
  await ran('agent_investigate', 50)
  await ran('agent_investigate', 40) // it ran again after a correction
  await ran('agent_recommend', 12)
  assert.deepEqual(await agentSeconds(), { 'SUB-001': 82 })
  assert.equal(took(82), '1 min 22 sec')
})
