import { test } from "node:test";
import assert from "node:assert/strict";
import { toMarkdown } from "../lib/markdown.ts";
import { verifyGuide } from "../lib/guide.ts";
import { makeDraft, official } from "./fixtures.ts";

const guide = () => { const d = makeDraft(); return { app: d.app, provider: d.provider, summary: d.summary, checkedAt: "2026-12-22T00:00:00Z", ...verifyGuide(d, [official]) }; };

test("exports the chosen route with its sources and its gaps", () => {
  const md = toMarkdown(guide(), "anyone");
  assert.match(md, /# Acme/);
  assert.match(md, /Create the app/);
  assert.match(md, /https:\/\/docs\.acme\.com\/oauth/);
  assert.match(md, /How long does review take\?.*Ask support/s);
  assert.match(md, /22 December 2026/);
});
test("includes what happened when the setup was tried", () => {
  const attempt = { on: "2026-12-22", summary: "Stopped at the key page.", saw: ["The website has no form for new apps."], notTried: ["Installing the app."] };
  const md = toMarkdown({ ...guide(), attempt }, "anyone");
  assert.match(md, /Tried on 22 December 2026/);
  assert.match(md, /no form for new apps/);
  assert.match(md, /Not tried.*Installing the app/s);
});
test("marks a step that has no source", () => {
  const g = guide(); g.routes.anyone.stages[0]!.claimIds = [];
  assert.match(toMarkdown(g, "anyone"), /no source/i);
});
