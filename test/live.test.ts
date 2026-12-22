import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { whyLiveIsOff } from "../lib/live.ts";
import { fileStore } from "../lib/store.ts";

test("says why live research is off before a run is counted, and names the missing key only on the developer's own computer", async () => {
  const before = { ...process.env };
  const empty = await mkdtemp(path.join(os.tmpdir(), "planner-config-"));
  for (const name of Object.keys(process.env)) if (name.startsWith("ANTHROPIC_")) delete process.env[name];
  // An empty folder, so that a Claude sign-in on this computer is not found.
  process.env.ANTHROPIC_CONFIG_DIR = empty;
  process.env.ANTHROPIC_API_KEY = "";
  try {
    const store = fileStore(empty);
    const local = { NODE_ENV: "test" } as const;
    assert.match((await whyLiveIsOff(store, local))!, /ANTHROPIC_API_KEY/);
    assert.match((await whyLiveIsOff(store, { ...local, VERCEL: "1" }))!, /switched off on this site/);
    process.env.ANTHROPIC_API_KEY = "test-key";
    assert.equal(await whyLiveIsOff(store, local), null);
    assert.match((await whyLiveIsOff(null, { ...local, VERCEL: "1" }))!, /switched off on this site/);
  } finally {
    for (const name of Object.keys(process.env)) if (!(name in before)) delete process.env[name];
    Object.assign(process.env, before);
    await rm(empty, { recursive: true });
  }
});
