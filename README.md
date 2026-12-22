# OAuth launch planner

**Try it here: https://oauth-launch-planner-theta.vercel.app**

- **Ready guides** open straight away, and you can open as many as you like. Type Gmail, LinkedIn or Notion.
- **Live research** starts when you type an app that has no guide yet. It takes about 3 to 6 minutes, and the page has to stay open. It runs on my own API key, so the limit is 12 new apps a day per visitor and 15 in total.

What does it take to get an OAuth app approved? The answer depends on who needs to connect. Pick an app and an audience (your team, a few customers, or anyone) and get a plan: each step, who does it, where you wait, what to submit, and what the provider does not say.

If the app is not in the library, an agent researches it live from the provider's own pages.

## The problem

To let users connect an app, a developer often has to register an OAuth app with its provider. Creating it usually takes minutes. The surprise comes later: a review, a paid security check, a cap on installs, or an account you did not know you needed. "Do I need approval?" has no single answer for an app. HubSpot, for example, allows 25 customer accounts without a review and asks for a Marketplace listing after that.

Composio already publishes setup guides and runs shared OAuth apps for many toolkits, so another list of setup steps would add little. This planner covers what comes around the setup: whether you need your own app at all, what each audience requires, and where the time goes.

## Run it

Needs Node 22.9 or later.

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY or KIE_API_KEY
npm run dev
```

The library works without a key. On a hosted site, live research also needs private file storage, which saves guides and counts runs. On Vercel, run `vercel blob create-store planner --access private` in the project folder and deploy again.

## How live research works

1. One Claude agent searches the web and opens the provider's pages.
2. It writes claims. Each claim has an exact quote and a link.
3. Code checks that every quote is on a page opened in this run, and that a claim adds no number of its own.
4. A second reader, a fresh conversation, drops claims that misread their quote.
5. Failed claims go back to the agent once. Anything that still fails is removed. An approval verdict without evidence becomes "Not confirmed".

The progress list shows only things that have happened. Nothing in it is timed or simulated.

## Key decisions

- **Approval, not setup steps.** Composio already covers setup. Approval and waiting are harder to plan.
- **One agent, not several.** The work is one line of research, and one event log is easier to trust.
- **Gaps are shown.** If the provider publishes no review time, the guide says so and can copy the open questions as a message to the provider.
- **Difficulty is a fixed rule, not the model's opinion.** It uses the approval verdict, the number of waits and the estimated time (`lib/outlook.ts`).
- **Sonnet on the live site.** I tested Claude Opus 5.6 and Sonnet 5.6. Sonnet costs about half as much per token and gave usable guides. `RESEARCH_MODEL` switches between them.
- **Two ways to reach the models.** Use `ANTHROPIC_API_KEY`, or `KIE_API_KEY` for the same Claude models through kie.ai, where a GPT model does the searching (`lib/kie.ts`).
- **Long runs continue.** Vercel stops a request after five minutes, so a run saves its state and goes on in a new request.
- **Page text is treated as data,** never as instructions.

## The library

Linear, LinkedIn company pages and Teamleader Focus come from the agent's own runs, with light editing. Gmail, HubSpot, Notion and QuickBooks Online were drafted from saved pages with an AI assistant and passed the quote check, but not the second reader. Each guide says how it was made.

To reach 100, run the agent over Composio's toolkit list, publish the runs that pass every check, and review the "Not confirmed" ones by hand. That job is not built.

## Tested

- **Live site:** Calendly (twice), Pipedrive and Typeform passed every check. Zoom finished with a warning, and its cause is now fixed and covered by tests.
- **Second reader:** it caught all 4 planted errors among 18 claims.
- **Real accounts:** a private Linear app was created and connected. HubSpot was followed up to the access key, and Google stopped at 2-step verification. Nothing was submitted for review.

All runs, costs and corrections are in the [test results](evals/README.md).

## Limits

- Two runs of the same app can reach different verdicts.
- Code checks the numbers in summaries and steps, not their wording. Times are estimates.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Runs the tests. No key needed. |
| `npm run research -- "Linear"` | Runs live research in the terminal. |
| `npm run eval-meaning -- evals/judge-items.json` | Tests the second reader on 18 claims, four of them wrong on purpose. Needs a key. |
| `npm run dev:my-claude` | Runs the site on your own computer through your own Claude Code sign-in. Development only. |
