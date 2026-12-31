'use client'
import Link from 'next/link'
import { useActionState, useState } from 'react'
import { copyAction, correctAction, decideAction, documentAction, messageAction } from '@/app/actions'
import { checkSize, keepText, NO_REAL_DOCS, Note, RunAgents } from '@/app/forms'
import { day, differs, FIELD, LEVEL, LEVELS, MAX_MB, money, STATUS, STEP, time, took } from '@/lib/labels'
import type { Fact, Source, Staff, Submission } from '@/lib/types'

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
  const [view, setView] = useState<View>({ file: docs[0]?.name })
  const open = (v: View) => {
    setView(v)
    if (window.innerWidth < 1000) document.getElementById('viewer')?.scrollIntoView({ behavior: 'smooth' })
  }
  const Src = ({ x }: { x: Source }) =>
    docs.some((y) => y.name === x.file) ? (
      <button type="button" className="src" onClick={() => open(x)}>
        {nice(x.file)}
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
          Claims history
        </button>
      )
    if (id === 'schedule' && d.schedule)
      return (
        <button type="button" className="src" onClick={() => open({ file: d.schedule!.file })}>
          Schedule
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
  const insured = d.facts.find((f) => f.field === 'insured')?.value ?? s.subject,
    start = d.facts.find((f) => f.field === 'effective_date')?.value
  const level = d.rules && LEVELS.indexOf(d.rules.authority),
    mineLevel = LEVELS.indexOf(user.role as any),
    needed = Math.max(level ?? 0, s.status === 'referred' ? LEVELS.indexOf(s.assigned) : 0)
  return (
    <>
      <div className="head">
        <div>
          <h1>{insured}</h1>
          <p>
            {s.id}, from {broker.contact} at {broker.name}. Received {time(s.received)}.
            {start ? ` Cover starts ${day(String(start))}.` : ''}
            {s.copy_of ? ` Fresh copy of ${s.copy_of}.` : ''}
          </p>
        </div>
        <div className="right">
          <span className="status">
            {s.status === 'ready' && !fresh ? 'Out of date' : STATUS[s.status]}
            {s.status === 'referred' ? ` to ${LEVEL[s.assigned]}` : ''}
          </span>
          <Link href={`/s/${s.id}/record`}>Open the full record</Link>
        </div>
      </div>
      <div className="split">
        <div className="work">
          {!closed && !fresh && (
            <section className="panel">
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
              <h2>Agent recommendation: {STEP[r.step].toLowerCase()}</h2>
              <p className="summary">{r.summary}</p>
              <p className="hint">The agents took {took(seconds)} to prepare this.</p>
              <div className="sides">
                <div>
                  <h3>For</h3>
                  <ul>
                    {r.for.map((p, i) => (
                      <li key={i}>
                        {p.text}{' '}
                        {p.refs.map((x) => (
                          <Ref key={x} id={x} />
                        ))}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3>Against</h3>
                  <ul>
                    {r.against.map((p, i) => (
                      <li key={i}>
                        {p.text}{' '}
                        {p.refs.map((x) => (
                          <Ref key={x} id={x} />
                        ))}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              {r.unknowns.length > 0 && (
                <>
                  <h3>Not known</h3>
                  <ul>
                    {r.unknowns.map((u) => (
                      <li key={u}>{u}</li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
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
          {d.message && (
            <Message
              key={String(fresh)} // a new draft replaces the old text once the agents have run again
              id={s.id}
              m={d.message}
              to={broker}
              sent={messages.at(-1)}
              can={fresh && !closed && user.role !== 'compliance'}
            />
          )}
          {d.rules && (
            <section>
              <h2>Appetite and authority</h2>
              <p>
                Quoting needs: <strong>{LEVEL[d.rules.authority]}</strong>. Total insured value is{' '}
                {money(d.schedule?.total)}
                {d.rules.loss_ratio !== null
                  ? `, and losses are ${Math.round(d.rules.loss_ratio * 100)}% of premium`
                  : ''}
                . Checked by code, guide version {d.rules.guide_version}.
              </p>
              {d.rules.hits.length ? (
                <ul className="rows">
                  {d.rules.hits.map((h) => (
                    <li key={h.id} id={h.id}>
                      <span className={`step ${h.outcome}`}>{STEP[h.outcome]}</span>
                      <span>
                        <strong>{h.name}</strong> ({h.id})<br />
                        {h.why}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No rule was triggered.</p>
              )}
            </section>
          )}
          {s.stage !== 'intake' && d.rules && (
            <section>
              <h2>Findings</h2>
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
                      <span>
                        <strong>{f.title}</strong>
                        <br />
                        {f.detail}{' '}
                        {f.sources.map((x, i) => (
                          <Src key={i} x={x} />
                        ))}
                        {f.see && <Link href={`/s/${f.see}`}>Open {f.see}</Link>}
                        {f.found_by === 'check' && <span className="hint"> Found by code.</span>}
                      </span>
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
          {d.facts.length > 0 && (
            <section>
              <h2>Details from the application</h2>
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
              <h2>Claims history</h2>
              <p>
                {d.losses.years.length} policy years, {money(d.losses.total_premium)} premium,{' '}
                {money(d.losses.total_incurred)} incurred. Valued {day(d.losses.valuation_date)}.{' '}
                <button
                  className="src"
                  onClick={() => open({ file: d.losses!.file, check: d.losses!.check })}
                >
                  Claims history
                </button>
                {d.losses.check === 'scan' && ' Read from a scan, so check the figures by eye.'}
              </p>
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
                          <td>{day(c.date)}</td>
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
              <p>
                {d.schedule.locations.length} locations, {money(d.schedule.total)} in total.
              </p>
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
          {!closed && user.role !== 'compliance' && <AddDoc id={s.id} />}
          <FreshCopy id={s.id} />
        </div>
        <Viewer docs={docs} view={view} setView={setView} />
      </div>
    </>
  )
}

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
      <section className="panel">
        <h2>Your decision</h2>
        <p>This has been referred to a {referredTo}.</p>
      </section>
    )
  return (
    <form onSubmit={keepText(go)} className="panel">
      <input type="hidden" name="id" value={id} />
      <h2>Your decision</h2>
      <fieldset>
        <legend className="sr">Decision</legend>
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
              {STEP[x]}
            </label>
          )
        })}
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
      <label htmlFor="why">Your reason, for the record</label>
      <textarea id="why" name="reason" rows={3} required minLength={15} />
      <button disabled={busy || !c}>{busy ? 'Recording' : 'Record decision'}</button>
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
      <h2>Message to the broker</h2>
      <p>
        {sent && same
          ? `Approved by ${sent.actor}, ${time(sent.at)}.`
          : `Drafted by the agent for ${to.contact} (${to.email}). Nothing goes out until a person approves it.`}
        {sent && !same && ` An earlier message was approved by ${sent.actor}, ${time(sent.at)}.`}
      </p>
      <label htmlFor="subj">Subject</label>
      <input id="subj" name="subject" defaultValue={m.subject} readOnly={!can} />
      <label htmlFor="body">Message</label>
      <textarea id="body" name="body" rows={11} defaultValue={m.body} readOnly={!can} />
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
        {f.value === null ? <em>Not given</em> : show(f)}{' '}
        {f.source && (
          <button className="src" onClick={() => open(f.source!)}>
            {nice(f.source.file)}
          </button>
        )}
        {can && (
          <button className="plain small" onClick={() => setEdit(!edit)}>
            {edit ? 'Cancel' : 'Correct'}
          </button>
        )}
        {f.corrected && (
          <p className="hint">
            Was {String(f.corrected.from ?? 'not given')}. Corrected by {f.corrected.by}: {f.corrected.reason}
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
  const d = docs.find((x) => x.name === view.file) ?? docs[0]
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
        <p className="quote">
          {q && <q>{q}</q>}
          <span>
            {view.check === 'scan'
              ? 'Read from a scan. Check it by eye.'
              : 'Code found this text in the document.'}
          </span>
        </p>
      )}
      {d.kind === 'pdf' ? (
        <iframe key={d.id} src={`/api/file/${d.id}#view=FitH`} title={nice(d.name)} />
      ) : d.kind === 'text' ? (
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
      ) : (
        <div className="scroll sheet">
          {d.sheets?.map((sh) => (
            <table key={sh.name}>
              <tbody>
                {sh.rows.map((r, n) => {
                  const on = view.row === n + 1 || (q.length > 3 && squash(r.join('')).includes(squash(q)))
                  return (
                    <tr
                      key={n}
                      className={on ? 'on' : ''}
                      ref={
                        on && view.row
                          ? (el) => {
                              el?.scrollIntoView({ block: 'center' })
                            }
                          : undefined
                      }
                    >
                      <th>{n + 1}</th>
                      {(r.slice(1).every((v) => v === null) ? r.slice(0, 1) : r).map((v, c, x) => (
                        <td key={c} colSpan={x.length === 1 ? r.length : undefined}>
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
