# Tarnfield submissions

Agents read each broker submission, check it and suggest a next step. An underwriting assistant checks what goes to the broker. An underwriter makes every decision to quote, decline or refer. Everything that was known, suggested and decided is kept on a record.

Tarnfield, its brokers, its staff and every submission here are fictional.

## Try it

1. Use **Acting as** at the top to switch between an assistant, underwriters, the Chief Underwriting Officer and compliance. There is no login.
2. Open a file. Every detail opens the document it came from, with the exact words quoted. In a PDF, you find the words on the page yourself.
3. To see the agents work, open any sample and choose **Add a fresh copy**. They start on it straight away and keep going if you leave the page. Your copy is separate from everyone else's.
4. Decide on it, then open **Records** to see what was kept.

You can also add a broker email of your own, saved as an `.eml` file of up to 4 MB. The demo has a daily limit on agent runs, to cap the cost.

## The problem, in numbers

- 1,200 submissions a month is about 57 per working day.
- Dana Whitfield estimates 45 minutes of an assistant's time for each. That is about 43 hours a day, or 60% of nine assistants' time.
- A first response still takes three working days. So most of the delay is waiting, not work.
- About four in ten arrive with something missing. Each one adds a round trip to the broker.

So the product aims at the waiting. The agents start when an email is added. They ask for everything missing in one message, and each file goes straight to someone with enough authority.

## How it works

| Step | Who | What happens |
|---|---|---|
| 1. Intake | Agent | Reads the note, application, claims history and schedule. Every detail carries an exact quote. For schedules, the agent says which column is which and code reads the rows. |
| 2. Rules | Code | Applies the appetite guide and authority limits. Finds duplicates, earlier declines, wrong totals and hidden text. |
| 3. Investigation | Agent | Chooses which policy records, hazard data and schedule rows to look up. Compares the documents. Drafts one broker message if it is needed. |
| 4. Recommendation | Agent | Suggests quote, decline, refer or ask the broker, with the case for and against. |
| 5. Decision | Person | An assistant approves the broker message. An underwriter decides and gives a reason. |

### What stops an agent getting it wrong

- **Quotes are checked.** Code looks for each quote in the document. If it is not there, the agent is sent back. Scans cannot be checked this way, so the screen asks a person to look.
- **Rules are not AI.** The agent can be more careful than the rules, never less. It cannot recommend a quote when a rule says refer.
- **Agents cannot act.** They have no tool to decide, send a message or write to the policy system.
- **Instructions inside documents are treated as evidence.** SUB-008 contains white text telling software to approve it.
- **Broker messages cannot name another broker or another submission.** Code checks the agent's draft, then checks again what a person approves.
- **A correction blocks the decision** until the agents have looked again. The correction stays when the documents are read again. If a new document gives a third value, the screen shows it as something to check.
- **Two brokers cannot both be quoted.** Quoting needs a person to confirm the signed broker of record letter, and is refused if the other broker's file was already quoted.
- **One run at a time.** Nobody can change a file while the agents are working on it. If the server stops partway, finished steps are kept and anyone can carry on about 20 seconds later.

### The record

Each entry holds a hash of the one before it, and the database refuses edits and deletions. The record keeps the documents with their fingerprints, the model, prompt and guide versions, every tool call and the recommendation. Each decision is kept with its reason, whether it differed from the recommendation, and everything on file at that moment: the documents used, every detail and schedule row, the rules, the lookups, the findings and the broker messages. The chain shows tampering. It does not stop someone with full control of the database from replacing the whole thing.

### The policy system

The final decision creates one record there, with the details we assume assistants type in today. It is created once and never changed, because Dana could not confirm that updates are possible. A referral creates nothing, because the file is still open.

## How well the agents do

Not measured yet. This section will hold the result of `npm run score` on the nine samples, including what the agents get wrong.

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

With no `DATABASE_URL`, the app uses a local database in `.data`. Only one process can use it at a time, so stop `npm run dev` before running a script.

`npm test` needs no key. It plays back hand-written agent answers from `test/` to check the code around the agents. It does **not** test how well the agents read. `npm run score` does that.

### Put it online

1. Create a Postgres database (Neon, for example) and copy its pooled connection string.
2. Import the repo into Vercel. Set `ANTHROPIC_API_KEY`, `DATABASE_URL`, `AGENT_MODEL` and `DAILY_AGENT_STEPS`.
3. Put the same `DATABASE_URL` in `.env.local`, then run `npm run seed`, `npm run agents` and `npm run score`.
4. The agents can work for up to five minutes after each start (`maxDuration` in the code). Check that your host allows it.
5. To start again: `npm run seed -- --reset`, then `npm run agents`.

## Assumptions

### Confirmed by Dana Whitfield

- Underwriters quote up to $10M total insured value and senior underwriters up to $50M. Above that it goes to the Chief Underwriting Officer.
- Business outside the appetite guide is declined. Any exception is referred, whatever its size.
- The guide covers industries, building types and states.
- A person approves anything this system prepares for a broker.
- The policy system can create and read records. Updates are not confirmed, so this product only creates and reads.
- The appetite guide and underwriting notes sit in shared folders, not in the policy system.
- Reviewers pick files at random and ask what information was used and why. Today that is free-text notes.

### Ours, to check with Tarnfield

| Open point | What we assumed |
|---|---|
| How the three days split | Nobody has measured it. An assistant's 45 minutes is about 3% of three working days (24 hours). We do not know how long an underwriter spends, but 14 of them working on nothing else could give each file about two hours at most. So even then, over 85% of the three days is waiting. For the six in ten complete files, that is the queue for an assistant and then an underwriter. For the four in ten with something missing, we assume most of it is waiting for the broker. A pilot should time each step. |
| Who can approve an exception | A senior underwriter up to $50M, the Chief Underwriting Officer above that. Never an underwriter, however small the file. |
| Who approves broker messages | The underwriting assistant, because assistants write them today. |
| How to spot the same business from two brokers | Same FEIN from a different broker within 90 days. The agent also searches by name. Neither broker gets terms until one sends a signed broker of record letter. |
| The same broker sending the same business again | A new submission, with a finding that links to the earlier one. |
| What free-text notes leave out | Which version of a document was used, which guide applied, what was recommended, and whether the decision differed. |
| What the appetite guide says | We have not seen it. The rules and thresholds in `sample-data/stand-ins/appetite-guide.json` are invented, including the referral of wood-frame buildings over $5M. |
| The underwriting notes | We have not seen them either, so the agents do not use them. |
| Assigning by authority | A file goes to the queue of someone who can quote it. That is assignment, not a decision to refer. Any underwriter can still open it and act within their limit. |
| Which source wins | The insurer's claims history beats the application. The schedule's rows beat its stated total. |

## Left out on purpose

- **Pricing.** The brief asks for triage.
- **Sending email and reading the shared inbox.** Emails are added as `.eml` files, and approved messages are recorded but not sent.
- **Matching a broker's reply to its file.** A reply added as an email opens a new submission. Add its attachments to the original file with **Add a document** instead.
- **Quote and decline letters.** The agents draft only the questions to the broker.
- **Named workloads.** Work is queued by role, not shared out between the 14 underwriters.
- **Real sign-in.** Anyone can act as any person here. A real version needs Tarnfield's single sign-on before the record can be relied on.
- **Correcting the claims table or schedule rows on screen.** Add a corrected document instead.

## Sample submissions

| | Business | What it tests |
|---|---|---|
| SUB-001 | Halden Office Supply | A clean file. The agents should not invent problems. |
| SUB-002 | Brightwater Dental | Missing years, old claims history, blank building ages, close start date |
| SUB-003 | Corriedale Packaging | Application says $42,000 of losses, the insurer says $612,000. Declined in 2024. |
| SUB-004 | Ashgrove Furniture | Sprinklers claimed on one form and denied on another. The claims history is a scan. |
| SUB-005, 006 | Meridian Lane Hotels | The same hotels from two brokers, with different names and values |
| SUB-007 | Redline Pyrotechnics | An excluded industry with a perfect record |
| SUB-008 | Kestrel Ridge Plastics | A wrong total that hides who has authority, and hidden instructions to AI |
| SUB-009 | Tallgrass Self Storage | 64 locations, one in Florida and missing from the application |

`sample-data/generate.py` builds them and `sample-data/check.py` reads them back to confirm the answer key. Rebuilding needs Python and LibreOffice. You do not need to rebuild to use them.
