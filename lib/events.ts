import type { AgentEvent } from "./agent.ts";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const place = (url: string) => (URL.parse(url)?.hostname ?? url).replace(/^www\./, "");

/** Plain words for something the agent has actually done, or null for an event that only says what is going on now. */
export function describeEvent(e: AgentEvent): string | null {
  switch (e.type) {
    case "searched": return `Searched for “${e.query}”`;
    case "page_read": return `Read ${e.title || e.url} (${place(e.url)})`;
    case "page_failed": return `Could not read ${e.url}: ${e.reason}`;
    case "checking_guide": return e.attempt === 1 ? "Finished a draft" : "Finished the repaired draft";
    case "quotes_checked": return `Looked for every quote on its page: ${plural(e.accepted, "claim")} passed, ${e.rejected} did not`;
    case "guide_checked": return e.meaningCheck === "failed"
      ? "The second check could not run. The guide will say so"
      : `A second reader compared the claims with their pages. ${plural(e.accepted, "claim")} kept, ${e.rejected} dropped in all${e.problems && e.attempt === 1 ? `. Sent ${plural(e.problems.length, "problem")} back for repair` : ""}`;
    case "model_replied": case "model_working": case "searching": case "opening_page": case "writing_guide": return null;
  }
}

export type Step = { name: string; state: "done" | "now" | "todo"; detail: string };

/** Where a run stands, worked out from its events alone. */
export function progress(events: AgentEvent[]): { steps: Step[]; now: string } {
  const last = <T extends AgentEvent["type"]>(type: T) => events.findLast((e) => e.type === type) as Extract<AgentEvent, { type: T }> | undefined;
  const count = (type: AgentEvent["type"]) => events.filter((e) => e.type === type).length;
  const latest = events.findLast((e) => e.type !== "model_replied")?.type;
  const finished = new Set(events.flatMap((e) => (e.type === "page_read" ? e.asked : e.type === "page_failed" ? e.url : [])));
  const opening = [...new Set(events.flatMap((e) => (e.type === "opening_page" ? e.url : [])))].filter((url) => !finished.has(url));
  const searches = count("searched");
  const pages = new Set(events.flatMap((e) => (e.type === "page_read" ? e.url : []))).size;
  const quotes = last("quotes_checked");
  const checked = last("guide_checked");
  const repairing = Boolean(events.find((e) => e.type === "guide_checked" && e.attempt === 1 && e.problems));
  const written = last("writing_guide")?.characters ?? 0;

  const at = repairing ? 4
    : checked || latest === "quotes_checked" ? 3
    : latest === "checking_guide" ? 2
    : latest === "writing_guide" ? 1
    : 0;
  const steps = [
    { name: "Find and read the provider’s pages", detail: searches + pages > 0 ? `${plural(searches, "search", "searches")}, ${plural(pages, "page")} read` : "" },
    { name: "Write the guide", detail: written > 0 ? `${written.toLocaleString("en")} characters` : "" },
    { name: "Find every quote on its page", detail: quotes ? `${quotes.accepted} of ${quotes.accepted + quotes.rejected} passed` : "" },
    { name: "Have a second reader check the meaning", detail: checked ? (checked.meaningCheck === "failed" ? "could not run" : `${plural(checked.accepted, "claim")} kept`) : "" },
    ...(repairing ? [{ name: "Repair what failed, and check again", detail: "" }] : []),
  ].map((step, i): Step => ({ ...step, state: i < at ? "done" : i === at ? "now" : "todo" }));

  // After the last check the model still says a closing word, which is not a new step.
  const asking = events.findLast((e) => e.type === "searching" || e.type === "searched");
  const now = asking?.type === "searching" ? `Searching for “${asking.query}”`
    : opening.length > 0 ? `Opening ${opening.length === 1 ? opening[0] : plural(opening.length, "page")}`
    : latest === "writing_guide" ? `Writing the ${repairing ? "repaired " : ""}guide`
    : latest === "checking_guide" ? "Looking for each quote on its page"
    : latest === "quotes_checked" ? `A second reader is comparing ${plural(quotes!.accepted, "claim")} with the pages`
    : checked && (checked.attempt > 1 || !checked.problems) ? "Saving the guide"
    : repairing ? "Working out how to repair what failed"
    : pages > 0 ? "Deciding what to read or write next"
    : searches > 0 ? "Choosing which pages to open"
    : "Working out which product you mean";
  return { steps, now };
}
