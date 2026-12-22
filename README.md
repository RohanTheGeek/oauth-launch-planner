# OAuth launch planner

What does it take to get an OAuth app approved? The answer depends on who needs to connect. Pick an app and an audience (your team, a few customers, or anyone) and get a plan: each step, who does it, where you wait, what to submit, and what the provider does not say.

If the app is not in the library, an agent researches it live from the provider's own pages.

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
5. Failed claims go back to the agent once. Anything that still fails is removed. An approval verdict that loses its evidence becomes "Not confirmed".

The progress list shows only things that have happened. Nothing in it is timed or simulated.

## Choices

- **One agent, not several.** The work is one line of research, and one event log is easier to trust.
- **Gaps are shown.** Providers often publish no review time. The guide says so and gives a next step.
- **Page text is treated as data.** The reader refuses private addresses, and stops when a site refuses it.
- **Spending is limited.** 3 live runs per visitor and 15 per day by default, and each run stops within 5 minutes.
- **Fallback model.** If a safety filter declines a request, the API retries it on Anthropic's default fallback model. The guide data records which model answered.

## Tested

Seven live research runs and a test of the second check are in [evals](evals/README.md), with what went wrong and what changed.

## Limits

- Nobody has followed these steps in a real provider account.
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
