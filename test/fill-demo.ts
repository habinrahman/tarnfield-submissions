// Fills a local database with hand-written answers for layout work only. Refuses to touch a shared database.
import { CASES, intakeScript, play } from './fixtures'
import { scripted } from './scripted'
import { runNext } from '../lib/pipeline'
if (process.env.DATABASE_URL) throw new Error('Local database only')
for (const id of Object.keys(CASES).sort()) if (id !== 'SUB-006' && id !== 'SUB-005') await play(id)
await runNext('SUB-005', scripted(await intakeScript('SUB-005'))); await play('SUB-006'); await play('SUB-005', 'investigate')
process.exit(0)
