import Link from 'next/link'
import { day, LEVEL, short, STATUS, took } from '@/lib/labels'
import { isHeld } from '@/lib/lock'
import { agentSeconds, listSubmissions } from '@/lib/pipeline'
import { broker } from '@/lib/policy-system'
import { me } from '@/lib/session'
import type { Submission } from '@/lib/types'
import { KeepFresh, Receive } from './forms'
import { Chip } from './icons'
import { Pending } from './pending'
import { Mini, Ruler } from './ruler'

/** How long the agents may keep working on the server after an email is added here. */
export const maxDuration = 300

const val = (s: Submission, f: string) => s.data.facts.find((x) => x.field === f)?.value
const start = (s: Submission) => String(val(s, 'effective_date') ?? '9999')
/** The group that needs the person who is looking. It is shown first and larger. */
const yours = (title: string) => title.startsWith('Ready') || title.startsWith('Broker')
const open = (s: Submission) => s.status !== 'quoted' && s.status !== 'declined'

export default async function Queue() {
  const seconds = await agentSeconds()
  const user = await me(),
    all = (await listSubmissions()).sort(
      (a, b) =>
        Number(!!a.copy_of) - Number(!!b.copy_of) ||
        start(a).localeCompare(start(b)) ||
        a.received.localeCompare(b.received),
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
      `Within your authority as ${LEVEL[user.role]}${user.role === 'underwriter' ? ', or safe for you to decline' : ''}.`,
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
    uw ? 'With someone else' : user.role === 'assistant' ? 'With underwriters' : 'Not decided yet',
    uw
      ? 'An assistant is checking a broker message, or it needs different authority.'
      : user.role === 'assistant'
        ? 'Prepared and waiting for a decision.'
        : 'Prepared, and waiting for a decision or for a broker message to be checked.',
    take(() => true),
  ])
  groups.push(['Decided', '', all.filter((s) => !open(s))])
  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>Queue</h1>
          <p>Earliest start date first{all.some((s) => s.copy_of) ? ', with copies last' : ''}.</p>
          <p>This is a demo. Change who you are at the top to see each person&apos;s queue.</p>
        </div>
        <Receive />
      </div>
      {all.some(isHeld) && <KeepFresh />}
      {groups
        .filter((g) => g[2].length || yours(g[0]))
        .map(([title, hint, list]) => (
          <section key={title} className={yours(title) ? 'mine' : ''}>
            <h2>
              {title} <span className="count">{list.length}</span>
            </h2>
            {hint && <p className="hint">{hint}</p>}
            {list.length ? (
              <ul className="queue">
                {list.map((s, i) => {
                  const r = s.data.recommendation,
                    { schedule, rules } = s.data,
                    first = yours(title) && i === 0 && schedule && rules
                  return (
                    <li key={s.id}>
                      <Link href={`/s/${s.id}`} className={first ? 'first' : ''}>
                        <Pending />
                        {!open(s) ? (
                          <Chip step={s.status === 'quoted' ? 'quote' : 'decline'} label={STATUS[s.status]} />
                        ) : r && !s.data.stale ? (
                          <Chip step={r.step} />
                        ) : (
                          <Chip label={isHeld(s) ? 'Working' : 'Not ready'} />
                        )}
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
                        {first ? (
                          <Ruler schedule={schedule} authority={rules.authority} />
                        ) : (
                          <span className="meta">
                            {schedule && (
                              <>
                                <b>{short(schedule.total)} insured</b> <Mini total={schedule.total} />
                              </>
                            )}
                          </span>
                        )}
                        <span className="meta">
                          {val(s, 'effective_date') && <b>Starts {day(start(s))}</b>}
                          <span>{broker(s.broker_id)?.name}</span>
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
    </div>
  )
}
