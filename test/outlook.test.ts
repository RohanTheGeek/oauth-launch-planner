import { test } from "node:test";
import assert from "node:assert/strict";
import { outlook, supportQuestions } from "../lib/outlook.ts";
import { verifyGuide, type GuideDraft } from "../lib/guide.ts";
import { makeDraft, official } from "./fixtures.ts";

const guideFrom = (draft: GuideDraft) => ({ app: draft.app, provider: draft.provider, ...verifyGuide(draft, [official]) });
type Stage = GuideDraft["routes"]["anyone"]["stages"][number];
const stage = (holder: Stage["holder"], handsOnMinutes: number | null): Stage => ({ title: "t", holder, detail: "d", claimIds: [], handsOnMinutes });
const withStages = (approval: "none" | "needed" | "unknown", stages: Stage[]) => {
  const g = guideFrom(makeDraft());
  g.routes.anyone = { ...g.routes.anyone, approval, stages };
  return outlook(g, "anyone");
};

test("counts only the developer's own time, and counts agent steps and waits apart", () => {
  const o = withStages("needed", [stage("you", 30), stage("agent", 90), stage("provider", null)]);
  assert.deepEqual([o.yourMinutes, o.agentSteps, o.waits], [30, 1, 1]);
});
test("rates a route from its approval, waits and time", () => {
  assert.equal(withStages("none", [stage("you", 30)]).level, "easy");
  assert.equal(withStages("none", [stage("you", 300)]).level, "moderate");
  assert.equal(withStages("needed", [stage("you", 30), stage("provider", null)]).level, "moderate");
  assert.equal(withStages("needed", [stage("provider", null), stage("provider", null)]).level, "hard");
  assert.equal(withStages("needed", [stage("you", 300), stage("provider", null)]).level, "hard");
  assert.equal(withStages("unknown", [stage("you", 5)]).level, "unclear");
});
test("writes the open questions as a message to the provider", () => {
  const text = supportQuestions(guideFrom(makeDraft()), "few_customers");
  assert.match(text, /Acme/);
  assert.match(text, /How long does review take\?/);
  assert.match(text, /a few customers/);
  assert.doesNotMatch(text, /Where and how do you create/);
});
