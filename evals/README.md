# Live test results, 22 December 2026

These are real model runs, made through Claude Code on a Raspberry Pi (`npm run my-claude`). Claude Code adds its own instructions and uses its own web search, so the times are not the website's times. No API cost was measured.

## Does the second check catch misreadings?

`judge-items.json` holds 18 claims about LinkedIn. Each has a real quote, but four misread it. Example: "Community Management review can take up to 30 business days" quotes a sentence about a different API.

One run on Claude Sonnet 5.6 caught **4 of 4** misread claims and kept **14 of 14** correct ones. This is a small set from one provider.

## Research runs

| Run | App | Model | Time | Claims kept | Gaps listed | Approval: my team / few customers / anyone |
|---|---|---|---|---|---|---|
| 2 | Linear | Sonnet 5.6 | 89 s | 32 | 6 | unknown / unknown / unknown |
| 3 | Teamleader Focus | Sonnet 5.6 | 84 s | 13 | 8 | none / unknown / needed |
| 4 | LinkedIn company pages | Sonnet 5.6 | 110 s | 39 | 4 | needed / needed / needed |
| 5 | Teamleader Focus, after fixes | Sonnet 5.6 | 264 s | 27 | 7 | none / needed / needed |
| 6 | Linear, after fixes | Sonnet 5.6 | 158 s | 32 | 5 | none / none / none |
| 7 | Teamleader Focus, after fixes | Opus 5.6 | 186 s | 28 | 8 | none / unknown / needed |
| 8 | LinkedIn company pages, after fixes | Opus 5.6 | 122 s | 44 | 5 | needed / needed / needed |

The full results are in `runs/`.

### Quality check runs

These came later the same day, on Claude Opus 5.6 through Claude Code, with the normal second check. A separate Claude session made them to find problems, and their full results are not in this repo. Some went through the website itself, with Claude Code in place of the API.

| App | Result |
|---|---|
| Todoist | 146 s, 37 claims kept, no repair. No approval for any group |
| OpenWeather | 148 s with one repair, 23 claims kept. It correctly says that OAuth is not available and to use an API key |
| Google | 133 s, 45 claims kept. It wrongly marked the security assessment as optional |
| Google, after that fix | 154 s, 53 claims kept. The assessment is required, and its title says who needs it |
| Salesforce, before the fixes | 258 s with one repair, 28 claims kept. It wrongly said "No approval", because each customer could register an app of their own |
| Salesforce, after the first fixes | 236 s, 36 claims kept. "Not confirmed" for any customer |
| Salesforce, after more fixes | 337 s with one repair, 37 claims kept. The website would have stopped at 280 s and kept the first draft |
| Flurbnax CRM (made up) | No guide, as intended. After a fix, the message on the website says that nothing could be confirmed |
| Calendly, on the website | 180 s with live progress. Asking again by name opened the saved guide |
| Airtable, on the website | The guide was saved although the visitor had left |
| Pipedrive, from its web address | 201 s, 41 claims kept |

### Runs on the live site

These went through the public site, with the models reached through kie.ai. Costs are estimates at kie.ai's prices. The Opus costs leave out the second check.

| App | Model | Time | Cost | Result |
|---|---|---|---|---|
| Calendly | Opus 5.6 | 265 s | not logged | Passed every check |
| Calendly | Opus 5.6 | 336 s | $0.38 | Passed every check |
| Pipedrive | Opus 5.6 | 210 s | $0.43 | Passed every check |
| Zoom | Sonnet 5.6 | 204 s | $0.30 | 67 claims kept. The repaired guide left out some fields, so the site used the first draft with a warning. Fixed since, and covered by tests |
| Typeform | Sonnet 5.6 | 179 s | $0.19 | 24 claims kept. Passed every check |

Earlier runs that day failed and led to fixes: Vercel's five-minute limit, a rejected conversation, and a second check that kie.ai answered with errors. The recovery steps for the last two are tested only against a stand-in.

## What the runs changed

- **Too cautious on approval.** Run 2 read that a Linear app can be set to public, but would not say that no approval is needed. The instructions now define "none", "needed" and "unknown". Run 6 gives an answer.
- **Pages that need a browser.** Run 3 could not open Teamleader's developer pages. The test command can now use a local Chromium, and the website can use Firecrawl. Claims went from 13 to 27.
- **"No approval" for the wrong reason.** In a later quality check, a Salesforce run said that any customer could connect without approval, because each could register an app of their own. The agent must now say whose app a route uses, and code turns that case into "Not confirmed".

## Which model

Opus 5.6 is the default in the code. The live site was switched to Sonnet 5.6 later that day to halve the cost. Both of its drafts passed every check the first time, while both Sonnet 5.6 runs after the fixes needed a repair. Two runs each is too few to call this settled. Sonnet costs half as much per token and also gave usable guides, so `RESEARCH_MODEL` switches to it.

## Reading the claims by hand

Claude, not a person, read all 215 kept claims next to their quotes. None contradicted its quote. One went further than its quote: in run 2, claim c16 names five kinds of permission, but the quote covers one.

## What to keep in mind

- **Two good runs can disagree.** For a few Teamleader customers, run 5 says "needed" and run 7 says "unknown". Run 5 opened a help page saying that you publish on the Marketplace to reach other customers. Run 7 did not open it. Both say the pages do not settle whether a pilot can use an unpublished integration. We checked that page again and the library uses run 5: publishing is the only way the pages show for reaching other customers, which is what "needed" means here. The open question stays in the guide.
- **Verdicts can change between runs.** For any customer, three Salesforce runs said "none", "unknown" and "none". Some rules changed between the first and the last. The last one rests on a different way in, one package that the developer registers once, and a Salesforce page about installing unreviewed packages supports it.
- **A dropped claim can leave a trace.** Code removes the claim, but its meaning can survive in the summary, because only numbers are checked there. This happened in the Calendly run, about refresh tokens.
- **Time estimates vary.** Two runs gave 480 and 960 minutes for the same step.
- **Repairs cost time.** In run 5, seven correct-looking claims were sent back and passed on the second try. Later runs record the reasons.
- **Quotes were checked by code during each run.** They show that the words are on the page. They do not show that a provider's page is up to date.
- After these runs, the agent's instructions gained rules for apps without OAuth, names that fit several products, runs that are cut off, optional steps, and numbers in its own wording. The quality check runs used them.

## Setup attempts

All on 22 December 2026, in the account owner's own browser. The owner did every sign-in.

| Provider | How far it got | What changed in the guide |
|---|---|---|
| Google Cloud | Blocked before the first setup page, because the account had no 2-step verification | The Gmail guide now starts with it, from Google's own page |
| HubSpot | The Development area of a new free account, up to the access key | The guide now says that the tool needs a personal access key and that a person creates it. This answered the open question about who can create an app |
| Linear | The whole private path: app created, workspace connected with PKCE and no client secret, one read, token refreshed, access revoked | Nothing had to be corrected. The guide now lists what the form asks for |

The guides list what was seen and what was not tried.
