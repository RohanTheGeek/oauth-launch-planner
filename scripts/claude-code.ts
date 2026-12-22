// Runs the research agent through Claude Code, signed in with your own Claude plan. For your own testing only:
// Anthropic does not allow a product to run other people's requests on a personal plan, so a hosted website uses the API.
// `npm run dev:my-claude` uses this for the website on your own computer.
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSdkMcpServer, query, tool, type Options, type SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import {
  createStreamWatcher, createWorkbench, eventLog, LIMIT_REACHED, readPageInput, SYSTEM, TOOL_TEXT,
  type AgentEvent, type FinishedGuide, type Model, type Outcome, type ResearchResult,
} from "../lib/agent.ts";
import { guideDraft } from "../lib/guide.ts";
import { JUDGE_MODEL, JUDGE_SYSTEM, verdicts } from "../lib/live.ts";
import type { Judge } from "../lib/meaning.ts";
import { createReader } from "../lib/reader.ts";
import { chromiumRenderer } from "./browser.ts";

const HARD_STOP_MS = 15 * 60_000;
const WRAP_UP_MS = 6 * 60_000;
const MAX_SEARCHES = 8;
const MAX_PAGES = 12;

export type PlanUsage = { model: string; inputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; outputTokens: number }[];
/** Time and usage here describe Claude Code on this computer. They do not predict the API's time or price. */
export type ClaudeCodeRun = Omit<ResearchResult, "usage" | "servedBy"> & { runner: "claude-code"; usage: PlanUsage; judgeUsage: PlanUsage };

/** Starts a session with nothing but the tools named: no settings, hooks, connectors or files from this computer. */
async function isolated(options: Options): Promise<Options> {
  // With an API key in the environment, Claude Code would bill the key instead of using the plan.
  const { ANTHROPIC_API_KEY: _, ANTHROPIC_AUTH_TOKEN: __, ...env } = process.env;
  const cwd = join(tmpdir(), "planner-claude-code");
  await mkdir(cwd, { recursive: true });
  return {
    cwd,
    settingSources: [], strictMcpConfig: true, persistSession: false, permissionMode: "dontAsk",
    pathToClaudeCodeExecutable: process.env.CLAUDE_PATH,
    ...options,
    env: { ...env, MAX_MCP_OUTPUT_TOKENS: "60000", ...options.env },
  };
}

const usageOf = (result: SDKResultMessage): PlanUsage => Object.entries(result.modelUsage).map(([model, u]) => ({
  model, inputTokens: u.inputTokens, cacheReadTokens: u.cacheReadInputTokens, cacheWriteTokens: u.cacheCreationInputTokens, outputTokens: u.outputTokens,
}));

export function claudeCodeJudge(onUsage: (usage: PlanUsage) => void = () => {}, env?: Options["env"]): Judge {
  return async (items) => {
    const { $schema: _, ...schema } = z.toJSONSchema(verdicts, { target: "draft-7" });
    const options = await isolated({
      model: JUDGE_MODEL, effort: "low", systemPrompt: JUDGE_SYSTEM, tools: [], outputFormat: { type: "json_schema", schema }, env,
    });
    for await (const message of query({ prompt: JSON.stringify(items), options })) {
      if (message.type !== "result") continue;
      onUsage(usageOf(message));
      if (message.subtype !== "success" || message.is_error) throw new Error(`The second check stopped early: ${message.subtype}`);
      return verdicts.parse(message.structured_output).verdicts;
    }
    throw new Error("The second check gave no result");
  };
}

export async function researchWithClaudeCode(app: string, { model, onEvent, env }: { model: Model; onEvent?: (e: AgentEvent) => void; env?: Options["env"] }): Promise<ClaudeCodeRun> {
  const startedAt = Date.now();
  const { events, emit } = eventLog(startedAt, Date.now, onEvent);
  const watch = createStreamWatcher(emit);
  const judgeUsage: PlanUsage = [];
  const ask = claudeCodeJudge((u) => judgeUsage.push(...u), env);
  // The run carries on without the second check and says so, but the cause belongs on screen.
  const judge: Judge = (items) => ask(items).catch((error) => { console.error("Second check failed:", error); throw error; });
  // Some documentation sites show their text only in a browser.
  const chromium = process.env.CHROMIUM_PATH;
  const { runRead, runSubmit, saved, stopped } = createWorkbench({ readPage: createReader({ renderPage: chromium ? chromiumRenderer(chromium) : undefined }), judge, emit, maxPages: MAX_PAGES });

  const abortController = new AbortController();
  const timer = setTimeout(() => abortController.abort(), HARD_STOP_MS);
  let searches = 0;
  let finished: FinishedGuide | undefined;
  let failure: unknown;
  let stoppedByItself = false;
  const answer = async (work: Promise<Outcome>) => {
    try {
      const outcome = await work;
      finished ??= outcome.finished;
      const late = !finished && (searches >= MAX_SEARCHES || Date.now() - startedAt > WRAP_UP_MS);
      const texts = [outcome.finished ? "Accepted. The work is done, so stop here." : outcome.text, ...(late ? [LIMIT_REACHED] : [])];
      return { content: texts.map((text) => ({ type: "text" as const, text })), isError: outcome.isError ?? false };
    } catch (error) {
      failure = error;
      abortController.abort();
      throw error;
    }
  };
  const planner = createSdkMcpServer({
    name: "planner", alwaysLoad: true, timeout: 5 * 60_000,
    tools: [
      tool("read_page", TOOL_TEXT.read_page, readPageInput.shape, (input) => answer(runRead(input))),
      tool("submit_guide", TOOL_TEXT.submit_guide, guideDraft.shape, (input) => answer(runSubmit(input))),
    ],
  });

  let usage: PlanUsage = [];
  try {
    const options = await isolated({
      model, effort: "medium", systemPrompt: SYSTEM, maxTurns: 40, abortController, env, includePartialMessages: true,
      tools: ["WebSearch"], mcpServers: { planner }, allowedTools: ["WebSearch", "mcp__planner__read_page", "mcp__planner__submit_guide"],
    });
    for await (const message of query({ prompt: `Research this app: ${app}`, options })) {
      if (message.type === "stream_event" && message.parent_tool_use_id === null) watch(message.event);
      if (message.type === "result") {
        usage = usageOf(message);
        // A session that ran out of turns or hit an API error also ends with a result.
        stoppedByItself = message.subtype === "success" && !message.is_error;
      }
      if (message.type !== "assistant") continue;
      for (const block of message.message.content) {
        if (block.type !== "tool_use" || block.name !== "WebSearch") continue;
        searches++;
        emit({ type: "searched", query: String((block.input as { query?: unknown }).query ?? "") });
      }
    }
  } catch (error) {
    // A guide that was already accepted is kept, even if the session then ends badly.
    finished ??= saved();
    if (!finished) throw failure ?? error;
  } finally {
    clearTimeout(timer);
  }
  finished ??= saved();
  if (!finished) {
    const reason = "Claude finished without an accepted guide";
    throw stoppedByItself ? stopped(reason) : new Error(reason);
  }
  return { ...finished, runner: "claude-code", model, events, usage, judgeUsage, durationMs: Date.now() - startedAt };
}
