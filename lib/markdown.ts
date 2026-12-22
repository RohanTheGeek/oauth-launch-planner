import { QUESTION_TEXT, type Audience } from "./questions.ts";
import { hasReview, outlook } from "./outlook.ts";
import type { Guide } from "./types.ts";
import { APPROVAL_NAME, AUDIENCE_NAME, EVIDENCE_NAME, formatDate, HOLDER_NAME, levelText, runWarning, timeText } from "./words.ts";

type Exported = Pick<Guide, "app" | "provider" | "summary" | "checkedAt" | "claims" | "routes" | "submissionPack" | "notFound" | "attempt" | "run">;

/** The chosen route as Markdown, to paste into a ticket or give to a coding agent. */
export function toMarkdown(guide: Exported, audience: Audience): string {
  const route = guide.routes[audience];
  const effort = outlook(guide, audience);
  const claims = new Map(guide.claims.map((c) => [c.id, c]));
  const facts = (ids: string[]) => ids.flatMap((id) => claims.get(id) ?? [])
    .map((c) => `   - ${c.statement} (${EVIDENCE_NAME[c.evidence]}: "${c.quote}" ${c.sourceUrl})`);
  const warning = runWarning(guide.run);
  return [
    `# ${guide.app}: OAuth launch plan`,
    `Who connects: ${AUDIENCE_NAME[audience]}. ${APPROVAL_NAME[route.approval]}. Difficulty: ${levelText(effort)}. Your own time, by estimate: ${timeText(effort)}. Checked on ${formatDate(guide.checkedAt)}.`,
    warning && `**Check before use.** ${warning}`,
    route.headline,
    "## Steps",
    route.stages.map((s, i) => [
      `${i + 1}. **${s.title}**${s.optional ? " (optional)" : s.onlyIf ? ` (only if ${s.onlyIf})` : ""}. ${HOLDER_NAME[s.holder](guide.provider)}. ${s.detail}`,
      ...(s.claimIds.length > 0 ? facts(s.claimIds) : ["   - General advice, no source."]),
    ].join("\n")).join("\n"),
    guide.attempt && [
      `## Tried on ${formatDate(guide.attempt.on)}`,
      guide.attempt.summary,
      guide.attempt.saw.map((s) => `- ${s}`).join("\n"),
      `Not tried:\n${guide.attempt.notTried.map((s) => `- ${s}`).join("\n")}`,
    ].join("\n\n"),
    hasReview(guide, audience) && guide.submissionPack.length > 0 && `## Have ready before you apply\n${guide.submissionPack.map((p) => `- [ ] ${p.item}`).join("\n")}`,
    guide.notFound.length > 0 && `## Not found\n${guide.notFound.map((n) => `- ${QUESTION_TEXT[n.question]} ${n.nextStep}`).join("\n")}`,
  ].filter(Boolean).join("\n\n") + "\n";
}
