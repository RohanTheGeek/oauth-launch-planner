import { HTMLElement, NodeType, parse, type Node } from "node-html-parser";

export type PageLink = { url: string; text: string };
export type ExtractedPage = { title: string; text: string; links: PageLink[]; thin: boolean };

const SKIPPED = new Set(["script", "style", "noscript", "template", "svg", "head", "nav", "footer", "iframe"]);
const INLINE = new Set(["a", "abbr", "b", "bdi", "bdo", "cite", "code", "em", "font", "i", "kbd", "label", "mark", "q", "s", "samp", "small", "span", "strong", "sub", "sup", "time", "u", "var", "wbr"]);
const THIN_BELOW = 200;
const SHELL_BELOW = 1000;
/** Rendered copies of some documentation sites carry their page data as bare text. It can be ten times longer than the page. */
const PAGE_DATA_ABOVE = 2000;

/**
 * Turns HTML into plain text. Collapsed or hidden answers are kept on purpose, because help pages
 * often put review times inside an accordion.
 */
export function extractPage(html: string, baseUrl: string): ExtractedPage {
  const root = parse(html.replace(/^\s*<!doctype[^>]*>/i, ""), { blockTextElements: { script: false, style: false, noscript: false } });
  const text = textOf(root).replace(/[^\S\n]+/g, " ").replace(/ ?\n[ \n]*/g, "\n").trim();
  const looksLikeShell = /loading|enable javascript|javascript is (?:required|disabled)/i.test(text);
  return {
    title: root.querySelector("title")?.text.trim() ?? "",
    text,
    links: linksOf(root, baseUrl),
    thin: text.length < THIN_BELOW || (text.length < SHELL_BELOW && looksLikeShell),
  };
}

function textOf(node: Node): string {
  if (node.nodeType === NodeType.TEXT_NODE) return isPageData(node.text) ? "" : node.text;
  if (!(node instanceof HTMLElement)) return "";
  const tag = node.rawTagName?.toLowerCase() ?? "";
  if (SKIPPED.has(tag)) return "";
  const inner = node.childNodes.map(textOf).join("");
  return INLINE.has(tag) ? inner : `\n${inner}\n`;
}

function isPageData(text: string): boolean {
  return text.length > PAGE_DATA_ABOVE && /^\s*\{"/.test(text);
}

function linksOf(root: HTMLElement, baseUrl: string): PageLink[] {
  const found = new Map<string, PageLink>();
  for (const a of root.querySelectorAll("a[href]")) {
    const url = URL.parse(a.getAttribute("href") ?? "", baseUrl);
    if (!url || !/^https?:$/.test(url.protocol)) continue;
    url.hash = "";
    const text = a.text.replace(/\s+/g, " ").trim();
    if (text && !found.has(url.href)) found.set(url.href, { url: url.href, text: text.slice(0, 100) });
  }
  return [...found.values()];
}
