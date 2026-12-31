import { GoogleGenAI } from '@google/genai'
import { Problem } from '../types'
import type { Block, Client, Reply, Request } from './loop'

/*
 * Google Gemini, behind the Client type the agent loop uses. It puts each request in Gemini's format,
 * waits when Gemini is busy, and puts the answer back in ours.
 */

/** Everything has to finish inside the five minutes the host allows, with time left to save. */
export const RUN_LIMIT = 285_000
const DAILY =
  'The agents have used up the daily limit on their Google Gemini account. Finished steps are saved. The limit resets at midnight Pacific time.'
const BUSY =
  'Google Gemini is too busy to answer right now. Finished steps are saved, so carry on in a few minutes.'

export function gemini(deadline = Date.now() + RUN_LIMIT): Client {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) throw new Problem('The agents are not connected yet. Set GEMINI_API_KEY.')
  const ai = new GoogleGenAI({ apiKey })
  const create = async (body: Request): Promise<Reply> => {
    for (let tries = 1; ; tries++) {
      const left = deadline - Date.now()
      if (left < 1000) throw new Problem(BUSY)
      try {
        // We do the waiting ourselves, because the library's own retries do not know about the deadline.
        return fromGemini(
          await ai.interactions.create(toGemini(body), { timeout_ms: left, retries: { strategy: 'none' } }),
        )
      } catch (e: any) {
        const code = String(e?.error?.error?.code ?? ''),
          said = `${code} ${e?.body ?? ''} ${e?.message ?? ''}`
        if (BLOCKED.includes(code)) return refusal(body.model)
        if (e?.status === 429 && /quota_exceeded|per ?day|daily/i.test(said)) throw new Problem(DAILY)
        const overloaded = tries < 6 && (e?.status >= 500 || /Connection/.test(e?.constructor?.name))
        if (e?.status === 503 && !overloaded) throw new Problem(BUSY)
        if (e?.status !== 429 && !overloaded) throw e
        const asked = Number(e?.headers?.get?.('retry-after') || /retry in ([\d.]+)s/i.exec(said)?.[1] || 0),
          wait = asked ? asked * 1000 + 500 : Math.min(60_000, 5_000 * 2 ** (tries - 1))
        console.warn(`Gemini said ${e?.status ?? 'nothing'} ${code}. Waiting ${Math.round(wait / 1000)} s.`)
        if (Date.now() + wait > deadline - 1000) throw new Problem(BUSY)
        await new Promise((r) => setTimeout(r, wait))
      }
    }
  }
  return { messages: { create } }
}

const BLOCKED = [
  'safety',
  'recitation',
  'language',
  'prohibited_content',
  'spii',
  'blocklist',
  'content_blocked',
]
const refusal = (model: string): Reply => ({
  model,
  stop_reason: 'refusal',
  usage: { input_tokens: 0, output_tokens: 0 },
  content: [],
})

function toGemini(body: Request) {
  const names = new Map<string, string>() // a result has to name the tool it came from
  const input = body.messages.flatMap(({ role, content }) => {
    if (role === 'assistant') {
      for (const b of content) if (b.type === 'tool_use') names.set(b.id, b.name)
      return content.map((b) => (b as { step: unknown }).step) // exactly as Gemini sent it, signatures included
    }
    const results = content.flatMap((b) =>
      b.type === 'tool_result'
        ? {
            type: 'function_result',
            name: names.get(b.tool_use_id),
            call_id: b.tool_use_id,
            is_error: b.is_error,
            result: [{ type: 'text', text: b.content }],
          }
        : [],
    )
    const said = content.flatMap(inWords)
    return said.length ? [...results, { type: 'user_input', content: said }] : results
  })
  return {
    model: body.model,
    store: false, // Google does not keep the conversation, so each request sends all of it again
    system_instruction: body.system,
    input: input as any[],
    tools: body.tools.map((t) => ({
      type: 'function' as const,
      name: t.name,
      description: t.description,
      parameters: t.input_schema,
    })),
    generation_config: { max_output_tokens: body.max_tokens },
  }
}
/** Gemini has no field for a PDF's name, so the name goes around it, the same way as for the other documents. */
const inWords = (b: Block) =>
  b.type === 'text'
    ? [{ type: 'text', text: b.text }]
    : b.type === 'document'
      ? [
          { type: 'text', text: `<document name="${b.title}">` },
          { type: 'document', data: b.data, mime_type: 'application/pdf' },
          { type: 'text', text: '</document>' },
        ]
      : []

function fromGemini(x: any): Reply {
  const codes: string[] = (x.errors ?? []).map((e: any) => String(e.code))
  if (codes.some((c) => BLOCKED.includes(c))) return refusal(x.model)
  if (x.status === 'failed' && !codes.some((c) => c.startsWith('malformed')))
    throw new Error(`Gemini stopped: ${JSON.stringify(x.errors ?? x.status)}`)
  return {
    model: x.model,
    stop_reason: x.status,
    usage: {
      input_tokens: x.usage?.total_input_tokens ?? 0,
      output_tokens: (x.usage?.total_output_tokens ?? 0) + (x.usage?.total_thought_tokens ?? 0), // both are billed
    },
    content: (x.steps ?? []).map((step: any) =>
      step.type === 'function_call'
        ? { type: 'tool_use', id: step.id, name: step.name, input: step.arguments, step }
        : { type: 'other', step },
    ),
  }
}
