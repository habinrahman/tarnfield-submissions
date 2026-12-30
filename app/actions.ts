'use server'
import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { q } from '@/lib/db'
import { tooBig } from '@/lib/labels'
import { addDocument, approveMessage, copySample, correctFact, decide } from '@/lib/people'
import { getSubmission, Problem, receiveEmail, startRuns } from '@/lib/pipeline'
import { me } from '@/lib/session'

export type Result = { error?: string; ok?: string } | null
const text = (f: FormData, k: string) => String(f.get(k) ?? '')
async function attempt(work: () => Promise<string>): Promise<Result> {
  try {
    const ok = await work()
    revalidatePath('/', 'layout')
    return { ok }
  } catch (e) {
    if (e instanceof Problem) return { error: e.message }
    console.error(e)
    return { error: 'Something went wrong on our side. Nothing was saved. Try again.' }
  }
}
export async function actAs(f: FormData) {
  ;(await cookies()).set('acting_as', text(f, 'id'), { httpOnly: true, sameSite: 'lax', path: '/' })
  revalidatePath('/', 'layout')
}
export async function decideAction(_: Result, f: FormData) {
  return attempt(async () => {
    await decide(text(f, 'id'), await me(), text(f, 'choice'), text(f, 'reason'), f.get('letter') === 'on')
    return 'Decision recorded.'
  })
}
export async function messageAction(_: Result, f: FormData) {
  return attempt(async () => {
    await approveMessage(text(f, 'id'), await me(), { subject: text(f, 'subject'), body: text(f, 'body') })
    return 'Message approved and recorded.'
  })
}
export async function correctAction(_: Result, f: FormData) {
  return attempt(async () => {
    await correctFact(text(f, 'id'), await me(), text(f, 'fact'), text(f, 'value'), text(f, 'reason'))
    return 'Detail corrected.'
  })
}
function chosenFile(f: FormData, ifNone: string) {
  const file = f.get('file') as File | null
  if (!file?.size) throw new Problem(ifNone)
  const big = tooBig(file.size)
  if (big) throw new Problem(big)
  return file
}
export async function documentAction(_: Result, f: FormData) {
  return attempt(async () => {
    const file = chosenFile(f, 'Choose a file first.')
    await addDocument(
      text(f, 'id'),
      await me(),
      file.name.replace(/[^\w. -]/g, '_'),
      new Uint8Array(await file.arrayBuffer()),
    )
    return 'Document added.'
  })
}
async function checkRoom() {
  if ((await q('select count(*)::int as n from submissions'))[0].n >= 200)
    throw new Problem('This demo is full.')
}
export async function copyAction(_: Result, f: FormData): Promise<Result> {
  let id = ''
  const r = await attempt(async () => {
    await checkRoom()
    const copy = await copySample(text(f, 'id'), await me())
    id = copy.id
    after(await startRuns(copy.ids))
    return 'Copy added.'
  })
  if (id) redirect(`/s/${id}`)
  return r
}
export async function receiveAction(_: Result, f: FormData): Promise<Result> {
  let id = ''
  const r = await attempt(async () => {
    const file = chosenFile(f, 'Choose a saved email first.')
    await checkRoom()
    id = await receiveEmail(new Uint8Array(await file.arrayBuffer()))
    // The same email sent twice opens the file we already have, which may be finished.
    if ((await getSubmission(id))!.stage === 'intake') after(await startRuns([id]))
    return 'Received.'
  })
  if (id) redirect(`/s/${id}`)
  return r
}
