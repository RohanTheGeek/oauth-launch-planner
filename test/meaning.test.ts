import { test } from "node:test";
import assert from "node:assert/strict";
import { contextFor, checkMeaning } from "../lib/meaning.ts";
import { verifyGuide } from "../lib/guide.ts";
import { makeDraft, makePage, official } from "./fixtures.ts";

const claims = () => verifyGuide(makeDraft(), [official]).claims;

test("gives the text before a quote, so the heading it sits under is included", () => {
  const text = `${"x ".repeat(2000)}\nHow do I upgrade the Ads API?\nLog in. The review process can take up to 30 business days.\n${"y ".repeat(2000)}`;
  const context = contextFor("The review process can take up to 30 business days", text);
  assert.match(context, /upgrade the Ads API/);
  assert.match(context, /30 business days/);
  assert.ok(context.length < 3000);
});
test("finds the context of a quote that uses straight quotes and different spacing", () => {
  assert.match(contextFor("we'll review your   app", `Intro. We’ll review\nyour app soon.`), /soon/);
});
test("returns the claims judged not to be supported, with the reason", async () => {
  const misread = await checkMeaning(claims(), [official], async () => [{ id: "c1", supported: true, reason: "ok" }, { id: "c2", supported: false, reason: "wrong product" }]);
  assert.deepEqual([...misread], [["c2", "wrong product"]]);
});
test("treats a claim the judge skipped as not supported", async () => {
  const misread = await checkMeaning(claims(), [official], async () => [{ id: "c1", supported: true, reason: "ok" }]);
  assert.deepEqual([...misread.keys()], ["c2"]);
});
test("does not call the judge when there is nothing to check", async () => {
  await checkMeaning([], [makePage("https://a.com/", "")], async () => { throw new Error("called"); });
});
