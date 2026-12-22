import type { AgentEvent } from "./agent.ts";

/** Plain words for something the agent has actually done. */
export function describeEvent(e: AgentEvent): string {
  switch (e.type) {
    case "searched": return `Searched for “${e.query}”`;
    case "page_read": return `Read ${e.title || e.url}`;
    case "page_failed": return `Could not read ${e.url}: ${e.reason}`;
    case "checking_guide": return e.attempt === 1 ? "Wrote a draft and started checking its quotes" : "Repaired the draft and started checking it again";
    case "guide_checked": return `Checked the draft: ${e.accepted} claims passed, ${e.rejected} did not`;
    case "model_replied": return "Decided the next step";
  }
}
