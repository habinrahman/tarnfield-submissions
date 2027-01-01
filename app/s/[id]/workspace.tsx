'use client'
import Link from 'next/link'
import { useActionState, useEffect, useRef, useState } from 'react'
import { copyAction, correctAction, decideAction, documentAction, messageAction } from '@/app/actions'
import { checkSize, keepText, NO_REAL_DOCS, Note, RunAgents } from '@/app/forms'
import { Chip, Icon, type IconName } from '@/app/icons'
import { Pending } from '@/app/pending'
import { Ruler } from '@/app/ruler'
import { day, differs, FIELD, LEVEL, LEVELS, MAX_MB, money, STATUS, STEP, time, took } from '@/lib/labels'
import type { Fact, Recommendation, Source, Staff, Submission } from '@/lib/types'

type D = {
  id: number
  name: string
  kind: string
  text: string
  sheets?: { name: string; rows: (string | number | null)[][] }[]
}
type View = { file: string; quote?: string; check?: Source['check']; row?: number }
const NAMES: Record<string, string> = {
  'covering-note.txt': 'Covering note',
  'application.pdf': 'Application',
  'loss-runs.pdf': 'Claims history',
  'schedule-of-values.xlsx': 'Schedule',
}
const nice = (f: string) => NAMES[f] ?? f
const show = (f: Fact) =>
  f.value === null
    ? 'Not given'
    : f.field === 'revenue' || f.field === 'losses_claimed'
      ? money(Number(f.value))
      : f.field === 'effective_date'
        ? day(String(f.value))
        : typeof f.value === 'number'
          ? f.value.toLocaleString('en-US')
          : f.value === 'yes'
            ? 'Yes'
            : f.value === 'no'
              ? 'No'
              : f.value

export function Workspace({
  s,
  user,
  running,
  seconds,
  broker,
  docs,
  decisions,
  messages,
}: {
  s: Submission
  user: Staff
  running: boolean // the agents are working right now
  seconds: number // how long the agents took
  broker: { name: string; contact: string; email: string }
  docs: D[]
  decisions: any[]
  messages: any[]
}) {
  const { data: d } = s,
    r = d.recommendation,
    fresh = s.stage === 'done' && !d.stale,
    closed = s.status === 'quoted' || s.status === 'declined'
  // Opens on the evidence for the first finding, so the document beside the recommendation is the one that matters.
  const [view, setView] = useState<View>(
    () => d.findings[0]?.sources.find((x) => docs.some((y) => y.name === x.file)) ?? { file: docs[0]?.name },
  )
  const open = (v: View) => {
    setView(v)
    if (window.innerWidth < 1000) document.getElementById('viewer')?.scrollIntoView({ behavior: 'smooth' })
  }
  const Src = ({ x }: { x: Source }) =>
    docs.some((y) => y.name === x.file) ? (
      <button type="button" className="src" onClick={() => open(x)}>
        <Icon name="doc" /> {nice(x.file)}
      </button>
    ) : (
      <span className="src off" title={x.quote}>
        {x.file[0].toUpperCase() + x.file.slice(1)}
      </span>
    )
  const Ref = ({ id }: { id: string }) => {
    if (id === 'losses' && d.losses)
      return (
        <button type="button" className="src" onClick={() => open({ file: d.losses!.file })}>
          <Icon name="doc" /> Claims history
        </button>
      )
    if (id === 'schedule' && d.schedule)
      return (
        <button type="button" className="src" onClick={() => open({ file: d.schedule!.file })}>
          <Icon name="doc" /> Schedule
        </button>
      )
    const f = d.facts.find((x) => x.id === id)
    if (f?.source) return <Src x={f.source} />
    const h = d.rules?.hits.find((x) => x.id === id)
    if (h)
      return (
        <a className="src" href={`#${id}`}>
          Rule {id}
        </a>
      )
    const n = d.findings.find((x) => x.id === id)
    return n ? (
      <a className="src" href={`#${id}`}>
        {n.title}
      </a>
    ) : null
  }
  const Points = ({ title, icon, list }: { title: string; icon: IconName; list: Recommendation['for'] }) => (
    <div>
      <h3>
        <Icon name={icon} /> {title}
      </h3>
      <ul>
        {list.map((p, i) => (
          <li key={i}>
            {p.text}{' '}
            <span className="refs">
              {p.refs.map((x) => (
                <Ref key={x} id={x} />
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
  const insured = d.facts.find((f) => f.field === 'insured')?.value ?? s.subject,
    start = d.facts.find((f) => f.field === 'effective_date')?.value
  const level = d.rules && LEVELS.indexOf(d.rules.authority),
    mineLevel = LEVELS.indexOf(user.role as any),
    needed = Math.max(level ?? 0, s.status === 'referred' ? LEVELS.indexOf(s.assigned) : 0)
  // Approving the message is the assistant's job, so they see it first. Everyone else sees the evidence first.
  const message = d.message && (
    <Message
      key={String(fresh)} // a new draft replaces the old text once the agents have run again
      id={s.id}
      m={d.message}
      to={broker}
      sent={messages.at(-1)}
      can={fresh && !closed && user.role !== 'compliance'}
    />
  )
  return (
    <>
      <div className="band">
        <div className="head">
          <div>
            <p className="crumb">
              <Link href="/">
                <Icon name="back" /> Queue <Pending />
              </Link>
              <Link href={`/s/${s.id}/record`}>
                <Icon name="record" /> Open the full record <Pending />
              </Link>
            </p>
            <h1>{insured}</h1>
            <p>
              <span className="status">
                {s.status === 'ready' && !fresh ? 'Out of date' : STATUS[s.status]}
                {s.status === 'referred' ? ` to ${LEVEL[s.assigned]}` : ''}
              </span>{' '}
              {s.id}, from {broker.contact} at {broker.name}. Received {time(s.received)}.
              {start ? ` Cover starts ${day(String(start))}.` : ''}
              {s.copy_of ? ` Fresh copy of ${s.copy_of}.` : ''}
            </p>
          </div>
          {d.schedule && d.rules && <Ruler schedule={d.schedule} authority={d.rules.authority} />}
        </div>
      </div>
      <div className="page split">
        <div className="work">
          {!closed && !fresh && (
            <section className="paused">
              <h2>{r ? 'The recommendation is out of date' : 'Preparing this submission'}</h2>
              {d.stale && <p>{d.stale}. Nobody can decide until the agents have looked again.</p>}
              <RunAgents
                id={s.id}
                stage={s.stage}
                running={running}
                error={s.error}
                label={r ? 'Run the agents again' : s.stage === 'intake' ? 'Start the agents' : 'Carry on'}
              />
            </section>
          )}
          {decisions.map((x) => (
            <section key={x.at} className={`decided ${x.choice}`}>
              <h2>
                <Icon name={x.choice as IconName} />
                {x.choice === 'refer'
                  ? `Referred to ${x.referred_to}`
                  : STATUS[x.choice === 'quote' ? 'quoted' : 'declined']}
              </h2>
              <p>{x.reason}</p>
              <p className="hint">
                {x.actor}, {time(x.at)}.
                {x.differs_from_recommendation
                  ? ` The agent had recommended: ${STEP[x.recommended].toLowerCase()}.`
                  : ''}
              </p>
            </section>
          ))}
          {r && (
            <section className={`rec ${r.step} ${fresh ? '' : 'old'}`}>
              <h2>
                <Icon name={r.step} /> Agent recommendation: {STEP[r.step].toLowerCase()}
              </h2>
              <p className="summary">{r.summary}</p>
              <p className="hint">The agents took {took(seconds)} to prepare this.</p>
            </section>
          )}
          {user.role === 'assistant' && message}
          {s.stage !== 'intake' && d.rules && (
            <section>
              <h2>Findings {d.findings.length > 0 && <span className="count">{d.findings.length}</span>}</h2>
              {d.findings.length ? (
                <ul className="rows">
                  {d.findings.map((f) => (
                    <li key={f.id} id={f.id}>
                      <span className={`sev ${f.severity}`}>
                        {f.severity === 'blocker'
                          ? 'Must settle'
                          : f.severity === 'important'
                            ? 'Important'
                            : 'Note'}
                      </span>
                      <div>
                        <div className="title">
                          <strong>{f.title}</strong>
                          <span className="from">
                            {f.found_by === 'check' && <span className="hint">Found by code.</span>}
                            {f.sources.map((x, i) => (
                              <Src key={i} x={x} />
                            ))}
                            {f.see && <Link href={`/s/${f.see}`}>Open {f.see}</Link>}
                          </span>
                        </div>
                        <p>{f.detail}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  {s.stage === 'investigate'
                    ? 'Not investigated yet.'
                    : 'The investigator found nothing to add.'}
                </p>
              )}
            </section>
          )}
          {r && (
            <section className="why">
              <h2>Reasons</h2>
              <div className="sides">
                <Points title="For" icon="plus" list={r.for} />
                <Points title="Against" icon="minus" list={r.against} />
              </div>
              {r.unknowns.length > 0 && (
                <div className="unknown">
                  <h3>
                    <Icon name="ask" /> Not known
                  </h3>
                  <ul>
                    {r.unknowns.map((u) => (
                      <li key={u}>{u}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
          {user.role !== 'assistant' && message}
          {d.rules && (
            <section>
              <h2>Appetite and authority</h2>
              <Stats
                items={[
                  [LEVEL[d.rules.authority], 'needed to quote'],
                  [money(d.schedule?.total), 'total insured value'],
                  ...(d.rules.loss_ratio === null
                    ? []
                    : [[`${Math.round(d.rules.loss_ratio * 100)}%`, 'losses against premium']]),
                ]}
              />
              <p className="hint">Checked by code, guide version {d.rules.guide_version}.</p>
              {d.rules.hits.length ? (
                <ul className="rows">
                  {d.rules.hits.map((h) => (
                    <li key={h.id} id={h.id}>
                      <Chip step={h.outcome} />
                      <div>
                        <strong>{h.name}</strong> ({h.id})<p>{h.why}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No rule was triggered.</p>
              )}
            </section>
          )}
          {d.facts.length > 0 && (
            <section>
              <h2>Details from the application</h2>
              <p className="hint">Click a value to see it in the document.</p>
              <dl>
                {d.facts.map((f) => (
                  <Detail
                    key={f.id + String(f.value)}
                    f={f}
                    id={s.id}
                    can={!closed && user.role !== 'compliance' && f.field !== 'all_sprinklered'}
                    open={open}
                  />
                ))}
              </dl>
            </section>
          )}
          {d.losses && (
            <section>
              <div className="title">
                <h2>Claims history</h2>
                <button
                  className="src"
                  onClick={() => open({ file: d.losses!.file, check: d.losses!.check })}
                >
                  <Icon name="doc" /> See the document
                </button>
              </div>
              <Stats
                items={[
                  [d.losses.years.length, 'policy years'],
                  [money(d.losses.total_premium), 'premium'],
                  [money(d.losses.total_incurred), 'incurred'],
                  [day(d.losses.valuation_date), 'valued on'],
                ]}
              />
              {d.losses.check === 'scan' && (
                <p className="hint">Read from a scan, so check the figures by eye.</p>
              )}
              {d.losses.claims.length > 0 && (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Line</th>
                        <th>What happened</th>
                        <th className="n">Incurred</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.losses.claims.map((c, i) => (
                        <tr key={i}>
                          <td className="date">{day(c.date)}</td>
                          <td>{c.line}</td>
                          <td>{c.description}</td>
                          <td className="n">{money(c.incurred)}</td>
                          <td>{c.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
          {d.schedule && (
            <section>
              <h2>Locations</h2>
              <Stats
                items={[
                  [d.schedule.locations.length, 'locations'],
                  [money(d.schedule.total), 'in total'],
                  [money(d.schedule.largest), 'largest location'],
                ]}
              />
              <div className="scroll tall">
                <table>
                  <thead>
                    <tr>
                      <th>Location</th>
                      <th>Use</th>
                      <th>Built</th>
                      <th>Sprinklers</th>
                      <th className="n">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...d.schedule.locations]
                      .sort((a, b) => b.total - a.total)
                      .map((l) => (
                        <tr key={l.row}>
                          <td>
                            <button
                              className="plain"
                              onClick={() => open({ file: d.schedule!.file, row: l.row })}
                            >
                              {l.address}
                            </button>
                            <br />
                            {l.city}, {l.state}
                          </td>
                          <td>{l.occupancy}</td>
                          <td>{l.year_built ?? <em>Missing</em>}</td>
                          <td>{l.sprinklered ?? <em>Missing</em>}</td>
                          <td className="n">{money(l.total)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <div className="extras">
            {!closed && user.role !== 'compliance' && <AddDoc id={s.id} />}
            <FreshCopy id={s.id} />
          </div>
        </div>
        <Viewer docs={docs} view={view} setView={setView} />
      </div>
      {fresh && !closed && mineLevel >= 0 && (
        <Decide
          key={s.status}
          id={s.id}
          canQuote={mineLevel >= needed}
          needed={LEVEL[LEVELS[needed]]}
          canRefer={user.role !== 'cuo'}
          canAct={s.status !== 'referred' || mineLevel >= LEVELS.indexOf(s.assigned)}
          referredTo={LEVEL[s.assigned]}
          step={r!.step}
          goesAgainst={(x) => differs(x, r!.step, mineLevel, needed)}
          letterFrom={d.rules!.hits.some((h) => h.id === 'D1') ? broker.name : null}
        />
      )}
    </>
  )
}

/** A few key figures, each with its label under it. */
const Stats = ({ items }: { items: (string | number)[][] }) => (
  <ul className="stats">
    {items.map(([value, label]) => (
      <li key={label}>
        <b>{value}</b> {label}
      </li>
    ))}
  </ul>
)
function Decide({
  id,
  canQuote,
  needed,
  canRefer,
  canAct,
  referredTo,
  step,
  goesAgainst,
  letterFrom,
}: {
  id: string
  canQuote: boolean
  needed: string
  canRefer: boolean
  canAct: boolean
  referredTo: string
  step: string
  goesAgainst: (choice: string) => boolean // the same check the record uses
  letterFrom: string | null // the broker who must hold the letter, when two brokers sent the business
}) {
  const [r, go, busy] = useActionState(decideAction, null),
    [c, setC] = useState('')
  if (!canAct)
    return (
      <div className="dock">
        <p>
          <strong>Your decision</strong> This has been referred to a {referredTo}.
        </p>
      </div>
    )
  return (
    <form onSubmit={keepText(go)} className="dock">
      <input type="hidden" name="id" value={id} />
      <fieldset>
        <legend>Your decision</legend>
        {(['quote', 'decline', 'refer'] as const).map((x) => {
          const off = (x === 'quote' && !canQuote) || (x === 'refer' && !canRefer)
          return (
            <label key={x} className={`choice ${x} ${c === x ? 'on' : ''} ${off ? 'off' : ''}`}>
              <input
                type="radio"
                name="choice"
                value={x}
                disabled={off}
                checked={c === x}
                onChange={() => setC(x)}
                required
              />
              <Icon name={x} /> {STEP[x]}
            </label>
          )
        })}
        {c && (
          <button type="button" className="plain" onClick={() => setC('')}>
            Close
          </button>
        )}
      </fieldset>
      {!canQuote && <p className="hint">Quoting needs a {needed}. You can decline or refer.</p>}
      {step === 'refer' && canQuote && needed !== LEVEL.underwriter && (
        <p className="hint">This came to you because quoting it needs a {needed}.</p>
      )}
      {c && goesAgainst(c) && (
        <p className="hint">
          {step === 'clarify'
            ? 'The agent suggests asking the broker first.'
            : `The agent recommends: ${STEP[step].toLowerCase()}.`}{' '}
          Say in your reason why you see it differently.
        </p>
      )}
      {c === 'quote' && letterFrom && (
        <label className="tick">
          <input type="checkbox" name="letter" required />
          <span>I have the signed broker of record letter naming {letterFrom}</span>
        </label>
      )}
      {/* Hidden, not removed, until a choice is made, so closing it keeps what was typed. */}
      <div className="reason" hidden={!c}>
        <label htmlFor="why">Your reason, for the record</label>
        <textarea id="why" name="reason" rows={2} required minLength={15} />
        <button disabled={busy || !c}>{busy ? 'Recording' : 'Record decision'}</button>
      </div>
      <Note r={r} />
    </form>
  )
}
function Message({
  id,
  m,
  to,
  sent,
  can,
}: {
  id: string
  m: { subject: string; body: string }
  to: { contact: string; email: string }
  sent?: { at: string; actor: string; subject: string; body: string }
  can: boolean
}) {
  const [r, go, busy] = useActionState(messageAction, null),
    same = sent?.subject === m.subject && sent?.body === m.body
  return (
    <form onSubmit={keepText(go)} className="panel">
      <input type="hidden" name="id" value={id} />
      <h2>
        <Icon name="mail" /> Message to the broker
      </h2>
      <p>
        {sent && same
          ? `Approved by ${sent.actor}, ${time(sent.at)}.`
          : `Drafted by the agent for ${to.contact} (${to.email}). Nothing goes out until a person approves it.`}
        {sent && !same && ` An earlier message was approved by ${sent.actor}, ${time(sent.at)}.`}
      </p>
      <label htmlFor="subj">Subject</label>
      <input id="subj" name="subject" defaultValue={m.subject} readOnly={!can} />
      <label htmlFor="body">Message</label>
      <textarea id="body" name="body" rows={12} defaultValue={m.body} readOnly={!can} />
      {can && (
        <button disabled={busy}>
          {busy ? 'Approving' : sent && same ? 'Approve again' : 'Approve message'}
        </button>
      )}
      <p className="hint">This demo records the approval but does not send email.</p>
      <Note r={r} />
    </form>
  )
}
function Detail({ f, id, can, open }: { f: Fact; id: string; can: boolean; open: (v: View) => void }) {
  const [edit, setEdit] = useState(false),
    [r, go, busy] = useActionState(correctAction, null)
  return (
    <div>
      <dt>{FIELD[f.field]}</dt>
      <dd>
        {f.value === null ? (
          <em>Not given</em>
        ) : f.source && !f.corrected ? (
          <button
            className="plain fact"
            title={`See it in: ${nice(f.source.file).toLowerCase()}`}
            onClick={() => open(f.source!)}
          >
            {show(f)}
          </button>
        ) : (
          <span>{show(f)}</span>
        )}
        {can && (
          <button className="plain small" onClick={() => setEdit(!edit)}>
            {edit ? 'Cancel' : 'Correct'}
          </button>
        )}
        {f.corrected && (
          <p className="hint">
            Corrected by {f.corrected.by}: {f.corrected.reason}
            <br />
            Was {String(f.corrected.from ?? 'not given')}{' '}
            {f.source && (
              <button className="src" onClick={() => open(f.source!)}>
                <Icon name="doc" /> {nice(f.source.file)}
              </button>
            )}
          </p>
        )}
        {edit && (
          <form onSubmit={keepText(go)} className="fix">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="fact" value={f.id} />
            <label>
              New value
              <input
                name="value"
                type={f.field === 'effective_date' ? 'date' : 'text'}
                defaultValue={String(f.value ?? '')}
                required
              />
            </label>
            <label>
              Why
              <input name="reason" required minLength={5} />
            </label>
            <button disabled={busy}>Save correction</button>
            <Note r={r} />
          </form>
        )}
      </dd>
    </div>
  )
}
function FreshCopy({ id }: { id: string }) {
  const [r, go, busy] = useActionState(copyAction, null)
  return (
    <form action={go} className="panel">
      <input type="hidden" name="id" value={id} />
      <h2>Try this submission from the start</h2>
      <p>
        Adds an untouched copy and starts the agents on it. Decisions made here do not affect it. If two
        brokers sent this business, both files are copied.
      </p>
      <button className="quiet" disabled={busy}>
        {busy ? 'Adding' : 'Add a fresh copy'}
      </button>
      <Note r={r} />
    </form>
  )
}
function AddDoc({ id }: { id: string }) {
  const [r, go, busy] = useActionState(checkSize(documentAction), null)
  return (
    <form action={go} className="panel">
      <input type="hidden" name="id" value={id} />
      <h2>Add a document from the broker</h2>
      <p>
        PDF, .xlsx or text, up to {MAX_MB} MB. A file with the same name replaces the old one. The old one
        stays on the record.
      </p>
      <label htmlFor="doc" className="sr">
        Document
      </label>
      <input id="doc" type="file" name="file" accept=".pdf,.xlsx,.txt" />
      <button className="quiet" disabled={busy}>
        {busy ? 'Adding' : 'Add document'}
      </button>
      <p className="hint">{NO_REAL_DOCS}</p>
      <Note r={r} />
    </form>
  )
}
function Viewer({ docs, view, setView }: { docs: D[]; view: View; setView: (v: View) => void }) {
  const d = docs.find((x) => x.name === view.file) ?? docs[0],
    box = useRef<HTMLDivElement>(null)
  // Brings the marked text into view by scrolling only the document, never the page.
  useEffect(() => {
    const el = box.current,
      hit = el?.querySelector('mark, .hit') ?? el?.querySelector('.on')
    if (!el) return
    const a = el.getBoundingClientRect(),
      b = hit?.getBoundingClientRect()
    if (!hit || !b) el.scrollTo(0, 0)
    else el.scrollBy(hit.matches('.hit') ? b.right - a.right + 16 : 0, b.top - a.top - a.height / 2)
  }, [view, d?.id]) // not the document itself, which is sent again every few seconds while the agents work
  if (!d) return null
  const squash = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''),
    q = view.quote ?? '',
    i = q ? d.text.indexOf(q) : -1
  return (
    <aside id="viewer" aria-label="Documents">
      <div className="tabs" role="tablist">
        {docs.map((x) => (
          <button key={x.id} role="tab" aria-selected={x === d} onClick={() => setView({ file: x.name })}>
            {nice(x.name)}
          </button>
        ))}
      </div>
      {(q || view.check === 'scan') && (
        <p className="found">
          {q && <q>{q}</q>}
          <span>
            {view.check === 'scan'
              ? 'Read from a scan. Check it by eye.'
              : 'Code found this text in the document.'}
          </span>
        </p>
      )}
      {/* The browser's own PDF tools cover half of this panel. The link below opens the file with them. */}
      {d.kind === 'pdf' ? (
        <iframe key={d.id} src={`/api/file/${d.id}#toolbar=0&navpanes=0&view=FitH`} title={nice(d.name)} />
      ) : d.kind === 'text' ? (
        <div className="desk" ref={box} tabIndex={0} aria-label={nice(d.name)}>
          <pre>
            {i < 0 ? (
              d.text
            ) : (
              <>
                {d.text.slice(0, i)}
                <mark>{q}</mark>
                {d.text.slice(i + q.length)}
              </>
            )}
          </pre>
        </div>
      ) : (
        <div className="desk sheet" ref={box} tabIndex={0} aria-label={nice(d.name)}>
          {d.sheets?.map((sh) => (
            <table key={sh.name}>
              <tbody>
                {sh.rows.map((r, n) => {
                  const on = view.row === n + 1 || (q.length > 3 && squash(r.join('')).includes(squash(q)))
                  return (
                    <tr key={n} className={on ? 'on' : ''}>
                      <th>{n + 1}</th>
                      {(r.slice(1).every((v) => v === null) ? r.slice(0, 1) : r).map((v, c, x) => (
                        <td
                          key={c}
                          colSpan={x.length === 1 ? r.length : undefined}
                          className={on && !view.row && squash(String(v ?? '')) === squash(q) ? 'hit' : ''}
                        >
                          {typeof v === 'number' && v > 2100 ? v.toLocaleString('en-US') : v}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ))}
        </div>
      )}
      <a className="hint" href={`/api/file/${d.id}`} target="_blank" rel="noreferrer">
        Open {nice(d.name).toLowerCase()} in a new tab
      </a>
    </aside>
  )
}
