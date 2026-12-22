import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { getGlobalDispatcher, MockAgent, setGlobalDispatcher } from "undici";
import { createReader, firecrawlRenderer, isPublicAddress, ReadError } from "../lib/reader.ts";

const long = "Register your app in the developer console. ".repeat(30);
let server: http.Server;
let base: string;
before(async () => {
  server = http.createServer((req, res) => {
    const html = (body: string, status = 200) => res.writeHead(status, { "content-type": "text/html; charset=utf-8" }).end(body);
    if (req.url === "/ok") return html(`<title>Docs</title><p>${long}</p>`);
    if (req.url === "/language") return html(`<p>Language: ${req.headers["accept-language"]}. ${long}</p>`);
    if (req.url === "/moved") return res.writeHead(302, { location: "/ok" }).end();
    if (req.url === "/to-metadata") return res.writeHead(302, { location: "http://169.254.169.254/latest" }).end();
    if (req.url === "/loop") return res.writeHead(302, { location: "/loop" }).end();
    if (req.url === "/denied") return html("Forbidden", 403);
    if (req.url === "/shell") return html("<div>Loading...</div>");
    if (req.url === "/image") return res.writeHead(200, { "content-type": "image/png" }).end("x");
    if (req.url === "/huge") return html("a".repeat(5000));
    return html("missing", 404);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); });

const isLocalOrPublic = (ip: string) => ip === "127.0.0.1" || isPublicAddress(ip);
const code = (c: string) => (e: unknown) => e instanceof ReadError && e.code === c;

test("knows private, loopback, link-local and mapped addresses are not public", () => {
  for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "nonsense"])
    assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ["8.8.8.8", "2606:4700:4700::1111"]) assert.equal(isPublicAddress(ip), true, ip);
});
test("refuses a private IP address in the URL", async () => {
  await assert.rejects(createReader()(`${base}/ok`), code("blocked_address"));
});
test("refuses a host name that resolves to a private address", async () => {
  await assert.rejects(createReader()(base.replace("127.0.0.1", "localhost") + "/ok"), code("blocked_address"));
});
test("refuses addresses that are not http or https, or carry credentials", async () => {
  await assert.rejects(createReader()("file:///etc/passwd"), code("bad_url"));
  await assert.rejects(createReader()("https://user:pw@example.com/"), code("bad_url"));
});
test("reads a page and reports where a redirect ended", async () => {
  const page = await createReader({ allowAddress: isLocalOrPublic })(`${base}/moved`);
  assert.equal(page.url, `${base}/ok`);
  assert.equal(page.title, "Docs");
  assert.match(page.text, /developer console/);
  assert.equal(page.via, "direct");
});
test("refuses a redirect to a private address", async () => {
  await assert.rejects(createReader({ allowAddress: isLocalOrPublic })(`${base}/to-metadata`), code("blocked_address"));
});
test("stops after too many redirects", async () => {
  await assert.rejects(createReader({ allowAddress: isLocalOrPublic })(`${base}/loop`), code("too_many_redirects"));
});
test("reports missing pages and unsupported file types", async () => {
  const read = createReader({ allowAddress: isLocalOrPublic });
  await assert.rejects(read(`${base}/nope`), code("http_error"));
  await assert.rejects(read(`${base}/image`), code("unsupported_type"));
});
test("stops reading a page over the size limit", async () => {
  await assert.rejects(createReader({ allowAddress: isLocalOrPublic, maxBytes: 1000 })(`${base}/huge`), code("too_large"));
});
test("uses the browser reader for a loading shell", async () => {
  const read = createReader({ allowAddress: isLocalOrPublic, renderPage: async (url) => ({ url, html: `<p>${long}</p>` }) });
  const page = await read(`${base}/shell`);
  assert.equal(page.via, "rendered");
  assert.match(page.text, /developer console/);
});
test("reports a loading shell as unreadable when there is no browser reader", async () => {
  await assert.rejects(createReader({ allowAddress: isLocalOrPublic })(`${base}/shell`), code("no_content"));
});
test("does not use the browser reader to get around a refusal", async () => {
  let called = false;
  const read = createReader({ allowAddress: isLocalOrPublic, renderPage: async (url) => { called = true; return { url, html: "" }; } });
  await assert.rejects(read(`${base}/denied`), code("http_error"));
  assert.equal(called, false);
});
test("cuts long text and says so", async () => {
  const page = await createReader({ allowAddress: isLocalOrPublic, maxChars: 600 })(`${base}/ok`);
  assert.equal(page.text.length, 600);
  assert.equal(page.truncated, true);
});
test("asks for English pages, directly and through Firecrawl", async () => {
  assert.match((await createReader({ allowAddress: isLocalOrPublic })(`${base}/language`)).text, /Language: en\./);
  const before = getGlobalDispatcher();
  const mock = new MockAgent();
  mock.disableNetConnect();
  let sent: { location?: unknown } = {};
  mock.get("https://api.firecrawl.dev").intercept({ path: "/v2/scrape", method: "POST" }).reply(200, (request) => { sent = JSON.parse(String(request.body)); return { data: { rawHtml: "<p>ok</p>" } }; });
  setGlobalDispatcher(mock);
  try { await firecrawlRenderer("key")("https://docs.acme.com/"); } finally { setGlobalDispatcher(before); }
  assert.deepEqual(sent.location, { country: "US", languages: ["en"] });
});
