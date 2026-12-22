import { test } from "node:test";
import assert from "node:assert/strict";
import { checkQuote, unsupportedNumbers } from "../lib/quotes.ts";

const page = `Restricted   scope verification can take several weeks.
Access tokens are valid for 110 days. We’ll review your app — usually within
two business days — after you submit it.`;

test("accepts an exact quote despite different spacing and letter case", () => {
  assert.deepEqual(checkQuote("The review takes weeks", "restricted scope verification CAN take several weeks", page), { ok: true });
});
test("accepts straight quotes and hyphens where the page has curly quotes and dashes", () => {
  assert.equal(checkQuote("They review apps", "We'll review your app - usually within", page).ok, true);
});
test("rejects words that are not on the page", () => {
  assert.deepEqual(checkQuote("Fast", "verification can take several hours", page), { ok: false, reason: "quote_not_on_page" });
});
test("rejects a quote stitched together with an ellipsis", () => {
  assert.equal(checkQuote("x", "Restricted scope verification ... after you submit it", page).ok, false);
});
test("rejects a quote too short to prove anything", () => {
  assert.deepEqual(checkQuote("x", "several weeks", page), { ok: false, reason: "quote_too_short" });
});
test("rejects a quote that starts in the middle of a number", () => {
  assert.deepEqual(checkQuote("Tokens last 10 days", "10 days. We'll review your app", page), { ok: false, reason: "quote_not_on_page" });
});
test("rejects a claim containing a number its quote does not contain", () => {
  assert.deepEqual(checkQuote("Verification takes 6 weeks", "Restricted scope verification can take several weeks", page), { ok: false, reason: "number_not_in_quote", numbers: ["6"] });
});
test("treats a written number and its digit as the same number", () => {
  assert.equal(checkQuote("Review takes 2 business days", "usually within two business days", page).ok, true);
});
test("finds numbers in loose text that no quote has", () => {
  const quotes = ["Reviews usually take 10 business days.", "up to 1,000 users"];
  assert.deepEqual(unsupportedNumbers("A review costs 500 dollars and takes 3 days.", quotes), ["500", "3"]);
  assert.deepEqual(unsupportedNumbers("Allow two weeks, or two more business days.", quotes), ["2"]);
  assert.deepEqual(unsupportedNumbers("Plan for ten days and 1000 users.", quotes), []);
});
test("does not mistake a tally, a name or a standard for a fact with a number", () => {
  assert.deepEqual(unsupportedNumbers("Two reviews: use OAuth 2.0 and OAuth2 with 2-step verification for Microsoft 365.", [], ["Microsoft 365"]), []);
});
