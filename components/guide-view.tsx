"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { audienceFrom } from "../lib/audience.ts";
import type { Claim, Holder } from "../lib/guide.ts";
import type { ComposioApp } from "../lib/library.ts";
import { toMarkdown } from "../lib/markdown.ts";
import { hasReview, outlook, reviewTimes, supportQuestions } from "../lib/outlook.ts";
import { AUDIENCES, QUESTION_TEXT, QUESTIONS } from "../lib/questions.ts";
import type { Guide } from "../lib/types.ts";
import { APPROVAL_NAME, AUDIENCE_NAME, EVIDENCE_NAME, formatDate, HOLDER_NAME, levelText, minutes, runWarning, timeText } from "../lib/words.ts";

const LANES: Holder[] = ["agent", "you", "provider"];
const LANE_WIDTH = 28;
const laneX = (holder: Holder) => LANES.indexOf(holder) * LANE_WIDTH + LANE_WIDTH / 2;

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

const DOCS = "https://docs.composio.dev";
const sharedAppFits = (composio: ComposioApp) => composio.managed && !composio.missesGuide;

function OwnApp({ app, composio }: { app: string; composio?: ComposioApp }) {
  const toolkit = composio && <a href={`${DOCS}/toolkits/${composio.toolkit}`} target="_blank" rel="noreferrer">Composio’s {app} page</a>;
  return (
    <section id="own-app">
      <h2>Do you need your own app?</h2>
      {!composio && <p>If you build on Composio, look for {app} in its <a href={`${DOCS}/toolkits/managed-auth`} target="_blank" rel="noreferrer">list of shared OAuth apps</a> first. If it is there, your users may be able to connect without this setup.</p>}
      {composio?.managed && <p>{sharedAppFits(composio) ? "Maybe not. Composio runs a shared OAuth app for this toolkit." : "Yes, even if you build on Composio. It runs a shared OAuth app for this toolkit, but that app does not cover this guide."} {composio.note} See {toolkit}.</p>}
      {composio && !composio.managed && <p>Yes, even if you build on Composio. It has no shared app for {app}, so you register your own and give Composio its client ID and secret. See {toolkit}.</p>}
      {(!composio || sharedAppFits(composio)) && <p>Make your own when you want your name on the consent screen, permissions the shared app does not ask for, or <a href={`${DOCS}/docs/authentication/custom-app-vs-managed-app`} target="_blank" rel="noreferrer">your own rate limits</a>.</p>}
    </section>
  );
}

export function GuideView({ guide, composio }: { guide: Guide; composio?: ComposioApp }) {
  // The address holds the choice, so the Back button and a copied link always match the page.
  const audience = audienceFrom(useSearchParams().get("for"));
  const route = guide.routes[audience];
  const claims = new Map(guide.claims.map((c) => [c.id, c]));
  const factsFor = (ids: string[]) => ids.flatMap((id) => claims.get(id) ?? []);
  const effort = outlook(guide, audience);
  const { agentSteps, waits, optionalSteps, optionalWaits, extras } = effort;
  const warning = runWarning(guide.run);
  const times = reviewTimes(guide, audience);
  const refusals = guide.claims.filter((c) => c.question === "rejection");

  return (
    <article className="guide">
      <h1>{guide.app}</h1>
      <p className="lead">{guide.summary}</p>
      <p className="other">
        Written from the provider’s public pages.{" "}
        {guide.attempt
          ? <>We also tried the setup in a real account: {guide.attempt.reached.toLowerCase()}. <a href="#attempt">See what happened</a></>
          : `${guide.run && !guide.run.runner ? "The agent" : "Nobody"} ${guide.run && !guide.run.runner ? `did not sign in to ${guide.provider} or register an app` : "has tried these steps in a real account"}.`}
      </p>

      {warning && <div className="notice" role="note"><p><strong>Check this guide before you use it.</strong> {warning}</p></div>}

      {guide.oauth && guide.oauth.support !== "available" && (
        <div className="notice" role="note">
          <p><strong>{guide.oauth.support === "not_available" ? "You can’t register an OAuth app here." : "It isn’t clear that you can register an OAuth app here."}</strong> {guide.oauth.note}</p>
          {factsFor(guide.oauth.claimIds).map((c) => <Fact key={c.id} claim={c} />)}
        </div>
      )}
      {guide.otherMeanings && guide.otherMeanings.length > 0 && <p className="other">Looking for {guide.otherMeanings.join(" or ")}? This guide does not cover that. Search for it by its full name.</p>}

      <fieldset className="audience">
        <legend>Who needs to connect?</legend>
        {AUDIENCES.map((a) => (
          <label key={a}>
            <input type="radio" name="audience" checked={a === audience} onChange={() => window.history.replaceState(null, "", `?for=${a}`)} />
            <span className="audience-name">{AUDIENCE_NAME[a]}</span>
            <span className={`verdict verdict-${guide.routes[a].approval}`}>{APPROVAL_NAME[guide.routes[a].approval]}</span>
          </label>
        ))}
      </fieldset>

      <section>
        <h2>{route.headline}</h2>
        {factsFor(route.claimIds).map((c) => <Fact key={c.id} claim={c} />)}
        <dl className="outlook">
          <div><dt>How hard</dt><dd>{levelText(effort)}</dd></div>
          <div><dt>Your time</dt><dd>{timeText(effort)}. This is an estimate{agentSteps > 0 && `. Your coding agent has ${agentSteps === 1 ? "one step" : `${agentSteps} steps`} on top`}{optionalSteps > 0 && ". Optional steps are not counted"}.</dd></div>
          <div>
            <dt>Waiting</dt>
            <dd>
              {waits === 0 ? `No ${optionalWaits > 0 || extras.some((e) => e.waits > 0) ? "required " : ""}step waits on ${guide.provider}.` : `${guide.provider} holds it ${waits === 1 ? "once" : waits === 2 ? "twice" : `${waits} times`}.`}
              {waits > 0 && (times.length > 0 ? times.map((c) => <Fact key={c.id} claim={c} />) : " The pages read give no review time for this.")}
              {extras.filter((e) => e.waits > 0).map((e) => ` ${guide.provider} holds it ${waits > 0 ? "again" : "once"} if ${e.onlyIf}.`)}
            </dd>
          </div>
          <div><dt>Skip it?</dt><dd>{composio && !sharedAppFits(composio) ? <>No. You need your own app, even on Composio. <a href="#own-app">Why?</a></> : <>Maybe, if you build on Composio. <a href="#own-app">Do you need your own app?</a></>}</dd></div>
        </dl>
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
                  <p className="holder">{stage.optional && "Optional. "}{!stage.optional && stage.onlyIf && <strong>Only if {stage.onlyIf}. </strong>}{HOLDER_NAME[stage.holder](guide.provider)}{stage.holder === "you" && stage.handsOnMinutes ? `, about ${minutes(stage.handsOnMinutes)}` : ""}</p>
                  {stage.detail && <p>{stage.detail}</p>}
                  {factsFor(stage.claimIds).map((c) => <Fact key={c.id} claim={c} />)}
                  {factsFor(stage.claimIds).length === 0 && <p className="no-source">General advice. No source was found for this step.</p>}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {guide.attempt && (
        <section id="attempt">
          <h2>What happened when we tried it</h2>
          <p>{formatDate(guide.attempt.on)}. {guide.attempt.summary}</p>
          <ul className="saw">{guide.attempt.saw.map((s) => <li key={s}>{s}</li>)}</ul>
          {guide.attempt.shots?.map((s) => (
            <a key={s.file} className="shot" href={`/attempts/${s.file}`} target="_blank" rel="noreferrer">
              <Image src={`/attempts/${s.file}`} alt={s.alt} width={s.width} height={s.height} unoptimized />
            </a>
          ))}
          {guide.attempt.shots && <p>Screenshots from the attempt, cropped to leave out account details.</p>}
          <p><strong>Not tried:</strong> {guide.attempt.notTried.join(" ")}</p>
        </section>
      )}

      {hasReview(guide, audience) && guide.submissionPack.length > 0 && (
        <section>
          <h2>Have these ready before you apply</h2>
          <ul className="pack">
            {guide.submissionPack.map((p, i) => <li key={i}><label><input type="checkbox" /> {p.item}</label></li>)}
          </ul>
        </section>
      )}

      <OwnApp app={guide.app} composio={composio} />

      {refusals.length > 0 && <section><h2>What gets an app refused</h2>{refusals.map((c) => <Fact key={c.id} claim={c} />)}</section>}

      {guide.notFound.length > 0 && (
        <section className="gaps">
          <h2>What the pages don’t say</h2>
          <p>Ask {guide.provider} before you set a date that depends on one of these.</p>
          <div className="actions"><CopyButton label={`Copy these as questions for ${guide.provider}`} text={() => supportQuestions(guide, audience)} /></div>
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
            ? `A research agent wrote it on ${formatDate(guide.checkedAt)} in ${Math.round(guide.run.durationMs / 1000)} seconds, using ${guide.run.model}${guide.run.runner ? " through Claude Code on a developer’s own computer" : ""}.`
            : `An AI assistant drafted it ahead of time from pages saved on ${formatDate(guide.checkedAt)}. The live agent did not write it.`}{" "}
          Code confirmed that every quote is on the page it cites. The summary, headlines and steps are the AI’s own words: code checks the numbers in them, not the rest.{" "}
          {!guide.run
            ? "The second check, for claims that misread their quote, was not run on it."
            : guide.run.meaningCheck === "passed"
              ? "A second reader, an AI that could not see the first one’s reasoning, then checked that each claim says what its quote means."
              : "The second check, for claims that misread their quote, could not run."}{" "}
          How hard it is comes from a fixed rule: whether approval is needed, how often you wait, and your estimated time. Optional steps are left out.{" "}
          {guide.attempt ? "Only the steps listed under “What happened when we tried it” were tried in a real account." : "Nobody has tried these steps in a real account."} Providers change their rules, so confirm anything that affects a launch date.
        </p>
        <details>
          <summary>Pages read ({guide.sources.length})</summary>
          <ul>{guide.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer nofollow">{s.title || s.url}</a></li>)}</ul>
        </details>
      </section>
    </article>
  );
}
