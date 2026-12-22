"use client";

import { useState } from "react";
import type { Claim, Holder } from "../lib/guide.ts";
import { toMarkdown } from "../lib/markdown.ts";
import { AUDIENCES, QUESTION_TEXT, QUESTIONS, type Audience } from "../lib/questions.ts";
import type { Guide } from "../lib/types.ts";
import { APPROVAL_NAME, AUDIENCE_NAME, EVIDENCE_NAME, formatDate, HOLDER_NAME } from "../lib/words.ts";

const LANES: Holder[] = ["agent", "you", "provider"];
const LANE_WIDTH = 28;
const laneX = (holder: Holder) => LANES.indexOf(holder) * LANE_WIDTH + LANE_WIDTH / 2;

function minutes(total: number): string {
  if (total < 60) return `${total} min`;
  const hours = Math.round((total / 60) * 2) / 2;
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

function Fact({ claim }: { claim: Claim }) {
  return (
    <details className="fact">
      <summary>{claim.statement}</summary>
      <blockquote>{claim.quote}</blockquote>
      <p>{EVIDENCE_NAME[claim.evidence]}. <a href={claim.sourceUrl} target="_blank" rel="noreferrer nofollow">{new URL(claim.sourceUrl).hostname}</a></p>
    </details>
  );
}

function CopyButton({ text, label }: { text: () => string; label: string }) {
  const [result, setResult] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try { await navigator.clipboard.writeText(text()); setResult("copied"); }
    catch { setResult("failed"); }
    setTimeout(() => setResult("idle"), 2500);
  }
  return <button type="button" className="quiet" onClick={copy}><span aria-live="polite">{result === "copied" ? "Copied" : result === "failed" ? "Could not copy" : label}</span></button>;
}

export function GuideView({ guide, initial }: { guide: Guide; initial: Audience }) {
  const [audience, setAudience] = useState(initial);
  const route = guide.routes[audience];
  const claims = new Map(guide.claims.map((c) => [c.id, c]));
  const factsFor = (ids: string[]) => ids.flatMap((id) => claims.get(id) ?? []);
  const handsOn = route.stages.reduce((sum, s) => sum + (s.handsOnMinutes ?? 0), 0);
  const waits = route.stages.filter((s) => s.holder === "provider").length;

  function choose(next: Audience) {
    setAudience(next);
    // Keeps the address in step, so a copied link opens on the same choice.
    window.history.replaceState(null, "", `?for=${next}`);
  }

  return (
    <article className="guide">
      <h1>{guide.app}</h1>
      <p className="lead">{guide.summary}</p>

      <fieldset className="audience">
        <legend>Who needs to connect?</legend>
        {AUDIENCES.map((a) => (
          <label key={a}>
            <input type="radio" name="audience" checked={a === audience} onChange={() => choose(a)} />
            <span className="audience-name">{AUDIENCE_NAME[a]}</span>
            <span className={`verdict verdict-${guide.routes[a].approval}`}>{APPROVAL_NAME[guide.routes[a].approval]}</span>
          </label>
        ))}
      </fieldset>

      <section>
        <h2>{route.headline}</h2>
        {factsFor(route.claimIds).map((c) => <Fact key={c.id} claim={c} />)}
        <p className="effort">
          About {minutes(handsOn)} of hands-on work, by our estimate.{" "}
          {waits === 0 ? "No step waits on the provider." : `The plan waits on ${guide.provider} ${waits === 1 ? "once" : waits === 2 ? "twice" : `${waits} times`}, and that time is extra.`}
        </p>
        <div className="actions">
          <CopyButton label="Copy plan for your coding agent" text={() => toMarkdown(guide, audience)} />
          <CopyButton label="Copy link" text={() => window.location.href} />
        </div>

        <ol className="track">
          {route.stages.map((stage, i) => {
            const x = laneX(stage.holder);
            const before = route.stages[i - 1];
            const next = route.stages[i + 1];
            return (
              <li key={`${audience}-${i}`} className={`stage stage-${stage.holder}`}>
                <div className="lanes" aria-hidden="true">
                  {before && (
                    <svg width={LANE_WIDTH * 3} height="30"><path d={`M${laneX(before.holder)} 0 C${laneX(before.holder)} 18 ${x} 8 ${x} 30`} /></svg>
                  )}
                  <span className="dot" style={{ left: x }} />
                  {next && <span className="rail" style={{ left: x }} />}
                </div>
                <div className="stage-body">
                  <h3>{stage.title}</h3>
                  <p className="holder">{HOLDER_NAME[stage.holder](guide.provider)}{stage.handsOnMinutes ? `, about ${minutes(stage.handsOnMinutes)}` : ""}</p>
                  <p>{stage.detail}</p>
                  {factsFor(stage.claimIds).map((c) => <Fact key={c.id} claim={c} />)}
                  {factsFor(stage.claimIds).length === 0 && <p className="no-source">General advice. No source was found for this step.</p>}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {route.approval !== "none" && guide.submissionPack.length > 0 && (
        <section>
          <h2>Have these ready before you apply</h2>
          <ul className="pack">
            {guide.submissionPack.map((p, i) => <li key={i}><label><input type="checkbox" /> {p.item}</label></li>)}
          </ul>
        </section>
      )}

      {guide.notFound.length > 0 && (
        <section className="gaps">
          <h2>What the pages don’t say</h2>
          <dl>{guide.notFound.map((n, i) => <div key={i}><dt>{QUESTION_TEXT[n.question]}</dt><dd>{n.nextStep}</dd></div>)}</dl>
        </section>
      )}

      <section>
        <h2>All the facts</h2>
        <dl className="facts">
          {QUESTIONS.filter((q) => guide.claims.some((c) => c.question === q)).map((q) => (
            <div key={q}><dt>{QUESTION_TEXT[q]}</dt><dd>{guide.claims.filter((c) => c.question === q).map((c) => <Fact key={c.id} claim={c} />)}</dd></div>
          ))}
        </dl>
      </section>

      <section className="method">
        <h2>How this guide was made</h2>
        <p>
          {guide.run
            ? `A research agent wrote it on ${formatDate(guide.checkedAt)} in ${Math.round(guide.run.durationMs / 1000)} seconds, using ${guide.run.model}.`
            : `It was prepared ahead of time from pages read on ${formatDate(guide.checkedAt)}.`}{" "}
          Code confirmed that every quote is on the page it cites.{" "}
          {guide.run && (guide.run.meaningCheck === "passed"
            ? "A second model then checked that each claim says what its quote means."
            : "The second check, for claims that misread their quote, could not run. Open the sources before you rely on them.")}{" "}
          Nobody has tested these steps in a real account. Providers change their rules, so confirm anything that affects a launch date.
        </p>
        <details>
          <summary>Pages read ({guide.sources.length})</summary>
          <ul>{guide.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer nofollow">{s.title || s.url}</a></li>)}</ul>
        </details>
      </section>
    </article>
  );
}
