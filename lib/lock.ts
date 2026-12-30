import { randomUUID } from 'node:crypto'
import { q } from './db'
import { Problem, type Submission } from './types'

/*
 * One holder per submission at a time: a run of the agents, or one person's action.
 * The holder reports every few seconds that it is still alive. If the host cuts it off, the reports stop
 * and the next one can take over. A holder that has been replaced can no longer save anything.
 */
const ALIVE_EVERY = 5_000
export const GONE_AFTER = 20_000
const now = () => new Date().toISOString()

export const isHeld = (s: Submission) => !!s.holder && Date.now() - Date.parse(s.alive_at ?? '') < GONE_AFTER

export async function take(id: string): Promise<string> {
  const holder = randomUUID()
  const [got] = await q(
    'update submissions set holder=$2, alive_at=$3 where id=$1 and (holder is null or alive_at < $4) returning id',
    [id, holder, now(), new Date(Date.now() - GONE_AFTER).toISOString()],
  )
  if (!got)
    throw new Problem('The agents or another person are working on this submission. Try again in a moment.')
  return holder
}

/** Does the work while reporting that this holder is alive. */
export async function whileAlive<T>(id: string, holder: string, work: () => Promise<T>): Promise<T> {
  const report = () => q('update submissions set alive_at=$3 where id=$1 and holder=$2', [id, holder, now()])
  const timer = setInterval(() => report().catch(() => {}), ALIVE_EVERY)
  try {
    return await work()
  } finally {
    clearInterval(timer)
  }
}

/** Saves only for the current holder. If someone else has taken over, nothing is written. */
export async function save(s: Submission, holder: string) {
  const [saved] = await q(
    'update submissions set status=$3, stage=$4, assigned=$5, data=$6 where id=$1 and holder=$2 returning id',
    [s.id, holder, s.status, s.stage, s.assigned, JSON.stringify(s.data)],
  )
  if (!saved) throw new Replaced()
}
export class Replaced extends Problem {
  constructor() {
    super('This run was cut short and another has taken over.')
  }
}
/** Stops a run that was cut short and has been replaced, before it writes to the record. */
export async function mustHold(id: string, holder: string) {
  const [s] = await q('select holder from submissions where id=$1', [id])
  if (s?.holder !== holder) throw new Replaced()
}

/** Lets go, unless a note is waiting to be read. Returns false if there is one. */
export async function letGo(id: string, holder: string): Promise<boolean> {
  await q('update submissions set holder=null where id=$1 and holder=$2 and note is null', [id, holder])
  const [s] = await q('select holder from submissions where id=$1', [id])
  return s?.holder !== holder
}
