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

## The problem, in numbers

- 1,200 submissions a month is about 57 per working day.
- Dana Whitfield estimates an assistant spends 45 minutes on each. That is about 43 hours a day, or 60% of nine assistants' time.
- We do not know how long an underwriter spends. But 14 of them working on nothing else could give each file about two hours at most.
- A first response takes three working days, or 24 working hours. So even then, over 85% of it is waiting.
- About four in ten arrive with something missing. Each one adds a round trip to the broker.

So the product aims at the waiting. The agents start as soon as an email is added. They ask the broker for everything missing in one message, and each file goes straight to the queue of someone who can quote it.

## What each person gets

| Person | What changes for them |
|---|---|
| Underwriting assistant | The documents are already read and compared. There is one drafted message to check, edit and approve. Nobody types the file into the policy system afterwards. |
| Underwriter | Files within their authority come first in the queue, earliest start date first. Each has the case for and against, linked to its evidence. |
| Chief Underwriting Officer | The files that need them come first. The same limits and appetite rules apply to every file, in code. |
| Compliance lead | A full record for any file, including one picked at random, to print or download. They can read everything and decide nothing. |

## How it works

| Step | Who | What happens |
|---|---|---|
| 1. Intake | Agent | Reads the note, application, claims history and schedule. Every detail carries an exact quote. For schedules, the agent says which column is which and code reads the rows. |
| 2. Rules | Code | Applies the appetite guide and authority limits. Finds duplicates, earlier declines, wrong totals and very small text. |
| 3. Investigation | Agent | Chooses which policy records, hazard data and schedule rows to look up. Compares the documents. Drafts one broker message if it is needed. |
| 4. Recommendation | Agent | Suggests quote, decline, refer or ask the broker, with the case for and against. |
| 5. Decision | Person | An assistant approves the broker message. An underwriter decides and gives a reason. |

The agents run on the server, so they keep going if you leave the page. After a correction or a new document, a person starts them again.

### What stops a wrong answer

- **Quotes are checked.** Code looks for each quote in the document. If it is not there, the agent is sent back.
- **Rules are not AI.** The agent can be more careful than the rules, never less. It cannot recommend a quote when a rule says refer.
- **Agents cannot act.** They have no tool to decide, send a message or write to the policy system.
- **Instructions inside documents are treated as evidence.** The agents are told to report them, not follow them. Code also flags text too small to read.
- **Broker messages cannot name another broker or submission.** Code checks the agent's draft, and again what a person approves.
- **Corrections stick.** A correction blocks the decision until the agents have looked again, and it survives a new reading. If a new document gives a third value, a person is asked to check it.
- **Two brokers cannot both be quoted.** Quoting needs a person to confirm the signed broker of record letter. It is refused if the other broker's file is already quoted.
- **One at a time.** Nobody can change a file while the agents are working on it. If the server stops partway, finished steps are kept and anyone can carry on about 20 seconds later.

## The record and the policy system

Each entry in the record holds a hash of the one before it, and the database refuses edits and deletions. A later change would show. This does not stop someone with full control of the database from replacing the whole record.

- **For the agents:** the documents with their fingerprints, the model, the prompt and guide versions, every tool call of each finished step, and the recommendation.
- **For each decision:** who, when, the reason, whether it differed from the recommendation, and everything on file at that moment. That covers the documents, details, schedule rows, rules, lookups, findings and broker messages.

The final decision also creates one record in the policy system, with the details we assume assistants type in today. It is never changed, because Dana could not confirm that updates are possible. A referral creates nothing there, because the file is still open.

## How well the agents do

**Not measured yet.** The agents have not run on the real Claude API. `npm run score` compares them with the answer key: 14 details per file, the rules, the authority and the next step. The worst mistake it counts is a quote recommended on a file that should not be quoted. The result goes here, including what they get wrong.

The code around the agents is tested, with 44 automated tests and a browser run through the whole app. Both use hand-written agent answers, so they say nothing about how well the agents read.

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
- The policy system can create and read records. Updates are not confirmed.
- The appetite guide and underwriting notes sit in shared folders, not in the policy system.
- Reviewers pick files at random and ask what information was used and why.

### Our other assumptions

- **The guide's contents are invented**, because we have not seen it. The rules and limits are in `sample-data/stand-ins/appetite-guide.json`, including the referral of wood-frame buildings over $5M.
- **The underwriting notes are not used.** We have not seen them either.
- **Exceptions** can be approved by a senior underwriter up to $50M, and by the Chief Underwriting Officer above that.
- **The insurer's claims history beats the application**, and the schedule's rows beat its stated total.
- **The same broker sending the same business again** opens a new submission, with a link to the earlier one.

## Limits

Left out on purpose:

- **Pricing.** The brief asks for triage.
- **The shared inbox.** Emails are added as files, and approved messages are recorded but not sent.
- **Matching a broker's reply to its file.** A reply added as an email opens a new submission. Add its attachments to the original file instead.
- **Quote and decline letters, and named workloads.** Work is queued by role.
- **Real sign-in.** Anyone can act as any person here. A real version needs Tarnfield's single sign-on before the record can be relied on.
- **Correcting the claims table or schedule rows on screen.** Add a corrected document instead.

Known limits:

- Quotes from a scan cannot be checked by code, so the screen asks a person to look.
- The small text check finds text under 5 points. It would miss white text at normal size.
- If an agent step fails, the record keeps that it failed, but not the tool calls. Long tool results are cut at 4,000 characters.
- In a PDF, you find the quoted words on the page yourself.
- The app has only run on its local database, not on a hosted one.

## What a pilot should measure

- Time spent at each step, and how much of the wait is the broker's.
- Time to first response, against three days.
- How often people correct each detail.
- How often a decision differs from the recommendation, and why.
- Files recommended for a quote that an underwriter then declined or referred.

The record already holds what the last three need.

## Run it

You need Node 22 or later.

```sh
npm install
cp .env.example .env.local     # add your Claude API key
npm run seed                   # loads the nine sample emails
npm run agents                 # runs the real agents on them
npm run score                  # compares the results with the answer key
npm run dev
```

With no `DATABASE_URL`, the app uses a local database in `.data`. Only one process can use it at a time, so stop `npm run dev` before running a script. `npm test` needs no key.

### Put it online

1. Create a Postgres database (Neon, for example) and copy its pooled connection string.
2. Import the repo into Vercel. Set `ANTHROPIC_API_KEY`, `DATABASE_URL`, `AGENT_MODEL` and `DAILY_AGENT_STEPS`.
3. Put the same `DATABASE_URL` in `.env.local`, then run `npm run seed`, `npm run agents` and `npm run score`.
4. All three agents share five minutes per start (`maxDuration` in the code). Check that your host allows it.
5. To start again: `npm run seed -- --reset`, then `npm run agents`.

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

`sample-data/generate.py` builds them and `sample-data/check.py` reads them back to confirm the answer key. You do not need to run either.
