import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
process.env.LOCAL_DB = 'memory://'
process.env.DAILY_AGENT_STEPS = '9999'
delete process.env.DATABASE_URL
const { agentSeconds, receiveEmail, getSubmission, runNext, startRun, startRuns } =
  await import('../lib/pipeline')
const { isHeld } = await import('../lib/lock')
const { addDocument, approveMessage, copySample, correctFact, decide } = await import('../lib/people')
const { evaluate } = await import('../lib/rules')
const { history, log, q } = await import('../lib/db')
const { differs, took, tooBig } = await import('../lib/labels')
const { broker, brokers, staff } = await import('../lib/policy-system')
const { CASES, intakeScript, play, submit } = await import('./fixtures')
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

test('the screen asks for a different view to be explained exactly when the record will show one', () => {
  const [underwriter, senior, cuo] = [0, 1, 2]
  assert.equal(differs('quote', 'refer', underwriter, underwriter), true) // no rule asks for it, only the agent
  assert.equal(differs('quote', 'refer', senior, underwriter), false)
  assert.equal(differs('decline', 'refer', senior, cuo), true) // it needed to go higher still
  assert.equal(differs('decline', 'refer', cuo, cuo), false)
  assert.equal(differs('refer', 'refer', underwriter, underwriter), false)
  assert.equal(differs('quote', 'clarify', cuo, underwriter), true)
})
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
  assert.match(events.find((e) => e.kind === 'decision')!.payload.broker_of_record_letter, /Confirmed/)
  await assert.rejects(decide('SUB-006', senior, 'quote', why, true), /already been quoted/)
  await decide('SUB-006', senior, 'decline', why) // declining the other file is still possible
})
test('two people quoting the two files at the same moment cannot both succeed', async () => {
  await playHotels()
  await Promise.allSettled([
    decide('SUB-005', as('UW-2'), 'quote', why, true),
    decide('SUB-006', as('CUO'), 'quote', why, true),
  ])
  const quoted = []
  for (const id of ['SUB-005', 'SUB-006']) {
    const isQuoted = (await get(id)).status === 'quoted',
      logged = (await history(id)).events.some((e) => e.kind === 'decision')
    assert.equal(logged, isQuoted) // nothing is recorded for the one that was refused
    if (isQuoted) quoted.push(id)
  }
  assert.ok(quoted.length < 2)
})
test('a file from only one broker needs no letter', async () => {
  await play('SUB-001')
  await assert.rejects(decide('SUB-001', as('UW-1'), 'quote', 'x               x'), /Give your reason/)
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
  await assert.rejects(copySample('SUB-006', as('UW-2')), /not read this one yet/)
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

const hotels = 'Meridian Lane Hospitality' // only SUB-006 goes by this name
/** Plays all three agents for SUB-001, or for both hotels at once. It says "quote" unless it was shown rule D1. */
async function allAgents(...ids: string[]) {
  const scripts = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await intakeScript(id)])))
  const refs = ['schedule']
  return {
    messages: {
      create: async (body: any) => {
        const seen = JSON.stringify(body.messages[0]),
          id = ids.length === 1 ? ids[0] : seen.includes(hotels) ? 'SUB-006' : 'SUB-005',
          turn = (body.messages.length - 1) / 2,
          has = (tool: string) => body.tools.some((t: any) => t.name === tool)
        await new Promise((r) => setTimeout(r, 5)) // lets the other run take its turn
        const calls = has('record_facts')
          ? scripts[id][turn]
          : has('submit_findings')
            ? turn === 0
              ? [['search_policy_system', { fein: '00-8812476', name: null }]]
              : [
                  [
                    'submit_findings',
                    {
                      findings: [],
                      broker_message: {
                        subject: 'Letter',
                        body: 'Please send a signed broker of record letter.',
                      },
                    },
                  ],
                ]
            : [
                submit({
                  step: seen.includes('D1') ? 'refer' : 'quote',
                  summary: 'Test.',
                  for: [{ text: 'Test.', refs: seen.includes('D1') ? ['D1'] : refs }],
                  against: [{ text: 'Test.', refs }],
                  unknowns: [],
                }),
              ]
        return scripted([calls]).messages.create(body)
      },
    },
  }
}
/** Runs every agent on one file, as the web app does. */
async function prepare(id: string, agents: any) {
  const run = await startRun(id, agents)
  await run()
}
/** Makes a run look as if the host had cut it off. */
const goQuiet = (id: string) => q(`update submissions set alive_at='2026-01-01T00:00:00Z' where id=$1`, [id])

test('one start runs all three agents, and nobody else can touch the file meanwhile', async () => {
  const agents = await allAgents('SUB-001')
  const run = await startRun('SUB-001', agents)
  assert.ok(isHeld(await get('SUB-001')))
  await assert.rejects(startRun('SUB-001', agents), /working on this submission/)
  await assert.rejects(
    addDocument('SUB-001', as('UA-1'), 'note.txt', text('x')),
    /working on this submission/,
  )
  await run()
  assert.equal((await get('SUB-001')).stage, 'done')
  assert.ok(!isHeld(await get('SUB-001')))
  await decide('SUB-001', as('UW-1'), 'quote', why)
})
test('a run that was cut short can be taken over, and it can no longer save anything', async () => {
  const agents = await allAgents('SUB-001')
  let wakeUp = () => {}
  const frozen = new Promise<void>((r) => (wakeUp = r))
  const first = await startRun('SUB-001', {
    messages: { create: (body: any) => frozen.then(() => agents.messages.create(body)) },
  })
  const firstEnds = first()
  await goQuiet('SUB-001')
  assert.ok(!isHeld(await get('SUB-001'))) // the page offers "Start the agents" again
  await prepare('SUB-001', agents)
  const after = JSON.stringify([await get('SUB-001'), await history('SUB-001')])
  assert.equal((await get('SUB-001')).stage, 'done')

  wakeUp()
  await firstEnds
  assert.equal(JSON.stringify([await get('SUB-001'), await history('SUB-001')]), after)
})
test('two hotel files prepared at the same moment both find each other, and neither ends as a quote', async () => {
  const ids = ['SUB-005', 'SUB-006']
  const run = await startRuns(ids, await allAgents(...ids))
  await run()
  for (const id of ids) {
    const { stage, data } = await get(id)
    assert.equal(stage, 'done')
    assert.ok(!data.stale)
    assert.ok(data.rules!.hits.some((h) => h.id === 'D1'))
    assert.equal(data.recommendation!.step, 'refer')
  }
})
test('news about the other broker is read before anyone acts, even if the run it was left for died', async () => {
  await prepare('SUB-005', await allAgents('SUB-005'))
  assert.equal((await get('SUB-005')).data.recommendation!.step, 'quote') // it is alone so far
  await q(`update submissions set holder='a run that died', alive_at=$2 where id=$1`, [
    'SUB-005',
    new Date().toISOString(),
  ])
  await runNext('SUB-006', scripted(await intakeScript('SUB-006')))
  assert.match((await get('SUB-005')).note!, /SUB-006 arrived/)
  await goQuiet('SUB-005')
  await assert.rejects(decide('SUB-005', as('UW-2'), 'quote', why, true), /not up to date/)
  assert.equal((await get('SUB-005')).stage, 'investigate')
})
test('at the daily limit a new file is kept, and says why the agents did not start', async (t) => {
  process.env.DAILY_AGENT_STEPS = '0'
  t.after(() => (process.env.DAILY_AGENT_STEPS = '9999'))
  const run = await startRuns(['SUB-001'], await allAgents('SUB-001'))
  await run()
  const { stage, error, holder } = await get('SUB-001')
  assert.equal(stage, 'intake')
  assert.match(error!, /daily limit/)
  assert.equal(holder, null)
})

test('a message cannot name another broker, whoever wrote it', async () => {
  await play('SUB-002') // no other broker sent this business, so the check cannot rely on a match
  const own = broker((await get('SUB-002')).broker_id)!,
    send = (body: string) => approveMessage('SUB-002', as('UA-1'), { subject: 'Two items', body })
  for (const b of brokers.filter((x) => x.id !== own.id))
    for (const name of [
      b.name,
      b.name.replace('&', 'and').toUpperCase(),
      b.name.split(' ')[0],
      b.contact,
      b.email,
    ])
      await assert.rejects(
        send(`We also heard from ${name}, so please confirm.`),
        /The message mentions/,
        name,
      )
  await assert.rejects(send('This matches SUB-005.'), /mentions "SUB-005"/)
  assert.equal((await get('SUB-002')).status, 'ready')
  await send(`Dear ${own.contact} at ${own.name}, about SUB-002: please send the two missing years.`)
  assert.equal((await get('SUB-002')).status, 'waiting_broker')
})
test('a message about the hotels cannot use the name the other broker gave', async () => {
  await playHotels()
  const send = (body: string) => approveMessage('SUB-005', as('UA-1'), { subject: 'Letter', body })
  await assert.rejects(send('Is this the same as Meridian Lane Hospitality?'), /Meridian Lane Hospitality/)
  await send('Please send a signed broker of record letter for Meridian Lane Hotels LLC.')
})

// What the model really wrote on 31 December 2026. The second total came from the other broker.
const bothTotals =
  'Please confirm the correct total insured value, as we have received conflicting property schedules totaling $31,200,000 and $28,700,000 respectively.'
test("a message cannot give away the other broker's total, however it is written", async () => {
  await playHotels()
  const send = (id: string, body: string) => approveMessage(id, as('UA-1'), { subject: 'Values', body })
  await assert.rejects(send('SUB-005', bothTotals), /mentions "28,700,000"/)
  await assert.rejects(send('SUB-006', bothTotals), /mentions "31,200,000"/)
  for (const total of ['$28700000', '$28.7M', '28.7 million', '$28.70m', '$29 million'])
    await assert.rejects(send('SUB-005', `Is the total ${total}?`), /The message mentions/, total)
  // A file's own total still belongs in its message.
  await send('SUB-005', 'Please confirm your total of $31,200,000, or $31.2 million.')
})
test("the agent is sent back when its draft gives the other broker's total", async () => {
  await runNext('SUB-006', scripted(await intakeScript('SUB-006')))
  await runNext('SUB-005', scripted(await intakeScript('SUB-005')))
  const submit = (body: string): [string, unknown][] => [
    ['submit_findings', { findings: [], broker_message: { subject: 'Values', body } }],
  ]
  const agent = scripted([
    [['search_policy_system', { fein: null, name: 'Meridian' }]],
    submit(bothTotals),
    submit('Please send a signed broker of record letter, and confirm your total of $31,200,000.'),
  ])
  await runNext('SUB-005', agent)
  assert.match(JSON.stringify(agent.sent[2].messages.at(-1)), /mentions .*28,700,000/)
  assert.match((await get('SUB-005')).data.message!.body, /31,200,000/)
})

test('when two brokers sent the business, the draft must ask for the signed letter', async () => {
  await runNext('SUB-006', scripted(await intakeScript('SUB-006')))
  await runNext('SUB-005', scripted(await intakeScript('SUB-005')))
  const submit = (body: string): [string, unknown][] => [
    ['submit_findings', { findings: [], broker_message: { subject: 'Values', body } }],
  ]
  const good = 'Please send a signed broker of record letter, and confirm the total insured value.'
  const agent = scripted([
    [['search_policy_system', { fein: null, name: 'Meridian' }]],
    submit('Please confirm the correct total insured values, as there is a discrepancy.'), // what the model really wrote
    submit(good),
  ])
  await runNext('SUB-005', agent)
  assert.match(JSON.stringify(agent.sent[2].messages.at(-1)), /must ask for a signed broker of record letter/)
  assert.equal((await get('SUB-005')).data.message!.body, good)
})
test('a point against must argue for a different step', async () => {
  await runNext('SUB-008', scripted(await intakeScript('SUB-008')))
  const c = CASES['SUB-008'],
    search: [string, unknown] = ['search_policy_system', { fein: null, name: 'Kestrel' }]
  await runNext(
    'SUB-008',
    scripted([[search], [['submit_findings', { findings: c.findings, broker_message: c.message }]]]),
  )
  // What the model really did on 31 December 2026: "against" a referral, it gave the rule that asks for one.
  const same = {
    ...c.rec,
    against: [{ step: 'refer', text: 'The industry must be referred.', refs: ['A2'] }],
  }
  const agent = scripted([[submit(same)], [submit(c.rec)]])
  await runNext('SUB-008', agent)
  assert.match(JSON.stringify(agent.sent[1].messages.at(-1)), /must argue for a different step/)
  const r = (await get('SUB-008')).data.recommendation!
  assert.deepEqual(Object.keys(r.against[0]).sort(), ['refs', 'text'])
  assert.ok(r.for.length)
})
test('anything except a quote needs a rule result or a finding behind it', async () => {
  const toRecommend = async (id: string, findings: unknown[]) => {
    await runNext(id, scripted(await intakeScript(id)))
    const search: [string, unknown] = ['search_policy_system', { fein: null, name: id }]
    await runNext(id, scripted([[search], [['submit_findings', { findings, broker_message: null }]]]))
  }
  const answer = (step: string, ...refs: string[]): [string, unknown][] => [
    submit({ ...CASES['SUB-001'].rec, step, for: [{ text: 'Three claims in five years.', refs }] }),
  ]
  // What the model really did to this clean file on 31 December 2026.
  await toRecommend('SUB-001', [])
  const clean = scripted([
    answer('refer', 'F11', 'losses'),
    answer('clarify', 'schedule'),
    answer('quote', 'losses'),
  ])
  await runNext('SUB-001', clean)
  for (const n of [1, 2])
    assert.match(JSON.stringify(clean.sent[n].messages.at(-1)), /must cite a rule result or a finding/)
  assert.equal((await get('SUB-001')).data.recommendation!.step, 'quote')
  // One rule result is enough.
  await toRecommend('SUB-009', [])
  const referred = scripted([answer('refer', 'losses', 'A3')])
  await runNext('SUB-009', referred)
  assert.equal(referred.sent.length, 1)
})

test('a wood-frame building over $5M is referred, and a metal frame is not wood', async () => {
  await play('SUB-001')
  const { data } = await get('SUB-001'),
    rulesFor = (construction: string, total: number) => {
      const locations = data.schedule!.locations.map((l) => ({ ...l, construction, total }))
      return evaluate(
        { ...data, schedule: { ...data.schedule!, locations, total: 9_000_000 } },
        { received: '2026-12-28T13:42:00Z', duplicates: [], past: [] },
      )
    }
  for (const wood of ['Frame', 'wood frame ']) {
    const r = rulesFor(wood, 5_000_001)
    assert.deepEqual([r.hits.map((h) => h.id), r.step, r.authority], [['A7'], 'refer', 'senior_underwriter'])
  }
  assert.deepEqual(rulesFor('Frame', 5_000_000).hits, []) // at the limit, not over it
  assert.deepEqual(rulesFor('Metal frame', 9_000_000).hits, [])
  assert.deepEqual(rulesFor('Joisted masonry', 9_000_000).hits, [])
})

test('the final decision files one full policy record, and a referral files none', async () => {
  await play('SUB-003')
  await decide('SUB-003', as('UW-1'), 'refer', why)
  const filed = async () =>
    (await history('SUB-003')).events.filter((e) => e.kind === 'policy_record_created')
  assert.equal((await filed()).length, 0)

  await decide('SUB-003', as('UW-2'), 'decline', why)
  const rows = await q('select id, record from policy_records'),
    [entry] = await filed()
  assert.equal(rows.length, 1)
  assert.deepEqual(entry.payload, { number: rows[0].id, record: rows[0].record })
  const { decided_on, guide_version, limits, operations, ...record } = rows[0].record
  assert.ok(decided_on && guide_version && limits && operations)
  assert.deepEqual(record, {
    submission: 'SUB-003',
    fein: '00-2095563',
    insured: 'Corriedale Packaging Co.',
    naics: '322211',
    states: record.states,
    broker: 'B-102',
    received: '2026-12-28',
    effective_date: '2027-02-15',
    current_insurer: record.current_insurer,
    revenue: 58000000,
    employees: 203,
    locations: 2,
    total_insured_value: 20500000,
    largest_location: 12600000,
    claims_years: 5,
    claims: 5,
    total_incurred: 612000,
    total_premium: 650000,
    claims_valued_on: '2026-11-30',
    rules_triggered: 'A5, D2',
    decision: 'decline',
    decided_by: 'UW-2',
    reason: why,
  })
  assert.ok(record.states && record.current_insurer)
})

const decision = async (id: string) =>
  (await history(id)).events.filter((e) => e.kind === 'decision').at(-1)!.payload
test('the decision entry holds everything that was on file at that moment', async () => {
  await play('SUB-002')
  const approved = { subject: 'Three items', body: 'Please send these.' }
  await approveMessage('SUB-002', as('UA-1'), approved)
  await addDocument('SUB-002', as('UA-1'), 'note.txt', text('The two missing years'))
  await play('SUB-002')
  const before = await get('SUB-002')
  await decide('SUB-002', as('UW-1'), 'decline', why)

  const used = (await decision('SUB-002')).information_used
  assert.deepEqual(
    used.documents,
    await q(`select name, sha256 from files where submission_id='SUB-002' and not superseded order by id`),
  )
  assert.equal(used.documents.length, 5)
  assert.deepEqual(used.schedule, before.data.schedule) // every row, not only the total
  assert.deepEqual(used.lookups, before.data.lookups)
  assert.deepEqual(used.broker_message, before.data.message)
  assert.equal(used.broker_messages_approved.length, 1)
  assert.equal(used.broker_messages_approved[0].body, approved.body)
})
test('an underwriter who quotes when the agent said refer is shown as differing, but a senior is not', async () => {
  const saysRefer = async (id: string) => {
    await play(id, 'intake', 'SUB-001')
    const { data } = await get(id)
    data.recommendation!.step = 'refer' // no rule asks for it, the agent is only being careful
    await q('update submissions set data=$2 where id=$1', [id, JSON.stringify(data)])
  }
  await saysRefer('SUB-001')
  await decide('SUB-001', as('UW-1'), 'quote', why)
  assert.equal((await decision('SUB-001')).differs_from_recommendation, true)

  const { id } = await copySample('SUB-001', as('UW-2'))
  await saysRefer(id)
  await decide(id, as('UW-2'), 'quote', why)
  assert.equal((await decision(id)).differs_from_recommendation, false)
})

test('a message approved as drafted is not recorded as edited, whatever line endings the browser sends', async () => {
  await play('SUB-002')
  const { subject, body } = (await get('SUB-002')).data.message!
  await approveMessage('SUB-002', as('UA-1'), { subject, body: body.replaceAll('\n', '\r\n') })
  const { payload } = (await history('SUB-002')).events.at(-1)!
  assert.equal(payload.edited, false)
  assert.equal(payload.body, body)
})

test('a corrected number must be a real number, not blank or negative', async () => {
  await play('SUB-001')
  const { id } = await fact('SUB-001', 'employees')
  for (const bad of ['   ', '-5', '0x10', '$', '1e3'])
    await assert.rejects(correctFact('SUB-001', as('UA-1'), id, bad, 'Broker phoned'), /Enter a number/, bad)
  await correctFact('SUB-001', as('UA-1'), id, ' 1,250 ', 'Broker phoned')
  assert.equal((await fact('SUB-001', 'employees')).value, 1250)
})

/** A small saved email from a broker we know, for testing what arrives with it. */
const email = (id: string, files: [string, string][], date = 'Wed, 30 Dec 2026 10:00:00 -0500') =>
  text(
    [
      `From: ${brokers[0].contact} <${brokers[0].email}>`,
      `Message-ID: <${id}@test>`,
      `Subject: ${id}`,
      `Date: ${date}`,
      'Content-Type: multipart/mixed; boundary="B"',
      '',
      '--B',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Please see attached.',
      ...files.flatMap(([name, body]) => [
        '--B',
        `Content-Type: application/octet-stream; name="${name}"`,
        `Content-Disposition: attachment; filename="${name}"`,
        'Content-Transfer-Encoding: base64',
        '',
        Buffer.from(body).toString('base64'),
      ]),
      '--B--',
    ].join('\r\n'),
  )

test('text the database cannot hold is cleaned, so it cannot stop an upload or break the queue', async () => {
  const id = await receiveEmail(email('zero-bytes', [['odd.txt', 'Some\0 text']]))
  const [{ read }] = await q(`select read from files where submission_id=$1 and name='odd.txt'`, [id])
  assert.equal(read.text, 'Some text')
  const halfEmoji = 'x😊'.slice(0, 2)
  await log(id, 'Test', 'agent_intake', { trace: { seconds: 3, calls: [{ result: halfEmoji }] } })
  assert.equal((await agentSeconds())[id], 3)
  assert.equal((await history(id)).intact, true)
})

test('two attachments with the same name are both kept', async () => {
  const id = await receiveEmail(
    email('same-names', [
      ['notes.txt', 'First'],
      ['notes.txt', 'Second'],
      ['covering-note.txt', 'Third'],
    ]),
  )
  const files = await q(
    'select name, read from files where submission_id=$1 and not superseded order by id',
    [id],
  )
  assert.deepEqual(
    files.map((f) => [f.name, f.read.text.trim()]),
    [
      ['covering-note.txt', 'Please see attached.'],
      ['notes.txt', 'First'],
      ['2-notes.txt', 'Second'],
      ['2-covering-note.txt', 'Third'],
    ],
  )
})

test('an email with an unreadable date is received now', async () => {
  const id = await receiveEmail(email('bad-date', [], 'sometime last week'))
  assert.ok(Date.now() - Date.parse((await get(id)).received) < 60_000)
})

test('people adding emails or copies at the same moment each get their own number and group', async () => {
  const ids = await Promise.all(['a', 'b', 'c', 'd'].map((id) => receiveEmail(email(id, []))))
  assert.equal(new Set(ids).size, 4)

  await play('SUB-001')
  const copies = await Promise.all([
    copySample('SUB-001', as('UW-1')),
    copySample('SUB-001', as('UW-2')),
    copySample('SUB-001', as('CUO')),
  ])
  const groups = await Promise.all(copies.map(async (c) => (await get(c.id)).copy_group))
  assert.equal(new Set(groups).size, 3)
})

test('an upload that fails halfway leaves nothing behind, and works when tried again', async () => {
  const sent = email('halfway', [
    ['first.txt', 'First'],
    ['second.txt', 'Second'],
  ])
  await q(`alter table files add constraint stop_here check (name <> 'second.txt')`)
  await assert.rejects(receiveEmail(sent), /stop_here/)
  await q('alter table files drop constraint stop_here')
  assert.equal((await q('select 1 from submissions')).length, 9) // only the samples

  const id = await receiveEmail(sent)
  const [{ n }] = await q('select count(*)::int as n from files where submission_id=$1', [id])
  assert.equal(n, 3)
  assert.equal((await history(id)).events[0].kind, 'received')
})

test('a message cannot hint at another broker or a past decision, even without a name', async () => {
  await play('SUB-002')
  const send = (body: string) => approveMessage('SUB-002', as('UA-1'), { subject: 'Two items', body })
  for (const hint of [
    'We have received submissions for this insured from more than one broker.',
    'Another broker sent us the same account.',
    'This looks like a duplicate submission.',
    'Our records indicate a previous declination for this risk.',
    'We previously declined this business.',
    'It was declined by Tarnfield in 2024.',
  ])
    await assert.rejects(send(hint), /The message mentions/, hint)
  // Ordinary requests must still go through.
  await send('Please send a signed broker of record letter, and tell us if any insurer has declined cover.')
  assert.equal((await get('SUB-002')).status, 'waiting_broker')
})

test('line breaks the agent typed out as text become real line breaks', async () => {
  await runNext('SUB-002', scripted(await intakeScript('SUB-002')))
  const message = { subject: 'Two items', body: 'Hello Renata,\\n\\nPlease send two items.' }
  await runNext(
    'SUB-002',
    scripted([
      [['search_policy_system', { fein: null, name: 'Brightwater' }]],
      [['submit_findings', { findings: [], broker_message: message }]],
    ]),
  )
  assert.equal((await get('SUB-002')).data.message!.body, 'Hello Renata,\n\nPlease send two items.')
})

test('code finds that two brokers gave different values, and links the other file', async () => {
  await playHotels()
  for (const [id, other] of [
    ['SUB-005', 'SUB-006'],
    ['SUB-006', 'SUB-005'],
  ]) {
    const found = (await get(id)).data.findings.find(
      (f) => f.title === 'The two brokers gave different values',
    )!
    assert.equal(found.found_by, 'check')
    assert.equal(found.see, other)
    assert.match(found.detail, /\$31,200,000/)
    assert.match(found.detail, /\$28,700,000/)
  }
  await play('SUB-001')
  assert.equal((await get('SUB-001')).data.findings.length, 0)
})

test('missing schedule details are named exactly, so nobody asks for more than is blank', async () => {
  await play('SUB-002')
  const { why } = (await get('SUB-002')).data.rules!.hits.find((h) => h.id === 'C4')!
  assert.equal(why, 'Year built is blank in rows 5, 6 of the schedule.')
})

test('an agent that names a file that does not exist is told which files there are', async () => {
  await runNext('SUB-002', scripted(await intakeScript('SUB-002')))
  const wrong = {
    title: 'Something',
    detail: 'Something.',
    severity: 'note',
    needs_broker: false,
    sources: [{ file: 'covering_note', quote: 'Renata' }],
  }
  const agent = scripted([
    [['search_policy_system', { fein: null, name: 'Brightwater' }]],
    [['submit_findings', { findings: [wrong], broker_message: null }]],
  ])
  await assert.rejects(runNext('SUB-002', agent))
  assert.match(JSON.stringify(agent.sent[0].messages), /<document name=..covering-note.txt/)
  assert.match(
    JSON.stringify(agent.sent[2].messages.at(-1)),
    /no file called ..covering_note.*covering-note\.txt/,
  )
})

test("an answer that repeats the agent's own instructions is sent back", async () => {
  await runNext('SUB-002', scripted(await intakeScript('SUB-002')))
  const finding = (detail: string) => ({
    title: 'Earlier decline',
    detail,
    severity: 'note',
    needs_broker: false,
    sources: [{ file: 'covering-note.txt', quote: 'Renata' }],
  })
  const message = { subject: 'Two items', body: 'Please send the two missing years.' }
  const submit = (detail: string): [string, unknown][] => [
    ['submit_findings', { findings: [finding(detail)], broker_message: message }],
  ]
  // What the model really wrote on 31 December 2026.
  const leaked =
    "Declined due to 'Do not repeat a rule result, or anything in already_found_by_code, as a finding unless you add something to it.' Wait, rule result says two fires."
  const agent = scripted([
    [['search_policy_system', { fein: null, name: 'Brightwater' }]],
    submit(leaked),
    submit('Declined after two fires.'),
  ])
  await runNext('SUB-002', agent)
  assert.match(JSON.stringify(agent.sent[2].messages.at(-1)), /repeats your own instructions/)
  assert.equal((await get('SUB-002')).data.findings.at(-1)!.detail, 'Declined after two fires.')
})

test('the agent cannot suggest declining a file the rules refer, even with blockers', async () => {
  const c = CASES['SUB-003']
  await runNext('SUB-003', scripted(await intakeScript('SUB-003')))
  const { value } = await fact('SUB-003', 'fein')
  await runNext(
    'SUB-003',
    scripted([
      [['search_policy_system', { fein: value, name: null }]],
      [
        [
          'submit_findings',
          { findings: c.findings.map((f) => ({ ...f, severity: 'blocker' })), broker_message: null },
        ],
      ],
    ]),
  )
  const agent = scripted([[submit({ ...c.rec, step: 'decline' })], [submit(c.rec)]])
  await runNext('SUB-003', agent)
  assert.match(JSON.stringify(agent.sent[1].messages.at(-1)), /do not allow .*decline.*refer, clarify/)
  assert.equal((await get('SUB-003')).data.recommendation!.step, 'refer')
})
