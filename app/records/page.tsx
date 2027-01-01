import Link from 'next/link'
import { redirect } from 'next/navigation'
import { q } from '@/lib/db'
import { Chip, Icon } from '@/app/icons'
import { Pending } from '@/app/pending'
import { day, STATUS } from '@/lib/labels'
import { listSubmissions } from '@/lib/pipeline'
import { broker } from '@/lib/policy-system'
export default async function Records({ searchParams }: { searchParams: Promise<{ find?: string }> }) {
  const { find = '' } = await searchParams,
    all = (await listSubmissions()).reverse().sort((a, b) => Number(!!a.copy_of) - Number(!!b.copy_of)) // copies last
  const last: Record<string, any> = Object.fromEntries(
    (await q(`select submission_id, actor, payload from events where kind='decision' order by n`)).map(
      (e) => [e.submission_id, { actor: e.actor, ...JSON.parse(e.payload) }],
    ),
  )
  async function pick() {
    'use server'
    const ids = (await listSubmissions()).map((s) => s.id)
    if (ids.length) redirect(`/s/${ids[Math.floor(Math.random() * ids.length)]}/record`)
  }
  const name = (s: any) => String(s.data.facts.find((f: any) => f.field === 'insured')?.value ?? s.subject)
  const list = all.filter(
    (s) =>
      !find ||
      `${s.id} ${name(s)} ${broker(s.broker_id)?.name} ${last[s.id]?.actor ?? ''}`
        .toLowerCase()
        .includes(find.toLowerCase()),
  )
  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>Records</h1>
          <p>What we knew, what was recommended, who decided and why.</p>
        </div>
        <form action={pick}>
          <button className="quiet">Pick a file at random</button>
        </form>
      </div>
      <form className="find">
        <label htmlFor="find">Find by business, broker, person or number</label>
        <input id="find" name="find" defaultValue={find} />
        <button className="quiet">
          <Icon name="search" /> Find
        </button>
      </form>
      <div className="scroll">
        <table className="records">
          <thead>
            <tr>
              <th>Submission</th>
              <th>Received</th>
              <th>Recommended</th>
              <th>Decision</th>
              <th>Decided by</th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => {
              const x = last[s.id]
              return (
                <tr key={s.id}>
                  <td>
                    <Link href={`/s/${s.id}/record`}>
                      {name(s)} <Pending />
                    </Link>
                    <p className="hint">
                      {s.id}, {broker(s.broker_id)?.name}
                      {s.copy_of && `, copy of ${s.copy_of}`}
                    </p>
                  </td>
                  <td className="date">{day(s.received)}</td>
                  <td>{s.data.recommendation ? <Chip step={s.data.recommendation.step} /> : 'Not yet'}</td>
                  <td>
                    {x ? (
                      <Chip step={x.choice} label={x.choice === 'refer' ? 'Referred' : STATUS[s.status]} />
                    ) : (
                      <span className="hint">
                        {s.status === 'waiting_broker' ? 'Waiting for the broker' : 'Not decided yet'}
                      </span>
                    )}
                    {x?.differs_from_recommendation && (
                      <p className="hint">
                        <em>Differs from recommendation</em>
                      </p>
                    )}
                  </td>
                  <td>{x?.actor ?? ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!list.length && (
        <p className="empty">
          No records match. <Link href="/records">Show all records</Link>
        </p>
      )}
    </div>
  )
}
