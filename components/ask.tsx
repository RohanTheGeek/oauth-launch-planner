"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { StreamLine } from "../app/api/research/route.ts";
import type { AgentEvent } from "../lib/agent.ts";
import { describeEvent, progress } from "../lib/events.ts";
import { findInLibrary } from "../lib/find.ts";
import { suggest } from "../lib/suggest.ts";
import { AUDIENCES, type Audience } from "../lib/questions.ts";
import { AUDIENCE_NAME, AUDIENCE_NOTE } from "../lib/words.ts";
import { ChoiceButton, SuggestField } from "./menu.tsx";

type Entry = { slug: string; app: string; aliases: string[] };
/** A clock that moves while the visitor waits, also when no event arrives. */
function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className="elapsed">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>;
}

const STEP_STATE = { done: "Done", now: "Now", todo: "Not started" };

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
      let next: { app: string } | { resume: string } | null = { app: name };
      // A long run is spread over several requests, because the host stops each one after five minutes.
      while (next) {
        const response: Response = await fetch("/api/research", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(next) });
        next = null;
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
          if (line.type === "continue") next = { resume: line.id };
        }
      }
      throw new Error("The stream ended early");
    } catch {
      setState({ step: "failed", message: "The connection was lost before the guide opened. Enter the same app again in a few minutes. If the guide was saved, it opens at once." });
    }
  }

  const shown = events.flatMap((e) => { const text = describeEvent(e); return text ? [{ atMs: e.atMs, text }] : []; });
  const { steps, now } = progress(events);
  const choices = suggest(app, library, live).map((s) => ({ key: s.app, label: s.app, note: s.ready ? "Ready guide" : "Researched live" }));
  const typed = app.trim();
  const footer = typed.length < 2 || choices.some((c) => c.label.toLowerCase() === typed.toLowerCase()) || findInLibrary(typed, library).exact ? undefined
    : live ? `Press Enter to use “${typed}”` : `There is no ready guide for “${typed}”`;
  return (
    <section className="ask">
      <form onSubmit={submit}>
        <h1>
          <label htmlFor="app">I want to connect my product to</label>{" "}
          <SuggestField id="app" value={app} onChange={setApp} choices={choices} footer={footer} busy={running} placeholder="Linear" />{" "}
          <label htmlFor="audience">for</label>{" "}
          <ChoiceButton id="audience" label="Who needs to connect" value={audience} onChange={(a) => setAudience(a as Audience)} busy={running}
            choices={AUDIENCES.map((a) => ({ key: a, label: AUDIENCE_NAME[a], note: AUDIENCE_NOTE[a] }))} />
        </h1>
        <button ref={button} type="submit" aria-disabled={running}>{running ? "Researching" : "Plan the launch"}</button>
        <p className="ask-note">Enter a name or a website. {live ? "If the app is not in the library, an agent reads the provider’s public pages now, which usually takes three to six minutes. It does not sign in anywhere or register an app for you." : "Live research is off here, so only the apps below have a guide."}</p>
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
        <div className="log">
          {state.step === "running" && (
            <>
              <p className="log-title">Researching {state.app} <Elapsed /></p>
              <p>Keep this page open. The guide opens here when it is ready.</p>
              <ol className="steps">
                {steps.map((s) => <li key={s.name} className={`step-${s.state}`}><span className="step-name">{s.name}<span className="hidden">. {STEP_STATE[s.state]}</span></span><span className="step-detail">{s.detail}</span></li>)}
              </ol>
              <p className="now" role="status">{now}</p>
            </>
          )}
          {shown.length > 0 && <h2 className="log-heading">What the agent has done</h2>}
          <ol className="events">
            {shown.map((e, i) => <li key={i}><time>{Math.round(e.atMs / 1000)}s</time><span>{e.text}</span></li>)}
          </ol>
          {state.step === "failed" && <p className="log-failed" role="alert">{state.message}</p>}
        </div>
      )}
    </section>
  );
}
