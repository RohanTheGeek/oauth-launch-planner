import { createHash } from "node:crypto";
import { z } from "zod";
import { isReusable, NothingConfirmed, type AgentEvent, type RunState } from "../../../lib/agent.ts";
import { chosenModel, runLiveLeg, usesOwnPlan, whyLiveIsOff } from "../../../lib/live.ts";
import { guideKeys } from "../../../lib/app-key.ts";
import { appKey, getStore, newGuideId, type Store, type StoredGuide } from "../../../lib/store.ts";

export const maxDuration = 300;

const start = z.object({ app: z.string().trim().min(2).max(100), fresh: z.boolean().default(false) });
const next = z.object({ resume: z.string() });
const limit = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 0 && process.env[name] ? value : fallback;
};

/** One line of the response stream. */
export type StreamLine =
  | { type: "event"; event: AgentEvent }
  | { type: "done"; id: string }
  /** This request is near the host's time limit. Send the id back to go on with the same run. */
  | { type: "continue"; id: string }
  | { type: "error"; message: string };

const NOTHING_CONFIRMED = "The agent could not confirm a single fact from the pages it opened, so there is no guide. Check the spelling, or enter the address of the provider's developer site.";

const refuse = (status: number, message: string) => Response.json({ message }, { status });

/** On the developer's own computer this can use their Claude plan. The condition is written out here so that a production build leaves the import out. */
async function startResearch(app: string, onEvent: (event: AgentEvent) => void, resume?: RunState) {
  if (process.env.NODE_ENV === "development" && usesOwnPlan()) {
    const { researchWithClaudeCode } = await import("../../../scripts/claude-code.ts");
    return { finished: await researchWithClaudeCode(app, { model: chosenModel(), onEvent }) };
  }
  return runLiveLeg(app, { onEvent, resume });
}

export async function POST(request: Request): Promise<Response> {
  const input: unknown = await request.json().catch(() => null);
  const going = next.safeParse(input);
  if (going.success) {
    const store = getStore();
    const state = await store?.resume(going.data.resume);
    if (!store || !state) return refuse(404, "This research run has already gone on or ended. Enter the app again.");
    return respond(store, state.app, state);
  }

  const parsed = start.safeParse(input);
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
  const allowed = await store.reserve(visitor, { perVisitor: limit("RUNS_PER_VISITOR", 3), perDay: limit("RUNS_PER_DAY", 15) });
  if (allowed === "visitor_limit") return refuse(429, "You have used today's live runs. Open a guide in the library, or come back tomorrow.");
  if (allowed === "daily_limit") return refuse(429, "This site has used today's budget for live runs. Open a guide in the library, or come back tomorrow.");
  return respond(store, app);
}

function respond(store: Store, app: string, resume?: RunState): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // If the visitor leaves, this part of the run still finishes, because it has already been paid for.
      const write = (line: StreamLine) => { try { controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`)); } catch {} };
      try {
        const leg = await startResearch(app, (event) => write({ type: "event", event }), resume);
        if ("paused" in leg) {
          const id = newGuideId();
          await store.pause(id, leg.paused);
          return write({ type: "continue", id });
        }
        const { model, durationMs, usage, events, meaningCheck, stoppedEarly, problems: _, officialDomains, ...rest } = leg.finished;
        const { servedBy, runner, ...guide } = { servedBy: undefined, runner: undefined, judgeUsage: undefined, ...rest };
        const saved: StoredGuide = { ...guide, id: newGuideId(), run: { model, servedBy, runner, durationMs, usage, events, meaningCheck, stoppedEarly } };
        await store.save(saved, isReusable({ claims: saved.claims, meaningCheck, stoppedEarly }) ? guideKeys(app, officialDomains) : []);
        console.log("Research run finished", JSON.stringify({ id: saved.id, durationMs, usage, meaningCheck, stoppedEarly, repaired: events.some((e) => e.type === "guide_checked" && e.attempt > 1), claims: saved.claims.length }));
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
