# OAuth launch planner

**Try it here: https://oauth-launch-planner-theta.vercel.app**

- **Ready guides** open straight away, and you can open as many as you like. Type Gmail, LinkedIn or Notion.
- **Live research** starts when you type an app that has no guide yet. It takes about 3 to 6 minutes, and the page has to stay open.
- Live research runs on my own API key, so it is limited to 12 new apps a day per visitor and 15 a day for the whole site. The count resets at 00:00 UTC. To go past that, run it on your own computer with your own key (see [Run it](#run-it)).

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
2. It writes a draft made of claims. Each claim has an exact quote and a link.
3. Code checks that every quote is on a page opened in this run, and that a claim adds no number of its own. Numbers in the summary, headlines and steps must be in a quote too.
4. A second reader, a fresh conversation that cannot see the first one's reasoning, reads the text around each quote and drops claims that misread it.
5. Failed claims go back to the agent once. Anything that still fails is removed. An approval verdict that loses its evidence, or rests only on forum posts, becomes "Not confirmed". So does "No approval" when each customer would have to register an app of their own. A summary or headline with an unsupported number is replaced by plain text built from the verdicts.
6. If not one claim passes, there is no guide. If the repair does not finish or the second check cannot run, the guide says so at the top, and the next person who asks for the app gets a new run.

The progress list shows only things that have happened. Nothing in it is timed or simulated.

## Choices

- **One agent, not several.** The work is one line of research, and one event log is easier to trust.
- **Gaps are shown.** Providers often publish no review time. The guide says so, gives a next step, and can copy the open questions as a message to the provider.
- **Difficulty is a fixed rule, not the model's opinion.** It uses the approval verdict, the number of waits and your own estimated time (`lib/outlook.ts`). Steps you can launch without, such as an optional listing, are not counted. Steps that only some apps need, such as a security assessment for reading mail, are shown as an extra on top.
- **A website can match the library.** An exact name or site opens the guide. Another page or subdomain, such as `developers.notion.com`, offers it before starting a paid run.
- **Page text is treated as data.** The reader refuses private addresses, and stops when a site refuses it.
- **Spending is limited.** By default the limit is 3 live runs per visitor and 15 per day in total. The live site allows 12 per visitor, so that people who share a connection don't block each other. A run has fixed limits on searches, pages and steps. A host such as Vercel stops a request after five minutes, so a long run saves its state and goes on in a new request. The page asks for that, so it has to stay open. A dropped connection or a reply in a broken format is sent again once.
- **Which model.** The live site researches with Claude Sonnet 5.6 (`RESEARCH_MODEL`), at half the price of Opus 5.6, which is the default in the code. Sonnet also does the second check, so the two readers share a model but not a conversation. In the [test runs](evals/README.md), Sonnet needed more repairs than Opus.
- **Fallback model.** If a safety filter declines a request, the API retries it on Anthropic's default fallback model. The guide data records which model answered. This works only with Anthropic's own API.
- **Two ways to reach the models.** With `ANTHROPIC_API_KEY`, Anthropic also runs the web searches. With `KIE_API_KEY`, the same Claude models come from kie.ai, a reseller, and a GPT model on the same key does the searching (`lib/kie.ts`). In both cases a quote counts only if it is on a page that the site opened itself.

## Where the library guides come from

Linear, LinkedIn company pages and Teamleader Focus are results of the agent's own runs. They were edited by hand afterwards: some titles are shorter, optional steps are marked, and a review added steps, warnings and one open question that rest on facts the runs had already kept. Gmail, HubSpot, Notion and QuickBooks Online were drafted from saved pages with an AI assistant and passed the same quote check, but not the second check. The end of each guide says which kind it is.

To reach 100, run the agent over Composio's toolkit list, publish only runs whose checks pass, and spend human time on "Not confirmed" verdicts and on guides whose quotes no longer match their pages. That job is not built.

## Tested

Live research runs with the real model and a test of the second check are in [evals](evals/README.md), with what went wrong and what changed.

## Limits

- Three setups were tried in real accounts. Gmail was blocked before the first setup page. HubSpot was followed up to the access key. For Linear, one private test app was created and connected to its own workspace. Those three guides say what was seen. Nothing was submitted for review.
- On the hosted site, three runs on 2026-12-22 passed every check: Calendly twice and Pipedrive once, all on Opus 5.6. The site was switched to Sonnet afterwards. Its first full run, for Zoom, kept 67 claims in 3.4 minutes for an estimated $0.30, but the repaired guide left out some fields, so the site used the first draft with a warning. That case is now handled. The next Sonnet run, for Typeform, finished in 3 minutes for an estimated $0.19 with 24 claims, passed every check and shows no warning. Its log does not say whether a repair was needed, so the fix itself is proven only by tests. The Opus runs took 3.5 to 5.6 minutes. The two whose use was logged cost an estimated $0.38 and $0.43 at kie.ai's prices, without the second check, which is not counted. Earlier runs that day failed and led to fixes: Vercel's five-minute limit, a rejected conversation, and a second check that kie.ai answered with errors. The recovery steps for the last two are tested only against a stand-in, because the errors have not come back.
- Two runs of the same app can reach different verdicts. If a run cannot finish its repair, the site keeps the first draft if it has checked facts, and says so at the top.
- The summary, headlines and steps are the AI's own words. Code checks the numbers in them, not their meaning. Numbers in names, such as TLS 1.2, are not checked. Number words count only before a unit, as in "two weeks", so a tally such as "two reviews" is not checked.
- Hands-on times are estimates.
- Claude Opus 5.6 needs an Anthropic organization that allows 30-day data retention.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Runs the tests. No key needed. |
| `npm run dev:my-claude` | Runs the site on your own computer with live research through your own Claude Code sign-in, so no key is needed. It works only in development mode and never in a hosted copy. |
| `npm run research -- "Linear"` | Runs live research in the terminal. |
| `npm run my-claude -- research "Linear"` | Runs the same research through Claude Code on your own computer, with your own sign-in. For your own testing only. Set `CHROMIUM_PATH` to read pages that need a browser. |
| `npm run my-claude -- judge evals/judge-items.json` | Tests the second check on 18 claims, four of them wrong on purpose. |
| `npm run build-guide -- <slug> <folder>` | Checks a prepared draft against saved pages and adds it to the library. The folder is not in this repo, because it holds copies of the providers' pages. |
| `npm run eval-meaning -- evals/judge-items.json` | The same test through the API. Needs a key. |
