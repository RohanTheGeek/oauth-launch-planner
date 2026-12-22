import type { ResearchResult } from "./agent.ts";
import type { VerifiedGuide } from "./guide.ts";

/** What a guide page needs, whether the guide was prepared ahead of time or generated live. */
export type Guide = Omit<VerifiedGuide, "problems" | "oauth"> & {
  /** Guides made before 22 December 2026 do not have these two. */
  oauth?: VerifiedGuide["oauth"];
  otherMeanings?: string[];
  app: string;
  provider: string;
  summary: string;
  checkedAt: string;
  sources: { url: string; title: string; readAt: string }[];
  /** Present only when the live agent wrote the guide. */
  run?: Pick<ResearchResult, "model" | "servedBy" | "durationMs" | "usage" | "events" | "meaningCheck" | "stoppedEarly"> & {
    /** Set when the agent ran through Claude Code on a developer's own computer instead of on this site. */
    runner?: "claude-code";
  };
};
