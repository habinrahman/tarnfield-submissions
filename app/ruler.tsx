import { short } from '@/lib/labels'
import type { Level, Schedule } from '@/lib/types'
import { LIMITS, statedGap, valueText } from '@/lib/value'

const SCALE = 70e6, // the end of the bar, unless a file is worth more
  pct = (n: number) => `${Math.min(100, n)}%`

/** The insured value against the authority limits, with the gap when the broker's total is different. */
export function Ruler({ schedule, authority }: { schedule: Schedule; authority: Level }) {
  const { total, stated_total } = schedule,
    gap = statedGap(total, stated_total),
    low = Math.min(total, gap ?? total),
    high = Math.max(total, gap ?? total)
  const max = Math.max(SCALE, high * 1.1),
    at = (n: number) => (n / max) * 100
  const label = (n: number) => (gap === null ? 'Insured value' : n === gap ? 'Broker stated' : 'Rows add to'),
    kind = (n: number) => (n === gap ? 'stated' : 'actual')
  // The lower label ends at its mark and the higher one starts after it, so they never cover each other.
  const highPlace =
    at(high) >= 60
      ? { right: gap === null ? pct(100 - at(high)) : 0 }
      : { left: gap === null ? pct(at(high)) : `max(${pct(at(high))}, 105px)` }
  return (
    <figure className="ruler">
      <div aria-hidden="true">
        <div className="tops">
          {gap !== null && (
            <span
              className={kind(low)}
              style={{ right: `clamp(100px, ${pct(100 - at(low))}, calc(100% - 95px))`, textAlign: 'right' }}
            >
              {label(low)} <b>{short(low)}</b>
            </span>
          )}
          <span className={kind(high)} style={{ ...highPlace, textAlign: at(high) >= 60 ? 'right' : 'left' }}>
            {label(high)} <b>{short(high)}</b>
          </span>
        </div>
        <div className="bar">
          <Zones at={at} />
          {gap !== null && (
            <span className="gap" style={{ left: pct(at(low)), width: pct(at(high) - at(low)) }} />
          )}
          {gap !== null && <span className="mark stated" style={{ left: pct(at(gap)) }} />}
          <span className="mark" style={{ left: pct(at(total)) }} />
        </div>
        <div className="ticks">
          <span style={{ left: `max(${pct(at(LIMITS[0]))}, 56px)` }}>
            <b>{short(LIMITS[0])}</b> Underwriter limit
          </span>
          <span style={{ left: `max(${pct(at(LIMITS[1]))}, 160px)` }}>
            <b>{short(LIMITS[1])}</b> Senior limit
          </span>
        </div>
      </div>
      <figcaption>{valueText(total, stated_total, authority)}</figcaption>
    </figure>
  )
}
/** The same bar without words, for a row in the queue. The value is written above it. */
export const Mini = ({ total }: { total: number }) => (
  <span className="mini" aria-hidden="true">
    <Zones at={(n) => (n / SCALE) * 100} />
    <span className="mark" style={{ left: pct(Math.min(99, (total / SCALE) * 100)) }} />
  </span>
)
const Zones = ({ at }: { at: (n: number) => number }) => (
  <>
    <i style={{ width: pct(at(LIMITS[0])) }} />
    <i style={{ width: pct(at(LIMITS[1] - LIMITS[0])) }} />
    <i style={{ flex: 1 }} />
  </>
)
