'use client'
import { useRouter } from 'next/navigation'
import { startTransition, useActionState, useEffect, useState, type FormEvent } from 'react'
import { MAX_MB, tooBig } from '@/lib/labels'
import { actAs, receiveAction, type Result } from './actions'
import { Icon } from './icons'
import { LoadingLine } from './pending'

export const Note = ({ r }: { r: Result }) =>
  r ? (
    <p role="status" className={r.error ? 'note bad' : 'note good'}>
      {r.error ?? r.ok}
    </p>
  ) : null
/** Submits a form without React's automatic reset, so an error never wipes what someone typed. */
export const keepText = (send: (f: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault()
  const typed = new FormData(e.currentTarget)
  startTransition(() => send(typed))
}
/** Checks the size in the browser first, because the host drops a request that is too large without a reason. */
export const checkSize =
  (send: (r: Result, f: FormData) => Promise<Result>) =>
  async (r: Result, f: FormData): Promise<Result> => {
    const big = tooBig((f.get('file') as File).size)
    return big ? { error: big } : send(r, f)
  }
export function ActAs({ current, people }: { current: string; people: { id: string; label: string }[] }) {
  const [, go, busy] = useActionState(async (_: null, f: FormData) => (await actAs(f), null), null)
  return (
    <form action={go} className="actas">
      <label htmlFor="who">Acting as</label>
      <select
        id="who"
        name="id"
        key={current}
        defaultValue={current}
        onChange={(e) => e.currentTarget.form!.requestSubmit()}
      >
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      {busy && <LoadingLine />}
    </form>
  )
}
export const NO_REAL_DOCS = 'This is a demo. Do not add real customer documents.'
export function Receive() {
  const [r, go, busy] = useActionState(checkSize(receiveAction), null)
  return (
    <details className="receive">
      <summary>
        <Icon name="mail" /> Add a broker email
      </summary>
      <form action={go}>
        <label htmlFor="eml">Broker email (.eml, up to {MAX_MB} MB)</label>
        <input id="eml" type="file" name="file" accept=".eml,message/rfc822" />
        <button disabled={busy}>{busy ? 'Adding' : 'Add to queue'}</button>
        <p className="hint">{NO_REAL_DOCS}</p>
        <Note r={r} />
      </form>
    </details>
  )
}
const DOING: Record<string, string> = {
  intake: 'Reading the documents',
  investigate: 'Checking records and comparing documents',
  recommend: 'Weighing the recommendation',
}
/** Loads the page again every few seconds while the agents are working. */
export function KeepFresh() {
  const router = useRouter()
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 2500)
    return () => clearInterval(timer)
  }, [router])
  return null
}
/** The agents run on the server, so this only starts them and shows how far they are. */
export function RunAgents({
  id,
  stage,
  running,
  error,
  label,
}: {
  id: string
  stage: string
  running: boolean
  error: string | null
  label: string
}) {
  const [refused, setRefused] = useState<string | null>(null),
    [starting, setStarting] = useState(false),
    router = useRouter()
  async function start() {
    setStarting(true)
    setRefused(null)
    const res = await fetch(`/api/run/${id}`, { method: 'POST' }).catch(() => null)
    if (!res?.ok) {
      const body = await res?.json().catch(() => null)
      setRefused(body?.error ?? 'The connection dropped. Check your connection and try again.')
    }
    startTransition(() => {
      router.refresh()
      setStarting(false)
    })
  }
  const steps = Object.keys(DOING),
    bad = refused ?? error
  return (
    <div className="run" aria-live="polite">
      {running ? (
        <>
          <KeepFresh />
          <ol>
            {steps.map((k) => {
              const past = steps.indexOf(k) < steps.indexOf(stage)
              return (
                <li key={k} className={k === stage ? 'now' : past ? 'past' : ''}>
                  {past ? <Icon name="quote" /> : <i />}
                  {DOING[k]}
                </li>
              )
            })}
          </ol>
          <p className="hint">
            This usually takes a few minutes. You can leave this page. The agents carry on without you.
          </p>
        </>
      ) : (
        <button onClick={start} disabled={starting}>
          {starting ? 'Starting' : label}
        </button>
      )}
      {!running && !starting && bad && <p className="note bad">{bad}</p>}
    </div>
  )
}
