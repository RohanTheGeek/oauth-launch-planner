import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunState } from "../lib/agent.ts";
import { guideKeys } from "../lib/app-key.ts";
import { appKey, fileStore, newGuideId, sharedStore, type Files, type StoredGuide } from "../lib/store.ts";

const newStore = async () => fileStore(await mkdtemp(join(tmpdir(), "store-")));
/** Files in memory with the same version rule as the hosted storage. */
function memoryFiles() {
  const files = new Map<string, { text: string; version: string }>();
  let writes = 0;
  const pause = () => new Promise((resolve) => setTimeout(resolve, 1));
  const set = (path: string, text: string) => { files.set(path, { text, version: `v${++writes}` }); };
  const api: Files = {
    async read(path) { await pause(); return files.get(path)?.text ?? null; },
    async version(path) { await pause(); return files.get(path)?.version ?? null; },
    async write(path, text) { await pause(); set(path, text); },
    async writeIf(path, text, version) {
      await pause();
      if ((files.get(path)?.version ?? null) !== version) return false;
      set(path, text);
      return true;
    },
    async remove(path) { await pause(); files.delete(path); },
  };
  return { api, writes: () => writes };
}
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
  assert.deepEqual([await s.reserve("a", limits), await s.reserve("a", limits), await s.reserve("a", limits), await s.reserve("b", limits)], ["ok", "ok", "visitor_limit", "ok"]);
});
test("stops everyone once the day's limit is used", async () => {
  const s = await newStore();
  for (const v of ["a", "b", "c"]) assert.equal(await s.reserve(v, limits), "ok");
  assert.equal(await s.reserve("d", limits), "daily_limit");
});
test("counts correctly when runs start at the same moment", async () => {
  const s = await newStore();
  const results = await Promise.all("abcdef".split("").map((v) => s.reserve(v, limits)));
  assert.equal(results.filter((r) => r === "ok").length, 3);
});
test("a guide saved without an app name has a link but is not reused", async () => {
  const store = fileStore(await mkdtemp(join(tmpdir(), "planner-")));
  const id = newGuideId();
  await store.save({ id, app: "Acme" } as StoredGuide, []);
  assert.equal((await store.get(id))?.app, "Acme");
  assert.equal(await store.findByApp("acme"), null);
});
test("a name and its own website share one guide, whatever title the model gives it", () => {
  assert.deepEqual(guideKeys("Calendly", ["developer.calendly.com"]), ["calendly", "calendly-com"]);
  assert.deepEqual(guideKeys("https://calendly.com/", ["calendly.com"]), ["calendly-com", "calendly"]);
});
test("a run cannot take over another app's name", () => {
  assert.deepEqual(guideKeys("evil.com", ["slack.com"]), ["evil-com"]);
  assert.deepEqual(guideKeys("slack.xyz", ["slack.com"]), ["slack-xyz"]);
  assert.deepEqual(guideKeys("Slack", ["notslack.com"]), ["slack"]);
  assert.deepEqual(guideKeys("Google Calendar", ["google.com"]), ["google-calendar"]);
  assert.deepEqual(guideKeys("google.com/calendar", ["google.com"]), ["google-com-calendar"]);
});
test("the hosted store saves a guide and finds it by id and by app", async () => {
  const s = sharedStore(memoryFiles().api);
  await s.save(guide, ["acme", "acme-com"]);
  assert.equal((await s.get("abc123defg"))?.app, "Acme");
  assert.equal(await s.findByApp("acme-com"), "abc123defg");
  assert.equal(await s.findByApp("other"), null);
  assert.equal(await s.get("../days/2026"), null);
});
test("the hosted store stops offering a saved guide after two weeks, but its link still works", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-01T10:00:00Z") });
  const { api } = memoryFiles();
  const s = sharedStore(api);
  await s.save(guide, ["acme"]);
  t.mock.timers.setTime(new Date("2026-12-16T10:00:00Z").getTime());
  assert.equal(await s.findByApp("acme"), null);
  assert.equal((await s.get("abc123defg"))?.app, "Acme");
});
test("the hosted store never lets simultaneous runs pass the day's limit", async () => {
  const s = sharedStore(memoryFiles().api);
  const results = await Promise.all("abcdef".split("").map((v) => s.reserve(v, limits)));
  assert.equal(results.filter((r) => r === "ok").length, 3);
  assert.equal(results.filter((r) => r === "daily_limit").length, 3);
});
test("a refused run writes nothing, so repeated requests cannot use up the storage's free writes", async () => {
  const { api, writes } = memoryFiles();
  const s = sharedStore(api);
  const results = [];
  for (let i = 0; i < 5; i++) results.push(await s.reserve("a", limits));
  assert.deepEqual(results, ["ok", "ok", "visitor_limit", "visitor_limit", "visitor_limit"]);
  assert.equal(writes(), 2);
});
test("an unfinished run is handed over once, even to two requests at the same moment", async () => {
  const s = sharedStore(memoryFiles().api);
  await s.pause("abc123defg", { app: "Acme" } as RunState);
  const taken = await Promise.all([s.resume("abc123defg"), s.resume("abc123defg")]);
  assert.deepEqual(taken.map((r) => r?.app).sort(), ["Acme", undefined]);
  assert.equal(await s.resume("abc123defg"), null);
  assert.equal(await s.resume("../days/x"), null);
});
