"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { StreamLine } from "../app/api/research/route.ts";
import type { AgentEvent } from "../lib/agent.ts";
import { describeEvent } from "../lib/events.ts";
import { findInLibrary } from "../lib/find.ts";
import { AUDIENCES, type Audience } from "../lib/questions.ts";
import { AUDIENCE_NAME } from "../lib/words.ts";

type Entry = { slug: string; app: string; aliases: string[] };
type State = { step: "idle" } | { step: "offer"; app: string; near: Entry[] } | { step: "running"; app: string } | { step: "failed"; message: string };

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

export function Ask({ library, live }: { library: Entry[]; live: boolean }) {
  const router = useRouter();
  const [app, setApp] = useState("");
  const [audience, setAudience] = useState<Audience>("anyone");
  const [state, setState] = useState<State>({ step: "idle" });
  const running = state.step === "running";
  const [events, setEvents] = useState<AgentEvent[]>([]);

  const button = useRef<HTMLButtonElement>(null);
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  /** Opens the finished guide, unless the visitor has gone to another page since. */
  const open = (id: string) => { if (here.current) router.push(`/g/${id}?for=${audience}`); };

  function submit(event: FormEvent) {
    event.preventDefault();
    if (running) return;
    const name = app.trim();
    const { exact, near } = findInLibrary(name, library);
    if (exact) return router.push(`/guides/${exact.slug}?for=${audience}`);
    if (near.length > 0) return setState({ step: "offer", app: name, near });
    return research(name);
  }

  async function research(name: string) {
    // The button that started this may be about to disappear, which would lose the keyboard position.
    button.current?.focus();
    setEvents([]);
    setState({ step: "running", app: name });
    try {
      const response = await fetch("/api/research", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ app: name }) });
      if (response.headers.get("content-type")?.includes("application/json")) {
        const answer = (await response.json()) as { id?: string; message?: string };
        if (answer.id) return open(answer.id);
        return setState({ step: "failed", message: answer.message ?? "The research could not start. Try again in a minute." });
      }
      if (!response.ok || !response.body) throw new Error(`Unexpected answer ${response.status}`);
      for await (const line of readLines(response.body)) {
        if (line.type === "event") setEvents((all) => [...all, line.event]);
        if (line.type === "error") return setState({ step: "failed", message: line.message });
        if (line.type === "done") return open(line.id);
      }
      throw new Error("The stream ended early");
    } catch {
      setState({ step: "failed", message: "The connection was lost. The research may still finish. If it does, entering the same app in a few minutes opens the guide." });
    }
  }

  const shown = events.filter((e) => e.type !== "model_replied");
  return (
    <section className="ask">
      <form onSubmit={submit}>
        <h1>
          <label htmlFor="app">I want to connect my product to</label>{" "}
          <input id="app" value={app} onChange={(e) => setApp(e.target.value)} placeholder="Linear" required minLength={2} maxLength={100} autoComplete="off" readOnly={running} />{" "}
          <label htmlFor="audience">for</label>{" "}
          <select id="audience" value={audience} onChange={(e) => setAudience(e.target.value as Audience)} disabled={running}>
            {AUDIENCES.map((a) => <option key={a} value={a}>{AUDIENCE_NAME[a].toLowerCase()}</option>)}
          </select>
        </h1>
        <button ref={button} type="submit" aria-disabled={running}>{running ? "Researching" : "Plan the launch"}</button>
        <p className="ask-note">Enter a name or a website. {live ? "If the app is not in the library, an agent reads the provider’s pages now, which can take up to five minutes." : "Live research is off here, so only the apps below have a guide."}</p>
      </form>
      {state.step === "offer" && (
        <div className="log" role="status">
          <p className="log-title">The library already has {state.near.length === 1 ? "a guide" : "guides"} that may fit {state.app}.</p>
          <div className="actions">
            {state.near.map((g) => <button key={g.slug} type="button" onClick={() => router.push(`/guides/${g.slug}?for=${audience}`)}>Open {g.app}</button>)}
            {live && <button type="button" className="quiet" onClick={() => research(state.app)}>Research {state.app} instead</button>}
          </div>
        </div>
      )}
      {(state.step === "running" || state.step === "failed") && (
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
