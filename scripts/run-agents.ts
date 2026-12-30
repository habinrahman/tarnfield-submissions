import { getSubmission, listSubmissions, runNext } from '../lib/pipeline'
// Runs the real agents on every submission that is not finished, or only on the ids given.
process.env.DAILY_AGENT_STEPS = '9999'
const ids = process.argv.slice(2).length
  ? process.argv.slice(2)
  : (await listSubmissions()).map((s) => s.id).sort()
for (let pass = 0; pass < 2; pass++)
  for (const id of ids) {
    // second pass: earlier files whose twin arrived later
    try {
      while ((await getSubmission(id))!.stage !== 'done') {
        const r = await runNext(id)
        console.log(id, 'next:', r.stage)
      }
    } catch (e: any) {
      console.error(id, 'FAILED', e.message)
    }
  }
process.exit(0)
