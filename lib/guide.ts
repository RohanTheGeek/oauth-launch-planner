import { z } from "zod";
import { checkQuote } from "./quotes.ts";
import { QUESTIONS, type Audience, type Question } from "./questions.ts";
import type { Page } from "./reader.ts";

const question = z.enum(QUESTIONS as [Question, ...Question[]]);


const claimIds = z.array(z.string()).describe("Ids of the claims that support this");

const route = z.object({
  approval: z.enum(["none", "needed", "unknown"]).describe("Whether the provider must approve the app for this audience. Use unknown unless a claim settles it"),
  headline: z.string().describe("One plain sentence that tells this developer what stands between them and launch"),
  claimIds: claimIds.describe("Ids of the claims that settle the approval value. Leave empty only when it is unknown"),
  stages: z.array(z.object({
    title: z.string().describe("Starts with a verb, at most eight words"),
    holder: z.enum(["agent", "you", "provider"]).describe("Who does it. agent: a coding agent could do it, such as writing callback code or drafting answers. you: needs a person, such as signing in, accepting terms or recording a video. provider: you wait for them"),
    detail: z.string().describe("One or two sentences on what to do. State no fact that the claims below do not support"),
    claimIds,
    handsOnMinutes: z.number().nullable().describe("Your estimate of working time in minutes. null when the provider holds it"),
  })).describe("In the order they happen"),
});

export const guideDraft = z.object({
  app: z.string().describe("The product, and the part of it if the guide covers only one part"),
  provider: z.string().describe("The company that runs it, such as Google for Gmail"),
  officialDomains: z.array(z.string()).describe("Domains where the provider publishes its own documentation, such as slack.com"),
  summary: z.string().describe("Two plain sentences: is approval needed, for whom, and what is the main obstacle"),
  otherMeanings: z.array(z.string()).describe("Other products that the developer's words could mean, such as Google Ads if they typed Google. Empty when there is no real doubt"),
  oauth: z.object({
    support: z.enum(["available", "not_available", "unclear"]).describe("Whether outside developers can register an OAuth app with this provider. not_available needs a claim that shows it"),
    note: z.string().describe("One plain sentence. If OAuth is not available, say what developers use instead"),
    claimIds,
  }),
  claims: z.array(z.object({
    id: z.string().describe("c1, c2 and so on"),
    question,
    statement: z.string().describe("One fact in plain words. Any number in it must also be in the quote"),
    sourceUrl: z.string().describe("Address of a page you read in this run"),
    quote: z.string().describe("Words copied exactly from that page in one unbroken piece, at least 20 characters"),
  })),
  routes: z.object({ my_team: route, few_customers: route, anyone: route }),
  submissionPack: z.array(z.object({ item: z.string().describe("One thing to have ready before applying"), claimIds })),
  notFound: z.array(z.object({
    question: question.describe("Also list a question here if your claims answer it for only some products or tiers"),
    nextStep: z.string().describe("The most useful thing the developer can do to find out"),
  })),
});
export type GuideDraft = z.infer<typeof guideDraft>;
export type Route = GuideDraft["routes"][Audience];
export type Holder = Route["stages"][number]["holder"];
type DraftClaim = GuideDraft["claims"][number];

export type Claim = DraftClaim & { evidence: "documented" | "reported"; readAt: string };
export type RejectedClaim = DraftClaim & { reason: string; detail?: string };
export type VerifiedGuide = {
  claims: Claim[];
  rejected: RejectedClaim[];
  oauth: GuideDraft["oauth"];
  routes: Record<Audience, Route>;
  submissionPack: GuideDraft["submissionPack"];
  notFound: GuideDraft["notFound"];
  /** Plain descriptions of what failed, for the model to repair. */
  problems: string[];
};

const withoutFragment = (url: string) => {
  const parsed = URL.parse(url);
  if (!parsed) return url;
  parsed.hash = "";
  return parsed.href;
};

const FORUM_HOST = /^(?:community|forums?|discuss|answers)\./;
const FORUM_PATH = /\/(?:community|forums?|questions?|answers|threads?)(?:\/|$)/i;

/** Anyone can post in a provider's forum, so a forum page is never official documentation. */
function isOfficial(url: string, domains: string[]): boolean {
  const parsed = URL.parse(url);
  if (!parsed) return false;
  const host = parsed.hostname.toLowerCase();
  if (FORUM_HOST.test(host) || FORUM_PATH.test(parsed.pathname)) return false;
  return domains.some((d) => host === d.toLowerCase() || host.endsWith(`.${d.toLowerCase()}`));
}

export function findPage(url: string, pages: Page[]): Page | undefined {
  const wanted = withoutFragment(url);
  return pages.find((p) => withoutFragment(p.url) === wanted || withoutFragment(p.requestedUrl) === wanted);
}

const UNCONFIRMED = "The pages read do not settle whether approval is needed here.";

/**
 * Keeps only claims whose quote is on a page read in this run and that were not judged a misreading.
 * Evidence labels are set here, not by the model, and an approval verdict without evidence becomes unknown.
 */
export function verifyGuide(draft: GuideDraft, pages: Page[], misread: ReadonlyMap<string, string> = new Map()): VerifiedGuide {
  const claims: Claim[] = [];
  const rejected: RejectedClaim[] = [];
  const problems: string[] = [];

  const reject = (claim: DraftClaim, reason: string, detail?: string) => {
    rejected.push({ ...claim, reason, ...(detail && { detail }) });
    problems.push(`${reason}${detail ? ` (${detail})` : ""}: ${claim.id} [${claim.question}] "${claim.statement}" quoting "${claim.quote}" from ${claim.sourceUrl}`);
  };

  const seen = new Set<string>();
  for (const claim of draft.claims) {
    if (seen.has(claim.id)) { reject(claim, "same id as an earlier claim"); continue; }
    seen.add(claim.id);
    const page = findPage(claim.sourceUrl, pages);
    if (!page) { reject(claim, "page_not_read"); continue; }
    const check = checkQuote(claim.statement, claim.quote, page.text);
    if (!check.ok) { reject(claim, check.reason, "numbers" in check ? check.numbers.join(", ") : undefined); continue; }
    const misreading = misread.get(claim.id);
    if (misreading !== undefined) { reject(claim, "misread", misreading); continue; }
    claims.push({ ...claim, sourceUrl: page.url, evidence: isOfficial(page.url, draft.officialDomains) ? "documented" : "reported", readAt: page.readAt });
  }

  const kept = new Set(claims.map((c) => c.id));
  const supported = (ids: string[]) => ids.filter((id) => kept.has(id));

  const checkRoute = (audience: Audience): Route => {
    const r = draft.routes[audience];
    const ids = supported(r.claimIds);
    const unproven = r.approval !== "unknown" && ids.length === 0;
    if (unproven) problems.push(`no evidence: the approval value for ${audience} has no claim that passed. Support it or use unknown`);
    return {
      approval: unproven ? "unknown" : r.approval,
      headline: unproven ? UNCONFIRMED : r.headline,
      claimIds: ids,
      stages: r.stages.map((s) => ({ ...s, claimIds: supported(s.claimIds) })),
    };
  };
  const routes = { my_team: checkRoute("my_team"), few_customers: checkRoute("few_customers"), anyone: checkRoute("anyone") };
  const oauthIds = supported(draft.oauth.claimIds);
  const oauthUnproven = draft.oauth.support === "not_available" && oauthIds.length === 0;
  if (oauthUnproven) problems.push("no evidence: nothing that passed shows that OAuth is not available. Support it or use unclear");
  const oauth = oauthUnproven
    ? { support: "unclear" as const, note: "The pages read do not settle whether outside developers can register an OAuth app.", claimIds: [] }
    : { ...draft.oauth, claimIds: oauthIds };
  const submissionPack = draft.submissionPack.map((p) => ({ ...p, claimIds: supported(p.claimIds) })).filter((p) => p.claimIds.length > 0);

  // A stated gap is kept even when the question has a claim: that claim may cover only one product or tier.
  const notFound = [...draft.notFound];
  const answered = new Set(claims.map((c) => c.question));
  const failed = new Set(rejected.map((c) => c.question));
  for (const q of QUESTIONS) {
    if (answered.has(q) || notFound.some((n) => n.question === q)) continue;
    notFound.push({ question: q, nextStep: "Check the provider's developer documentation or ask its developer support." });
    if (!failed.has(q)) problems.push(`unanswered: ${q}. Add a claim or list it in notFound with a next step`);
  }
  return { claims, rejected, oauth, routes, submissionPack, notFound, problems };
}
