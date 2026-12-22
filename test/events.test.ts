import { test } from "node:test";
import assert from "node:assert/strict";
import type Anthropic from "@anthropic-ai/sdk";
import { createStreamWatcher, eventLog, type AgentEvent, type NewEvent } from "../lib/agent.ts";
import { describeEvent, progress } from "../lib/events.ts";

const at = (events: NewEvent[]) => events.map((e, i) => ({ atMs: i, ...e }) as AgentEvent);
const url = "https://docs.acme.com/oauth";
const read: NewEvent[] = [{ type: "model_working" }, { type: "searched", query: "acme oauth" }, { type: "opening_page", url }, { type: "page_read", asked: url, url, title: "OAuth", via: "direct", characters: 10 }];
const draft: NewEvent[] = [{ type: "writing_guide", characters: 4000 }, { type: "checking_guide", attempt: 1 }, { type: "quotes_checked", accepted: 9, rejected: 1 }];
const now = (events: NewEvent[]) => { const p = progress(at(events)); return [p.steps.findIndex((s) => s.state === "now"), p.now]; };

test("follows a run from its first search to the second check", () => {
  assert.deepEqual(now([]), [0, "Working out which product you mean"]);
  assert.deepEqual(now([{ type: "searching", query: "acme oauth" }]), [0, "Searching for “acme oauth”"]);
  assert.deepEqual(now(read.slice(0, 2)), [0, "Choosing which pages to open"]);
  assert.deepEqual(now(read.slice(0, 3)), [0, `Opening ${url}`]);
  assert.deepEqual(now(read), [0, "Deciding what to read or write next"]);
  assert.deepEqual(now([...read, draft[0]!]), [1, "Writing the guide"]);
  assert.deepEqual(now([...read, ...draft.slice(0, 2)]), [2, "Looking for each quote on its page"]);
  assert.deepEqual(now([...read, ...draft]), [3, "A second reader is comparing 9 claims with the pages"]);
  assert.deepEqual(progress(at([...read, ...draft])).steps.map((s) => s.detail), ["1 search, 1 page read", "4,000 characters", "9 of 10 passed", ""]);
});
test("shows a repair as a step of its own, only when there is one", () => {
  const checked = (problems?: string[]): NewEvent => ({ type: "guide_checked", accepted: 9, rejected: 1, attempt: 1, meaningCheck: "passed", ...(problems && { problems }) });
  assert.deepEqual(now([...read, ...draft, checked()]), [3, "Saving the guide"]);
  assert.equal(progress(at([...read, ...draft, checked()])).steps.length, 4);
  assert.deepEqual(now([...read, ...draft, checked(["bad quote"])]), [4, "Working out how to repair what failed"]);
  assert.deepEqual(now([...read, ...draft, checked(["bad quote"]), draft[0]!]), [4, "Writing the repaired guide"]);
});
test("a closing word from the model after the last check is not another repair", () => {
  const checked = (attempt: number, problems?: string[]): NewEvent => ({ type: "guide_checked", accepted: 9, rejected: 0, attempt, meaningCheck: "passed", ...(problems && { problems }) });
  assert.deepEqual(now([...read, ...draft, checked(1, ["bad quote"]), ...draft, checked(2), { type: "model_working" }]), [4, "Saving the guide"]);
  assert.deepEqual(now([...read, ...draft, checked(1), { type: "model_working" }]), [3, "Saving the guide"]);
});
test("a page opened twice counts once", () => assert.equal(progress(at([...read, ...read])).steps[0]!.detail, "2 searches, 1 page read"));
test("logs only finished things, and keeps passing events out of the saved record", () => {
  assert.deepEqual(at(read).map(describeEvent).filter(Boolean), ["Searched for “acme oauth”", "Read OAuth (docs.acme.com)"]);
  const heard: string[] = [];
  const { events, emit } = eventLog(0, () => 5, (e) => heard.push(e.type));
  read.forEach(emit);
  assert.equal(heard.length, 4);
  assert.deepEqual(events.map((e) => e.type), ["searched", "page_read"]);
});
test("reports a search and the guide while the model is still writing", () => {
  const seen: NewEvent[] = [];
  const searches: string[] = [];
  const watch = createStreamWatcher((e) => seen.push(e), (id, query) => searches.push(`${id}: ${query}`));
  const send = (e: unknown) => watch(e as Anthropic.Beta.BetaRawMessageStreamEvent);
  const json = (index: number, partial_json: string) => send({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json } });
  send({ type: "message_start" });
  send({ type: "content_block_start", index: 0, content_block: { type: "server_tool_use", id: "s1", name: "web_search", input: {} } });
  json(0, '{"query":"ac'); json(0, 'me oauth"}');
  assert.deepEqual(searches, []);
  send({ type: "content_block_stop", index: 0 });
  assert.deepEqual(searches, ["s1: acme oauth"]);
  send({ type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "t", name: "mcp__planner__submit_guide", input: {} } });
  json(1, "x".repeat(1500)); json(1, "x".repeat(1500));
  assert.deepEqual(seen, [{ type: "model_working" }, { type: "writing_guide", characters: 0 }, { type: "writing_guide", characters: 3000 }]);
});
