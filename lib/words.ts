import type { Holder, Route } from "./guide.ts";
import type { Level, Outlook } from "./outlook.ts";
import type { Audience } from "./questions.ts";

export const AUDIENCE_NAME: Record<Audience, string> = { my_team: "Just me or my team", few_customers: "A few customers", anyone: "Anyone" };
export const AUDIENCE_NOTE: Record<Audience, string> = {
  my_team: "You, or people in your own company",
  few_customers: "A handful of outside accounts, such as a pilot",
  anyone: "Any customer, without asking first",
};
export const APPROVAL_NAME: Record<Route["approval"], string> = { none: "No approval", needed: "Approval needed", unknown: "Not confirmed" };
export const HOLDER_NAME: Record<Holder, (provider: string) => string> = {
  agent: () => "Your coding agent can do this",
  you: () => "You do this",
  provider: (provider) => `${provider} does this while you wait`,
};
export const EVIDENCE_NAME = { documented: "Documented by the provider", reported: "Reported by others" };
/** Shown before anything else when a run did not finish every check. */
export function runWarning(run: { meaningCheck: "passed" | "failed"; stoppedEarly?: boolean } | undefined): string | null {
  const reasons = [
    run?.meaningCheck === "failed" && "The second check, which catches claims that misread their quote, could not run.",
    run?.stoppedEarly && "The agent did not finish repairing the claims that failed, so they were removed and parts may be missing.",
  ].filter(Boolean);
  return reasons.length > 0 ? `${reasons.join(" ")} Open the sources before you rely on this guide.` : null;
}
export const LEVEL_NAME: Record<Level, string> = { easy: "Easy", moderate: "Moderate", hard: "Hard", unclear: "Unclear" };
export function minutes(total: number): string {
  if (total < 60) return `${total} min`;
  const hours = Math.round((total / 60) * 2) / 2;
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}
/** "Moderate. Hard if you ship an agent." Nothing is added when a condition does not change the level. */
export const levelText = ({ level, extras }: Outlook): string =>
  [LEVEL_NAME[level], ...extras.filter((e) => e.level !== level).map((e) => `${LEVEL_NAME[e.level]} if ${e.onlyIf}`)].join(". ");
/** The base time, then what each condition adds. */
export const timeText = ({ yourMinutes, extras }: Outlook): string =>
  [`About ${minutes(yourMinutes)}`, ...extras.filter((e) => e.yourMinutes > 0).map((e) => `plus ${minutes(e.yourMinutes)} if ${e.onlyIf}`)].join(", ");
export const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
