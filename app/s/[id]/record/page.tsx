import Link from 'next/link'
import { notFound } from 'next/navigation'
import { history, q } from '@/lib/db'
import { Chip, Icon, type IconName } from '@/app/icons'
import { Pending } from '@/app/pending'
import { EVENT, FIELD, LEVEL, money, STEP, time } from '@/lib/labels'
import { getSubmission } from '@/lib/pipeline'
import { broker } from '@/lib/policy-system'
import { Print } from './print'
export default async function Record({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSubmission((await params).id)
  if (!s) notFound()
  const { events, intact } = await history(s.id),
    files = await q('select id, name, sha256, superseded from files where submission_id=$1 order by id', [
      s.id,
    ])
  const name = s.data.facts.find((f) => f.field === 'insured')?.value ?? s.subject,
    last = events.filter((e) => e.kind === 'decision').at(-1),
    recommended = last?.payload.recommended ?? s.data.recommendation?.step
  return (
    <article className="page record">
      <div className="head">
        <div>
          <p className="crumb">
            <Link href={`/s/${s.id}`}>
              <Icon name="back" /> Back to the submission <Pending />
            </Link>
          </p>
          <h1>Record for {name}</h1>
          <p>
            {s.id}, from {broker(s.broker_id)?.name}.
          </p>
        </div>
        <div className="right">
          <Print />
          <a href={`/api/record/${s.id}`}>Download as data (JSON)</a>
        </div>
      </div>
      <dl className="answer">
        <div>
          <dt>Recommended</dt>
          <dd>{recommended ? <Chip step={recommended} /> : 'Nothing yet'}</dd>
        </div>
        <div>
          <dt>Decision</dt>
          <dd>
            {last ? (
              <Chip step={last.payload.choice} label={OUTCOME[last.payload.choice]} />
            ) : (
              'Not decided yet'
            )}
          </dd>
        </div>
        {last && (
          <>
            <div>
              <dt>Decided by</dt>
              <dd>
                {last.actor}, {time(last.at)}
              </dd>
            </div>
            <div className="wide">
              <dt>Reason</dt>
              <dd>
                {last.payload.reason} <span className="hint">{compared(last.payload)}</span>
              </dd>
            </div>
          </>
        )}
      </dl>
      <div className="cols">
        <section>
          <h2>What happened</h2>
          <ol className="timeline">
            {events.map((e) => (
              <li key={e.n} className={BY_A_PERSON.includes(e.kind) ? 'person' : ''}>
                <span className="node">
                  <Icon name={e.kind === 'decision' ? e.payload.choice : (ICON[e.kind] ?? 'doc')} />
                </span>
                <div>
                  <h3>{EVENT[e.kind] ?? e.kind}</h3>
                  <p className="hint">
                    {e.actor}, {time(e.at)}
                  </p>
                  <Entry kind={e.kind} p={e.payload} />
                </div>
              </li>
            ))}
          </ol>
        </section>
        <div className="side">
          <p className={intact ? 'intact' : 'note bad'}>
            {intact && <Icon name="lock" />}
            <span>
              {intact ? (
                <>
                  <strong>All {events.length} entries are intact.</strong> Each one is locked to the entry
                  before it, so a later change would show here.
                </>
              ) : (
                'This record has been altered. At least one entry no longer matches the chain.'
              )}
            </span>
          </p>
          <section>
            <h2>Documents used</h2>
            <ul className="files">
              {files.map((f) => (
                <li key={f.id}>
                  <Icon name="doc" />
                  <div>
                    <a href={`/api/file/${f.id}`}>{f.name}</a>
                    {f.superseded ? ' (replaced later)' : ''}
                    <code>{f.sha256}</code>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </article>
  )
}
const ICON: Record<string, IconName> = {
  received: 'mail',
  copied: 'mail',
  agent_investigate: 'search',
  agent_recommend: 'queue',
  agent_failed: 'decline',
  rules_changed: 'record',
  fact_corrected: 'edit',
  broker_message_approved: 'mail',
  policy_record_created: 'record',
}
const OUTCOME: Record<string, string> = { quote: 'Quoted', decline: 'Declined', refer: 'Referred' }
/** How a decision compares with what the agent recommended. */
const compared = (p: any) =>
  p.differs_from_recommendation
    ? `This differs from the agent's recommendation (${STEP[p.recommended].toLowerCase()}).`
    : p.choice !== p.recommended
      ? 'The agent recommended a referral, and this person has the authority a referral asks for.'
      : "This matches the agent's recommendation."
const BY_A_PERSON = ['decision', 'broker_message_approved', 'fact_corrected', 'file_added', 'copied']
const DOLLARS = ['revenue', 'total_insured_value', 'largest_location', 'total_incurred', 'total_premium']
const filed = (k: string, v: any) =>
  v === null || v === '' ? 'None' : DOLLARS.includes(k) ? money(v) : String(v)
function Entry({ kind, p }: { kind: string; p: any }) {
  const t = p.trace
  const agent = t && (
    <details>
      <summary>
        How the agent worked: {t.calls.length} tool {t.calls.length === 1 ? 'call' : 'calls'}, {t.seconds}{' '}
        seconds
      </summary>
      <p>
        Model {t.model}, prompt version {t.prompt_version}, {t.input_tokens.toLocaleString('en-US')} tokens
        in, {t.output_tokens.toLocaleString('en-US')} out.
      </p>
      <ol>
        {t.calls.map((c: any, i: number) => (
          <li key={i}>
            <strong>{c.tool}</strong>
            {c.ok ? '' : ' (sent back to fix)'}
            <pre>{JSON.stringify(c.input, null, 1).slice(0, 1500)}</pre>
            <pre>{c.result.slice(0, 1200)}</pre>
          </li>
        ))}
      </ol>
    </details>
  )
  if (kind === 'received')
    return (
      <>
        <p>{p.subject}</p>
        {p.skipped?.map((x: string) => (
          <p key={x} className="note bad">
            {x}
          </p>
        ))}
      </>
    )
  if (kind === 'copied')
    return (
      <p>
        {p.subject}. An untouched copy of {p.copy_of}, as it first arrived.
      </p>
    )
  if (kind === 'agent_intake')
    return (
      <>
        <p>
          Recorded {p.facts.length} details, {p.losses?.claims.length ?? 0} claims and{' '}
          {p.schedule?.locations.length ?? 0} locations worth {money(p.schedule?.total)}.
        </p>
        <p>
          Rules triggered: {p.rules.hits.map((h: any) => `${h.name} (${h.id})`).join('; ') || 'none'}. Guide
          version {p.rules.guide_version}.
        </p>
        {agent}
      </>
    )
  if (kind === 'agent_investigate')
    return (
      <>
        {p.findings.length ? (
          <ul>
            {p.findings.map((f: any) => (
              <li key={f.id}>
                <strong>{f.title}.</strong> {f.detail}
              </li>
            ))}
          </ul>
        ) : (
          <p>No findings.</p>
        )}
        {agent}
      </>
    )
  if (kind === 'agent_recommend')
    return (
      <>
        <p>
          <strong>{STEP[p.recommendation.step]}.</strong> {p.recommendation.summary}
        </p>
        {agent}
      </>
    )
  if (kind === 'decision')
    return (
      <>
        <p>
          <strong>
            {p.choice === 'refer'
              ? `Referred to ${p.referred_to}`
              : p.choice === 'quote'
                ? 'Quote'
                : 'Decline'}
            .
          </strong>{' '}
          {p.reason}
        </p>
        <p>
          {compared(p)} Quoting needed: {LEVEL[p.authority_needed_to_quote]}.
          {p.broker_of_record_letter && ' They confirmed they have the signed broker of record letter.'}
        </p>
        <details>
          <summary>Everything on file at the moment of the decision</summary>
          <pre>{JSON.stringify(p.information_used, null, 1)}</pre>
        </details>
      </>
    )
  if (kind === 'policy_record_created')
    return (
      <>
        <p>Record {p.number} was created in the policy system from this file, so nobody had to type it in.</p>
        <details>
          <summary>What was filed</summary>
          <dl>
            {Object.entries(p.record).map(([k, v]) => (
              <div key={k}>
                <dt>{FIELD[k] ?? k[0].toUpperCase() + k.slice(1).replaceAll('_', ' ')}</dt>
                <dd>{filed(k, v)}</dd>
              </div>
            ))}
          </dl>
        </details>
      </>
    )
  if (kind === 'broker_message_approved')
    return (
      <>
        <p>
          <strong>{p.subject}</strong>
          {p.edited ? ' (edited before approval)' : ' (approved as drafted)'}
        </p>
        <pre>{p.body}</pre>
      </>
    )
  if (kind === 'fact_corrected')
    return (
      <p>
        {p.field}: {String(p.from ?? 'not given')} changed to {String(p.to)}. {p.reason}
      </p>
    )
  if (kind === 'rules_changed')
    return (
      <p>
        {p.because}. Rules now triggered: {p.after.hits.map((h: any) => h.name).join('; ') || 'none'}.
      </p>
    )
  if (kind === 'file_added') return <p>{p.name}</p>
  return <p>{p.message}</p>
}
