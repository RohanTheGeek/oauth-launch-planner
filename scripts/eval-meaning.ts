// Tests the second check through the Claude API.
// Usage: npm run eval-meaning -- <file of test items>
import { readFile } from "node:fs/promises";
import Anthropic from "@anthropic-ai/sdk";
import { createJudge } from "../lib/live.ts";
import { testJudge, type TestItem } from "./judge-test.ts";

const file = process.argv[2];
if (!file) throw new Error("Usage: npm run eval-meaning -- <file of test items>");
await testJudge(createJudge(new Anthropic()), JSON.parse(await readFile(file, "utf8")) as TestItem[]);
