import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyGuide } from "../lib/guide.ts";
import { QUESTIONS } from "../lib/questions.ts";
import { makeDraft, makePage, official } from "./fixtures.ts";

test("passes a guide whose quotes, routes and gaps are all in order", () => {
  const r = verifyGuide(makeDraft(), [official]);
  assert.deepEqual(r.problems, []);
  assert.equal(r.claims.length, 2);
  assert.equal(r.claims[0]?.evidence, "documented");
});
test("labels a claim from any other site as reported, including a lookalike domain", () => {
  for (const url of ["https://forum.example.org/t/1", "https://notacme.com/oauth"]) {
    const d = makeDraft(); d.claims[0]!.sourceUrl = url;
    assert.equal(verifyGuide(d, [official, makePage(url, official.text)]).claims[0]?.evidence, "reported");
  }
});
test("drops a claim citing a page that was never read", () => {
  const d = makeDraft(); d.claims[0]!.sourceUrl = "https://docs.acme.com/invented";
  const r = verifyGuide(d, [official]);
  assert.equal(r.claims.length, 1);
  assert.equal(r.rejected[0]?.reason, "page_not_read");
});
test("matches a source by the address first asked for, or with a different fragment", () => {
  const d = makeDraft(); d.claims[0]!.sourceUrl = "https://old.acme.com/oauth#create";
  assert.equal(verifyGuide(d, [{ ...official, requestedUrl: "https://old.acme.com/oauth" }]).claims[0]?.sourceUrl, official.url);
});
test("turns a question whose only claim failed into not found, never into silence", () => {
  const d = makeDraft(); d.claims[0]!.quote = "Create it by calling our friendly sales team";
  const r = verifyGuide(d, [official]);
  assert.ok(r.notFound.some((n) => n.question === "create_app" && n.nextStep.length > 0));
});
test("reports a question the guide skipped", () => {
  const r = verifyGuide(makeDraft({ notFound: [] }), [official]);
  assert.equal(r.problems.length, QUESTIONS.length - 2);
  assert.equal(r.notFound.length, QUESTIONS.length - 2);
});
test("keeps a stated gap even when another claim partly answers the same question", () => {
  const d = makeDraft(); d.notFound.push({ question: "create_app", nextStep: "Ask about the enterprise version" });
  assert.ok(verifyGuide(d, [official]).notFound.some((n) => n.nextStep === "Ask about the enterprise version"));
});
test("drops a claim that the meaning check says misreads its quote", () => {
  const r = verifyGuide(makeDraft(), [official], new Map([["c1", "The quote is about something else"]]));
  assert.deepEqual(r.claims.map((c) => c.id), ["c2"]);
  assert.equal(r.rejected[0]?.reason, "misread");
  assert.match(r.problems.join(), /about something else/);
});
test("shows approval as unknown when the evidence for it was dropped", () => {
  const d = makeDraft(); d.claims[1]!.quote = "Review is required for every single company";
  const r = verifyGuide(d, [official]);
  assert.equal(r.routes.my_team.approval, "none");
  assert.equal(r.routes.anyone.approval, "unknown");
  assert.match(r.problems.join(), /anyone/);
});
test("replaces the wording of a route whose verdict lost its evidence", () => {
  const d = makeDraft(); d.claims[1]!.quote = "Review is required for every single company"; d.routes.anyone.headline = "Review is needed";
  const g = verifyGuide(d, [official]);
  assert.doesNotMatch(g.routes.anyone.headline, /Review is needed/);
  assert.match(g.summary, /For any customer, the pages do not settle/);
});
test("removes dropped claims from stages and the submission pack", () => {
  const d = makeDraft({ submissionPack: [{ item: "Screen recording", claimIds: ["c1", "c2", "ghost"] }] }); d.claims[0]!.quote = "Create it by calling our friendly sales team";
  const r = verifyGuide(d, [official]);
  assert.deepEqual(r.routes.my_team.stages[0]?.claimIds, []);
  assert.deepEqual(r.submissionPack, [{ item: "Screen recording", claimIds: ["c2"] }]);
});
test("drops a submission item that has no evidence left", () => {
  assert.deepEqual(verifyGuide(makeDraft({ submissionPack: [{ item: "Blood sample", claimIds: [] }] }), [official]).submissionPack, []);
});
test("rejects two claims that share an id", () => {
  const d = makeDraft(); d.claims[1]!.id = "c1";
  assert.match(verifyGuide(d, [official]).problems.join(), /same id/);
});
test("labels a forum answer as reported, even on the provider's own domain", () => {
  const forums = ["https://help.acme.com/s/question/123/how-long", "https://community.acme.com/t/how-long/9", "https://support.acme.com/mail/thread/55",
    "https://trailhead.acme.com/trailblazer-community/feed/0D5KX00000pNxl60AC", "https://devforum.acme.com/t/review/8"];
  for (const url of forums) {
    const d = makeDraft();
    d.claims[0]!.sourceUrl = url;
    assert.equal(verifyGuide(d, [official, makePage(url, official.text)]).claims[0]?.evidence, "reported", url);
  }
  for (const doc of ["https://docs.acme.com/marketing/community-management-review", "https://docs.acme.com/marketing/community-management/overview", "https://docs.acme.com/security-questions"]) {
    const d = makeDraft();
    d.claims[0]!.sourceUrl = doc;
    assert.equal(verifyGuide(d, [official, makePage(doc, official.text)]).claims[0]?.evidence, "documented", doc);
  }
});
test("does not say an app lacks OAuth without evidence", () => {
  const oauth = { support: "not_available" as const, note: "Only API keys", claimIds: ["c9"] };
  const g = verifyGuide(makeDraft({ oauth }), [official]);
  assert.equal(g.oauth.support, "unclear");
  assert.ok(g.problems.some((p) => /OAuth/.test(p)));
  assert.equal(verifyGuide(makeDraft({ oauth: { ...oauth, claimIds: ["c1"] } }), [official]).oauth.support, "not_available");
});
test("replaces a summary or headline whose number no quote has, and says what to fix", () => {
  const d = makeDraft({ summary: "A review costs 500 dollars and takes 3 days." });
  d.routes.anyone.headline = "Wait 3 days for review";
  const g = verifyGuide(d, [official]);
  assert.equal(g.summary, "For your own team, no approval is needed. For a few customers, approval is needed. For any customer, approval is needed.");
  assert.equal(g.routes.anyone.headline, "Acme Inc must approve the app before this group can connect.");
  assert.match(g.problems.join("\n"), /number_not_in_quote \(500, 3\): the summary/);
  assert.match(g.problems.join("\n"), /headline for anyone/);
});
test("cuts only the sentence with the unsupported number out of a step, and drops such pack items and next steps", () => {
  const d = makeDraft({ submissionPack: [{ item: "A deposit of 500 dollars", claimIds: ["c2"] }] });
  Object.assign(d.routes.anyone.stages[0]!, { title: "Pay 500 dollars", detail: "Open workspace settings. It takes 3 days." });
  d.notFound[0]!.nextStep = "Wait 9 weeks and ask";
  d.oauth.note = "Acme offers OAuth. It costs 500 dollars.";
  const g = verifyGuide(d, [official]);
  assert.equal(g.routes.anyone.stages[0]!.detail, "Open workspace settings.");
  const published = JSON.stringify({ ...g, problems: [], rejected: [] });
  assert.doesNotMatch(published, /500|3 days|9 weeks/);
});
test("a number stands only when the step cites the claim that has it", () => {
  const page = makePage("https://docs.acme.com/time", "Our team completes every review within 10 business days.");
  const d = makeDraft({ summary: "Review takes 10 business days." });
  d.claims.push({ id: "c3", question: "review_time", statement: "Review takes 10 business days", sourceUrl: page.url, quote: page.text });
  d.routes.anyone.stages[0]!.detail = "Allow 10 business days.";
  assert.match(verifyGuide(d, [official, page]).problems.join(), /step 1 for anyone/);
  d.routes.anyone.stages[0]!.claimIds.push("c3");
  const g = verifyGuide(d, [official, page]);
  assert.deepEqual(g.problems, []);
  assert.equal(g.summary, d.summary);
});
test("gives a time only to the developer's own steps", () => {
  const d = makeDraft(); Object.assign(d.routes.anyone.stages[0]!, { holder: "agent", handsOnMinutes: 90 });
  assert.equal(verifyGuide(d, [official]).routes.anyone.stages[0]!.handsOnMinutes, null);
});
test("does not say no approval when each customer would need an app of their own", () => {
  const d = makeDraft({ summary: "No approval is needed." });
  for (const a of ["my_team", "few_customers", "anyone"] as const) Object.assign(d.routes[a], { approval: "none", claimIds: ["c1"], connectsThrough: "customers_own_apps" });
  const g = verifyGuide(d, [official]);
  assert.deepEqual([g.routes.my_team.approval, g.routes.few_customers.approval, g.routes.anyone.approval], ["none", "unknown", "unknown"]);
  assert.match(g.routes.anyone.headline, /each customer registers an app of their own/);
  assert.doesNotMatch(g.summary, /^No approval is needed/);
  assert.match(g.problems.join(), /wrong value: none for anyone/);
});
test("keeps a needed verdict when customers could also register their own app", () => {
  const d = makeDraft(); d.routes.anyone.connectsThrough = "customers_own_apps";
  assert.equal(verifyGuide(d, [official]).routes.anyone.approval, "needed");
});
test("does not rest a verdict on forum posts alone", () => {
  const forum = makePage("https://community.acme.com/t/review", official.text);
  const d = makeDraft(); d.claims[1]!.sourceUrl = forum.url;
  const g = verifyGuide(d, [official, forum]);
  assert.equal(g.routes.anyone.approval, "unknown");
  assert.match(g.routes.anyone.headline, /forum/);
  assert.match(g.problems.join(), /weak evidence.*anyone/);
  d.routes.anyone.claimIds.push("c1");
  assert.equal(verifyGuide(d, [official, forum]).routes.anyone.approval, "needed");
});
