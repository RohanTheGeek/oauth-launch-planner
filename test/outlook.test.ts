import { test } from "node:test";
import assert from "node:assert/strict";
import { outlook, reviewTimes, supportQuestions } from "../lib/outlook.ts";
import { verifyGuide, type GuideDraft } from "../lib/guide.ts";
import { makeDraft, official } from "./fixtures.ts";

const guideFrom = (draft: GuideDraft) => ({ app: draft.app, provider: draft.provider, ...verifyGuide(draft, [official]) });
type Stage = GuideDraft["routes"]["anyone"]["stages"][number];
const stage = (holder: Stage["holder"], handsOnMinutes: number | null): Stage => ({ title: "t", holder, detail: "d", claimIds: [], optional: false, onlyIf: null, handsOnMinutes });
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
test("leaves optional steps out of the rating, the time and the waits", () => {
  const optional = (s: Stage) => ({ ...s, optional: true });
  const o = withStages("needed", [stage("you", 100), stage("provider", null), optional(stage("you", 200)), optional(stage("agent", null)), optional(stage("provider", null))]);
  assert.deepEqual(o, { level: "moderate", yourMinutes: 100, agentSteps: 0, waits: 1, optionalSteps: 3, optionalWaits: 1, extras: [] });
});
test("shows what a condition adds instead of counting it for everyone", () => {
  const onlyIf = (s: Stage, condition: string) => ({ ...s, onlyIf: condition });
  const o = withStages("needed", [stage("you", 100), stage("provider", null), onlyIf(stage("you", 200), "you read mail"), onlyIf(stage("provider", null), "you read mail"), onlyIf(stage("you", 5), "you are an agent")]);
  assert.deepEqual([o.level, o.yourMinutes, o.waits], ["moderate", 100, 1]);
  assert.deepEqual(o.extras, [{ onlyIf: "you read mail", yourMinutes: 200, waits: 1, level: "hard" }, { onlyIf: "you are an agent", yourMinutes: 5, waits: 0, level: "moderate" }]);
});
test("shows only the review times that a required wait on this route cites", () => {
  const g = guideFrom(makeDraft());
  const time = (id: string) => ({ ...g.claims[0]!, id, question: "review_time" as const });
  g.claims.push(time("team"), time("listing"), time("unused"));
  g.routes.anyone.stages = [{ ...stage("provider", null), claimIds: ["team", "c1"] }, { ...stage("provider", null), claimIds: ["listing"], optional: true }, { ...stage("you", 5), claimIds: ["unused"] }];
  assert.deepEqual(reviewTimes(g, "anyone").map((c) => c.id), ["team"]);
  assert.deepEqual(reviewTimes(g, "my_team"), []);
});
