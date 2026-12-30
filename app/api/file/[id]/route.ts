import { q } from '@/lib/db'
const TYPE: Record<string, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  txt: 'text/plain; charset=utf-8',
}
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^\d{1,9}$/.test(id)) return new Response('Not found', { status: 404 })
  const [f] = await q('select name, bytes from files where id=$1', [Number(id)])
  if (!f) return new Response('Not found', { status: 404 })
  return new Response(new Uint8Array(f.bytes), {
    headers: {
      'content-type': TYPE[f.name.split('.').pop().toLowerCase()] ?? 'application/octet-stream',
      'content-disposition': `inline; filename="${f.name}"`,
      'x-content-type-options': 'nosniff',
    },
  })
}
