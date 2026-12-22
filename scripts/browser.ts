// Loads a page in the Chromium already on this computer, for sites that show their text only in a browser.
// The hosted site uses Firecrawl for the same job. See firecrawlRenderer in lib/reader.ts.
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { guardedLookup, isPublicAddress, ReadError, type RenderPage } from "../lib/reader.ts";

/** A proxy for the browser that opens encrypted connections to public addresses and nothing else. */
export async function startGuardedProxy(allowAddress: (ip: string) => boolean = isPublicAddress) {
  const lookup = guardedLookup(allowAddress);
  const sockets = new Set<net.Socket>();
  const track = (socket: net.Socket) => { sockets.add(socket); socket.on("close", () => sockets.delete(socket)); };
  const server = http.createServer((_req, res) => { res.writeHead(403).end(); });
  server.on("connection", track);
  server.on("connect", (req, client: net.Socket, head) => {
    const refuse = () => { client.end("HTTP/1.1 403 Forbidden\r\n\r\n"); };
    client.on("error", () => client.destroy());
    const target = URL.parse(`https://${req.url}`);
    if (!target) return refuse();
    const host = target.hostname.replace(/^\[|\]$/g, "");
    // A literal IP address skips the lookup, so it is checked here.
    if (net.isIP(host) && !allowAddress(host)) return refuse();
    const upstream = net.connect({ host, port: Number(target.port || 443), lookup });
    track(upstream);
    let open = false;
    upstream.on("connect", () => {
      open = true;
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      upstream.write(head);
      upstream.pipe(client).pipe(upstream);
    });
    upstream.on("error", () => { if (open) client.destroy(); else refuse(); });
    client.on("close", () => upstream.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: (server.address() as AddressInfo).port,
    close: () => { server.close(); for (const socket of sockets) socket.destroy(); },
  };
}

/** One page at a time, because each browser needs a few hundred megabytes. */
export function chromiumRenderer(executable: string): RenderPage {
  let queue: Promise<unknown> = Promise.resolve();
  return (url) => {
    const page = queue.then(() => load(executable, url));
    queue = page.catch(() => undefined);
    return page;
  };
}

async function load(executable: string, url: string): Promise<{ url: string; html: string }> {
  const proxy = await startGuardedProxy();
  const profile = await mkdtemp(path.join(os.tmpdir(), "planner-browser-"));
  try {
    const { stdout } = await promisify(execFile)(executable, [
      "--headless=new", "--disable-gpu", "--no-first-run", "--disable-extensions", "--disable-background-networking", "--accept-lang=en-US,en",
      `--user-data-dir=${profile}`, `--proxy-server=http://127.0.0.1:${proxy.port}`,
      // Without this, Chromium goes around the proxy for local addresses.
      "--proxy-bypass-list=<-loopback>", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
      "--virtual-time-budget=15000", "--dump-dom", url,
    ], { timeout: 45_000, maxBuffer: 20_000_000 });
    return { url, html: stdout };
  } catch (error) {
    throw new ReadError("network_error", `The browser could not load the page: ${(error as Error).message.split("\n")[0]}`);
  } finally {
    proxy.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
  }
}
