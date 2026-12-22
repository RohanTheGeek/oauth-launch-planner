import { z } from "zod";
import { checkQuote, unsupportedNumbers } from "./quotes.ts";
import { AUDIENCES, QUESTIONS, type Audience, type Question } from "./questions.ts";
import type { Page } from "./reader.ts";

const question = z.enum(QUESTIONS as [Question, ...Question[]]);
const claimIds = z.array(z.string()).describe("Ids of the claims that support this");

const route = z.object({
  approval: z.enum(["none", "needed", "unknown"]).describe("Whether the provider must approve the app for this audience. It is about one app that the developer registers once. Use unknown unless a claim from the provider's own documentation settles it"),
  connectsThrough: z.enum(["one_app", "customers_own_apps"]).describe("one_app: the developer registers one app and this group connects to it. customers_own_apps: the way these pages show needs each customer to register an app of their own"),
  headline: z.string().describe("One plain sentence that tells this developer what stands between them and launch. Any number must be in the quote of a claim that this route cites"),
  claimIds: claimIds.describe("Ids of the claims that settle the approval value. Leave empty only when it is unknown"),
  stages: z.array(z.object({
    title: z.string().describe("Starts with a verb, at most eight words"),
    holder: z.enum(["agent", "you", "provider"]).describe("Who does it. agent: a coding agent could do it, such as writing callback code or drafting answers. you: needs a person, such as signing in, accepting terms or recording a video. provider: you wait for them"),
    detail: z.string().describe("One or two sentences on what to do. State no fact that the claims below do not support. Any number must be in the quote of a claim cited here"),
    claimIds,
    optional: z.boolean().describe("true only when no app needs this step to connect this group, such as a marketplace listing that is not required. A step that some permissions or kinds of app require is false and has an onlyIf. An optional step is left out of the difficulty, the time and the waits"),
    onlyIf: z.string().nullable().describe("null when every app needs this step. Otherwise the condition under which an app needs it, as words that follow 'only if', such as 'you read email through a server'. Use the same words on every step with the same condition, waits included. Its time and waits are shown as an extra"),
    handsOnMinutes: z.number().nullable().describe("Your estimate of the developer's own working time in minutes. null for agent and provider steps"),
  })).describe("In the order they happen"),
});

export const guideDraft = z.object({
  app: z.string().describe("The product's everyday name, such as Calendly. Add the part of it only if the guide covers one part, such as Gmail API. No version numbers and no brackets"),
  provider: z.string().describe("The company that runs it, such as Google for Gmail"),
  officialDomains: z.array(z.string()).describe("Domains where the provider publishes its own documentation, such as slack.com"),
  summary: z.string().describe("Two plain sentences: is approval needed, for whom, and what is the main obstacle. Any number must be in the quote of a claim"),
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

type RawStage = { title?: unknown; onlyIf?: unknown; handsOnMinutes?: unknown };
const rawStages = (draft: unknown, audience: Audience): RawStage[] => {
  const stages = (draft as { routes?: Record<string, { stages?: unknown } | undefined> } | null)?.routes?.[audience]?.stages;
  return Array.isArray(stages) ? stages.filter((s) => typeof s === "object" && s !== null) : [];
};
/**
 * A model often leaves out a field that it would have set to null. This puts null back. If the same step had a value in
 * the draft before, that value is kept, so that a repair cannot turn a step for some apps into a step for every app.
 */
export function fillOmitted(draft: unknown, before?: unknown): unknown {
  const filled = structuredClone(draft);
  for (const audience of AUDIENCES) {
    const old = new Map(rawStages(before, audience).map((s) => [s.title, s]));
    for (const stage of rawStages(filled, audience)) {
      for (const field of ["onlyIf", "handsOnMinutes"] as const) if (stage[field] === undefined) stage[field] = old.get(stage.title)?.[field] ?? null;
    }
  }
  return filled;
}
type DraftRoute = GuideDraft["routes"][Audience];
export type Route = Omit<DraftRoute, "connectsThrough" | "stages"> & {
  /** Guides made before 22 December 2026 have no onlyIf. */
  stages: (Omit<DraftRoute["stages"][number], "onlyIf"> & { onlyIf?: string | null })[];
};
export type Holder = Route["stages"][number]["holder"];
type DraftClaim = GuideDraft["claims"][number];

export type Claim = DraftClaim & { evidence: "documented" | "reported"; readAt: string };
export type RejectedClaim = DraftClaim & { reason: string; detail?: string };
export type VerifiedGuide = {
  /** The model's wording, or a plain list of the verdicts if that wording had an unsupported number or a verdict lost its evidence. */
  summary: string;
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

// The name can have a word in front, as in trailblazer-community or devforum. A word after it, as in community-management, is a product.
const FORUM_HOST = /^(?:[^.]*(?:community|forums?)|discuss|answers)\.[^.]+\./;
const FORUM_PATH = /\/(?:(?:[^/]*[-_])?(?:community|forums?)|questions?|answers|threads?)(?:\/|$)/i;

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
const FORUM_ONLY = "Only a forum or another outside page speaks to this, so approval is not confirmed.";
const OWN_APPS = "The only way the pages show without approval is that each customer registers an app of their own. They do not settle whether one shared app can connect them.";
const ASK = "Check the provider's developer documentation or ask its developer support.";
const PLAIN_TITLE: Record<Holder, (provider: string) => string> = {
  agent: () => "Do the next coding step",
  you: () => "Do the next setup step",
  provider: (provider) => `Wait for ${provider}`,
};
const PLAIN_HEADLINE: Record<Route["approval"], (provider: string) => string> = {
  none: () => "The pages read show a way to connect this group without the provider's approval.",
  needed: (provider) => `${provider} must approve the app before this group can connect.`,
  unknown: () => UNCONFIRMED,
};
const GROUP: Record<Audience, string> = { my_team: "your own team", few_customers: "a few customers", anyone: "any customer" };
const VERDICT: Record<Route["approval"], string> = { none: "no approval is needed", needed: "approval is needed", unknown: "the pages do not settle whether approval is needed" };
const plainSummary = (routes: Record<Audience, Route>) => AUDIENCES.map((a) => `For ${GROUP[a]}, ${VERDICT[routes[a].approval]}.`).join(" ");
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/);

/**
 * Keeps only claims whose quote is on a page read in this run and that were not judged a misreading.
 * Evidence labels are set here, not by the model, and an approval verdict becomes unknown without evidence from the
 * provider's own documentation, or when "none" would need every customer to register their own app.
 * The model's other wording is not checked for meaning, but a number in it must be in the quote of a kept claim.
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

  const kept = new Map(claims.map((c) => [c.id, c]));
  const supported = (ids: string[]) => ids.filter((id) => kept.has(id));
  if (claims.length === 0) problems.push("no evidence: not one claim passed, so there is nothing to publish. Open the provider's pages and quote them");

  const names = [draft.app, draft.provider];
  /** True if every number in the text is in a quote of these claims. */
  const numbersHold = (place: string, text: string, ids: string[]) => {
    const missing = unsupportedNumbers(text, ids.flatMap((id) => kept.get(id)?.quote ?? []), names);
    if (missing.length > 0) problems.push(`number_not_in_quote (${missing.join(", ")}): the ${place} says "${text}". Cite a claim whose quote has the number, or leave the number out`);
    return missing.length === 0;
  };

  const checkRoute = (audience: Audience): Route => {
    const r = draft.routes[audience];
    const ids = supported(r.claimIds);
    /** Why the verdict cannot stand, as the headline readers see and the repair the model gets. */
    const doubt = r.approval === "unknown" ? null
      : ids.length === 0 ? { headline: UNCONFIRMED, fix: `no evidence: the approval value for ${audience} has no claim that passed. Support it or use unknown` }
      : ids.every((id) => kept.get(id)?.evidence === "reported") ? { headline: FORUM_ONLY, fix: `weak evidence: the approval value for ${audience} rests only on forum posts or outside pages. Cite the provider's own documentation or use unknown` }
      : r.approval === "none" && audience !== "my_team" && r.connectsThrough === "customers_own_apps" ? { headline: OWN_APPS, fix: `wrong value: none for ${audience} means one app of the developer's can connect them. If each customer must register an app of their own, use unknown, or needed if the pages say so, and say it in the headline` }
      : null;
    if (doubt) problems.push(doubt.fix);
    const approval = doubt ? "unknown" : r.approval;
    const headlineHolds = !doubt && numbersHold(`headline for ${audience}`, r.headline, [...ids, ...r.stages.flatMap((s) => s.claimIds)]);
    return {
      approval,
      headline: headlineHolds ? r.headline : doubt?.headline ?? PLAIN_HEADLINE[approval](draft.provider),
      claimIds: ids,
      stages: r.stages.map((s, i) => {
        const place = `step ${i + 1} for ${audience}`;
        const own = supported(s.claimIds);
        return {
          ...s,
          title: numbersHold(`title of ${place}`, s.title, own) ? s.title : PLAIN_TITLE[s.holder](draft.provider),
          detail: sentences(s.detail).filter((text) => numbersHold(place, text, own)).join(" "),
          claimIds: own,
          onlyIf: s.onlyIf && !numbersHold(`condition of ${place}`, s.onlyIf, own) ? "your app is of the kind described here" : s.onlyIf,
          handsOnMinutes: s.holder === "you" ? s.handsOnMinutes : null,
        };
      }),
    };
  };
  const routes = { my_team: checkRoute("my_team"), few_customers: checkRoute("few_customers"), anyone: checkRoute("anyone") };
  const oauthIds = supported(draft.oauth.claimIds);
  const oauthUnproven = draft.oauth.support === "not_available" && oauthIds.length === 0;
  if (oauthUnproven) problems.push("no evidence: nothing that passed shows that OAuth is not available. Support it or use unclear");
  const oauth = oauthUnproven
    ? { support: "unclear" as const, note: "The pages read do not settle whether outside developers can register an OAuth app.", claimIds: [] }
    : { ...draft.oauth, note: sentences(draft.oauth.note).filter((text) => numbersHold("OAuth note", text, oauthIds)).join(" "), claimIds: oauthIds };
  const submissionPack = draft.submissionPack.map((p) => ({ ...p, claimIds: supported(p.claimIds) }))
    .filter((p) => p.claimIds.length > 0 && numbersHold("submission pack", p.item, p.claimIds));
  const all = [...kept.keys()];
  // A summary written for a verdict that has since become unknown would contradict the page below it.
  const verdictsHold = AUDIENCES.every((a) => routes[a].approval === draft.routes[a].approval);
  const summary = numbersHold("summary", draft.summary, all) && verdictsHold ? draft.summary : plainSummary(routes);

  // A stated gap is kept even when the question has a claim: that claim may cover only one product or tier.
  const notFound = draft.notFound.map((n) => (numbersHold(`next step for ${n.question}`, n.nextStep, all) ? n : { ...n, nextStep: ASK }));
  const answered = new Set(claims.map((c) => c.question));
  const failed = new Set(rejected.map((c) => c.question));
  for (const q of QUESTIONS) {
    if (answered.has(q) || notFound.some((n) => n.question === q)) continue;
    notFound.push({ question: q, nextStep: ASK });
    if (!failed.has(q)) problems.push(`unanswered: ${q}. Add a claim or list it in notFound with a next step`);
  }
  return { summary, claims, rejected, oauth, routes, submissionPack, notFound, problems };
}
