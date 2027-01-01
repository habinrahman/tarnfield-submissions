import { readdirSync, readFileSync } from 'node:fs'
import { receiveEmail } from '../lib/pipeline'
import { q } from '../lib/db'
// --reset wipes every submission and record first. "unseen" loads the six unseen files instead of the nine samples.
if (process.argv.includes('--reset'))
  for (const t of ['events', 'files', 'policy_records', 'submissions']) await q(`truncate ${t} cascade`)
const dir = `sample-data/${process.argv.includes('unseen') ? 'unseen/' : ''}submissions`
for (const d of readdirSync(dir).sort())
  console.log(await receiveEmail(readFileSync(`${dir}/${d}/email.eml`)), d)
process.exit(0)
