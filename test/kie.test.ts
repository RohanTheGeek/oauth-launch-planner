import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { createJudge } from "../lib/live.ts";
import { kieClient, kieSearch } from "../lib/kie.ts";

// A stand-in that answers in the shapes kie.ai's documentation gives. It is not the real service.
async function standIn(answer: (request: { path: string; headers: IncomingMessage["headers"]; body: any }, response: ServerResponse) => void, use: (address: string) => Promise<void>) {
  const server = createServer(async (request, response) => {
    let text = "";
    for await (const part of request) text += part;
    answer({ path: request.url!, headers: request.headers, body: JSON.parse(text) }, response);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try { await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); } finally { server.closeAllConnections(); server.close(); }
}
const json = (response: ServerResponse, value: unknown) => response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
const pages = (urls: string[]) => ({ output: [{ type: "reasoning", summary: [] }, { type: "message", content: [{ type: "output_text", text: JSON.stringify({ results: urls.map((url) => ({ title: "T", url, about: "A" })) }) }] }], credits_consumed: 2 });

test("searches with the documented request, keeps web addresses only and adds up the cost", () => standIn((request, response) => {
  assert.equal(request.path, "/codex/v1/responses");
  assert.equal(request.headers.authorization, "Bearer k");
  assert.deepEqual(request.body.tools, [{ type: "web_search" }]);
  assert.equal(request.body.stream, false);
  json(response, pages(["https://docs.acme.com/oauth", "not a link", "javascript:alert(1)"]));
}, async (address) => {
  const { results, usd } = await kieSearch("k", undefined, address)("acme oauth");
  assert.deepEqual(results.map((r) => r.url), ["https://docs.acme.com/oauth"]);
  assert.equal(usd, 0.01);
}));

test("treats an error sent with status 200 as an error", () => standIn((_, response) => json(response, { code: 402, msg: "Insufficient credits" }), async (address) => {
  await assert.rejects(kieSearch("k", undefined, address)("acme"), /402/);
  const ask = kieClient("k", address).messages.create({ model: "claude-opus-5-6", max_tokens: 10, messages: [{ role: "user", content: "hi" }] });
  await assert.rejects(ask, (error: { status?: number }) => error.status === 402);
}));

/** Streams one reply in the shape of the Messages API. */
function streamText(response: ServerResponse, parts: string[]) {
  response.writeHead(200, { "content-type": "text/event-stream" });
  const send = (event: { type: string; [k: string]: unknown }) => response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  send({ type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-5-6", content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
  send({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
  for (const text of parts) send({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } });
  send({ type: "content_block_stop", index: 0 });
  send({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } });
  send({ type: "message_stop" });
  response.end();
}

const claim = (id: string) => ({ id, statement: "S", quote: "Q", context: "C" });

test("the second check asks for a stream, sends the key only as a bearer token, and reads JSON inside other text", () => {
  process.env.ANTHROPIC_API_KEY = "key-for-another-service";
  return standIn((request, response) => {
    assert.match(request.path, /^\/anthropic\/v1\/messages/);
    assert.equal(request.headers.authorization, "Bearer k");
    assert.equal(request.headers["x-api-key"], undefined);
    assert.equal(request.body.stream, true);
    streamText(response, ["```json\n{\"verdicts\":[{\"id\":\"c1\",", "\"reason\":\"Yes\",\"supported\":true}]}\n```"]);
  }, async (address) => {
    try { assert.deepEqual(await createJudge(kieClient("k", address))([claim("c1")]), [{ id: "c1", reason: "Yes", supported: true }]); }
    finally { delete process.env.ANTHROPIC_API_KEY; }
  });
});

test("the second check works in small groups, and another model takes over only the group that fails", () => {
  const asked: string[] = [];
  return standIn((request, response) => {
    const ids = (JSON.parse(request.body.messages[0].content) as { id: string }[]).map((c) => c.id);
    asked.push(`${request.body.model} ${ids.length}`);
    if (ids.includes("c20") && request.body.model === "claude-sonnet-5-6") return response.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ type: "error", error: { type: "api_error", message: "Internal error" } }));
    streamText(response, [JSON.stringify({ verdicts: ids.map((id) => ({ id, reason: "Yes", supported: true })) })]);
  }, async (address) => {
    const claims = Array.from({ length: 40 }, (_, i) => claim(`c${i + 1}`));
    const verdicts = await createJudge(kieClient("k", address))(claims);
    assert.deepEqual(verdicts.map((v) => v.id), claims.map((c) => c.id));
    assert.deepEqual(asked.sort(), ["claude-opus-5-6 15", "claude-sonnet-5-6 10", "claude-sonnet-5-6 15", "claude-sonnet-5-6 15"]);
  });
});
