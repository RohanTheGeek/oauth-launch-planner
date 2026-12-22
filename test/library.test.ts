import { test } from "node:test";
import assert from "node:assert/strict";
import { findInLibrary } from "../lib/find.ts";
import { LIBRARY } from "../lib/library.ts";
import { outlook, reviewTimes } from "../lib/outlook.ts";
import { AUDIENCES } from "../lib/questions.ts";
import { unsupportedNumbers } from "../lib/quotes.ts";

const guide = (slug: string) => LIBRARY.find((g) => g.slug === slug)!;

test("no library guide states a number that its quotes do not have", () => {
  for (const g of LIBRARY) {
    const quotes = (ids: string[]) => ids.map((id) => g.claims.find((c) => c.id === id)!.quote);
    const all = g.claims.map((c) => c.quote);
    const names = [g.app, g.provider];
    assert.deepEqual(unsupportedNumbers(g.summary, all, names), [], `${g.slug} summary`);
    for (const a of AUDIENCES) {
      const route = g.routes[a];
      assert.deepEqual(unsupportedNumbers(route.headline, quotes([...route.claimIds, ...route.stages.flatMap((s) => s.claimIds)]), names), [], `${g.slug} ${a}`);
      for (const s of route.stages) assert.deepEqual(unsupportedNumbers(`${s.title}. ${s.detail}`, quotes(s.claimIds), names), [], `${g.slug} ${a} ${s.title}`);
    }
  }
});
test("no library verdict rests on forum posts alone", () => {
  for (const g of LIBRARY) for (const a of AUDIENCES) {
    const { approval, claimIds } = g.routes[a];
    if (approval !== "unknown") assert.ok(claimIds.some((id) => g.claims.find((c) => c.id === id)?.evidence === "documented"), `${g.slug} ${a}`);
  }
});
test("an optional listing does not make a launch look harder", () => {
  assert.equal(outlook(guide("quickbooks"), "anyone").level, "moderate");
  assert.equal(outlook(guide("quickbooks"), "anyone").waits, 1);
  for (const slug of ["linear", "notion"]) assert.deepEqual([outlook(guide(slug), "anyone").level, outlook(guide(slug), "anyone").waits], ["easy", 0]);
});
test("QuickBooks shows no App Store review time to people who only connect their own team", () => {
  for (const a of AUDIENCES) assert.deepEqual(reviewTimes(guide("quickbooks"), a).map((c) => c.id), ["c14", "c15"]);
});
test("the Gmail pilot names both ways to pilot, and 2-step verification comes before the console", () => {
  const { few_customers: pilot, my_team: team } = guide("gmail").routes;
  assert.equal(pilot.approval, "needed");
  assert.match(pilot.headline, /test users.*unverified/);
  assert.match(team.stages[0]!.detail, /2-step verification/);
  assert.equal(team.stages.filter((s) => /project/i.test(s.title)).length, 1);
});
test("other ways to write a library app lead to its guide instead of a paid run", () => {
  const forms: Record<string, string[]> = {
    "linkedin-company-pages": ["linkedin.com", "https://www.linkedin.com/", "LinkedIn API", "https://www.linkedin.com/developers/"],
    notion: ["developers.notion.com", "https://www.notion.com/integrations", "Notion API"],
    gmail: ["https://mail.google.com/mail/u/0", "Google", "google.com/gmail", "Gmail API"],
    quickbooks: ["https://quickbooks.intuit.com/in/", "Intuit QuickBooks", "Intuit", "https://developer.intuit.com/"],
    "teamleader-focus": ["https://www.teamleader.eu/en", "Teamleader CRM"],
    hubspot: ["https://www.hubspot.com/products"], linear: ["https://linear.app/developers"],
  };
  for (const [slug, inputs] of Object.entries(forms)) for (const input of inputs) {
    const { exact, near } = findInLibrary(input, LIBRARY);
    assert.deepEqual([exact, ...near].filter(Boolean).map((g) => g!.slug), [slug], input);
  }
});
test("another product or company is not mistaken for a library app", () => {
  for (const input of ["Google Calendar", "https://calendar.google.com", "https://google.com/calendar", "Asana", "asana.com", "Slack API", "Pages", "https://notlinear.app", "https://example.com/online"]) {
    const { exact, near } = findInLibrary(input, LIBRARY);
    assert.deepEqual([exact, near], [undefined, []], input);
  }
});
