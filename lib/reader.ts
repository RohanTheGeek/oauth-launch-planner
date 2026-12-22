import dns from "node:dns";
import net from "node:net";
import ipaddr from "ipaddr.js";
import { Agent, fetch, type Response } from "undici";
import { extractPage, type PageLink } from "./html.ts";

export type Page = {
  requestedUrl: string;
  /** Where the page was actually found, after redirects. */
  url: string;
  title: string;
  text: string;
  truncated: boolean;
  via: "direct" | "rendered";
  readAt: string;
  links: PageLink[];
};

export type ReadErrorCode =
  | "bad_url" | "blocked_address" | "too_many_redirects" | "http_error"
  | "unsupported_type" | "too_large" | "no_content" | "network_error";

export class ReadError extends Error {
  constructor(readonly code: ReadErrorCode, message: string) {
    super(message);
    this.name = "ReadError";
  }
}

export type RenderPage = (url: string) => Promise<{ url: string; html: string }>;

export type ReaderOptions = {
  /** Loads a page in a real browser. Used only when a page arrives without its content. */
  renderPage?: RenderPage;
  allowAddress?: (ip: string) => boolean;
  maxBytes?: number;
  maxChars?: number;
  timeoutMs?: number;
};

const MAX_REDIRECTS = 5;

export function isPublicAddress(ip: string): boolean {
  // `process` converts an IPv4 address written as IPv6, so it cannot hide a private address.
  return ipaddr.isValid(ip) && ipaddr.process(ip).range() === "unicast";
}

/** The check runs on the exact address being connected to, so a host name cannot change its answer after the check. */
export function guardedLookup(allowAddress: (ip: string) => boolean): net.LookupFunction {
  return (hostname, lookupOptions, callback) => {
    dns.lookup(hostname, { ...lookupOptions, all: true }, (error, addresses) => {
      if (error) return callback(error, "", 0);
      const blocked = addresses.find((a) => !allowAddress(a.address));
      if (blocked || !addresses[0]) return callback(new ReadError("blocked_address", `${hostname} is not a public address`), "", 0);
      if (lookupOptions.all) return callback(null, addresses);
      callback(null, addresses[0].address, addresses[0].family);
    });
  };
}

/** Creates a reader for public web pages. It never connects to a private or local address. */
export function createReader(options: ReaderOptions = {}): (url: string) => Promise<Page> {
  const { renderPage, allowAddress = isPublicAddress, maxBytes = 3_000_000, maxChars = 60_000, timeoutMs = 20_000 } = options;

  const lookup = guardedLookup(allowAddress);
  const dispatcher = new Agent({ connect: { lookup } });

  function checkUrl(value: string, base?: string): URL {
    const url = URL.parse(value, base);
    if (!url || !/^https?:$/.test(url.protocol)) throw new ReadError("bad_url", "Only http and https addresses can be read");
    if (url.username || url.password) throw new ReadError("bad_url", "Addresses with a user name or password are not read");
    // Connecting to a literal IP address skips the lookup above, so it is checked here.
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(host) && !allowAddress(host)) throw new ReadError("blocked_address", `${host} is not a public address`);
    return url;
  }

  async function open(start: string, signal: AbortSignal): Promise<{ url: URL; response: Response }> {
    let url = checkUrl(start);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await fetch(url, {
        dispatcher, signal, redirect: "manual",
        headers: { "user-agent": "oauth-guide-research/0.1", accept: "text/html,text/plain,text/markdown;q=0.9",
          // Without this, some sites pick a language at random.
          "accept-language": "en" },
      });
      const location = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !location) return { url, response };
      await response.body?.cancel();
      url = checkUrl(location, url.href);
    }
    throw new ReadError("too_many_redirects", `More than ${MAX_REDIRECTS} redirects`);
  }

  async function readBody(response: Response): Promise<string> {
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
      size += chunk.byteLength;
      if (size > maxBytes) throw new ReadError("too_large", `Page is larger than ${maxBytes} bytes`);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString("utf8");
  }

  return async function readPage(requestedUrl) {
    try {
      const { url, response } = await open(requestedUrl, AbortSignal.timeout(timeoutMs));
      // A refusal such as 401, 403 or 429 is reported, never retried another way.
      if (!response.ok) {
        await response.body?.cancel();
        throw new ReadError("http_error", `The site answered ${response.status}`);
      }
      const type = response.headers.get("content-type") ?? "";
      if (!/^(text\/(html|plain|markdown)|application\/xhtml\+xml)/i.test(type)) {
        await response.body?.cancel();
        throw new ReadError("unsupported_type", `Cannot read ${type || "a file with no type"}`);
      }
      const body = await readBody(response);
      if (/^text\/(plain|markdown)/i.test(type)) return toPage(url.href, { title: "", text: body.trim(), links: [] }, "direct");

      const direct = extractPage(body, url.href);
      if (!direct.thin) return toPage(url.href, direct, "direct");
      if (!renderPage) throw new ReadError("no_content", "The page needs a browser to show its content");
      const rendered = await renderPage(url.href);
      const extracted = extractPage(rendered.html, rendered.url);
      if (extracted.thin) throw new ReadError("no_content", "The page showed no content, even in a browser");
      return toPage(rendered.url, extracted, "rendered");
    } catch (error) {
      if (error instanceof ReadError) throw error;
      // undici wraps an error raised while connecting, so the real reason can be one level down.
      const cause = (error as Error).cause;
      if (cause instanceof ReadError) throw cause;
      throw new ReadError("network_error", (cause as Error | undefined)?.message ?? (error as Error).message);
    }

    function toPage(url: string, content: { title: string; text: string; links: PageLink[] }, via: Page["via"]): Page {
      return {
        requestedUrl, url, title: content.title, text: content.text.slice(0, maxChars),
        truncated: content.text.length > maxChars, via, readAt: new Date().toISOString(), links: content.links,
      };
    }
  };
}

/** Loads pages in Firecrawl's hosted browser. Each page uses Firecrawl credits. */
export function firecrawlRenderer(apiKey: string): RenderPage {
  return async (url) => {
    const response = await fetch("https://api.firecrawl.dev/v2/scrape", {
      method: "POST",
      signal: AbortSignal.timeout(45_000),
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ url, formats: ["rawHtml"], location: { country: "US", languages: ["en"] } }),
    });
    if (!response.ok) throw new ReadError("http_error", `Firecrawl answered ${response.status}`);
    const { data } = (await response.json()) as { data?: { rawHtml?: string; metadata?: { url?: string; statusCode?: number } } };
    if ((data?.metadata?.statusCode ?? 200) >= 400) throw new ReadError("http_error", `The site answered ${data?.metadata?.statusCode}`);
    return { url: data?.metadata?.url ?? url, html: data?.rawHtml ?? "" };
  };
}
