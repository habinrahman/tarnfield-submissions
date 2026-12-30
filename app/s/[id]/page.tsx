import { notFound } from 'next/navigation'
import { agentSeconds, getDocs, getSubmission } from '@/lib/pipeline'
import { history } from '@/lib/db'
import { isHeld } from '@/lib/lock'
import { broker } from '@/lib/policy-system'
import { me } from '@/lib/session'
import { Workspace } from './workspace'
/** How long the agents may keep working on the server after a button on this page starts them. */
export const maxDuration = 300
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSubmission((await params).id)
  if (!s) notFound()
  const [docs, h, user] = [await getDocs(s.id), await history(s.id), await me()]
  return (
    <Workspace
      key={s.id}
      s={s}
      user={user}
      running={isHeld(s)}
      seconds={(await agentSeconds())[s.id] ?? 0}
      broker={broker(s.broker_id)!}
      docs={docs.map((d) => ({
        id: d.id,
        name: d.name,
        kind: d.read.kind,
        text: d.read.kind === 'text' ? d.read.text : '',
        sheets: d.read.sheets,
      }))}
      decisions={h.events
        .filter((e) => e.kind === 'decision')
        .map((e) => ({ at: e.at, actor: e.actor, ...e.payload }))}
      messages={h.events
        .filter((e) => e.kind === 'broker_message_approved')
        .map((e) => ({ at: e.at, actor: e.actor, subject: e.payload.subject, body: e.payload.body }))}
    />
  )
}
