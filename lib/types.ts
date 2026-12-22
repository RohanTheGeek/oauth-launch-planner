import type { ResearchResult } from "./agent.ts";
import type { VerifiedGuide } from "./guide.ts";

/** Written by hand from what was seen on screen. It is kept apart from claims, which quote public pages. */
export type Attempt = {
  on: string;
  /** How far it got, in a few words. */
  reached: string;
  summary: string;
  saw: string[];
  notTried: string[];
  /** Pictures under public/attempts, with anything private covered. */
  shots?: { file: string; alt: string; width: number; height: number }[];
};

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
  /** A real try at the setup in a provider account. */
  attempt?: Attempt;
  /** Present only when the live agent wrote the guide. */
  run?: Pick<ResearchResult, "model" | "durationMs" | "events" | "meaningCheck" | "stoppedEarly"> & {
    servedBy?: string[];
    /** Claude Code reports tokens for each model and no price. */
    usage: ResearchResult["usage"] | { model: string }[];
    /** Set when the agent ran through Claude Code on a developer's own computer instead of on this site. */
    runner?: "claude-code";
  };
};
