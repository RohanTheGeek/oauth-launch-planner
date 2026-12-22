import type { Claim, VerifiedGuide } from "./guide.ts";
import { QUESTION_TEXT, type Audience } from "./questions.ts";

export type Level = "easy" | "moderate" | "hard" | "unclear";
export type Outlook = {
  level: Level; yourMinutes: number; agentSteps: number; waits: number;
  /** Steps this group can launch without. They count towards nothing else here. */
  optionalSteps: number; optionalWaits: number;
};

/** How hard one route is. The rule is plain arithmetic on the guide, so the rating can be explained and never comes from the model. */
export function outlook(guide: Pick<VerifiedGuide, "routes">, audience: Audience): Outlook {
  const { approval, stages: all } = guide.routes[audience];
  const stages = all.filter((s) => !s.optional);
  const optional = all.filter((s) => s.optional);
  const held = (holder: string) => stages.filter((s) => s.holder === holder);
  const yourMinutes = held("you").reduce((sum, s) => sum + (s.handsOnMinutes ?? 0), 0);
  const waits = held("provider").length;
  const level: Level =
    approval === "unknown" ? "unclear"
    : approval === "none" ? (yourMinutes <= 120 ? "easy" : "moderate")
    : waits >= 2 || yourMinutes >= 240 ? "hard" : "moderate";
  return { level, yourMinutes, agentSteps: held("agent").length, waits, optionalSteps: optional.length, optionalWaits: optional.filter((s) => s.holder === "provider").length };
}

/** Whether anything on this route is sent to the provider, so that the list of things to have ready applies. */
export const hasReview = (guide: Pick<VerifiedGuide, "routes">, audience: Audience): boolean =>
  guide.routes[audience].approval !== "none" || outlook(guide, audience).waits > 0;

/** The review times that the waits on this route cite. A time for another route, or for an optional listing, is not shown as this one's. */
export function reviewTimes(guide: Pick<VerifiedGuide, "routes" | "claims">, audience: Audience): Claim[] {
  const cited = new Set(guide.routes[audience].stages.filter((s) => s.holder === "provider" && !s.optional).flatMap((s) => s.claimIds));
  return guide.claims.filter((c) => c.question === "review_time" && cited.has(c.id));
}

const AUDIENCE_PHRASE: Record<Audience, string> = { my_team: "our own team", few_customers: "a few customers", anyone: "any customer" };

/** The questions the pages left open, ready to send to the provider's support. */
export function supportQuestions(guide: Pick<VerifiedGuide, "notFound"> & { app: string; provider: string }, audience: Audience): string {
  const open = [...new Set(guide.notFound.map((n) => n.question))];
  return `Hello ${guide.provider} team,

We are setting up an OAuth app for ${guide.app}, so that ${AUDIENCE_PHRASE[audience]} can connect. Your documentation did not fully answer these questions for us:

${open.map((q) => `- ${QUESTION_TEXT[q]}`).join("\n")}

If a page covers any of these, a link is enough. Thank you.
`;
}
