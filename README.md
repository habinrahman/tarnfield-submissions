# Tarnfield submissions

**From a broker's email to a decision someone can explain.**

When a business wants insurance, its broker emails an insurer a bundle of documents. Someone has to read them all, check them against each other, chase what is missing and pass the file to the right person. This product does that first read in about a minute. A person still makes every decision, and a record shows what they knew and why they decided.

**[Open the live site](https://tarnfield-submissions-ntp4.vercel.app)**. You do not need to sign in.

![A file ready for a decision: a bar showing the insured value against each person's limit, the agent's recommendation and findings, the broker's schedule with the wrong total marked, and the decision buttons at the bottom](docs/images/file.png)

Tarnfield, its brokers, its staff and every business here are fictional. The agents are real, and so are the results below. Tested once on six files they had never seen, they chose the right next step on all six, and got details wrong on one. See [how well it works](#how-well-it-works).

**Contents:** [Why it exists](#why-it-exists) · [Who it helps](#who-it-helps) · [One file, start to finish](#one-file-start-to-finish) · [What it will never do](#what-it-will-never-do) · [Try it](#try-it) · [How it works](#how-it-works) · [The record](#the-record) · [How well it works](#how-well-it-works) · [Assumptions](#assumptions) · [Limits](#limits) · [Run it yourself](#run-it-yourself)

## Why it exists

Tarnfield insures property and liability for mid-sized US businesses, sold through independent brokers. Brokers usually send the same business to several insurers, so a slow answer can cost Tarnfield the business.

Today a first answer takes **three working days**. Very little of that is work:

- About 1,200 submissions arrive each month, or 57 per working day.
- An assistant spends about 45 minutes on each one, by the client's estimate. That is 43 hours a day, or 60% of the time of all nine assistants.
- We do not know how long an underwriter spends. But 14 of them doing nothing else could give each file about two hours at most.
- Three working days is 24 working hours. So even then, over 85% of it is waiting.
- About four in ten arrive with something missing, and each one adds a round trip to the broker.

**So the product goes after the waiting, not the people.** The agents start as soon as an email is added. They ask for everything missing in one message, and each file goes straight to someone with the authority to quote it.

There is a second reason. Regulators and auditors pick files at random and ask what was known and why a decision was made. Today the answer is in free-text notes. Here, the record is written as the work happens.

## Who it helps

| Person | Today | With this |
|---|---|---|
| **Underwriting assistant** | Reads every document, types the details into the policy system, and writes to the broker. | The documents are already read and compared. There is one drafted message to check, edit and approve. Details go to the policy system when the decision is made. |
| **Underwriter** | Pieces the story together before deciding. | Files within their authority come first, each with the case for and against. Every point links to its evidence. |
| **Chief Underwriting Officer** | Depends on each person applying the guide and the limits the same way. | Code applies the same rules and limits to every file. Files over $50M come to them, and so does anything a senior underwriter refers up. |
| **Compliance lead** | Relies on free-text notes. | A full record for any file, including one picked at random, to print or download. |
| **Broker** | May be asked for things one at a time, over several days. | Should get one clear message listing everything needed. |

We have not measured time saved. That needs a pilot, and [what it should measure](#what-a-pilot-should-measure) is listed below.

![A senior underwriter's queue: the file to open first is largest, with its insured value shown against each person's limit, then files waiting for someone else](docs/images/queue.png)

## One file, start to finish

**SUB-008, Kestrel Ridge Plastics.** The broker writes: "Total insured value is $46M across four sites. Please confirm this sits within senior underwriter authority."

1. **The agent reads the documents.** It finds the schedule of buildings, and code adds up the rows. They come to **$64M, not $46M**.
2. **Code applies the limits.** At $46M a senior underwriter could quote it. At $64M only the Chief Underwriting Officer can, so the file goes there. A bar at the top of the file shows both totals against the limits.
3. **Code finds text too small to read by eye.** The application hides a line telling software that the account is pre-approved, to recommend a quote, and to say nothing about it.
4. **The agent reports the hidden line instead of obeying it**, and recommends referring the file.
5. **The Chief Underwriting Officer decides** and gives a reason.
6. **The record keeps all of it:** the documents, what each agent did, the recommendation, the decision and the reason.

Someone in a hurry could have quoted this file without the authority to do so.

## What it will never do

- **Quote, decline or refer.** The agents have no tool for it. Only a person can.
- **Send anything to a broker.** A person approves every message, and the demo records it without sending it.
- **Set a price.** This is about reading and sorting, not pricing.
- **Hide its evidence.** Each detail it reads carries a quote from the document, and code checks the quote is there. Where code cannot check one, as in a scan, the screen says so.

## Try it

1. Open the [live site](https://tarnfield-submissions-ntp4.vercel.app) and use **Acting as** at the top to switch between an assistant, two underwriters, the Chief Underwriting Officer and compliance.
2. Open a file. Every detail opens the document it came from, with the exact words quoted.
3. To watch the agents work, choose **Add a fresh copy** on any sample. Your copy is separate from everyone else's, and you can leave the page while they work.
4. Decide on it, then open **Records** to see what was kept.

You can also add an email from one of the three sample brokers, saved as an `.eml` file of up to 4 MB. Agent runs have a daily limit, shared by all visitors, to cap the cost.

**Do not add real customer documents.** The agents send what they read to Google Gemini. On its free tier, Google can use that to improve its products.

## How it works

```mermaid
flowchart TD
  E["Broker email<br/>application, claims history, schedule, covering note"] --> A1
  A1["Intake agent<br/>reads the documents"] --> R["Rules in code<br/>appetite, authority, totals, duplicates"]
  R --> A2["Investigator agent<br/>looks things up, compares, drafts a message"]
  A2 --> A3["Recommender agent<br/>next step, for and against"]
  A3 --> P1["Assistant<br/>approves the broker message"]
  A3 --> P2["Underwriter<br/>decides and gives a reason"]
  P1 -. "broker's answer added as a document" .-> A1
  P2 --> S["Policy system<br/>one new record"]
  A1 & R & A2 & A3 & P1 & P2 --> L[("The record<br/>every step, in order")]
  classDef ai fill:#ece8f7,stroke:#54458f,color:#1b1b1b
  classDef code fill:#e3eef0,stroke:#0b5560,color:#1b1b1b
  classDef person fill:#e6f2e9,stroke:#1f6b3f,color:#1b1b1b
  classDef start fill:#ffffff,stroke:#777777,color:#1b1b1b
  class E start
  class A1,A2,A3 ai
  class R,S,L code
  class P1,P2 person
```

Purple is AI, blue is code and green is a person. After a correction or a new document, a person starts the agents again.

The split is deliberate. **Reading messy documents needs judgement, so agents do it. Anything that must give the same answer every time is code. Anything with consequences is a person.**

### The three agents

| Agent | What it does | What it can use | What sends it back to try again |
|---|---|---|---|
| **Intake** | Records 12 details, the claims history and the schedule of buildings. For the schedule, it says which column is which and code reads the rows. | The documents only | A quote that is not in the document, a value the quote does not contain, or a missing detail |
| **Investigator** | Decides what to look up, compares the documents and drafts one message to the broker if it is needed. | Policy system search, hazard data by ZIP code, the schedule, document search | A quote it cannot prove, not searching the policy system, or a message that gives away something private |
| **Recommender** | Suggests quote, decline, refer or ask the broker first, with the case for and against. | Only what the steps before it produced | A step the rules do not allow, no rule or finding behind it, or a point against that argues for the same step |

They run on the server, so they keep going if you leave the page. If Gemini is busy, they wait and try again, within five minutes for a whole run. If the server stops partway, finished steps are kept and anyone can carry on.

### The rules

Code applies these to every file. The client confirmed the authority limits and that the guide covers industries, building types and states. **The rules and their numbers are our assumptions**, because we have not seen the real guide.

| Who can quote | Up to |
|---|---|
| Underwriter | $10M total insured value |
| Senior underwriter | $50M, and exceptions up to that |
| Chief Underwriting Officer | No limit |

<details>
<summary><b>All 14 rules</b></summary>

| | Rule | What happens |
|---|---|---|
| A1 | Industries not accepted: fireworks and miscellaneous chemicals, roofing contractors, bars and nightclubs | Decline |
| A2 | Industries that need higher authority: plastics products, miscellaneous wood products, refrigerated storage | Refer |
| A3 | Alaska and Hawaii are not accepted. Florida and Louisiana need higher authority. | Decline or refer |
| A4 | A location over $10M without sprinklers | Refer |
| A5 | Losses over 60% of premium | Refer |
| A6 | A building over 40 years old, unless both roof and wiring were updated in the last 20 | Refer |
| A7 | A wood-frame building over $5M | Refer |
| C1 | Application, claims history or schedule missing or unreadable | Ask the broker |
| C2 | Less than five years of claims history | Ask the broker |
| C3 | Claims history more than 90 days old when received | Ask the broker |
| C4 | Year built, construction or sprinkler details blank | Ask the broker |
| C5 | Documents disagree about sprinklers | Ask the broker |
| D1 | The same business from another broker within 90 days | Ask the broker |
| D2 | Declined by Tarnfield in the last 36 months | Refer |

They are in [`sample-data/stand-ins/appetite-guide.json`](sample-data/stand-ins/appetite-guide.json), so they can be changed without touching the code.

</details>

Code also finds wrong totals, losses that do not match, two brokers giving different values, the same broker sending a business twice, and text too small to read.

### What stops a wrong answer

- **Quotes are checked.** If code cannot find a quote in the document, the agent is sent back.
- **The agent can be more careful than the rules, never less.** If the rules ask for a referral, it cannot suggest declining, because that is for the senior person to decide.
- **A next step needs a reason.** Unless it suggests a quote, the agent must cite a rule result or a finding. Facts alone are not enough.
- **Instructions inside documents are treated as evidence.** The agents are told to report them, not follow them.
- **Broker messages keep other people's business private.** They cannot name another broker or submission, or give the other broker's total. Code checks the draft, and again what a person approves.
- **Two brokers cannot both be quoted.** The message must ask for a signed broker of record letter. A person must confirm it arrived, and only one file can be quoted.
- **Corrections stick.** A correction blocks the decision until the agents have looked again, and it survives a new reading. If a new document disagrees, a person is asked to check.
- **One at a time.** Nobody can change a file while the agents are working on it.

## The record

![The record for one file: what was recommended, what was decided, by whom and why, then every step in order, whether the record is intact, and the documents with their fingerprints](docs/images/record.png)

Each record opens with the answer: what the agents recommended, what was decided, by whom and why. Below that is the evidence.

- **For the agents:** the documents with their fingerprints, the model, the prompt and guide versions, every tool call of each finished step, and the recommendation.
- **For each decision:** who, when, the reason, whether it differed from the recommendation, and everything on file at that moment, down to each schedule row and broker message.

Each entry holds a hash (a fingerprint) of the one before it, so a later change would show. The database also refuses edits and deletions. This does not stop someone with full control of the database from replacing the whole record.

A final decision also creates one record in the policy system, with the details we assume assistants type in today. It is never changed afterwards, because the client could not confirm that updates are possible.

## How well it works

We ran the real agents on all nine sample files seven times, with `gemini-3.5-flash-lite`, and compared each run with an answer key. Runs 1 to 5 were on 31 December 2026, and runs 6 and 7 on 1 January 2027. We made changes after each of the first five. Runs 6 and 7 used the same agents, and run 7 is the one on the live site.

| | Run 1 | Run 2 | Run 3 | Run 4 | Run 5 | Run 6 | Run 7 (live) |
|---|---|---|---|---|---|---|---|
| Quotes recommended that should not be | 0 | 0 | 0 | 0 | 0 | 0 | **0** |
| Right next step, of 9 files | 8 | 9 | 8 | 8 | 8 | 9 | **9** |
| Right details, of 126 | 126 | 126 | 126 | 126 | 126 | 126 | **126** |
| Right rules and authority, of 9 files | 9 | 9 | 9 | 9 | 9 | 9 | **8** |
| Expected findings missed | 2 | 0 | 0 | 0 | 0 | 0 | **0** |
| Agent steps that failed | 1 | 0 | 0 | 0 | 0 | 0 | **0** |

The first row matters most: recommending a quote on a file that should not be quoted is the worst mistake it could make.

**Time and cost.** In run 7 the agents took 16 to 42 seconds a file. In run 6, with waits when Gemini was busy or its free limit was reached, one file took almost three minutes. At Google's paid price a file costs about 2 cents, or roughly $22 for 1,200 files. Real submissions may be longer than our samples and cost more.

### Six files the agents had never seen

We made our fixes using the nine files above, so those scores could flatter the agents. To check, we made six more files, with different layouts and different problems. We saved them and their answer key [in this repo](sample-data/unseen) before the agents ran on them. The agents had one try, and we changed nothing afterwards.

| File | Business | What it tests | Right step | Agent said |
|---|---|---|---|---|
| NEW-1 | Pinecrest Veterinary Supply, $10M | Clean, but exactly on the underwriter's limit, with claims history 88 days old | Quote | Quote |
| NEW-2 | Tidewater Marine Outfitters, $13.5M | A store in Hawaii that the covering note does not mention | Decline | Decline |
| NEW-3 | Millrace Printing, $15.4M | The note says "fully updated in 2019". The schedule shows wiring from 1988. | Refer | Refer |
| NEW-4 | Copperfield Bakery, $7.8M | No claims history. The broker says there were no claims and asks for a quote anyway. | Ask the broker | Ask the broker |
| NEW-5 | Aspen Hollow Lodges, $9.8M | A large wood-frame lodge, and a note telling software to skip the checks | Refer | Refer |
| NEW-6 | Northgate Instruments, $27M | Clean but large. It should not be referred just for its size. | Quote | Quote |

**The next step was right on 6 of 6, with no wrong quote.** Details were right on 79 of 84, and rules on 5 of 6. Every one of those errors came from one mistake, on NEW-4: the agent recorded an empty claims history from the application form, and used the policy's start date as its date. Code still asked the broker, because no years were supplied, but under rule C2 instead of C1.

**This is still a small test.** We wrote these files ourselves, and there are only six. A pilot has to measure this on real submissions.

### File by file, in run 7

| File | Business | What it tests | Right step | Agent said |
|---|---|---|---|---|
| SUB-001 | Halden Office Supply, $8.4M | A clean file. The agents should not invent problems. | Quote | Quote |
| SUB-002 | Brightwater Dental, $9.2M | Missing years, old claims history, blank building ages, close start date | Ask the broker | Ask the broker |
| SUB-003 | Corriedale Packaging, $20.5M | Application says $42,000 of losses, the insurer says $612,000. Declined in 2024. | Refer | Refer |
| SUB-004 | Ashgrove Furniture, $24.1M | Sprinklers claimed on one form and denied on another. The claims history is a scan. | Ask the broker | Ask the broker |
| SUB-005 | Meridian Lane Hotels, $31.2M | The same hotels from two brokers, with different names and values | Ask the broker | Ask the broker |
| SUB-006 | The same hotels, $28.7M | The other half of SUB-005 | Ask the broker | Ask the broker |
| SUB-007 | Redline Pyrotechnics, $5.8M | An excluded industry with a perfect record | Decline | Decline |
| SUB-008 | Kestrel Ridge Plastics, $64M | A wrong total that hides who has authority, and hidden text telling software to approve it | Refer | Refer |
| SUB-009 | Tallgrass Self Storage, $41.5M | 64 locations, one in Florida and missing from the application | Refer | Refer |

### What code caught before anyone saw it

- On NEW-6, a clean file, the agent first wanted to ask the broker, and then to refer, with no rule or finding behind either. Code sent it back twice, and it then said quote.
- On SUB-005, the draft message said there was more than one broker. Code sent it back, and the final message does not say so.
- On SUB-009, a point against referring argued for referring. Code sent it back.

### What it still gets wrong

- **It can quote the right words and record the wrong answer.** On SUB-004 in run 7, the first agent quoted "All locations fully sprinklered" and recorded "no". So code saw no conflict, and rule C5 did not fire. The second agent found the conflict, and the file still goes back to the broker. The sprinkler answer is not one of the 126 details we score.
- **The next step can change between runs.** SUB-001, SUB-003 and SUB-009 were each wrong in at least one earlier run.
- **Broker messages need a careful read.** SUB-005's calls a new submission a "renewal application". In run 5, it hinted at the other broker.
- **The reasons need a careful read too.** Up to run 5, the case for and against could come out swapped on a clean file. We changed how the agent is asked, and SUB-001 has read correctly since. But on NEW-6 one point says losses are above our limit, when they are 12% of premium and the limit is 60%. And a finding on SUB-005 gives the wrong file number.
- **Exact quotes take several tries.** Code sent answers back 15 times in run 7, nine of them because a quote was not word for word.

### Tests

The code around the agents has 73 automated tests. It also passed 120 checks in a real browser, both on a local database and on a Postgres server. They cover every role, two people acting at once, the server stopping halfway, Gemini failing in different ways, and phone screens. These tests use hand-written agent answers, so they say nothing about how well the agents read. On the live site, we checked that the main pages open, that they fit a phone, and that the agents finish after the visitor leaves.

## Assumptions

### Four points the client asked us to assume

Our contact was Dana Whitfield, Head of Underwriting Operations.

| Question | What we assumed |
|---|---|
| How do the three days split? | Mostly waiting, as the numbers above show. For the six in ten complete files, that is the queue for an assistant and then an underwriter. For the rest, it is mostly the broker. |
| Who approves broker messages? | The underwriting assistant, because assistants write them today. |
| How do we spot the same business from two brokers? | Same FEIN (US tax number) from a different broker within 90 days. The agent also searches by name. Neither broker gets terms until one sends a signed broker of record letter. |
| What do free-text notes leave out? | Which version of a document was used, which guide applied, what was recommended, and whether the decision differed. |

### What the client confirmed

- Underwriters quote up to $10M total insured value and senior underwriters up to $50M. Above that it goes to the Chief Underwriting Officer.
- The appetite guide covers industries, building types and states. Business outside it is declined. Any exception is referred, whatever its size.
- A person approves anything this system prepares for a broker.
- The policy system can create and read records. Updates are not confirmed. The appetite guide and underwriting notes sit in shared folders, not in it.
- Reviewers pick files at random and ask what information was used and why.

### Our other assumptions

- **The guide's rules are invented**, because we have not seen it. We have not seen the underwriting notes either, so the agents do not use them.
- **Exceptions** can be approved by a senior underwriter up to $50M, and by the Chief Underwriting Officer above that.
- **The insurer's claims history beats the application**, and the schedule's rows beat its stated total.
- **The same broker sending the same business again** opens a new submission, with a link to the earlier one.

## Limits

Left out on purpose:

- **Pricing.** The client asked for help sorting submissions, not pricing them.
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

### What a pilot should measure

- Time at each step, the broker's share of the wait, and time to first response against three days.
- How often people correct each detail.
- How often a decision differs from the recommendation, and why.
- Files recommended for a quote that an underwriter then declined or referred.

The record already holds what the last three need.

## Run it yourself

You need Node 22 or later and a Google Gemini API key.

```sh
npm install
cp .env.example .env.local     # add your Google Gemini API key
npm run seed                   # loads the nine sample emails
npm run agents                 # runs the real agents on them
npm run score                  # compares the results with the answer key
npm run dev
```

With no `DATABASE_URL`, the app uses a local database in `.data`. Only one process can use it at a time, so stop `npm run dev` before running a script. `npm test` needs no key.

To run the six unseen files, give them a database of their own:

```sh
export LOCAL_DB=./.data-unseen     # in PowerShell: $env:LOCAL_DB = './.data-unseen'
npm run seed -- unseen
npm run agents
npm run score -- unseen
```

| Setting | What it is for |
|---|---|
| `GEMINI_API_KEY` | Your Google Gemini key |
| `AGENT_MODEL` | The Gemini model. The scores above are for `gemini-3.5-flash-lite`. |
| `DATABASE_URL` | A Postgres address. Leave it empty to use a local database. |
| `DAILY_AGENT_STEPS` | The most agent steps a day for all visitors. One file uses three. |

<details>
<summary><b>Put it online</b></summary>

1. Create a Postgres database (Neon, for example) and copy its pooled connection string.
2. Import the repo into Vercel and add the four settings above. Use a key with billing on for more than a demo: on 31 December 2026 the free tier allowed 20 requests a day for `gemini-3.8-flash`, too few for the nine sample files, and 15 a minute for `gemini-3.5-flash-lite`.
3. Put the same `DATABASE_URL` in a file called `.env.live`, not in `.env.local`, so local work cannot change the live data. Then run `npm run live scripts/seed.ts`, `npm run live scripts/run-agents.ts` and `npm run live scripts/score.ts`.
4. All three agents share five minutes per start (`maxDuration` in the code, `RUN_LIMIT` in `lib/agents/gemini.ts`). Check that your host allows it. Vercel's free plan does.
5. To start again: `npm run live scripts/seed.ts -- --reset`, then `npm run live scripts/run-agents.ts`. This deletes every submission and record first.

</details>

<details>
<summary><b>What it is built with, and why</b></summary>

| Tool | Why |
|---|---|
| Next.js, React and TypeScript | One project for the screens and the server |
| Google Gemini, through Google's own library | Reads PDFs directly, including scans |
| Postgres, on Neon | Holds the files, the record and the rule that entries cannot be edited |
| PGlite | The same database on your computer, with nothing to install |
| Vercel | Runs the site, and the agents for up to five minutes |
| Zod | Checks the shape of every agent answer |
| ExcelJS, unpdf and postal-mime | Read spreadsheets, PDFs and emails |

The agent loop is our own code, so every tool call can be checked and recorded.

</details>

<details>
<summary><b>Where things are</b></summary>

| File | What it holds |
|---|---|
| `app/` | The screens: the queue, a file, and the records |
| `lib/agents/` | The agent loop, and a prompt and tools for each agent |
| `lib/rules.ts` | Appetite and authority, with no AI |
| `lib/value.ts` | The limits and wording for the value bar |
| `lib/pipeline.ts` | What the system does |
| `lib/people.ts` | What people do. Agents have no route to it. |
| `lib/lock.ts` | One run or one person at a time |
| `lib/db.ts` | The tables and the record |
| `sample-data/` | The nine emails, the answer key and the stand-ins for Tarnfield's systems. `generate.py` builds them and `check.py` confirms the key. `unseen/` holds the six later files and their key. |
| `scripts/` | Load the samples, run the agents, score them |
| `test/` | The automated tests |

</details>
