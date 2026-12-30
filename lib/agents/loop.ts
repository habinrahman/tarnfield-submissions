import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import { sha } from '../db'
import { Problem } from '../types'

export type Tool = { description: string; input: z.ZodType; run: (input: any) => Promise<unknown> | unknown }
export type Client = {
  messages: { create: (body: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message> }
}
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

export const MODEL = process.env.AGENT_MODEL || 'claude-sonnet-5-6'

/**
 * One agent: Claude, a prompt and a set of tools. Claude chooses which tools to call and when.
 * It finishes only when the `finish` tool accepts its answer.
 */
export async function runAgent(a: {
  system: string
  content: Anthropic.ContentBlockParam[]
  tools: Record<string, Tool>
  finish: string
  client?: Client
  maxTurns?: number
}): Promise<Trace> {
  const client = a.client ?? (new Anthropic({ maxRetries: 3, timeout: 240_000 }) as unknown as Client)
  const started = Date.now(),
    messages: Anthropic.MessageParam[] = [{ role: 'user', content: a.content }]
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
    return { name, description: t.description, input_schema: schema as Anthropic.Tool.InputSchema }
  })
  while (trace.turns < (a.maxTurns ?? 14)) {
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 12000,
      system: a.system,
      tools,
      messages,
    })
    trace.turns++
    trace.model = res.model ?? MODEL
    trace.input_tokens +=
      res.usage.input_tokens +
      (res.usage.cache_read_input_tokens ?? 0) +
      (res.usage.cache_creation_input_tokens ?? 0)
    trace.output_tokens += res.usage.output_tokens
    if (res.stop_reason === 'refusal')
      throw new Problem('The model declined to process this submission. A person needs to prepare it.')
    messages.push({ role: 'assistant', content: res.content })
    const results: Anthropic.ToolResultBlockParam[] = []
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
