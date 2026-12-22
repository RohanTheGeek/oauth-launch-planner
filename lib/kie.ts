import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Prices, Search } from "./agent.ts";

/**
 * kie.ai resells the same Claude models behind an Anthropic-style address. Its Claude pages describe no web search tool,
 * so search goes to a GPT model on the same key, which has one. Read on 2026-12-22 at docs.kie.ai and kie.ai/pricing.
 */
const KIE = "https://api.kie.ai";
const SEARCH_MODEL = "gpt-6-1-terra";
const SEARCH_TIMEOUT_MS = 45_000;
const USD_PER_CREDIT = 0.005;

/** US dollars per million tokens, from kie.ai's price list on 2026-12-22. */
export const KIE_PRICES: Prices = {
  "claude-opus-5-6": { input: 1.6, cacheWrite: 2, cacheRead: 0.08, output: 8 },
  "claude-sonnet-5-6": { input: 0.8, cacheWrite: 1, cacheRead: 0.04, output: 4 },
};

const failure = z.object({ code: z.number(), msg: z.string().nullish() });

/** kie.ai reports some errors as {"code": 402, "msg": "..."} with status 200. This gives them their real status, so they are handled as errors. */
export async function kieFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (!response.ok || !response.headers.get("content-type")?.includes("json")) return response;
  const parsed = failure.safeParse(await response.clone().json().catch(() => null));
  if (!parsed.success || parsed.data.code === 200) return response;
  const { code, msg } = parsed.data;
  return Response.json({ type: "error", error: { type: "api_error", message: msg ?? `kie.ai error ${code}` } }, { status: code >= 400 && code <= 599 ? code : 502 });
}

/** apiKey is null so that a key for another service is never sent here. */
export const kieClient = (key: string, baseURL = KIE) => new Anthropic({ baseURL: `${baseURL}/anthropic`, authToken: key, apiKey: null, fetch: kieFetch });

const found = z.object({ results: z.array(z.object({ title: z.string(), url: z.string(), about: z.string() })) });
const answer = z.object({
  output: z.array(z.object({ type: z.string(), content: z.array(z.object({ type: z.string(), text: z.string().optional() })).nullish() })),
  credits_consumed: z.number().nullish(),
});
const { $schema: _, ...schema } = z.toJSONSchema(found);

/** Finds pages. What comes back only helps the agent choose. A quote still has to be on a page that the site itself opened. */
export function kieSearch(key: string, signal?: AbortSignal, baseURL = KIE): Search {
  return async (query) => {
    const limit = AbortSignal.timeout(SEARCH_TIMEOUT_MS);
    const response = await kieFetch(`${baseURL}/codex/v1/responses`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: SEARCH_MODEL, stream: false, reasoning: { effort: "low" }, tools: [{ type: "web_search" }],
        input: `Search the web for: ${query}\n\nList up to 8 pages that the search returned, the provider's own pages first. Give each page's title, its exact address and one short sentence on what it covers. List only addresses that the search returned. Never build or guess one.`,
        text: { format: { type: "json_schema", name: "pages", strict: true, schema } },
      }),
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
    if (!response.ok) throw new Error(`The search failed with status ${response.status}`);
    const { output, credits_consumed } = answer.parse(await response.json());
    const text = output.flatMap((o) => (o.type === "message" ? o.content ?? [] : [])).map((c) => c.text ?? "").join("");
    const { results } = found.parse(JSON.parse(text));
    return { results: results.filter((r) => URL.canParse(r.url) && /^https?:/.test(r.url)), usd: (credits_consumed ?? 0) * USD_PER_CREDIT };
  };
}
