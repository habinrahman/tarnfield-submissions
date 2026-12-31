import { z } from 'zod'
import { sha } from '../db'
import { Problem } from '../types'
import { gemini } from './gemini'

export type Tool = { description: string; input: z.ZodType; run: (input: any) => Promise<unknown> | unknown }
/** One piece of the conversation. `step` is what the model sent, kept untouched so it can be sent back. */
export type Block =
  | { type: 'text'; text: string }
  | { type: 'document'; title: string; data: string } // a PDF, in base64
  | { type: 'tool_use'; id: string; name: string; input: unknown; step: unknown }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error: boolean }
  | { type: 'other'; step: unknown } // the model's thinking or text
type Turn = { role: 'user' | 'assistant'; content: Block[] }
export type Request = {
  model: string
  max_tokens: number
  system: string
  tools: { name: string; description: string; input_schema: Record<string, unknown> }[]
  messages: Turn[]
}
export type Reply = {
  model: string
  stop_reason: string
  usage: { input_tokens: number; output_tokens: number }
  content: Block[]
}
/** Any model can go behind this. The app uses lib/agents/gemini.ts, and the tests play back answers. */
export type Client = { messages: { create: (body: Request) => Promise<Reply> } }
export type Trace = {
  model: string
  prompt_version: string
  turns: number
  input_tokens: number
  output_tokens: number
  seconds: number
  calls: { tool: string; input: unknown; result: string; ok: boolean }[]
}
/** Thrown by a tool to send the agent back to fix its answer. */
export class Fix extends Error {}

export const MODEL = process.env.AGENT_MODEL || 'gemini-3.5-flash-lite'

/** Finds eight words in a row that an answer shares with the agent's own instructions. People would see them on screen. */
function repeated(instructions: string, answer: unknown): string | undefined {
  const words = (x: string) => x.toLowerCase().match(/[a-z0-9]+/g) ?? [],
    own = ` ${words(instructions).join(' ')} `,
    said = words(JSON.stringify(answer))
  return said
    .map((_, i) => said.slice(i, i + 8).join(' '))
    .find((run, i) => i + 8 <= said.length && own.includes(` ${run} `))
}

/**
 * One agent: a model, a prompt and a set of tools. The model chooses which tools to call and when.
 * It finishes only when the `finish` tool accepts its answer.
 */
export async function runAgent(a: {
  system: string
  content: Block[]
  tools: Record<string, Tool>
  finish: string
  client?: Client
  maxTurns?: number
}): Promise<Trace> {
  const client = a.client ?? gemini()
  const started = Date.now(),
    messages: Turn[] = [{ role: 'user', content: a.content }]
  const trace: Trace = {
    model: MODEL,
    prompt_version: sha(a.system).slice(0, 10),
    turns: 0,
    input_tokens: 0,
    output_tokens: 0,
    seconds: 0,
    calls: [],
  }
  const tools = Object.entries(a.tools).map(([name, t]) => {
    const { $schema, ...schema } = z.toJSONSchema(t.input) as Record<string, unknown>
    return { name, description: t.description, input_schema: schema }
  })
  while (trace.turns < (a.maxTurns ?? 14)) {
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 24000, // the model's thinking counts too
      system: a.system,
      tools,
      messages,
    })
    trace.turns++
    trace.model = res.model ?? MODEL
    trace.input_tokens += res.usage.input_tokens
    trace.output_tokens += res.usage.output_tokens
    if (res.stop_reason === 'refusal')
      throw new Problem('The model declined to process this submission. A person needs to prepare it.')
    messages.push({ role: 'assistant', content: res.content })
    const results: Block[] = []
    let finished = false
    for (const block of res.content) {
      if (block.type !== 'tool_use') continue
      const tool = a.tools[block.name]
      let ok = true,
        result: string
      try {
        if (!tool) throw new Fix(`There is no tool called ${block.name}.`)
        const input = tool.input.safeParse(block.input)
        if (!input.success) throw new Fix(z.prettifyError(input.error))
        const copied = block.name === a.finish && repeated(a.system, input.data)
        if (copied)
          throw new Fix(
            `Your answer repeats your own instructions ("${copied}"). Write only what a person should read.`,
          )
        result = JSON.stringify(await tool.run(input.data)) ?? 'ok'
        if (block.name === a.finish) finished = true
      } catch (e) {
        if (!(e instanceof Fix)) throw e
        ok = false
        result = e.message
      }
      trace.calls.push({ tool: block.name, input: block.input, result: result.slice(0, 4000), ok })
      results.push({ type: 'tool_result', tool_use_id: block.id, content: result, is_error: !ok })
    }
    if (finished) {
      trace.seconds = Math.round((Date.now() - started) / 1000)
      return trace
    }
    messages.push({
      role: 'user',
      content: results.length
        ? results
        : [{ type: 'text', text: `Continue, and call ${a.finish} when your answer is complete.` }],
    })
  }
  throw new Problem(
    `The agent did not reach an acceptable answer in ${a.maxTurns ?? 14} turns. A person needs to prepare this submission.`,
  )
}
