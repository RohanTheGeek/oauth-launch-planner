import assert from "node:assert/strict";
import { test } from "node:test";
import { suggest } from "../lib/suggest.ts";

const library = [
  { slug: "linear", app: "Linear", aliases: [] },
  { slug: "gmail", app: "Gmail", aliases: ["Google Mail"] },
  { slug: "notion", app: "Notion", aliases: [] },
];
const names = (typed: string, live = true) => suggest(typed, library, live).map((s) => `${s.app}:${s.ready}`);

test("nothing typed lists the ready guides only", () => assert.deepEqual(names(""), ["Linear:true", "Gmail:true", "Notion:true"]));
test("ready guides come before apps that would be researched", () => {
  const found = names("google");
  assert.equal(found[0], "Gmail:true");
  assert.ok(found.includes("Google Calendar:false"));
});
test("the start of any word counts, the middle of one does not", () => {
  assert.deepEqual(names("teams"), ["Microsoft Teams:false"]);
  assert.deepEqual(names("otion"), []);
});
test("apps without a guide are left out when live research is off", () => assert.deepEqual(names("cal", false), []));
test("an unknown app gets no suggestions, so it is used as typed", () => assert.deepEqual(names("Acme Books"), []));
