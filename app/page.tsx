import Link from 'next/link'
import { day, LEVEL, short, STATUS, STEP, took } from '@/lib/labels'
import { isHeld } from '@/lib/lock'
import { agentSeconds, listSubmissions } from '@/lib/pipeline'
import { broker } from '@/lib/policy-system'
import { me } from '@/lib/session'
import type { Submission } from '@/lib/types'
import { KeepFresh, Receive } from './forms'

/** How long the agents may keep working on the server after an email is added here. */
export const maxDuration = 300

const val = (s: Submission, f: string) => s.data.facts.find((x) => x.field === f)?.value
const start = (s: Submission) => String(val(s, 'effective_date') ?? '9999')
const open = (s: Submission) => s.status !== 'quoted' && s.status !== 'declined'

export default async function Queue() {
  const seconds = await agentSeconds()
  const user = await me(),
    all = (await listSubmissions()).sort(
      (a, b) => start(a).localeCompare(start(b)) || a.received.localeCompare(b.received),
    )
  const prepared = all.filter((s) => open(s) && s.stage === 'done' && !s.data.stale),
    rec = (s: Submission) => s.data.recommendation!.step
  const mine = (s: Submission) =>
    s.status === 'referred'
      ? s.assigned === user.role
      : s.assigned === user.role || (user.role === 'underwriter' && rec(s) === 'decline')
  const uw = ['underwriter', 'senior_underwriter', 'cuo'].includes(user.role),
    used = new Set<string>()
  const take = (f: (s: Submission) => boolean, from = prepared) =>
    from.filter((s) => !used.has(s.id) && f(s)).map((s) => (used.add(s.id), s))
  const groups: [string, string, Submission[]][] = []
  if (user.role === 'assistant')
    groups.push([
      'Broker messages to check',
      'The agent has drafted a message. Check it, edit it and approve it.',
      take((s) => rec(s) === 'clarify' && s.status === 'ready'),
    ])
  if (uw)
    groups.push([
      'Ready for your decision',
      `Within your authority as ${LEVEL[user.role]}, or safe for you to decline.`,
      take((s) => mine(s) && s.status !== 'waiting_broker' && rec(s) !== 'clarify'),
    ])
  groups.push([
    'Being prepared',
    'New, or changed since the agents last ran.',
    all.filter((s) => open(s) && !prepared.includes(s)),
  ])
  groups.push([
    'Waiting for the broker',
    'A message has been approved, and nothing has come back yet.',
    take((s) => s.status === 'waiting_broker'),
  ])
  groups.push([
    uw ? 'With someone else' : 'With underwriters',
    uw
      ? 'An assistant is checking a broker message, or it needs different authority.'
      : 'Prepared and waiting for a decision.',
    take(() => true),
  ])
  groups.push(['Decided', '', all.filter((s) => !open(s))])
  return (
    <>
      <div className="head">
        <div>
          <h1>Queue</h1>
          <p>Earliest start date first.</p>
        </div>
        <Receive />
      </div>
      {all.some(isHeld) && <KeepFresh />}
      {groups
        .filter((g) => g[2].length || g[0].startsWith('Ready') || g[0].startsWith('Broker'))
        .map(([title, hint, list]) => (
          <section key={title}>
            <h2>
              {title} <span className="count">{list.length}</span>
            </h2>
            {hint && <p className="hint">{hint}</p>}
            {list.length ? (
              <ul className="queue">
                {list.map((s) => {
                  const r = s.data.recommendation
                  return (
                    <li key={s.id}>
                      <Link href={`/s/${s.id}`}>
                        <span className={`step ${open(s) ? (r && !s.data.stale ? r.step : '') : s.status}`}>
                          {open(s)
                            ? r && !s.data.stale
                              ? STEP[r.step]
                              : isHeld(s)
                                ? 'Working'
                                : 'Not ready'
                            : STATUS[s.status]}
                        </span>
                        <span className="what">
                          <strong>{String(val(s, 'insured') ?? s.subject)}</strong>
                          <span>
                            {isHeld(s) && s.stage !== 'done'
                              ? 'The agents are working on this now.'
                              : s.data.stale
                                ? `${s.data.stale}. Run the agents again.`
                                : (r?.summary ?? 'The agents have not finished this yet.')}
                          </span>
                        </span>
                        <span className="meta">
                          <span>
                            {s.data.schedule ? `${short(s.data.schedule.total)} insured value` : ''}
                          </span>
                          <span>{broker(s.broker_id)?.name}</span>
                        </span>
                        <span className="meta">
                          <span>{val(s, 'effective_date') ? `Starts ${day(start(s))}` : ''}</span>
                          <span>
                            {s.copy_of ? `Copy of ${s.copy_of}, received` : 'Received'} {day(s.received)}
                          </span>
                          {r && !s.data.stale && <span>Agents took {took(seconds[s.id] ?? 0)}</span>}
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="empty">Nothing here right now.</p>
            )}
          </section>
        ))}
    </>
  )
}
