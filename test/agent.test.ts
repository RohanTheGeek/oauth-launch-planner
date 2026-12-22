import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import Anthropic from "@anthropic-ai/sdk";
import { isDropped, isReusable, NothingConfirmed, research, researchLeg, type AgentEvent, type ModelReply, type ModelRequest, type ResearchOptions, type RunState } from "../lib/agent.ts";
import { makeDraft, official as page } from "./fixtures.ts";
import { ReadError } from "../lib/reader.ts";

// The model is scripted here. These tests cover the loop around it, not its research ability.
const usage = { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, server_tool_use: { web_search_requests: 1 } };
const reply = (stop_reason: string, content: unknown[]) => ({ model: "claude-opus-5-6", stop_reason, content, usage }) as unknown as ModelReply;
const call = (id: string, name: string, input: unknown) => ({ type: "tool_use", id, name, input });
const guide = (quote: string) => { const d = makeDraft(); d.claims[0]!.quote = quote; return d; };
const good = guide("Create a new OAuth application in workspace settings");
const bad = guide("Create one by phoning the sales team");

function run(replies: ModelReply[], extra: Partial<Parameters<typeof research>[1]> = {}) {
  const requests: ModelRequest[] = [];
  const events: AgentEvent[] = [];
  const result = research("Acme", {
    model: "claude-opus-5-6",
    send: async (r) => { requests.push(structuredClone(r)); const next = replies.shift(); if (!next) throw new Error("script ran out"); return next; },
    readPage: async (url) => { if (url === page.url) return page; throw new ReadError("http_error", "404"); },
    judge: async (items) => items.map((i) => ({ id: i.id, supported: true, reason: "" })),
    onEvent: (e) => events.push(e), ...extra,
  });
  return { result, requests, events };
}
const lastBlocks = (r: ModelRequest) => r.messages.at(-1)!.content as any[];

test("reads a page, then returns the checked guide", async () => {
  const { result, events } = run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", good)])]);
  const r = await result;
  assert.equal(r.claims.length, 2);
  assert.equal(r.sources.length, 1);
  assert.deepEqual(events.map((e) => e.type).filter((t) => t !== "model_replied"), ["opening_page", "page_read", "checking_guide", "quotes_checked", "guide_checked"]);
});
test("answers every call in one message and passes on a failed read", async () => {
  const { result, requests, events } = run([
    reply("tool_use", [call("a", "read_page", { url: page.url }), call("b", "read_page", { url: "https://docs.acme.com/gone" })]),
    reply("tool_use", [call("c", "submit_guide", good)])]);
  await result;
  const results = lastBlocks(requests[1]!).filter((b) => b.type === "tool_result");
  assert.deepEqual(results.map((b) => [b.tool_use_id, b.is_error ?? false]), [["a", false], ["b", true]]);
  assert.ok(events.some((e) => e.type === "page_failed"));
});
test("sends a failed quote back once, then keeps the repaired claim", async () => {
  const { result, requests } = run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", bad)]), reply("tool_use", [call("c", "submit_guide", good)])]);
  assert.equal((await result).claims.length, 2);
  assert.match(JSON.stringify(lastBlocks(requests[2]!)), /quote_not_on_page/);
});
test("drops the claim if the repair fails too", async () => {
  const r = await run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", bad)]), reply("tool_use", [call("c", "submit_guide", bad)])]).result;
  assert.equal(r.claims.length, 1);
  assert.equal(r.rejected.length, 1);
});
test("resumes a paused turn without adding a message, and reuses its container", async () => {
  const paused = { ...reply("pause_turn", [{ type: "text", text: "..." }]), container: { id: "box1", expires_at: "" } } as ModelReply;
  const { result, requests } = run([paused, reply("tool_use", [call("b", "read_page", { url: page.url })]), reply("tool_use", [call("c", "submit_guide", good)])]);
  await result;
  assert.equal(requests[1]!.messages.at(-1)!.role, "assistant");
  assert.equal(requests[1]!.container, "box1");
});
test("never runs tools from a reply that was cut off", async () => {
  const { result, events } = run([reply("max_tokens", [call("a", "read_page", { url: page.url })])]);
  await assert.rejects(result, /max_tokens/);
  assert.ok(!events.some((e) => e.type === "page_read"));
});
test("stops with a clear error when the model refuses", async () => {
  await assert.rejects(run([reply("refusal", [])]).result, /refus/);
});
test("reminds the model once if it stops without submitting, then gives up", async () => {
  await assert.rejects(run([reply("end_turn", []), reply("end_turn", [])]).result, /without submitting/);
});
test("refuses page reads over the limit", async () => {
  const { result, requests } = run([reply("tool_use", [call("a", "read_page", { url: page.url }), call("b", "read_page", { url: "https://docs.acme.com/2" })]), reply("tool_use", [call("c", "submit_guide", good)])], { maxPages: 1 });
  await result;
  assert.match(JSON.stringify(lastBlocks(requests[1]!)[1]), /limit/);
});
test("tells the model to finish once the soft time limit has passed", async () => {
  let t = 0;
  const { result, requests } = run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("c", "submit_guide", good)])], { now: () => (t += 100_000), wrapUpMs: 50_000 });
  await result;
  assert.match(JSON.stringify(lastBlocks(requests[1]!)), /Submit the guide now/);
});
test("tells the model to finish once the search limit for the whole run is used", async () => {
  const { result, requests } = run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("c", "submit_guide", good)])], { maxSearches: 1 });
  await result;
  assert.match(JSON.stringify(lastBlocks(requests[1]!)), /Submit the guide now/);
});
test("adds up tokens, searches and cost across requests", async () => {
  const r = await run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", good)])]).result;
  assert.equal(r.usage.inputTokens, 2000);
  assert.equal(r.usage.searches, 2);
  // 2000 x $4/M + 200 x $20/M + 2 searches x $0.01
  assert.ok(Math.abs(r.usage.estimatedUsd - 0.032) < 1e-9);
});
test("sends a misread claim back once, with the reason", async () => {
  let round = 0;
  const { result, requests } = run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", good)]), reply("tool_use", [call("c", "submit_guide", good)])],
    { judge: async (items) => { round++; return items.map((i) => ({ id: i.id, supported: round > 1 || i.id !== "c2", reason: "wrong product" })); } });
  assert.equal((await result).claims.length, 2);
  assert.match(JSON.stringify(lastBlocks(requests[2]!)), /wrong product/);
});
test("says so when the meaning check could not run, and still keeps the quoted claims", async () => {
  const r = await run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", good)])], { judge: async () => { throw new Error("overloaded"); } }).result;
  assert.equal(r.meaningCheck, "failed");
  assert.equal(r.claims.length, 2);
});
test("keeps the checked first draft if the run is cut off during the repair", async () => {
  const r = await run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", bad)])]).result;
  assert.equal(r.claims.length, 1);
  assert.equal(r.stoppedEarly, true);
});
test("still fails if the run is cut off before any draft", async () => {
  await assert.rejects(run([reply("tool_use", [call("a", "read_page", { url: page.url })])]).result, /script ran out/);
});
test("publishes nothing when no claim passes, even after the repair", async () => {
  const d = makeDraft(); for (const c of d.claims) c.quote = "This sentence is nowhere on the page";
  const { result, events } = run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", d)]), reply("tool_use", [call("c", "submit_guide", d)])]);
  await assert.rejects(result, NothingConfirmed);
  assert.equal(events.filter((e) => e.type === "checking_guide").length, 2);
});
test("a guide is reused only if it finished every check", () => {
  const claims = [{}] as never;
  assert.equal(isReusable({ claims, meaningCheck: "passed" }), true);
  assert.equal(isReusable({ claims, meaningCheck: "failed" }), false);
  assert.equal(isReusable({ claims, meaningCheck: "passed", stoppedEarly: true }), false);
  assert.equal(isReusable({ claims: [], meaningCheck: "passed" }), false);
});
test("never publishes a summary with a number that failed twice", async () => {
  const d = makeDraft({ summary: "A review costs 500 dollars." });
  const { result, requests } = run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", d)]), reply("tool_use", [call("c", "submit_guide", d)])]);
  assert.doesNotMatch((await result).summary, /500/);
  assert.match(JSON.stringify(lastBlocks(requests[2]!)), /the summary says/);
});
test("sends the same request once more after a format failure, and runs none of the failed reply's tools", async () => {
  const { result, requests, events } = run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("schema_enforcement_failed", [call("x", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", good)])]);
  assert.equal((await result).claims.length, 2);
  assert.deepEqual(requests[2], requests[1]);
  assert.equal(events.filter((e) => e.type === "page_read").length, 1);
});
test("gives up after a second format failure", async () => {
  await assert.rejects(run([reply("schema_enforcement_failed", []), reply("schema_enforcement_failed", [])]).result, /schema_enforcement_failed/);
});
test("sends the request once more when the connection drops in the middle of a reply", async () => {
  let requests = 0;
  const server = createServer((_, res) => {
    requests++;
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage } })}\n\n`);
    setTimeout(() => res.destroy(), 20);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const client = new Anthropic({ apiKey: "test", baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
  try {
    await assert.rejects(run([], { send: (r) => client.beta.messages.stream(r).finalMessage() }).result, isDropped);
    assert.equal(requests, 2);
  } finally { server.close(); }
});
test("does not resend a refused request or one that our own time limit stopped", () => {
  assert.equal(isDropped(Anthropic.APIError.generate(401, undefined, "bad key", new Headers())), false);
  assert.equal(isDropped(new Anthropic.APIUserAbortError()), false);
  assert.equal(isDropped(new Anthropic.CredentialsError("no key")), false);
  assert.equal(isDropped(new Error("a bug in our code")), false);
});
test("says nothing could be confirmed when the model stops after an empty draft was refused", async () => {
  const empty = makeDraft({ claims: [] });
  const upToRefusal = () => [reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", empty)])];
  await assert.rejects(run([...upToRefusal(), reply("end_turn", []), reply("end_turn", [])]).result, NothingConfirmed);
  // A run that breaks off for another reason keeps its own error.
  await assert.rejects(run(upToRefusal()).result, /script ran out/);
});

test("runs its own searches when the model service has none, and stops at the limit", async () => {
  const asked: string[] = [];
  const search = async (query: string) => { asked.push(query); if (query === "broken") throw new Error("down"); return { results: [{ title: "OAuth", url: page.url, about: "" }], usd: 0.02 }; };
  const { result, requests, events } = run([
    reply("tool_use", [call("a", "web_search", { query: "acme oauth" }), call("b", "web_search", { query: "broken" }), call("c", "web_search", { query: "one too many" })]),
    reply("tool_use", [call("d", "read_page", { url: page.url })]),
    reply("tool_use", [call("e", "submit_guide", good)]),
  ].map((r) => ({ ...r, usage: { ...usage, server_tool_use: null } }) as ModelReply), { search, maxSearches: 2 });
  const r = await result;
  assert.deepEqual(asked, ["acme oauth", "broken"]);
  assert.equal(r.usage.searches, 2);
  assert.deepEqual(lastBlocks(requests[1]!).filter((b) => b.type === "tool_result").map((b) => b.is_error ?? false), [false, true, true]);
  assert.deepEqual(events.filter((e) => e.type === "searching" || e.type === "searched").map((e) => e.type), ["searching", "searching", "searched", "searched"]);
  assert.ok(!("fallbacks" in requests[0]!) && requests[0]!.tools!.every((t) => !("type" in t) || !t.type?.startsWith("web_search")));
});

test("a run that pauses after every reply ends with the same guide as one that does not", async () => {
  const script = () => [
    reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", bad)]), reply("tool_use", [call("c", "submit_guide", good)])];
  const whole = await run(script()).result;

  const replies = script();
  const requests: ModelRequest[] = [];
  let clock = 0;
  const options: ResearchOptions = {
    model: "claude-opus-5-6", now: () => clock, pauseAfterMs: 50,
    send: async (r) => { requests.push(structuredClone(r)); clock += 100; return replies.shift()!; },
    readPage: async () => page,
    judge: async (items) => items.map((i) => ({ id: i.id, supported: true, reason: "" })),
  };
  let resume: RunState | undefined;
  for (let legs = 1; ; legs++) {
    const leg = await researchLeg("Acme", { ...options, resume });
    if ("paused" in leg) { resume = JSON.parse(JSON.stringify(leg.paused)); clock += 5_000; continue; }
    assert.equal(legs, 3);
    assert.deepEqual(leg.finished.claims, whole.claims);
    assert.deepEqual(leg.finished.events.map((e) => e.type), whole.events.map((e) => e.type));
    assert.equal(leg.finished.usage.outputTokens, whole.usage.outputTokens);
    assert.equal(leg.finished.durationMs, 300, "the wait between two requests is not counted");
    break;
  }
  assert.equal(requests[2]!.messages.length, 5);
});
test("a run that fails after a pause keeps its checked first draft", async () => {
  const { result } = run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", bad)])]);
  assert.equal((await result).stoppedEarly, true);
  let clock = 0;
  const replies = [reply("tool_use", [call("a", "read_page", { url: page.url }), call("b", "submit_guide", bad)])];
  const options: ResearchOptions = {
    model: "claude-opus-5-6", now: () => clock, pauseAfterMs: 50, readPage: async () => page,
    send: async () => { clock += 100; const next = replies.shift(); if (!next) throw new Error("down"); return next; },
    judge: async (items) => items.map((i) => ({ id: i.id, supported: true, reason: "" })),
  };
  const first = await researchLeg("Acme", options);
  assert.ok("paused" in first);
  const second = await researchLeg("Acme", { ...options, resume: JSON.parse(JSON.stringify(first.paused)) });
  assert.ok("finished" in second && second.finished.stoppedEarly && second.finished.claims.length === 1);
});

test("goes on without the earlier thinking when the service rejects its signature, and stops if that fails too", async () => {
  const rejected = () => Anthropic.APIError.generate(400, { error: { type: "api_error", message: 'messages.1.content.0: Invalid "signature" in "thinking" block' } }, undefined, new Headers());
  const thinking = { type: "thinking", thinking: "", signature: "from another account" };
  const attempt = async (failures: number) => {
    const requests: ModelRequest[] = [];
    const replies = [reply("tool_use", [thinking, call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", good)])];
    const { result } = run([], { send: async (r) => {
      requests.push(structuredClone(r));
      if (requests.length > 1 && failures-- > 0) throw rejected();
      return replies.shift()!;
    } });
    return { guide: await result, requests };
  };
  const { guide: finished, requests } = await attempt(1);
  assert.equal(finished.claims.length, 2);
  assert.match(JSON.stringify(requests[1]!.messages), /from another account/);
  assert.deepEqual((requests[2]!.messages[1]!.content as any[]).map((b) => b.type), ["tool_use"]);
  assert.deepEqual(requests[2]!.messages[2], requests[1]!.messages[2]);
  await assert.rejects(attempt(2), /signature/);
});
test("a repair that leaves out empty fields is accepted, and keeps a condition the first draft had", async () => {
  const first = structuredClone(bad);
  first.routes.anyone.stages[0]!.onlyIf = "you read mail";
  const second = structuredClone(good) as any;
  for (const route of Object.values(second.routes) as any[]) for (const s of route.stages) { delete s.onlyIf; delete s.handsOnMinutes; }
  const r = await run([reply("tool_use", [call("a", "read_page", { url: page.url })]), reply("tool_use", [call("b", "submit_guide", first)]), reply("tool_use", [call("c", "submit_guide", second)])]).result;
  assert.equal(r.stoppedEarly, undefined);
  assert.equal(r.claims.length, 2);
  assert.equal(r.routes.anyone.stages[0]!.onlyIf, "you read mail");
  assert.equal(r.routes.my_team.stages[0]!.onlyIf, null);
});
test("a guide in the wrong shape can be sent again without using up the repair, but not forever", async () => {
  const broken = { app: "Acme" };
  const { result, requests } = run([reply("tool_use", [call("a", "read_page", { url: page.url })]), ...[broken, bad, broken, good].map((d, i) => reply("tool_use", [call(`s${i}`, "submit_guide", d)]))]);
  assert.equal((await result).claims.length, 2);
  assert.equal(requests.length, 5);
  await assert.rejects(run([1, 2, 3].map((i) => reply("tool_use", [call(`s${i}`, "submit_guide", broken)]))).result, /right shape/);
});
