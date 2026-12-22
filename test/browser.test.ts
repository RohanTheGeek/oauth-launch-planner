import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import { startGuardedProxy } from "../scripts/browser.ts";

let site: http.Server;
let port: number;
before(async () => {
  site = http.createServer((_req, res) => { res.end("private page"); });
  await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
  port = (site.address() as AddressInfo).port;
});
after(() => { site.close(); });

/** Asks the proxy to open a tunnel and returns the first line it answers. */
async function tunnel(proxyPort: number, target: string): Promise<string> {
  const socket = net.connect(proxyPort, "127.0.0.1");
  socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`);
  const [first] = await new Promise<[string]>((resolve, reject) => { socket.once("data", (d) => resolve([String(d)])); socket.once("error", reject); });
  socket.destroy();
  return first.split("\r\n")[0]!;
}

test("the browser cannot reach a private address, by number or by name", async () => {
  const proxy = await startGuardedProxy();
  try {
    for (const host of ["127.0.0.1", "localhost", "[::1]", "192.168.1.1", "169.254.169.254"])
      assert.match(await tunnel(proxy.port, `${host}:${port}`), /403/, host);
  } finally { proxy.close(); }
});
test("the browser can reach an allowed address", async () => {
  const proxy = await startGuardedProxy((ip) => ip === "127.0.0.1");
  try {
    assert.match(await tunnel(proxy.port, `127.0.0.1:${port}`), /200/);
  } finally { proxy.close(); }
});
test("the browser cannot make unencrypted requests through the proxy", async () => {
  const proxy = await startGuardedProxy(() => true);
  try {
    const status = await new Promise<number | undefined>((resolve, reject) => {
      http.get({ port: proxy.port, host: "127.0.0.1", path: `http://127.0.0.1:${port}/` }, (res) => { res.resume(); resolve(res.statusCode); }).on("error", reject);
    });
    assert.equal(status, 403);
  } finally { proxy.close(); }
});
