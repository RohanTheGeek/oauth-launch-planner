import type { Claim, VerifiedGuide } from "./guide.ts";
import { QUESTION_TEXT, type Audience } from "./questions.ts";

export type Level = "easy" | "moderate" | "hard" | "unclear";
export type Outlook = {
  level: Level; yourMinutes: number; agentSteps: number; waits: number;
  /** Steps this group can launch without. They count towards nothing else here. */
  optionalSteps: number; optionalWaits: number;
  /** What an app needs on top when a condition applies to it, and how hard the route is then. */
  extras: { onlyIf: string; yourMinutes: number; waits: number; level: Level }[];
};
type Stages = VerifiedGuide["routes"][Audience]["stages"];

const count = (stages: Stages, holder: string) => stages.filter((s) => s.holder === holder).length;
const handsOn = (stages: Stages) => stages.reduce((sum, s) => sum + (s.holder === "you" ? s.handsOnMinutes ?? 0 : 0), 0);

/** How hard one route is. The rule is plain arithmetic on the guide, so the rating can be explained and never comes from the model. */
export function outlook(guide: Pick<VerifiedGuide, "routes">, audience: Audience): Outlook {
  const { approval, stages: all } = guide.routes[audience];
  const optional = all.filter((s) => s.optional);
  const stages = all.filter((s) => !s.optional && !s.onlyIf);
  const yourMinutes = handsOn(stages);
  const waits = count(stages, "provider");
  const rate = (yourMinutes: number, waits: number): Level =>
    approval === "unknown" ? "unclear"
    : approval === "none" ? (yourMinutes <= 120 ? "easy" : "moderate")
    : waits >= 2 || yourMinutes >= 240 ? "hard" : "moderate";
  const conditions = [...new Set(all.flatMap((s) => (!s.optional && s.onlyIf) || []))];
  const extras = conditions.map((onlyIf) => {
    const own = all.filter((s) => !s.optional && s.onlyIf === onlyIf);
    const more = { yourMinutes: handsOn(own), waits: count(own, "provider") };
    return { onlyIf, ...more, level: rate(yourMinutes + more.yourMinutes, waits + more.waits) };
  });
  return { level: rate(yourMinutes, waits), yourMinutes, agentSteps: count(stages, "agent"), waits, optionalSteps: optional.length, optionalWaits: count(optional, "provider"), extras };
}

/** Whether anything on this route is sent to the provider, so that the list of things to have ready applies. */
export const hasReview = (guide: Pick<VerifiedGuide, "routes">, audience: Audience): boolean =>
  guide.routes[audience].approval !== "none" || guide.routes[audience].stages.some((s) => s.holder === "provider" && !s.optional);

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
