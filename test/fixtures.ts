import type { GuideDraft } from "../lib/guide.ts";
import { QUESTIONS } from "../lib/questions.ts";
import type { Page } from "../lib/reader.ts";

export const makePage = (url: string, text: string): Page => ({ requestedUrl: url, url, title: "OAuth", text, truncated: false, via: "direct", readAt: "2026-12-22T00:00:00Z", links: [] });
export const official = makePage("https://docs.acme.com/oauth", "Create a new OAuth application in workspace settings. Apps used by other companies must pass review.");

const route = (approval: "none" | "needed" | "unknown", claimIds: string[]) => ({
  approval, connectsThrough: "one_app" as const, headline: "h", claimIds,
  stages: [{ title: "Create the app", holder: "you" as const, detail: "d", claimIds: ["c1"], optional: false, onlyIf: null, handsOnMinutes: 10 }],
});

/** A draft that passes every check. */
export const makeDraft = (over: Partial<GuideDraft> = {}): GuideDraft => ({
  app: "Acme", provider: "Acme Inc", officialDomains: ["acme.com"], summary: "s",
  oauth: { support: "available", note: "Acme offers OAuth", claimIds: ["c1"] }, otherMeanings: [],
  claims: [
    { id: "c1", question: "create_app", statement: "Create it in workspace settings", sourceUrl: official.url, quote: "Create a new OAuth application in workspace settings" },
    { id: "c2", question: "public_access", statement: "Apps for other companies are reviewed", sourceUrl: official.url, quote: "Apps used by other companies must pass review." },
  ],
  routes: { my_team: route("none", ["c1"]), few_customers: route("needed", ["c2"]), anyone: route("needed", ["c2"]) },
  submissionPack: [],
  notFound: QUESTIONS.filter((q) => q !== "create_app" && q !== "public_access").map((question) => ({ question, nextStep: "Ask support" })),
  ...over,
});
