"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { StreamLine } from "../app/api/research/route.ts";
import type { AgentEvent } from "../lib/agent.ts";
import { describeEvent } from "../lib/events.ts";
import { AUDIENCES, type Audience } from "../lib/questions.ts";
import { AUDIENCE_NAME } from "../lib/words.ts";

type State = { step: "idle" } | { step: "running"; app: string } | { step: "failed"; message: string };

/** Reads a stream of JSON lines as they arrive. */
async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamLine> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (rest + decoder.decode(value, { stream: true })).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) if (line) yield JSON.parse(line) as StreamLine;
  }
}

export function Ask({ library }: { library: { slug: string; app: string }[] }) {
  const router = useRouter();
  const [app, setApp] = useState("");
  const [audience, setAudience] = useState<Audience>("anyone");
  const [state, setState] = useState<State>({ step: "idle" });
  const [events, setEvents] = useState<AgentEvent[]>([]);

  async function start(event: FormEvent) {
    event.preventDefault();
    const name = app.trim();
    const ready = library.find((g) => g.app.toLowerCase() === name.toLowerCase());
    if (ready) return router.push(`/guides/${ready.slug}?for=${audience}`);

    setEvents([]);
    setState({ step: "running", app: name });
    try {
      const response = await fetch("/api/research", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ app: name }) });
      if (response.headers.get("content-type")?.includes("application/json")) {
        const answer = (await response.json()) as { id?: string; message?: string };
        if (answer.id) return router.push(`/g/${answer.id}?for=${audience}`);
        return setState({ step: "failed", message: answer.message ?? "The research could not start. Try again in a minute." });
      }
      if (!response.ok || !response.body) throw new Error(`Unexpected answer ${response.status}`);
      for await (const line of readLines(response.body)) {
        if (line.type === "event") setEvents((all) => [...all, line.event]);
        if (line.type === "error") return setState({ step: "failed", message: line.message });
        if (line.type === "done") return router.push(`/g/${line.id}?for=${audience}`);
      }
      throw new Error("The stream ended early");
    } catch {
      setState({ step: "failed", message: "The connection was lost. The guide may still finish, so enter the same app again in a few minutes to open it." });
    }
  }

  const running = state.step === "running";
  const shown = events.filter((e) => e.type !== "model_replied");
  return (
    <section className="ask">
      <form onSubmit={start}>
        <h1>
          <label htmlFor="app">I want to connect my product to</label>{" "}
          <input id="app" value={app} onChange={(e) => setApp(e.target.value)} placeholder="Linear" required minLength={2} maxLength={60} autoComplete="off" disabled={running} />{" "}
          <label htmlFor="audience">for</label>{" "}
          <select id="audience" value={audience} onChange={(e) => setAudience(e.target.value as Audience)} disabled={running}>
            {AUDIENCES.map((a) => <option key={a} value={a}>{AUDIENCE_NAME[a].toLowerCase()}</option>)}
          </select>
        </h1>
        <button type="submit" disabled={running}>{running ? "Researching" : "Plan the launch"}</button>
        <p className="ask-note">If the app is not in the library, an agent reads the provider’s pages now. That can take a few minutes.</p>
      </form>
      {state.step !== "idle" && (
        <div className="log" aria-live="polite">
          {state.step === "running" && <p className="log-title">Researching {state.app}. Keep this page open.</p>}
          <ol>
            {shown.map((e, i) => <li key={i}><time>{Math.round(e.atMs / 1000)}s</time><span>{describeEvent(e)}</span></li>)}
            {running && <li className="log-working"><time /><span>Working</span></li>}
          </ol>
          {state.step === "failed" && <p className="log-failed" role="alert">{state.message}</p>}
        </div>
      )}
    </section>
  );
}
