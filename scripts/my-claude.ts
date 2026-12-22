// Tests with your own Claude plan, through the Claude Code sign-in on this computer. See scripts/claude-code.ts.
//   my-claude judge <planted-errors folder> <correct folder>
//   my-claude judge <file of test items>
//   my-claude research "Linear" [--model claude-sonnet-5-6]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { MODELS } from "../lib/agent.ts";
import { describeEvent } from "../lib/events.ts";
import { appKey } from "../lib/store.ts";
import { claudeCodeJudge, researchWithClaudeCode } from "./claude-code.ts";
import { loadJudgeTest, testJudge, type TestItem } from "./judge-test.ts";

const { values, positionals: [command, ...rest] } = parseArgs({ allowPositionals: true, options: { model: { type: "string", default: "claude-opus-5-6" } } });
const model = MODELS.find((m) => m === values.model);
if (command === "judge" && (rest.length === 1 || rest.length === 2)) {
  const [first, rightDir] = rest as [string, string?];
  const items = rightDir ? await loadJudgeTest(first, rightDir) : JSON.parse(await readFile(first, "utf8")) as TestItem[];
  await testJudge(claudeCodeJudge(), items);
} else if (command === "research" && rest.length > 0 && model) {
  const app = rest.join(" ");
  const result = await researchWithClaudeCode(app, { model, onEvent: (e) => console.log(`${(e.atMs / 1000).toFixed(1).padStart(6)}s  ${describeEvent(e)}`) });
  const file = `runs/${appKey(app)}--${model}--claude-code--${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  await mkdir("runs", { recursive: true });
  await writeFile(file, JSON.stringify(result, null, 2));
  console.log(`\n${result.summary}\n\n${result.claims.length} claims kept, ${result.rejected.length} dropped, ${result.notFound.length} gaps, second check ${result.meaningCheck}, ${(result.durationMs / 1000).toFixed(0)}s in Claude Code. Saved to ${file}`);
} else {
  console.error(`Usage: my-claude judge <wrong> <right> | my-claude research "App" [--model ${MODELS.join(" | ")}]`);
  process.exitCode = 1;
}
