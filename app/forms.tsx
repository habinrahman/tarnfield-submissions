'use client'
import { useRouter } from 'next/navigation'
import { startTransition, useActionState, useState, type FormEvent } from 'react'
import { MAX_MB, tooBig } from '@/lib/labels'
import { actAs, receiveAction, type Result } from './actions'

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
  return (
    <form action={actAs} className="actas">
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
    </form>
  )
}
export function Receive() {
  const [r, go, busy] = useActionState(checkSize(receiveAction), null)
  return (
    <form action={go} className="receive">
      <label htmlFor="eml">Add a broker email (.eml, up to {MAX_MB} MB)</label>
      <input id="eml" type="file" name="file" accept=".eml,message/rfc822" />
      <button className="quiet" disabled={busy}>
        {busy ? 'Adding' : 'Add to queue'}
      </button>
      <Note r={r} />
    </form>
  )
}
const DOING: Record<string, string> = {
  intake: 'Reading the documents',
  investigate: 'Checking records and comparing documents',
  recommend: 'Weighing the recommendation',
}
export function RunAgents({
  id,
  stage,
  error,
  label,
}: {
  id: string
  stage: string
  error: string | null
  label: string
}) {
  const [at, setAt] = useState<string | null>(null),
    [bad, setBad] = useState(error),
    router = useRouter()
  async function run() {
    setBad(null)
    let s = stage
    while (s !== 'done') {
      setAt(s)
      const res = await fetch(`/api/run/${id}`, { method: 'POST' }).catch(() => null),
        body = await res?.json().catch(() => null)
      if (!res?.ok || !body) {
        setBad(
          body?.error ?? 'The connection dropped. Finished steps are saved, so you can carry on from here.',
        )
        break
      }
      s = body.stage
      router.refresh()
    }
    setAt(null)
  }
  return (
    <div className="run" aria-live="polite">
      {at ? (
        <>
          <ol>
            {Object.keys(DOING).map((k) => (
              <li
                key={k}
                className={
                  k === at
                    ? 'now'
                    : Object.keys(DOING).indexOf(k) < Object.keys(DOING).indexOf(at)
                      ? 'past'
                      : ''
                }
              >
                {DOING[k]}
              </li>
            ))}
          </ol>
          <p>This usually takes a minute or two. You can leave this page and come back.</p>
        </>
      ) : (
        <button onClick={run}>{label}</button>
      )}
      {bad && <p className="note bad">{bad}</p>}
    </div>
  )
}
