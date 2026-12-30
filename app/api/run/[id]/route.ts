import { after } from 'next/server'
import { Problem, startRun } from '@/lib/pipeline'
export const maxDuration = 300
/** Starts the agents and answers straight away. They carry on here after the browser has its answer. */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    after(await startRun((await params).id))
    return Response.json({ started: true })
  } catch (e) {
    if (!(e instanceof Problem)) console.error(e)
    return Response.json(
      { error: e instanceof Problem ? e.message : 'The agents could not run.' },
      { status: 409 },
    )
  }
}
