import { history, q } from '@/lib/db'
import { getSubmission } from '@/lib/pipeline'
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params,
    s = await getSubmission(id)
  if (!s) return new Response('Not found', { status: 404 })
  const files = await q('select name, sha256, superseded from files where submission_id=$1 order by id', [id])
  return new Response(
    JSON.stringify(
      {
        submission: id,
        received: s.received,
        status: s.status,
        exported_at: new Date().toISOString(),
        files,
        ...(await history(id)),
      },
      null,
      2,
    ),
    {
      headers: {
        'content-type': 'application/json',
        'content-disposition': `attachment; filename="${s.id}-record.json"`,
      },
    },
  )
}
