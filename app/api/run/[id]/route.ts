import { Problem, runNext } from '@/lib/pipeline'
export const maxDuration = 300
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    return Response.json(await runNext((await params).id))
  } catch (e) {
    return Response.json(
      { error: e instanceof Problem ? e.message : 'The agents could not run.' },
      { status: 409 },
    )
  }
}
