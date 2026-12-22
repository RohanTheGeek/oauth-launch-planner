// Tests the second check through the Claude API.
// Usage: npm run eval-meaning -- <planted-errors folder> <correct folder>
import Anthropic from "@anthropic-ai/sdk";
import { createJudge } from "../lib/live.ts";
import { loadJudgeTest, testJudge } from "./judge-test.ts";

const [wrongDir, rightDir] = process.argv.slice(2);
if (!wrongDir || !rightDir) throw new Error("Usage: npm run eval-meaning -- <planted-errors folder> <correct folder>");
await testJudge(createJudge(new Anthropic()), await loadJudgeTest(wrongDir, rightDir));
