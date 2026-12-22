import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { guideKeys } from "../lib/app-key.ts";
import { appKey, fileStore, newGuideId, reserveRun, type StoredGuide } from "../lib/store.ts";

const newStore = async () => fileStore(await mkdtemp(join(tmpdir(), "store-")));
const guide = { id: "abc123defg", app: "Acme" } as StoredGuide;
const limits = { perVisitor: 2, perDay: 3 };

test("saves a guide and finds it by id and by app name", async () => {
  const s = await newStore();
  await s.save(guide, ["acme", "acme-com"]);
  assert.equal((await s.get("abc123defg"))?.app, "Acme");
  assert.equal(await s.findByApp("acme"), "abc123defg");
  assert.equal(await s.findByApp("acme-com"), "abc123defg");
});
test("returns nothing for an unknown or malformed id", async () => {
  const s = await newStore();
  assert.equal(await s.get("zzzzzzzzzz"), null);
  assert.equal(await s.get("../../etc/passwd"), null);
});
test("treats spacing, case and punctuation in an app name as the same app", () => {
  assert.equal(appKey("  Teamleader  FOCUS! "), appKey("teamleader focus"));
});
test("keeps names in other scripts apart", () => {
  assert.notEqual(appKey("微信"), appKey("支付宝"));
});
test("stops one visitor after their limit but lets another continue", async () => {
  const s = await newStore();
  assert.deepEqual([await reserveRun(s, "a", limits), await reserveRun(s, "a", limits), await reserveRun(s, "a", limits), await reserveRun(s, "b", limits)], ["ok", "ok", "visitor_limit", "ok"]);
});
test("stops everyone once the day's limit is used", async () => {
  const s = await newStore();
  for (const v of ["a", "b", "c"]) assert.equal(await reserveRun(s, v, limits), "ok");
  assert.equal(await reserveRun(s, "d", limits), "daily_limit");
});
test("counts correctly when runs start at the same moment", async () => {
  const s = await newStore();
  const results = await Promise.all("abcdef".split("").map((v) => reserveRun(s, v, limits)));
  assert.equal(results.filter((r) => r === "ok").length, 3);
});
test("a guide saved without an app name has a link but is not reused", async () => {
  const store = fileStore(await mkdtemp(join(tmpdir(), "planner-")));
  const id = newGuideId();
  await store.save({ id, app: "Acme" } as StoredGuide, []);
  assert.equal((await store.get(id))?.app, "Acme");
  assert.equal(await store.findByApp("acme"), null);
});
test("a name and its own website share one guide", () => {
  assert.deepEqual(guideKeys("Calendly", "Calendly", ["developer.calendly.com", "calendly.com"]), ["calendly", "calendly-com"]);
  assert.deepEqual(guideKeys("https://calendly.com/", "Calendly", ["calendly.com"]), ["calendly-com", "calendly"]);
});
test("a run on one site cannot take over another app's name", () => {
  assert.deepEqual(guideKeys("evil.com", "Slack", ["slack.com"]), ["evil-com"]);
  assert.deepEqual(guideKeys("slack.xyz", "Slack", ["slack.com"]), ["slack-xyz"]);
  assert.deepEqual(guideKeys("google.com", "Google Calendar", ["google.com"]), ["google-com"]);
  assert.deepEqual(guideKeys("Zoho", "Zoho CRM", ["zoho.com"]), ["zoho"]);
});
