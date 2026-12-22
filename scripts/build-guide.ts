// Checks a prepared draft against saved pages and writes it to the library.
// Usage: npm run build-guide -- <slug> <folder with draft.json and pages.json>
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { guideDraft, verifyGuide } from "../lib/guide.ts";
import { extractPage } from "../lib/html.ts";
import type { Page } from "../lib/reader.ts";
import type { Guide } from "../lib/types.ts";

type SavedPage = { requestedUrl: string; url: string; file: string; readAt: string };

const [slug, dir] = process.argv.slice(2);
if (!slug || !dir) throw new Error("Usage: npm run build-guide -- <slug> <folder>");
const draft = guideDraft.parse(JSON.parse(await readFile(join(dir, "draft.json"), "utf8")));
const saved = JSON.parse(await readFile(join(dir, "pages.json"), "utf8")) as SavedPage[];
const pages = await Promise.all(saved.map(async ({ file, ...page }): Promise<Page> => (
  { ...page, ...extractPage(await readFile(join(dir, file), "utf8"), page.url), truncated: false, via: "rendered" }
)));

const { problems, ...checked } = verifyGuide(draft, pages);
if (problems.length > 0) {
  console.error(`Not written. Fix these first:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
const guide: Guide = {
  app: draft.app, provider: draft.provider, summary: draft.summary, otherMeanings: draft.otherMeanings, checkedAt: saved.map((p) => p.readAt).sort()[0]!, ...checked,
  sources: pages.map(({ url, title, readAt }) => ({ url, title, readAt })),
};
await writeFile(`guides/${slug}.json`, `${JSON.stringify(guide, null, 2)}\n`);
console.log(`guides/${slug}.json: ${guide.claims.length} claims, ${guide.notFound.length} gaps`);
