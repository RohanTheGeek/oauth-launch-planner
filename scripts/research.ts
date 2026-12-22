// Runs live research from the command line. Usage: npm run research -- "Linear" [--model claude-sonnet-5-6]
import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { MODELS } from "../lib/agent.ts";
import { describeEvent } from "../lib/events.ts";
import { chosenModel, runLiveResearch } from "../lib/live.ts";
import { appKey } from "../lib/store.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { model: { type: "string" } } });
const app = positionals.join(" ").trim();
if (!app || (values.model && !MODELS.some((m) => m === values.model))) {
  console.error(`Usage: npm run research -- "App name" [--model ${MODELS.join(" | ")}]`);
  process.exit(1);
}
const model = chosenModel(values.model);
const result = await runLiveResearch(app, { model, onEvent: (e) => console.log(`${(e.atMs / 1000).toFixed(1).padStart(6)}s  ${describeEvent(e)}`) });

const file = `runs/${appKey(app)}--${model}--${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
await mkdir("runs", { recursive: true });
await writeFile(file, JSON.stringify(result, null, 2));
console.log(`\n${result.summary}\n`);
for (const c of result.claims) console.log(`[${c.evidence}] ${c.question}: ${c.statement}\n    "${c.quote}"\n    ${c.sourceUrl}`);
for (const c of result.rejected) console.log(`[dropped, ${c.reason}] ${c.statement} ${c.detail ?? ""}`);
for (const n of result.notFound) console.log(`[not found] ${n.question}: ${n.nextStep}`);
console.log(`\n${result.claims.length} claims kept, ${result.rejected.length} dropped, meaning check ${result.meaningCheck}, ${(result.durationMs / 1000).toFixed(0)}s, about $${result.usage.estimatedUsd.toFixed(2)} before the second check. Saved to ${file}`);
