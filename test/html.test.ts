import { test } from "node:test";
import assert from "node:assert/strict";
import { extractPage } from "../lib/html.ts";

test("keeps answers that the page shows collapsed", () => {
  const { text } = extractPage(`<body><details><summary>How long?</summary><div hidden style="display:none">Up to 6 weeks.</div></details></body>`, "https://a.com/");
  assert.match(text, /How long\?\s+Up to 6 weeks\./);
});
test("drops scripts, styles and site navigation", () => {
  const { text } = extractPage(`<nav>Menu</nav><style>.a{}</style><script>var secret=1</script><p>Body</p><footer>Legal</footer>`, "https://a.com/");
  assert.equal(text, "Body");
});
test("does not split a word that is partly bold, but separates table cells", () => {
  const { text } = extractPage(`<p>re<b>view</b> time</p><table><tr><td>Token</td><td>24 hours</td></tr></table>`, "https://a.com/");
  assert.match(text, /review time/);
  assert.match(text, /Token\s+24 hours/);
});
test("decodes HTML entities", () => {
  assert.equal(extractPage(`<p>Terms &amp; privacy&nbsp;policy</p>`, "https://a.com/").text.replace(/\s/g, " "), "Terms & privacy policy");
});
test("returns absolute web links without fragments or duplicates", () => {
  const { links } = extractPage(`<a href="/x#one">X</a><a href="/x#two">X again</a><a href="mailto:a@b.c">m</a>`, "https://a.com/docs/");
  assert.deepEqual(links, [{ url: "https://a.com/x", text: "X" }]);
});
test("marks a loading shell as thin", () => {
  assert.equal(extractPage(`<div id="root">Loading...</div><script src="app.js"></script>`, "https://a.com/").thin, true);
});
test("does not mark a real page as thin", () => {
  assert.equal(extractPage(`<p>${"Register your app in the console. ".repeat(30)}</p>`, "https://a.com/").thin, false);
});
test("reads code samples as text, without their markup or the doctype", () => {
  const { text } = extractPage(`<!DOCTYPE html><pre><code><span class="token">POST</span> /oauth/token</code></pre>`, "https://a.com/");
  assert.equal(text, "POST /oauth/token");
});
test("drops page data that a rendered page leaves in the body as bare text", () => {
  const data = JSON.stringify({ config: { items: Array.from({ length: 400 }, (_, i) => `setting ${i}`) } });
  const { text } = extractPage(`<p>Review takes 10 days.</p>\n${data}\n`, "https://a.com/");
  assert.equal(text, "Review takes 10 days.");
});
test("keeps a JSON example that the page shows to readers", () => {
  const { text } = extractPage(`<p>Response</p><pre>{"expires_in":3600}</pre>`, "https://a.com/");
  assert.match(text, /\{"expires_in":3600\}/);
});
