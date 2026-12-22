import type { Holder, Route } from "./guide.ts";
import type { Level } from "./outlook.ts";
import type { Audience } from "./questions.ts";

export const AUDIENCE_NAME: Record<Audience, string> = { my_team: "My team", few_customers: "A few customers", anyone: "Anyone" };
export const APPROVAL_NAME: Record<Route["approval"], string> = { none: "No approval", needed: "Approval needed", unknown: "Not confirmed" };
export const HOLDER_NAME: Record<Holder, (provider: string) => string> = {
  agent: () => "Your coding agent can do this",
  you: () => "You do this",
  provider: (provider) => `${provider} does this while you wait`,
};
export const EVIDENCE_NAME = { documented: "Documented by the provider", reported: "Reported by others" };
export const LEVEL_NAME: Record<Level, string> = { easy: "Easy", moderate: "Moderate", hard: "Hard", unclear: "Unclear" };
export function minutes(total: number): string {
  if (total < 60) return `${total} min`;
  const hours = Math.round((total / 60) * 2) / 2;
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}
export const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
