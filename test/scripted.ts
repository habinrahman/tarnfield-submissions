import type { Client } from '../lib/agents/loop'
/** Test double. Plays back tool calls so the plumbing can be tested without an API key. Never used by the app. */
export const scripted = (turns: [string, unknown][][]): Client & { sent: any[] } => {
  const sent: any[] = []
  return {
    sent,
    messages: {
      create: async (body) => {
        sent.push(structuredClone(body))
        const calls = turns.shift()
        if (!calls) throw new Error('Script ran out')
        return {
          model: 'scripted-test',
          stop_reason: 'tool_use',
          usage: { input_tokens: 0, output_tokens: 0 },
          content: calls.map(([name, input], i) => ({
            type: 'tool_use',
            id: `t${sent.length}_${i}`,
            name,
            input,
          })),
        } as any
      },
    },
  }
}
