"use client";

import { useState, type ReactNode } from "react";
import type { BoardRow, FanSummary } from "@/lib/service";
import type { RewriteResponse, WrappedResponse } from "@/lib/wrapped";
import { wrappedFacts } from "@/lib/wrapped-default";
import { api, usePoll } from "./api";
import { Shell } from "./Shell";
import { Button, Card, ErrorNote, LinkButton, Skeleton, fmt } from "./ui";
import { StoryPlayer, WRAPPED_CSS } from "./wrapped-player";
import { buildSlides } from "./wrapped-slides";

/** The stage size, shared by the player, the locked frame and the skeleton so nothing jumps. */
const STAGE = "h-[max(560px,calc(100dvh-172px))]";

// --- Page -------------------------------------------------------------------

export default function WrappedScreen() {
  const q = usePoll<WrappedResponse>("/api/wrapped", 15000);
  const board = usePoll<{ rows: BoardRow[] }>("/api/leaderboard?scope=season", 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (q.error && !q.data) {
    const loggedOut = /log in|profile/i.test(q.error);
    return (
      <Shell title="Wrapped">
        <Header />
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-medium">{loggedOut ? "Log in to see your Wrapped." : "Your Wrapped could not be loaded."}</p>
            <p className="mt-1 text-sm text-mute">{loggedOut ? "It is built from the matches you watch in Match Mode." : q.error}</p>
          </div>
          {loggedOut ? (
            <LinkButton href="/">Log in</LinkButton>
          ) : (
            <Button kind="ghost" onClick={q.reload}>
              Try again
            </Button>
          )}
        </Card>
      </Shell>
    );
  }

  if (!q.data) {
    return (
      <Shell title="Wrapped">
        <div className="flex items-end justify-between gap-6">
          <div>
            <Skeleton className="h-3 w-20" />
            <Skeleton className="mt-3 h-9 w-72" />
          </div>
          <Skeleton className="h-11 w-52 rounded-xl" />
        </div>
        <Skeleton className={`${STAGE} w-full rounded-card`} />
        <Skeleton className="h-[120px] w-full rounded-card" />
      </Shell>
    );
  }

  const data = q.data;
  const { summary, story } = data;

  if (!story) {
    return (
      <Shell title="Wrapped">
        <Header />
        <LockedPlayer summary={summary} />
      </Shell>
    );
  }

  async function rewrite() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<RewriteResponse>("/api/wrapped", {});
      q.setData({ ...data, story: r.story, source: r.source, createdAt: r.createdAt, stale: false });
    } catch (e) {
      // The story on screen stays as it is; only the note changes.
      setError(e instanceof Error ? e.message : "Claude could not rewrite your Wrapped.");
    } finally {
      setBusy(false);
    }
  }

  const facts = wrappedFacts(summary);
  const slides = buildSlides({ story, summary, facts, board: board.data?.rows ?? null });

  return (
    <Shell title="Wrapped">
      <Header>
        <SourceBar data={data} busy={busy} onRewrite={rewrite} />
      </Header>

      <div className="flex flex-col gap-3">
        <StoryPlayer key={`${data.source}-${data.createdAt ?? 0}`} slides={slides} label={`${summary.fan.name}'s Wrapped`} />
        {error ? <ErrorNote>{error} The story above is built from your match data and stays as it is.</ErrorNote> : null}
      </div>

      <PointsSum summary={summary} />
    </Shell>
  );
}

function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
      <div>
        <p className="eyebrow mb-2">Wrapped</p>
        <h1 className="display text-4xl">Your season, wrapped</h1>
      </div>
      {children}
    </header>
  );
}

function SourceBar({ data, busy, onRewrite }: { data: WrappedResponse; busy: boolean; onRewrite: () => void }) {
  const ai = data.source === "ai" && data.createdAt !== null;
  const date = ai ? new Date(data.createdAt!).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <p className="flex items-center gap-2.5 text-sm text-mute">
        <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${ai ? "bg-brand-soft" : "bg-mute"}`} />
        {ai ? `Written by Claude on ${date}` : "Built from your match data"}
        {!ai && data.stale ? <span className="text-dim">· You have played since Claude last wrote one.</span> : null}
      </p>
      <Button kind="ghost" onClick={onRewrite} disabled={busy}>
        <SparkIcon />
        {busy ? "Writing…" : ai ? "Rewrite again" : "Rewrite with Claude"}
      </Button>
    </div>
  );
}

// --- Under the player -------------------------------------------------------

/**
 * The numbers at a glance: how the fan's points add up over their finished matches. The slides show
 * minutes, pick-ups and rank; this is the one sum they do not.
 */
function PointsSum({ summary }: { summary: FanSummary }) {
  const finished = summary.matches.filter((m) => m.finished);
  const sum = (k: "points" | "base" | "cleanBonus" | "penalty" | "favouriteBonus") => finished.reduce((a, m) => a + m.score[k], 0);
  const points = sum("points");
  const parts = [
    { sign: "", value: sum("base"), label: "Watching, 10 a minute" },
    { sign: "+", value: sum("cleanBonus"), label: "Clean periods" },
    { sign: "−", value: sum("penalty"), label: "Pick-ups" },
    { sign: "+", value: sum("favouriteBonus"), label: "Favourite moment" },
  ];
  // Points never go below zero before the favourite bonus; when that floor applies the sum is not shown as one.
  const adds = parts[0].value + parts[1].value - parts[2].value + parts[3].value === points;
  return (
    <section aria-labelledby="wrapped-numbers" className="flex flex-col gap-3">
      <h2 id="wrapped-numbers" className="eyebrow">
        The numbers at a glance · how your points add up
      </h2>
      <dl className="grid grid-cols-2 border-y border-line md:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
        {parts.map((p, i) => (
          <div key={p.label} className={`py-5 pr-6 ${i > 0 ? "md:border-l md:border-line md:pl-6" : ""}`}>
            <dd className="num text-4xl font-bold leading-none">
              {adds && p.sign ? <span className="mr-1 text-dim">{p.sign}</span> : null}
              {fmt(p.value)}
            </dd>
            <dt className="eyebrow mt-2">{p.label}</dt>
          </div>
        ))}
        <div className="col-span-2 border-t border-line py-5 md:col-span-1 md:border-l md:border-t-0 md:pl-8">
          <dd className="num text-4xl font-bold leading-none text-brand-soft">
            {adds ? <span className="mr-1 text-dim">=</span> : null}
            {fmt(points)}
          </dd>
          <dt className="eyebrow mt-2">
            Points from {finished.length === 1 ? "1 finished match" : `${finished.length} finished matches`}
          </dt>
        </div>
      </dl>
    </section>
  );
}

// --- Before the first finished match ----------------------------------------

const LOCKED = ["Eyes on the pitch", "Your match, drawn", "Phone pick-ups", "Your fan type", "The moment you picked", "Among real fans"];

function LockedPlayer({ summary }: { summary: FanSummary }) {
  const live = summary.matches.find((m) => !m.finished) ?? null;
  return (
    <section
      aria-label="Your Wrapped, locked until you finish a match"
      className={`relative ${STAGE} w-full overflow-hidden rounded-card bg-ink ring-1 ring-inset ring-line`}
      style={{ containerType: "size" }}
    >
      <style href="wrapped-player" precedence="default">
        {WRAPPED_CSS}
      </style>
      <div aria-hidden className="absolute inset-x-0 top-0 flex gap-1.5 px-[4.4cqw] pt-[30px]">
        {Array.from({ length: LOCKED.length + 2 }, (_, i) => (
          <span key={i} className="h-[3px] flex-1 bg-white/12" />
        ))}
      </div>

      <div className="relative flex h-full flex-col justify-between gap-8 px-[4.4cqw] pb-[4.4cqw] pt-[88px]">
        <div className="flex flex-col items-start">
          <p className="wr-in eyebrow text-brand-soft">{live ? "Unlocks at full time" : "Locked"}</p>
          <h2 className="wr-in display mt-5 max-w-[14ch] text-[7.4cqw] leading-[0.86]" style={{ animationDelay: "90ms" }}>
            {live ? "Your Wrapped is still being played" : "Nothing to wrap yet"}
          </h2>
          <p className="wr-in mt-6 max-w-[52ch] text-chalk/85" style={{ animationDelay: "180ms" }}>
            {live
              ? `${live.title} is still on. When the final whistle goes and you pick your favourite moment, your story is drawn from how you watched.`
              : "Finish a match in Match Mode and pick your favourite moment. Your story is drawn from how you watched it."}
          </p>
          <div className="wr-in mt-7" style={{ animationDelay: "270ms" }}>
            <LinkButton href={live ? `/match/${live.matchId}` : "/"}>{live ? "Back to your match" : "Go to matches"}</LinkButton>
          </div>
        </div>

        <ul className="grid grid-cols-2 gap-px border border-white/10 bg-white/10 md:grid-cols-3 xl:grid-cols-6">
          {LOCKED.map((label, i) => (
            <li key={label} className="wr-in flex min-h-28 flex-col justify-between gap-4 bg-ink p-4" style={{ animationDelay: `${300 + i * 60}ms` }}>
              <span className="flex items-center justify-between text-dim">
                <span className="num text-sm font-semibold">{String(i + 2).padStart(2, "0")}</span>
                <LockIcon />
              </span>
              <p className="display text-xl leading-tight text-mute">{label}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// --- Icons ------------------------------------------------------------------

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" aria-hidden>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </svg>
  );
}

function SparkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden>
      <path d="M12 3c.4 3.9 2.1 5.6 6 6-3.9.4-5.6 2.1-6 6-.4-3.9-2.1-5.6-6-6 3.9-.4 5.6-2.1 6-6Zm6.5 10.5c.2 1.8 1 2.6 2.8 2.8-1.8.2-2.6 1-2.8 2.8-.2-1.8-1-2.6-2.8-2.8 1.8-.2 2.6-1 2.8-2.8Z" />
    </svg>
  );
}
