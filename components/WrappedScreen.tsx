"use client";

import type { ReactNode } from "react";
import type { BoardRow, FanSummary } from "@/lib/service";
import type { WrappedResponse } from "@/lib/wrapped";
import { wrappedFacts } from "@/lib/wrapped-default";
import { usePoll } from "./api";
import { Shell } from "./Shell";
import { Button, Card, LinkButton, Skeleton, fmt } from "./ui";
import { StoryPlayer, WRAPPED_CSS } from "./wrapped-player";
import { buildSlides, type VenueSplit } from "./wrapped-slides";
import { SeasonStamp, ZINE_FONTS, ZineDefs, tornEdges } from "./wrapped-zine";

/** The stage size, shared by the player, the locked frame and the skeleton so nothing jumps. */
const STAGE = "h-[max(560px,calc(100dvh-200px))]";

/** The Wrapped page's own fonts wrap everything on it, header and receipt included. */
function Zine({ children }: { children: ReactNode }) {
  return <div className={`flex flex-col gap-8 ${ZINE_FONTS}`}>{children}</div>;
}

// --- Page -------------------------------------------------------------------

export default function WrappedScreen() {
  const q = usePoll<WrappedResponse>("/api/wrapped", 15000);
  const board = usePoll<{ rows: BoardRow[]; venues: VenueSplit }>("/api/leaderboard?scope=season", 0);

  if (q.error && !q.data) {
    const loggedOut = /log in|profile/i.test(q.error);
    return (
      <Shell title="Wrapped">
        <Zine>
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
        </Zine>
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
        <Zine>
          <Header />
          <LockedPlayer summary={summary} />
        </Zine>
      </Shell>
    );
  }

  const facts = wrappedFacts(summary);
  const slides = buildSlides({ story, summary, facts, board: board.data?.rows ?? null, venues: board.data?.venues ?? null });

  return (
    <Shell title="Wrapped">
      <Zine>
        <Header />

        <StoryPlayer key={`${data.source}-${data.createdAt ?? 0}`} slides={slides} label={`${summary.fan.name}'s Wrapped`} />

        <PointsSum summary={summary} />
      </Zine>
    </Shell>
  );
}

/** Every state of the page opens the same way: the fanzine masthead. */
function Header() {
  return (
    <header className="relative flex flex-wrap items-end justify-between gap-x-10 gap-y-6 pt-2 lg:pt-6">
      <div className="w-full min-w-0 max-w-3xl lg:w-auto">
        <p className="z-type text-sm font-bold uppercase tracking-[0.18em] text-oldgold">
          Wrapped · <span lang="pl">Twój sezon</span>
        </p>
        <h1 className="z-display z-stamp mt-3 text-[clamp(2.8rem,8vw,6rem)]" style={{ ["--z-shadow" as string]: "#1a1a1a" }}>
          Your season, wrapped
        </h1>
      </div>
      <SeasonStamp size={128} color="#d4a72c" className="absolute right-0 top-0 hidden xl:block" />
    </header>
  );
}

// --- Under the player -------------------------------------------------------

/**
 * The numbers at a glance: how the fan's points add up over their finished matches. Every line adds;
 * matches played under the earlier rules keep their points as one line of their own.
 */
function PointsSum({ summary }: { summary: FanSummary }) {
  const finished = summary.matches.filter((m) => m.finished);
  const current = finished.filter((m) => m.score.version === 2);
  const earlier = finished.filter((m) => m.score.version === 1);
  const sum = (k: "points" | "base" | "streakBonus" | "cleanBonus" | "favouriteBonus" | "quizBonus" | "pollBonus") =>
    current.reduce((a, m) => a + m.score[k], 0);
  const points = finished.reduce((a, m) => a + m.score.points, 0);
  const parts = [
    { sign: "", value: sum("base"), label: "Watching, 8 a minute" },
    { sign: "+", value: sum("streakBonus"), label: "Streak bonus" },
    { sign: "+", value: sum("cleanBonus"), label: "Clean halves" },
    { sign: "+", value: sum("favouriteBonus"), label: "Favourite moment" },
    { sign: "+", value: sum("quizBonus"), label: "Match quiz" },
    { sign: "+", value: sum("pollBonus"), label: "Half-time poll" },
    ...(earlier.length
      ? [{ sign: "+", value: earlier.reduce((a, m) => a + m.score.points, 0), label: `Earlier rules (${earlier.length === 1 ? "1 match" : `${earlier.length} matches`})` }]
      : []),
  ];
  const adds = parts.reduce((a, p) => a + p.value, 0) === points;
  // A till receipt: one typed line per part, dotted leaders, and the total under a rule.
  return (
    <section aria-labelledby="wrapped-numbers" className="w-full max-w-xl self-start pr-2" style={{ filter: "drop-shadow(6px 7px 0 #1a1a1a)" }}>
      <div className="z-type z-grain relative bg-paper px-6 pb-8 pt-9 text-coal sm:px-8" style={{ clipPath: tornEdges(5, 1.4, 40) }}>
        <h2 id="wrapped-numbers" className="text-center text-sm font-bold uppercase tracking-[0.16em]">
          The numbers at a glance
          <span className="block text-xs tracking-[0.12em] text-coal/75">how your points add up</span>
        </h2>
        <dl className="mt-5 flex flex-col gap-2 text-[0.9375rem]">
          {parts.map((p) => (
            <div key={p.label} className="flex items-baseline gap-2">
              <dt className="shrink-0">{p.label}</dt>
              <span aria-hidden className="min-w-4 flex-1 translate-y-[-3px] border-b-2 border-dotted border-coal/40" />
              <dd className="shrink-0 font-bold tabular-nums">
                {adds && p.sign ? <span className="mr-1">{p.sign}</span> : null}
                {fmt(p.value)}
              </dd>
            </div>
          ))}
          <div className="mt-2 flex items-baseline gap-2 border-t-2 border-dashed border-coal pt-3">
            <dt className="min-w-0 font-bold uppercase tracking-[0.08em]">
              Points from {finished.length === 1 ? "1 finished match" : `${finished.length} finished matches`}
            </dt>
            <span aria-hidden className="min-w-4 flex-1" />
            <dd className="z-display shrink-0 text-3xl text-ink">
              {adds ? <span className="mr-1 text-coal/60">=</span> : null}
              {fmt(points)}
            </dd>
          </div>
        </dl>
      </div>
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
      className={`z-grain relative isolate ${STAGE} w-full overflow-hidden rounded-[6px] bg-paper text-coal shadow-[8px_8px_0_#1a1a1a]`}
      style={{ containerType: "size" }}
    >
      <style href="wrapped-player" precedence="default">
        {WRAPPED_CSS}
      </style>
      <ZineDefs />
      <div aria-hidden className="absolute inset-x-0 top-0 flex gap-1.5 px-[max(18px,4.4cqw)] pt-[30px]">
        {Array.from({ length: LOCKED.length + 2 }, (_, i) => (
          <span key={i} className="h-[4px] flex-1 bg-coal/15" />
        ))}
      </div>
      <SeasonStamp size={150} className="absolute right-[4%] top-[60px] hidden @3xl:block" />

      <div className="relative flex h-full flex-col justify-between gap-8 overflow-y-auto px-[max(18px,4.4cqw)] pb-[max(28px,4.4cqw)] pt-[72px]">
        <div className="flex flex-col items-start">
          <p className="wr-in z-type text-sm font-bold uppercase tracking-[0.16em] text-ink">{live ? "Unlocks at full time" : "Locked"}</p>
          <h2 className="wr-in z-display z-stamp mt-4 max-w-[16ch] text-[min(7.4cqw,11cqh)]" style={{ animationDelay: "90ms" }}>
            {live ? "Your Wrapped is still being played" : "Nothing to wrap yet"}
          </h2>
          <p className="wr-in z-type mt-5 max-w-[52ch] text-[0.9375rem] font-bold" style={{ animationDelay: "180ms" }}>
            {live
              ? `${live.title} is still on. When the final whistle goes and you pick your favourite moment, your story is drawn from how you watched.`
              : "Finish a match in Match Mode and pick your favourite moment. Your story is drawn from how you watched it."}
          </p>
          <div className="wr-in mt-7" style={{ animationDelay: "270ms" }}>
            <LinkButton href={live ? `/match/${live.matchId}` : "/"} className="border-2 border-coal shadow-[4px_4px_0_#1a1a1a]">
              {live ? "Back to your match" : "Go to matches"}
            </LinkButton>
          </div>
        </div>

        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {LOCKED.map((label, i) => (
            <li
              key={label}
              className="wr-in flex min-h-24 flex-col justify-between gap-3 border-2 border-dashed border-coal/50 bg-white/60 p-3"
              style={{ animationDelay: `${300 + i * 60}ms`, transform: `rotate(${(i % 3) - 1}deg)` }}
            >
              <span className="z-type flex items-center justify-between text-coal/80">
                <span className="text-sm font-bold">{String(i + 2).padStart(2, "0")}</span>
                <LockIcon />
              </span>
              <p className="z-display text-base leading-tight">{label}</p>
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
