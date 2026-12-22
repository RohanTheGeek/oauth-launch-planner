import type { ResearchResult } from "./agent.ts";
import type { VerifiedGuide } from "./guide.ts";

/** What a guide page needs, whether the guide was prepared ahead of time or generated live. */
export type Guide = Omit<VerifiedGuide, "problems"> & {
  app: string;
  provider: string;
  summary: string;
  checkedAt: string;
  sources: { url: string; title: string; readAt: string }[];
  /** Present only when the live agent wrote the guide. */
  run?: Pick<ResearchResult, "model" | "servedBy" | "durationMs" | "usage" | "events" | "meaningCheck">;
};
