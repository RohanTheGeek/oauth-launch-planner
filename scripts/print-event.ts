import type { AgentEvent } from "../lib/agent.ts";
import { describeEvent } from "../lib/events.ts";

/** Prints one finished step with its time. */
export function printEvent(event: AgentEvent): void {
  const text = describeEvent(event);
  if (text) console.log(`${(event.atMs / 1000).toFixed(1).padStart(6)}s  ${text}`);
}
