import { appKey, isAddress } from "./app-key.ts";

type Entry = { slug: string; app: string; aliases: string[] };

/** Parts of a host that say nothing about the product. */
const GENERIC = new Set(["developer", "developers", "docs", "api", "app", "help", "support"]);

const words = (name: string) => appKey(name).split("-").filter(Boolean);
const startsWith = (longer: string[], shorter: string[]) => shorter.length > 0 && shorter.length <= longer.length && shorter.every((w, i) => w === longer[i]);

function parseAddress(text: string): { host: string; path: string } | null {
  if (!isAddress(text)) return null;
  const url = URL.parse(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);
  return url && { host: url.hostname.replace(/^www\./, ""), path: url.pathname };
}

/**
 * An exact match opens at once. A near one is only offered, because "LinkedIn" may not mean its company pages,
 * and another path or subdomain may be another product.
 */
export function findInLibrary<T extends Entry>(input: string, library: T[]): { exact?: T; near: T[] } {
  const key = appKey(input);
  if (!key) return { near: [] };
  const exact = library.find((g) => [g.app, ...g.aliases].some((name) => appKey(name) === key));
  if (exact) return { exact, near: [] };

  const address = parseAddress(input);
  const typed = address ? [...address.host.split(".").slice(0, -1).flatMap(words).filter((w) => !GENERIC.has(w)), ...words(address.path)] : words(input);
  return {
    near: library.filter((g) => {
      const names = [g.app, ...g.aliases.filter((a) => !isAddress(a))].map(words);
      const hosts = g.aliases.flatMap((a) => parseAddress(a)?.host ?? []);
      const brands = new Set([names[0]![0], ...names.filter((n) => n.length === 1).map((n) => n[0])]);
      return (address !== null && hosts.some((h) => address.host === h || address.host.endsWith(`.${h}`)))
        || typed.some((w) => brands.has(w))
        || names.some((name) => startsWith(name, typed) || startsWith(typed, name));
    }),
  };
}
