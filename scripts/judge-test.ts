// Tests a second check on real pages: claims that are wrong on purpose, and claims known to be right.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { extractPage } from "../lib/html.ts";
import { contextFor, type Judge } from "../lib/meaning.ts";
import { checkQuote } from "../lib/quotes.ts";

type SavedClaim = { statement: string; quote: string; sourceUrl: string };
async function load(dir: string, misread: boolean) {
  const { claims } = JSON.parse(await readFile(join(dir, "draft.json"), "utf8")) as { claims: SavedClaim[] };
  const saved = JSON.parse(await readFile(join(dir, "pages.json"), "utf8")) as { url: string; file: string }[];
  const text = new Map(await Promise.all(saved.map(async (p) => [p.url, extractPage(await readFile(join(dir, p.file), "utf8"), p.url).text] as const)));
  return claims
    .filter((c) => checkQuote(c.statement, c.quote, text.get(c.sourceUrl) ?? "").ok)
    .map((c) => ({ misread, statement: c.statement, quote: c.quote, context: contextFor(c.quote, text.get(c.sourceUrl)!) }));
}
export type TestItem = { id: string; misread: boolean; statement: string; quote: string; context: string };

/** Mixed together and given plain numbers, so nothing tells the judge which claims are wrong. */
export async function loadJudgeTest(wrongDir: string, rightDir: string): Promise<TestItem[]> {
  return [...await load(wrongDir, true), ...await load(rightDir, false)]
    .sort((a, b) => a.quote.localeCompare(b.quote))
    .map((item, i) => ({ id: `c${i + 1}`, ...item }));
}

export async function testJudge(judge: Judge, items: TestItem[]): Promise<void> {
  const verdicts = new Map((await judge(items.map(({ misread: _, ...item }) => item))).map((v) => [v.id, v]));

  const dropped = (id: string) => !verdicts.get(id)?.supported;
  for (const { id, misread, statement } of items) {
    console.log(`${dropped(id) === misread ? "ok   " : "WRONG"} ${statement}\n        ${verdicts.get(id)?.reason ?? "no verdict"}`);
  }
  const wrong = items.filter((i) => i.misread);
  const right = items.filter((i) => !i.misread);
  console.log(`\nCaught ${wrong.filter((i) => dropped(i.id)).length} of ${wrong.length} misread claims. Wrongly dropped ${right.filter((i) => dropped(i.id)).length} of ${right.length} correct claims.`);
}
