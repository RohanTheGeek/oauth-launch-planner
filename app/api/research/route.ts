import { createHash } from "node:crypto";
import { z } from "zod";
import { isReusable, NothingConfirmed, type AgentEvent } from "../../../lib/agent.ts";
import { chosenModel, runLiveResearch, usesOwnPlan, whyLiveIsOff } from "../../../lib/live.ts";
import { guideKeys } from "../../../lib/app-key.ts";
import { appKey, getStore, newGuideId, reserveRun, type StoredGuide } from "../../../lib/store.ts";

export const maxDuration = 300;

const body = z.object({ app: z.string().trim().min(2).max(100), fresh: z.boolean().default(false) });
const limit = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 0 && process.env[name] ? value : fallback;
};

/** One line of the response stream. */
export type StreamLine =
  | { type: "event"; event: AgentEvent }
  | { type: "done"; id: string }
  | { type: "error"; message: string };

const NOTHING_CONFIRMED = "The agent could not confirm a single fact from the pages it opened, so there is no guide. Check the spelling, or enter the address of the provider's developer site.";

const refuse = (status: number, message: string) => Response.json({ message }, { status });

/** On the developer's own computer this can use their Claude plan. The condition is written out here so that a production build leaves the import out. */
async function startResearch(app: string, onEvent: (event: AgentEvent) => void) {
  if (process.env.NODE_ENV === "development" && usesOwnPlan()) {
    const { researchWithClaudeCode } = await import("../../../scripts/claude-code.ts");
    return researchWithClaudeCode(app, { model: chosenModel(), onEvent });
  }
  return runLiveResearch(app, { onEvent });
}

export async function POST(request: Request): Promise<Response> {
  const parsed = body.safeParse(await request.json().catch(() => null));
  const key = parsed.success ? appKey(parsed.data.app) : "";
  if (!parsed.success || !key) return refuse(400, "Enter an app name or website between 2 and 100 characters.");
  const { app, fresh } = parsed.data;

  const store = getStore();
  const off = await whyLiveIsOff(store);
  if (!store || off) return refuse(503, off ?? "Live research is switched off.");

  const savedId = fresh ? null : await store.findByApp(key);
  if (savedId) return Response.json({ id: savedId });

  // The address is hashed, so the store never holds it in readable form.
  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const visitor = createHash("sha256").update(address).digest("hex").slice(0, 24);
  const allowed = await reserveRun(store, visitor, { perVisitor: limit("RUNS_PER_VISITOR", 3), perDay: limit("RUNS_PER_DAY", 15) });
  if (allowed === "visitor_limit") return refuse(429, "You have used today's live runs. Open a guide in the library, or come back tomorrow.");
  if (allowed === "daily_limit") return refuse(429, "This site has used today's budget for live runs. Open a guide in the library, or come back tomorrow.");

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // If the visitor leaves, the run still finishes and is saved, because it has already been paid for.
      const write = (line: StreamLine) => { try { controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`)); } catch {} };
      try {
        const { model, durationMs, usage, events, meaningCheck, stoppedEarly, problems: _, officialDomains, ...rest } =
          await startResearch(app, (event) => write({ type: "event", event }));
        const { servedBy, runner, ...guide } = { servedBy: undefined, runner: undefined, judgeUsage: undefined, ...rest };
        const saved: StoredGuide = { ...guide, id: newGuideId(), run: { model, servedBy, runner, durationMs, usage, events, meaningCheck, stoppedEarly } };
        await store.save(saved, isReusable({ claims: saved.claims, meaningCheck, stoppedEarly }) ? guideKeys(app, guide.app, officialDomains) : []);
        write({ type: "done", id: saved.id });
      } catch (error) {
        console.error("Research run failed", error);
        if (error instanceof NothingConfirmed) return write({ type: "error", message: NOTHING_CONFIRMED });
        const timedOut = error instanceof Error && /abort|timeout/i.test(`${error.name} ${error.message}`);
        write({ type: "error", message: timedOut ? "The research took longer than the time limit, so nothing was saved. Try a more specific product name." : "The research stopped before a guide was ready, so nothing was saved. Try again in a minute." });
      } finally {
        try { controller.close(); } catch {}
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
