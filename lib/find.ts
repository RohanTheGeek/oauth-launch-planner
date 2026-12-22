import { appKey } from "./app-key.ts";

type Entry = { slug: string; app: string; aliases: string[] };

const words = (key: string) => key.split("-");
const startsWith = (longer: string[], shorter: string[]) => shorter.length < longer.length && shorter.every((w, i) => w === longer[i]);

/** An exact match opens at once. A near one is only offered, because "LinkedIn" may not mean its company pages. */
export function findInLibrary<T extends Entry>(input: string, library: T[]): { exact?: T; near: T[] } {
  const key = appKey(input);
  if (!key) return { near: [] };
  const exact = library.find((g) => [g.app, ...g.aliases].some((name) => appKey(name) === key));
  if (exact) return { exact, near: [] };
  const typed = words(key);
  return { near: library.filter((g) => { const name = words(appKey(g.app)); return startsWith(name, typed) || startsWith(typed, name); }) };
}
