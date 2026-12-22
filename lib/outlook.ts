import type { VerifiedGuide } from "./guide.ts";
import { QUESTION_TEXT, type Audience } from "./questions.ts";

export type Level = "easy" | "moderate" | "hard" | "unclear";
export type Outlook = { level: Level; yourMinutes: number; agentSteps: number; waits: number };

/** How hard one route is. The rule is plain arithmetic on the guide, so the rating can be explained and never comes from the model. */
export function outlook(guide: Pick<VerifiedGuide, "routes">, audience: Audience): Outlook {
  const { approval, stages } = guide.routes[audience];
  const held = (holder: string) => stages.filter((s) => s.holder === holder);
  const yourMinutes = held("you").reduce((sum, s) => sum + (s.handsOnMinutes ?? 0), 0);
  const waits = held("provider").length;
  const level: Level =
    approval === "unknown" ? "unclear"
    : approval === "none" ? (yourMinutes <= 120 ? "easy" : "moderate")
    : waits >= 2 || yourMinutes >= 240 ? "hard" : "moderate";
  return { level, yourMinutes, agentSteps: held("agent").length, waits };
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
