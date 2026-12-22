# OAuth launch planner

What does it take to get an OAuth app approved? The answer depends on who needs to connect. Pick an app and an audience (your team, a few customers, or anyone) and get a plan: each step, who does it, where you wait, what to submit, and what the provider does not say.

If the app is not in the library, an agent researches it live from the provider's own pages.

## The problem

To let users connect an app, a developer often has to register an OAuth app with its provider. Creating it usually takes minutes. The surprise comes later: a review, a paid security check, a cap on installs, or an account you did not know you needed. "Do I need approval?" has no single answer for an app. HubSpot, for example, allows 25 customer accounts without a review and asks for a Marketplace listing after that.

Composio already publishes setup guides and runs shared OAuth apps for many toolkits, so another list of setup steps would add little. This planner covers what comes around the setup: whether you need your own app at all, what each audience requires, and where the time goes.

## Run it

Needs Node 22.9 or later.

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY
npm run dev
```

The library works without a key. On a hosted site, live research also needs an Upstash Redis database, which saves guides and counts runs.

## How live research works

1. One Claude agent searches the web and opens the provider's pages.
2. It writes a draft made of claims. Each claim has an exact quote and a link.
3. Code checks that every quote is on a page opened in this run, and that a claim adds no number of its own.
4. A second model, which cannot see the first one's reasoning, reads the text around each quote and drops claims that misread it.
5. Failed claims go back to the agent once. Anything that still fails is removed. An approval verdict that loses its evidence becomes "Not confirmed". If time runs out during the repair, the claims that passed are kept and the guide says it was cut short.

The progress list shows only things that have happened. Nothing in it is timed or simulated.

## Choices

- **One agent, not several.** The work is one line of research, and one event log is easier to trust.
- **Gaps are shown.** Providers often publish no review time. The guide says so, gives a next step, and can copy the open questions as a message to the provider.
- **Difficulty is a fixed rule, not the model's opinion.** It uses the approval verdict, the number of waits and the estimated time (`lib/outlook.ts`).
- **Page text is treated as data.** The reader refuses private addresses, and stops when a site refuses it.
- **Spending is limited.** 3 live runs per visitor and 15 per day by default, and each run stops within 5 minutes.
- **Fallback model.** If a safety filter declines a request, the API retries it on Anthropic's default fallback model. The guide data records which model answered.

## Where the library guides come from

Linear, LinkedIn company pages and Teamleader Focus are unedited results of the agent's own runs, apart from shorter titles. Gmail, HubSpot, Notion and QuickBooks Online were drafted from saved pages with an AI assistant and passed the same quote check, but not the second check. Every guide says which kind it is.

To reach 100, run the agent over Composio's toolkit list, publish only runs whose checks pass, and spend human time on "Not confirmed" verdicts and on guides whose quotes no longer match their pages. That job is not built.

## Tested

Seven live research runs and a test of the second check are in [evals](evals/README.md), with what went wrong and what changed.

## Limits

- Only the first steps for Gmail and HubSpot were tried in real accounts. For Linear, one private test app was created and connected to its own workspace. Each guide says how far that got. Nothing was submitted for review.
- The live path on the website has not yet run with a real model. The runs in `evals` used the same agent through Claude Code.
- Hands-on times are estimates.
- Claude Opus 5.6 needs an Anthropic organization that allows 30-day data retention.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Runs the tests. No key needed. |
| `npm run research -- "Linear"` | Runs live research in the terminal. |
| `npm run my-claude -- research "Linear"` | Runs the same research through Claude Code on your own computer, with your own sign-in. For your own testing only. Set `CHROMIUM_PATH` to read pages that need a browser. |
| `npm run my-claude -- judge evals/judge-items.json` | Tests the second check on 18 claims, four of them wrong on purpose. |
| `npm run build-guide -- <slug> <folder>` | Checks a prepared draft against saved pages and adds it to the library. |
| `npm run eval-meaning -- <wrong> <right>` | Measures the second check on claims that are wrong on purpose. Uses the API. |
