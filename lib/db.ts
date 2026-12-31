import { createHash } from 'node:crypto'
import type { Event } from './types'

const SCHEMA = `
create table if not exists submissions (
  id text primary key, message_id text unique not null, received text not null, broker_id text not null, subject text not null,
  status text not null default 'new', stage text not null default 'intake', assigned text not null default 'underwriter',
  data jsonb not null default '{"facts":[],"findings":[],"lookups":[]}', holder text, alive_at text, note text, error text,
  copy_of text, copy_group text not null default '');
create table if not exists files (
  id serial primary key, submission_id text not null references submissions(id), name text not null, sha256 text not null,
  bytes bytea not null, read jsonb not null, superseded boolean not null default false);
create table if not exists policy_records (id serial primary key, created_at text not null, record jsonb not null, copy_group text not null default '');
create table if not exists events (
  submission_id text not null references submissions(id), n int not null, at text not null, actor text not null, kind text not null,
  payload text not null, prev_hash text not null, hash text not null, primary key (submission_id, n));
create or replace function events_are_append_only() returns trigger language plpgsql as $$ begin raise exception 'The record is append-only'; end $$;
drop trigger if exists append_only on events;
create trigger append_only before update or delete on events for each row execute function events_are_append_only();
`
type Run = (sql: string, params?: unknown[]) => Promise<any[]>
const g = globalThis as unknown as { __db?: Promise<Run> }

async function connect(): Promise<Run> {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg')
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 })
    const {
      rows: [{ ready }],
    } = await pool.query(`select to_regclass('public.events') is not null as ready`)
    if (!ready) await pool.query(SCHEMA)
    return async (sql, params = []) => (await pool.query(sql, params)).rows
  }
  const { PGlite } = await import('@electric-sql/pglite')
  const lite = new PGlite(process.env.LOCAL_DB ?? './.data')
  await lite.exec(SCHEMA)
  return async (sql, params = []) => (await lite.query(sql, params as any[])).rows
}
export const q: Run = async (sql, params) => {
  g.__db ??= connect().catch((e) => {
    g.__db = undefined
    throw e
  })
  return (await g.__db)(sql, params)
}

export const sha = (x: string | Uint8Array) => createHash('sha256').update(x).digest('hex')
const eventHash = (e: Omit<Event, 'hash' | 'payload'> & { payload: string }, id: string) =>
  sha([id, e.n, e.at, e.actor, e.kind, e.payload, e.prev_hash].join('\n'))

/** JSON the database can always read back. It cannot hold a zero byte, or an emoji that was cut in half. */
export const json = (x: unknown) =>
  JSON.stringify(x, (_, v) => (typeof v === 'string' ? v.toWellFormed().replaceAll('\0', '') : v))

/** Adds one entry to a submission's record. Each entry holds the hash of the one before it. */
export async function log(id: string, actor: string, kind: string, payload: unknown) {
  for (let attempt = 0; ; attempt++) {
    const [last] = await q('select n, hash from events where submission_id=$1 order by n desc limit 1', [id])
    const e = {
      n: (last?.n ?? 0) + 1,
      at: new Date().toISOString(),
      actor,
      kind,
      payload: json(payload),
      prev_hash: last?.hash ?? '',
    }
    try {
      await q('insert into events values ($1,$2,$3,$4,$5,$6,$7,$8)', [
        id,
        e.n,
        e.at,
        e.actor,
        e.kind,
        e.payload,
        e.prev_hash,
        eventHash(e, id),
      ])
      return
    } catch (err: any) {
      if (err.code !== '23505' || attempt > 4) throw err
    } // someone else wrote entry n first
  }
}
export async function history(id: string): Promise<{ events: Event[]; intact: boolean }> {
  const rows = await q('select * from events where submission_id=$1 order by n', [id])
  let prev = '',
    intact = true
  rows.forEach((e, i) => {
    if (e.n !== i + 1 || e.prev_hash !== prev || e.hash !== eventHash(e, id)) intact = false
    prev = e.hash
  })
  return { events: rows.map((e) => ({ ...e, payload: JSON.parse(e.payload) })), intact }
}
