import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, beforeEach, test } from 'node:test'
import { z } from 'zod'

// A server on this machine that answers in Gemini's format. Nothing here reaches Google.
type Answer = { status?: number; retryAfter?: string; after?: number; body: unknown }
let answers: Answer[] = []
let sent: any[] = []
const server = createServer((req, res) => {
  let text = ''
  req.on('data', (d) => (text += d))
  req.on('end', async () => {
    sent.push(JSON.parse(text))
    const { status = 200, retryAfter, after = 0, body } = answers.shift()!
    await new Promise((r) => setTimeout(r, after))
    res.writeHead(status, {
      'content-type': 'application/json',
      ...(retryAfter ? { 'retry-after': retryAfter } : {}),
    })
    res.end(JSON.stringify(body))
  })
})
await new Promise<void>((r) => server.listen(0, r))
process.env.GOOGLE_GEMINI_BASE_URL = `http://localhost:${(server.address() as AddressInfo).port}`
process.env.GEMINI_API_KEY = 'made-up-for-tests'
const { gemini } = await import('../lib/agents/gemini')
const { Fix, runAgent } = await import('../lib/agents/loop')
after(() => server.close())
beforeEach(() => {
  answers = []
  sent = []
})

const usage = { total_input_tokens: 100, total_output_tokens: 20, total_thought_tokens: 30 }
const thought = (signature: string) => ({ type: 'thought', signature, summary: [] })
const call = (id: string, value: number) => ({
  type: 'function_call',
  id,
  name: 'submit',
  arguments: { value },
  signature: `with ${id}`,
})
const reply = (...steps: unknown[]): Answer => ({
  body: { id: 'i', model: 'test-model', status: 'requires_action', steps, usage },
})
const tooMany = (code: string, retryAfter?: string): Answer => ({
  status: 429,
  retryAfter,
  body: { error: { code, message: 'Too many.' } },
})
/** A small agent whose tool sends back any value under 10. */
const run = (client = gemini()) =>
  runAgent({
    system: 'Test.',
    content: [
      { type: 'document', title: 'application.pdf', data: 'UERG' },
      { type: 'text', text: 'Go.' },
    ],
    finish: 'submit',
    client,
    tools: {
      submit: {
        description: 'Submit.',
        input: z.object({ value: z.number() }),
        run: ({ value }) => {
          if (value < 10) throw new Fix('Too small.')
          return 'done'
        },
      },
    },
  })

test('what Gemini sends goes back untouched and in order, signatures included', async () => {
  const first = [thought('sig-1'), call('a', 1), call('b', 2)]
  answers = [reply(...first), reply(thought('sig-2'), call('c', 12))]
  const trace = await run()

  const [start, ...rest] = sent[1].input
  assert.deepEqual(start, sent[0].input[0])
  assert.deepEqual(rest.slice(0, 3), first)
  const result = (id: string) => ({
    type: 'function_result',
    name: 'submit',
    call_id: id,
    is_error: true,
    result: [{ type: 'text', text: 'Too small.' }],
  })
  assert.deepEqual(rest.slice(3), [result('a'), result('b')])
  assert.deepEqual(
    [trace.model, trace.turns, trace.input_tokens, trace.output_tokens],
    ['test-model', 2, 200, 100],
  )
})
test('a PDF goes inside the request with its name, and Google is asked not to store it', async () => {
  answers = [reply(call('a', 12))]
  await run()
  const [{ store, system_instruction, tools, input }] = sent
  assert.equal(store, false)
  assert.equal(system_instruction, 'Test.')
  assert.equal(tools[0].parameters.properties.value.type, 'number')
  assert.deepEqual(input[0].content.slice(0, 3), [
    { type: 'text', text: '<document name="application.pdf">' },
    { type: 'document', data: 'UERG', mime_type: 'application/pdf' },
    { type: 'text', text: '</document>' },
  ])
})
test('at the per-minute limit it waits as long as Gemini asks, then carries on', async (t) => {
  t.mock.method(console, 'warn', () => {})
  answers = [tooMany('rate_limit_exceeded', '1'), reply(call('a', 12))]
  const started = Date.now()
  await run()
  assert.equal(sent.length, 2)
  assert.ok(Date.now() - started >= 1000)
})
test('it does not wait past the deadline', async (t) => {
  t.mock.method(console, 'warn', () => {})
  answers = [tooMany('rate_limit_exceeded', '30')]
  await assert.rejects(run(gemini(Date.now() + 10_000)), /too busy to answer/)
  assert.equal(sent.length, 1)
})
test('the time a slow answer took counts towards the deadline', async (t) => {
  t.mock.method(console, 'warn', () => {})
  answers = [{ ...tooMany('rate_limit_exceeded', '2'), after: 1500 }]
  const started = Date.now()
  await assert.rejects(run(gemini(started + 4000)), /too busy to answer/)
  assert.ok(Date.now() - started < 3000, 'it gives up straight away, because the wait would end too late')
})
test('at the daily limit it says so and does not try again', async () => {
  answers = [tooMany('quota_exceeded', '1')]
  await assert.rejects(run(), /daily limit on their Google Gemini account/)
  // What Gemini really sent on 31 December 2026. The code is not the one in its documentation.
  const message =
    'Rate limit exceeded for model gemini-3.8-flash (limit: 20 requests per day on Free Tier). Please retry in 3h31m24s or upgrade your tier at https://aistudio.google.com/rate-limit.'
  answers = [{ status: 429, body: { error: { code: 'too_many_requests', message } } }]
  await assert.rejects(run(), /daily limit on their Google Gemini account/)
  assert.equal(sent.length, 2)
})
test('if Gemini stays overloaded it tries six times, then says Gemini is busy', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const body = { error: { code: 'service_unavailable', message: 'High demand.' } }
  answers = Array.from({ length: 6 }, () => ({ status: 503, retryAfter: '0.01', body }))
  await assert.rejects(run(), /too busy to answer/)
  assert.equal(sent.length, 6)
})
test('a blocked answer asks for a person, and other errors are not repeated', async () => {
  answers = [{ body: { id: 'i', model: 'm', status: 'failed', errors: [{ code: 'safety' }], steps: [] } }]
  await assert.rejects(run(), /declined to process/)
  answers = [{ status: 400, body: { error: { code: 'invalid_request', message: 'Bad schema.' } } }]
  await assert.rejects(run(), /Bad schema/)
  assert.equal(sent.length, 2)
})
test('without a key it says what is missing', () => {
  const key = process.env.GEMINI_API_KEY
  delete process.env.GEMINI_API_KEY
  assert.throws(() => gemini(), /Set GEMINI_API_KEY/)
  process.env.GEMINI_API_KEY = key
})
