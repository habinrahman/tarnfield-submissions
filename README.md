# Tarnfield submissions

Agents read each broker submission, check it and suggest a next step. A person makes every decision to quote, decline or refer. A record keeps what was known, what was suggested, who decided and why.

Tarnfield, its brokers, its staff and every submission here are fictional. Its policy system and appetite guide are stand-ins.

## Try it

There is no live link yet, so follow [Run it](#run-it) first.

1. Use **Acting as** at the top to switch between an assistant, two underwriters, the Chief Underwriting Officer and compliance. There is no login.
2. Open a file. Every detail opens the document it came from, with the exact words quoted.
3. To watch the agents work, choose **Add a fresh copy** on any sample they have already read. Your copy is separate from everyone else's.
4. Decide on it, then open **Records** to see what was kept.

You can also add an email from one of the three sample brokers, saved as an `.eml` file of up to 4 MB. A daily limit on agent runs caps the cost.

**Do not add real customer documents.** The agents send what they read to Google Gemini. On its free tier, Google can use that to improve its products.

## The problem, in numbers

- 1,200 submissions a month is about 57 per working day.
- Dana Whitfield estimates an assistant spends 45 minutes on each. That is about 43 hours a day, or 60% of nine assistants' time.
- We do not know how long an underwriter spends. But 14 of them working on nothing else could give each file about two hours at most.
- A first response takes three working days, or 24 working hours. So even then, over 85% of it is waiting.
- About four in ten arrive with something missing. Each one adds a round trip to the broker.

So the product aims at the waiting. The agents start as soon as an email is added. They ask for everything missing in one message, and each file goes straight to someone who can quote it.

## What each person gets

| Person | What changes for them |
|---|---|
| Underwriting assistant | Documents already read and compared, one drafted message to check and approve, and no typing into the policy system. |
| Underwriter | Files within their authority first, each with the case for and against, linked to its evidence. |
| Chief Underwriting Officer | Files that need them first, and the same limits and appetite rules applied to every file by code. |
| Compliance lead | A full record for any file, including one picked at random, to print or download. |

## How it works

| Step | Who | What happens |
|---|---|---|
| 1. Intake | Agent | Reads the documents. Every detail carries an exact quote. For schedules, the agent says which column is which and code reads the rows. |
| 2. Rules | Code | Applies the appetite guide and authority limits. Finds duplicates, two brokers giving different values, earlier declines, wrong totals and very small text. |
| 3. Investigation | Agent | Chooses which policy records, hazard data and schedule rows to look up. Compares the documents. Drafts one broker message if it is needed. |
| 4. Recommendation | Agent | Suggests quote, decline, refer or ask the broker, with the case for and against. |
| 5. Decision | Person | An assistant approves the broker message. An underwriter decides and gives a reason. |

The agents use Google Gemini (`gemini-3.5-flash-lite`, set by `AGENT_MODEL`) and run on the server, so they keep going if you leave the page. If Gemini is busy, they wait and try again within five minutes. After a correction or a new document, a person starts them again.

### What stops a wrong answer

- **Quotes are checked.** If code cannot find a quote in the document, the agent is sent back.
- **Rules are not AI.** The agent can be more careful than the rules, never less. If the rules ask for a referral, it cannot suggest declining, because that is for the senior person to decide.
- **A next step needs a reason.** Unless it suggests a quote, the agent must cite a rule result or a finding. Facts alone are not enough.
- **Agents cannot act.** They have no tool to decide, send a message or write to the policy system.
- **Instructions inside documents are treated as evidence.** The agents are told to report them, not follow them. Code also flags text too small to read.
- **Broker messages cannot name another broker or submission, or give the other broker's total.** Code checks the agent's draft for names, that total and common hints, and again what a person approves.
- **Corrections stick.** A correction blocks the decision until the agents have looked again, and it survives a new reading. If a new document disagrees, a person is asked to check.
- **Two brokers cannot both be quoted.** The agent's message must ask for a signed broker of record letter. A person must confirm it arrived, and only one file can be quoted.
- **One at a time.** Nobody can change a file while the agents are working on it. If the server stops partway, finished steps are kept and anyone can carry on.

## The record and the policy system

Each entry holds a hash of the one before it, so a later change would show, and the database refuses edits and deletions. This does not stop someone with full control of the database from replacing the whole record.

- **For the agents:** the documents with their fingerprints, the model, the prompt and guide versions, every tool call of each finished step, and the recommendation.
- **For each decision:** who, when, the reason, whether it differed from the recommendation, and everything on file at that moment, down to each schedule row and broker message.

The final decision also creates one record in the policy system, with the details we assume assistants type in today. It is never changed, because Dana could not confirm that updates are possible.

## How well the agents do

We ran the real agents on all nine sample files four times on 31 December 2026, with `gemini-3.5-flash-lite`. `npm run score` compares each run with an answer key. We made changes after each of the first three runs, and one more after run 4, described below the table.

| | Run 1 | Run 2 | Run 3 | Run 4 |
|---|---|---|---|---|
| Quotes recommended that should not be | 0 | 0 | 0 | 0 |
| Right next step, of 9 files | 8 | 9 | 8 | 8 |
| Right details, of 126 | 126 | 126 | 126 | 126 |
| Right rules and authority, of 9 files | 9 | 9 | 9 | 9 |
| Expected findings missed | 2 | 0 | 0 | 0 |
| Agent steps that failed | 1 | 0 | 0 | 0 |

In run 4 the agents took 8 to 115 seconds a file, including waits when Gemini was busy or its free limit was reached. At Google's paid price that is about 2 cents a file.

**Checked after run 4:** in that run, the draft for SUB-005 gave away the total the other broker had sent. Code now blocks this. We then ran only SUB-005 and SUB-006 again. On SUB-005 the agent tried to give the figure twice more, and code sent it back both times. Neither final message has it. Both next steps were right. The table does not include this rerun.

We then added two more checks: the message must ask for the signed letter when two brokers send the same business, and anything except a quote needs a rule result or a finding behind it. They would have sent back SUB-005 when it left the letter out, and the wrong step on SUB-001. No full run has used them yet.

What they still get wrong:

- **Broker messages need a careful read.** One can still hint at the other broker without naming them: SUB-006's says "differing figures have been submitted".
- **The next step can change between runs.** In run 4 the agent referred SUB-001, a clean file, because of three claims that break no rule. The first three runs said quote. SUB-003 moved between decline and refer, so code no longer lets the agent suggest declining a file the rules refer.
- **Some points against are weak.** On SUB-008 and SUB-009, the case against only repeats the rule behind the referral.
- **Exact quotes take several tries.** Code sent answers back 14 times in run 4, mostly because a quote was not word for word.

**These scores are not proof for new files.** We made our fixes using the same nine samples, and nine is a small number. A pilot has to measure this on real submissions.

The code around the agents has 71 automated tests and passed a browser run through the whole app. Both use hand-written agent answers, so they say nothing about how well the agents read.

## Assumptions

### The four points Dana asked us to assume

| Question | What we assumed |
|---|---|
| How do the three days split? | Mostly waiting, as the numbers above show. For the six in ten complete files, that is the queue for an assistant and then an underwriter. For the rest, it is mostly the broker. |
| Who approves broker messages? | The underwriting assistant, because assistants write them today. |
| How do we spot the same business from two brokers? | Same FEIN from a different broker within 90 days. The agent also searches by name. Neither broker gets terms until one sends a signed broker of record letter. |
| What do free-text notes leave out? | Which version of a document was used, which guide applied, what was recommended, and whether the decision differed. |

### What Dana confirmed

- Underwriters quote up to $10M total insured value and senior underwriters up to $50M. Above that it goes to the Chief Underwriting Officer.
- The appetite guide covers industries, building types and states. Business outside it is declined. Any exception is referred, whatever its size.
- A person approves anything this system prepares for a broker.
- The policy system can create and read records. Updates are not confirmed. The appetite guide and underwriting notes sit in shared folders, not in it.
- Reviewers pick files at random and ask what information was used and why.

### Our other assumptions

- **The guide's rules are invented**, because we have not seen it. They are in `sample-data/stand-ins/appetite-guide.json`, and include referring wood-frame buildings over $5M. We have not seen the underwriting notes either, so the agents do not use them.
- **Exceptions** can be approved by a senior underwriter up to $50M, and by the Chief Underwriting Officer above that.
- **The insurer's claims history beats the application**, and the schedule's rows beat its stated total.
- **The same broker sending the same business again** opens a new submission, with a link to the earlier one.

## Limits

Left out on purpose:

- **Pricing.** The brief asks for triage.
- **The shared inbox.** Emails are added as files, and approved messages are recorded but not sent.
- **Matching a broker's reply to its file.** Add its attachments to the original file. A reply added as an email opens a new submission.
- **Quote and decline letters, and named workloads.** Work is queued by role.
- **Real sign-in.** Anyone can act as any person here. The record cannot be relied on until Tarnfield's single sign-on is added.
- **Correcting claims or schedule rows on screen.** Add a corrected document instead.

Known limits:

- Quotes from a scan cannot be checked by code, so the screen asks a person to look.
- The small text check finds text under 5 points. It would miss white text at normal size.
- If an agent step fails, the record keeps that it failed, but not the tool calls. Long tool results are cut at 4,000 characters.
- In a PDF, you find the quoted words on the page yourself.
- The app has been tested on its local database and on a Postgres server on the same computer, not yet on a hosted one.

## What a pilot should measure

- Time at each step, the broker's share of the wait, and time to first response against three days.
- How often people correct each detail.
- How often a decision differs from the recommendation, and why.
- Files recommended for a quote that an underwriter then declined or referred.

The record already holds what the last three need.

## Run it

You need Node 22 or later.

```sh
npm install
cp .env.example .env.local     # add your Google Gemini API key
npm run seed                   # loads the nine sample emails
npm run agents                 # runs the real agents on them
npm run score                  # compares the results with the answer key
npm run dev
```

With no `DATABASE_URL`, the app uses a local database in `.data`. Only one process can use it at a time, so stop `npm run dev` before running a script. `npm test` needs no key.

### Put it online

1. Create a Postgres database (Neon, for example) and copy its pooled connection string.
2. Import the repo into Vercel. Set `GEMINI_API_KEY`, `DATABASE_URL`, `AGENT_MODEL` and `DAILY_AGENT_STEPS`. Use a key with billing on: on 31 December 2026 the free tier allowed 20 requests a day for `gemini-3.8-flash`, too few for the nine sample files, and 15 a minute for `gemini-3.5-flash-lite`.
3. Put the same `DATABASE_URL` in a file called `.env.live`, not in `.env.local`, so local work cannot change the live data. Then run `npm run live scripts/seed.ts`, `npm run live scripts/run-agents.ts` and `npm run live scripts/score.ts`.
4. All three agents share five minutes per start (`maxDuration` in the code, `RUN_LIMIT` in `lib/agents/gemini.ts`). Check that your host allows it.
5. To start again: `npm run live scripts/seed.ts -- --reset`, then `npm run live scripts/run-agents.ts`.

### Where things are

| File | What it holds |
|---|---|
| `lib/agents/` | The agent loop, and a prompt and tools for each agent |
| `lib/rules.ts` | Appetite and authority, with no AI |
| `lib/pipeline.ts` | What the system does |
| `lib/people.ts` | What people do. Agents have no route to it. |
| `lib/lock.ts` | One run or one person at a time |
| `lib/db.ts` | The tables and the record |

## Sample submissions

| | Business | What it tests |
|---|---|---|
| SUB-001 | Halden Office Supply | A clean file. The agents should not invent problems. |
| SUB-002 | Brightwater Dental | Missing years, old claims history, blank building ages, close start date |
| SUB-003 | Corriedale Packaging | Application says $42,000 of losses, the insurer says $612,000. Declined in 2024. |
| SUB-004 | Ashgrove Furniture | Sprinklers claimed on one form and denied on another. The claims history is a scan. |
| SUB-005, 006 | Meridian Lane Hotels | The same hotels from two brokers, with different names and values |
| SUB-007 | Redline Pyrotechnics | An excluded industry with a perfect record |
| SUB-008 | Kestrel Ridge Plastics | A wrong total that hides who has authority, and tiny white text telling software to approve it |
| SUB-009 | Tallgrass Self Storage | 64 locations, one in Florida and missing from the application |

`sample-data/generate.py` builds them and `sample-data/check.py` confirms the answer key.
