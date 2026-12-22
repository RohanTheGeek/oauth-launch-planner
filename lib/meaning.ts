import type { Claim } from "./guide.ts";
import { findPage } from "./guide.ts";
import { tidy } from "./quotes.ts";
import type { Page } from "./reader.ts";

export type JudgeItem = { id: string; statement: string; quote: string; context: string };
export type Verdict = { id: string; supported: boolean; reason: string };
export type Judge = (items: JudgeItem[]) => Promise<Verdict[]>;

const BEFORE = 1800;
const AFTER = 500;

/** The text around a quote. More is taken from before it, because that is where its heading is. */
export function contextFor(quote: string, pageText: string): string {
  const text = tidy(pageText);
  const wanted = tidy(quote);
  const at = text.toLowerCase().indexOf(wanted.toLowerCase());
  if (at === -1) return "";
  return text.slice(Math.max(0, at - BEFORE), at + wanted.length + AFTER);
}

/** Asks a second reader whether each claim says what its quote means. Returns the claims that do not, with the reason. */
export async function checkMeaning(claims: Claim[], pages: Page[], judge: Judge): Promise<Map<string, string>> {
  if (claims.length === 0) return new Map();
  const items = claims.map(({ id, statement, quote, sourceUrl }) => ({
    id, statement, quote, context: contextFor(quote, findPage(sourceUrl, pages)?.text ?? ""),
  }));
  const verdicts = new Map((await judge(items)).map((v) => [v.id, v]));
  const misread = new Map<string, string>();
  for (const { id } of items) {
    const verdict = verdicts.get(id);
    if (!verdict?.supported) misread.set(id, verdict?.reason ?? "The second check gave no answer for this claim");
  }
  return misread;
}
