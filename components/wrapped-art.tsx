"use client";

import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import { buildTimeline, playSegments, type Segment } from "@/lib/engine";
import type { BoardRow, FanMatch } from "@/lib/service";
import { AnimatedNumber, useReducedMotion } from "./motion";
import { fmt } from "./ui";

/*
  The drawn pieces of Wrapped: the match timeline, the focus dial, the pick-up tally and the rank ladder.
  Flat colour only. Everything that moves uses transform or opacity (the dial uses stroke-dashoffset),
  through the wr-* classes the player defines, all of which are off under prefers-reduced-motion.
*/

// --- Motion helpers ------------------------------------------------------------

/** Staggered entrance for slide type. */
export function In({ children, step = 0, className = "", style }: { children: ReactNode; step?: number; className?: string; style?: CSSProperties }) {
  return (
    <div className={`wr-in ${className}`} style={{ animationDelay: `${200 + step * 90}ms`, ...style }}>
      {children}
    </div>
  );
}

/** A number that counts up from zero shortly after the slide arrives. */
export function CountUp({
  value,
  delay = 260,
  duration = 600,
  format = fmt,
  className = "",
}: {
  value: number;
  delay?: number;
  duration?: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [target, setTarget] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => setTarget(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return <AnimatedNumber value={reduced ? value : target} duration={duration} format={(n) => format(Math.round(n))} className={className} />;
}

// --- Match geometry ------------------------------------------------------------

function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

export type Geometry = {
  plays: Segment[];
  end: number;
  totalPlay: number;
  /** Seconds of play before abs time t. */
  playedBy: (t: number) => number;
  /** Focus intervals clipped to the match, with open ends closed at the final whistle. */
  focus: [number, number][];
  /** The interval with the most play in it, the fan's longest stretch. */
  longest: [number, number] | null;
  /** Pick-ups that happened during play, in abs seconds. */
  pickups: number[];
};

export function geometry(m: FanMatch): Geometry {
  const tl = buildTimeline(m.extraTime);
  const plays = playSegments(tl);
  const end = tl[tl.length - 1].to;
  const totalPlay = plays.reduce((a, s) => a + (s.to - s.from), 0);
  const playedBy = (t: number) => plays.reduce((a, s) => a + overlap(-Infinity, t, s.from, s.to), 0);
  const focus = m.intervals
    .map(([s, e]): [number, number] => [Math.max(0, s), Math.min(e ?? end, end)])
    .filter(([a, b]) => b > a);
  let longest: [number, number] | null = null;
  let best = 0;
  for (const [a, b] of focus) {
    const play = playedBy(b) - playedBy(a);
    if (play > best) {
      best = play;
      longest = [a, b];
    }
  }
  const pickups = m.pickupTimes.filter((p) => plays.some((s) => p >= s.from && p < s.to));
  return { plays, end, totalPlay, playedBy, focus, longest, pickups };
}

/** The match minute at an abs time, as a fan would say it: 26', 45+2'. */
export function minuteAt(plays: Segment[], abs: number): string {
  const seg = plays.find((s) => abs >= s.from && abs < s.to) ?? plays[plays.length - 1];
  const regular = seg.baseMinute + (seg.to - seg.from) / 60;
  const m = seg.baseMinute + Math.floor((abs - seg.from) / 60) + 1;
  return m > regular ? `${regular}+${m - regular}'` : `${m}'`;
}

const isGoal = (t: string) => t === "goal" || t === "penalty_goal" || t === "own_goal";

// --- The match, drawn -----------------------------------------------------------

/**
 * The fan's whole match on one large line, drawn for a chalk field: play to scale with a gap at
 * each break, their focus in blue, a flare tick at each pick-up, a dot at each moment with its
 * minute, and a bracket under the longest stretch. `size="sm"` is the stacked version for several matches.
 */
export function MatchDrawing({ m, size = "lg", delay = 0 }: { m: FanMatch; size?: "lg" | "sm"; delay?: number }) {
  const g = geometry(m);
  const lg = size === "lg";
  const favId = m.favourite?.id ?? null;

  // Minute labels sit on two rows so neighbours do not collide; a third neighbour goes unlabelled.
  const rowOf = new Map<string, 0 | 1 | null>();
  const last: [number, number] = [-1, -1];
  for (const e of m.events) {
    const f = g.playedBy(e.abs) / g.totalPlay;
    if (f - last[0] >= 0.05) {
      rowOf.set(e.id, 0);
      last[0] = f;
    } else if (f - last[1] >= 0.05) {
      rowOf.set(e.id, 1);
      last[1] = f;
    } else rowOf.set(e.id, null);
  }

  const markH = lg ? "8.4cqw" : "1.6cqw";
  const trackH = lg ? "4.6cqw" : "1.5cqw";

  return (
    <div
      role="img"
      aria-label={`${m.title}, drawn: you watched ${Math.round(m.score.focusedSec / 60)} of ${Math.round(g.totalPlay / 60)} minutes, ${g.pickups.length} ${
        g.pickups.length === 1 ? "pick-up" : "pick-ups"
      }${g.pickups.length ? ` at ${g.pickups.map((p) => minuteAt(g.plays, p)).join(", ")}` : ""}. Moments: ${m.events.map((e) => `${e.minuteLabel} ${e.title}`).join("; ")}.`}
      className="grid gap-x-[1.6cqw]"
      style={{ gridTemplateColumns: g.plays.map((s) => `${s.to - s.from}fr`).join(" ") }}
    >
      {g.plays.map((seg, i) => {
        const len = seg.to - seg.from;
        const pct = (t: number) => ((t - seg.from) / len) * 100;
        const pieces = g.focus.map(([a, b]): [number, number] => [Math.max(a, seg.from), Math.min(b, seg.to)]).filter(([a, b]) => b > a);
        const evs = m.events.filter((e) => e.abs >= seg.from && e.abs <= seg.to);
        const pks = g.pickups.filter((p) => p >= seg.from && p < seg.to);
        const lng = g.longest ? ([Math.max(g.longest[0], seg.from), Math.min(g.longest[1], seg.to)] as [number, number]) : null;
        const lngHere = lng && lng[1] > lng[0] ? lng : null;
        const lngLabelHere = lngHere && g.longest && g.longest[1] <= seg.to;
        const ticks: number[] = [];
        for (let t = 0; t <= len / 60; t += 15) ticks.push(t);
        const segDelay = delay + i * 160;
        return (
          <div key={seg.from} className="relative min-w-0">
            {/* Moments above the line */}
            <div className="relative" style={{ height: markH }}>
              {evs.map((e, k) => {
                const fav = e.id === favId;
                const row = rowOf.get(e.id) ?? null;
                const goal = isGoal(e.type);
                const dot = lg ? (fav ? "h-[1.5cqw] w-[1.5cqw]" : "h-[1.05cqw] w-[1.05cqw]") : "h-[0.8cqw] w-[0.8cqw]";
                return (
                  <span
                    key={e.id}
                    className="absolute bottom-[0.5cqw] flex -translate-x-1/2 flex-col items-center"
                    style={{ left: `${pct(e.abs)}%` }}
                    title={`${e.minuteLabel} ${e.title}`}
                  >
                    {lg && row !== null ? (
                      <span className="wr-in flex flex-col items-center" style={{ animationDelay: `${segDelay + 420 + k * 70}ms` }}>
                        <span className={`num text-[2.3cqw] font-bold leading-none ${fav ? "text-brand" : "text-ink"}`}>{e.minuteLabel}</span>
                        <span className={`mt-[0.4cqw] w-px ${fav ? "bg-brand" : "bg-ink/35"}`} style={{ height: row === 1 ? "3.3cqw" : "0.8cqw" }} />
                      </span>
                    ) : null}
                    <span className="wr-pop block" style={{ animationDelay: `${segDelay + 380 + k * 70}ms` }}>
                      {e.type === "red_card" ? (
                        <span className={`block rounded-[2px] border-2 border-ink ${lg ? "h-[1.3cqw] w-[0.9cqw]" : "h-[1cqw] w-[0.7cqw]"}`} />
                      ) : goal ? (
                        <span className={`block rounded-full ${dot} ${fav ? "bg-brand" : "bg-ink"}`} />
                      ) : (
                        <span className={`block rounded-full border-2 ${dot} ${fav ? "border-brand" : "border-ink"}`} />
                      )}
                    </span>
                  </span>
                );
              })}
            </div>

            {/* The line: played track, focus in blue */}
            <div className="relative" style={{ height: trackH }}>
              <div className="wr-x absolute inset-0 overflow-hidden bg-ink/12" style={{ animationDelay: `${segDelay}ms` }}>
                {pieces.map(([a, b]) => (
                  <div key={a} className="absolute inset-y-0 bg-brand" style={{ left: `${pct(a)}%`, width: `${pct(b) - pct(a)}%` }} />
                ))}
              </div>
              {pks.map((p, k) => (
                <span
                  key={p}
                  className="wr-pop absolute -translate-x-1/2 bg-flare"
                  style={{
                    left: `${pct(p)}%`,
                    top: lg ? "-1cqw" : "-0.4cqw",
                    bottom: lg ? "-1cqw" : "-0.4cqw",
                    width: lg ? "0.45cqw" : "0.3cqw",
                    animationDelay: `${segDelay + 640 + k * 60}ms`,
                  }}
                />
              ))}
            </div>

            {/* Minutes underneath */}
            {lg ? (
              <div className="relative mt-[1.4cqw] h-[1.4cqw] font-mono text-[max(13px,1cqw)] tabular-nums text-ink/70">
                {ticks.map((t) => {
                  const left = (t * 60 * 100) / len;
                  const edge = left === 0 ? "" : left >= 100 ? "-translate-x-full" : "-translate-x-1/2";
                  return (
                    <span key={t} className={`absolute top-0 ${edge}`} style={{ left: `${left}%` }}>
                      {seg.baseMinute + t}&apos;
                    </span>
                  );
                })}
              </div>
            ) : null}

            {/* Longest stretch */}
            {lg ? (
              <div className="relative mt-[1.2cqw] h-[3cqw]">
                {lngHere ? (
                  <>
                    <span
                      className="wr-x absolute top-0 block h-[0.9cqw] border-x-2 border-b-2 border-ink"
                      style={{ left: `${pct(lngHere[0])}%`, width: `${pct(lngHere[1]) - pct(lngHere[0])}%`, animationDelay: `${segDelay + 700}ms` }}
                    />
                    {lngLabelHere ? (
                      <span
                        className="wr-in eyebrow absolute top-[1.5cqw] whitespace-nowrap text-ink"
                        style={{ right: `${100 - pct(lngHere[1])}%`, animationDelay: `${segDelay + 860}ms` }}
                      >
                        Longest stretch · {Math.round((g.playedBy(g.longest![1]) - g.playedBy(g.longest![0])) / 60)} min
                      </span>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function DrawingLegend() {
  const item = (swatch: ReactNode, text: string) => (
    <li className="flex items-center gap-2">
      {swatch}
      {text}
    </li>
  );
  return (
    <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-[11px] uppercase tracking-[0.12em] text-ink/75">
      {item(<span className="h-3 w-5 bg-brand" aria-hidden />, "Your focus")}
      {item(<span className="h-3 w-5 bg-ink/12" aria-hidden />, "Missed")}
      {item(<span className="h-4 w-1 bg-flare" aria-hidden />, "Pick-up")}
      {item(<span className="h-2.5 w-2.5 rounded-full bg-ink" aria-hidden />, "Goal")}
      {item(<span className="h-3 w-3 rounded-full bg-brand" aria-hidden />, "Your moment")}
    </ul>
  );
}

// --- Focus dial ------------------------------------------------------------------

/**
 * The play as a ring, kick-off at the top, running clockwise. For one match the blue arcs are the
 * real stretches the fan watched; for several, one arc of their share of all the play.
 */
export function FocusDial({ matches, pct }: { matches: FanMatch[]; pct: number }) {
  const id = useId().replace(/:/g, "");
  const R = 42;
  const W = 9;
  const C = 2 * Math.PI * R;
  const single = matches.length === 1 ? geometry(matches[0]) : null;
  const arcs: [number, number][] = single
    ? single.focus
        .map(([a, b]): [number, number] => [single.playedBy(a) / single.totalPlay, single.playedBy(b) / single.totalPlay])
        .filter(([a, b]) => b > a)
    : [[0, pct / 100]];
  // Period boundaries (45', 90', 105') as small marks on the ring.
  const marks = single ? single.plays.slice(1).map((s) => single.playedBy(s.from) / single.totalPlay) : [];
  const labels = single
    ? single.plays.map((s) => ({ f: single.playedBy(s.from) / single.totalPlay, text: `${s.baseMinute}'` }))
    : [];

  return (
    <svg viewBox="-56 -56 112 112" className="block h-full w-full overflow-visible" aria-hidden>
      <defs>
        <mask id={`dial-${id}`} maskUnits="userSpaceOnUse" x="-56" y="-56" width="112" height="112">
          <circle
            r={R}
            fill="none"
            stroke="white"
            strokeWidth={W + 2}
            strokeDasharray={C}
            transform="rotate(-90)"
            className="wr-dash"
            style={{ ["--wr-len" as string]: `${C}`, animationDelay: "320ms" }}
          />
        </mask>
      </defs>
      <circle r={R} fill="none" stroke="rgb(255 255 255 / 0.1)" strokeWidth={W} />
      <g mask={`url(#dial-${id})`}>
        {arcs.map(([a, b]) => (
          <circle
            key={a}
            r={R}
            fill="none"
            stroke="#2f6bff"
            strokeWidth={W}
            pathLength={1}
            strokeDasharray={`${b - a} 1`}
            strokeDashoffset={-a}
            transform="rotate(-90)"
          />
        ))}
      </g>
      {marks.map((f) => {
        const ang = f * 2 * Math.PI - Math.PI / 2;
        const r0 = R - W / 2 - 1.5;
        const r1 = R + W / 2 + 1.5;
        return (
          <line
            key={f}
            x1={Math.cos(ang) * r0}
            y1={Math.sin(ang) * r0}
            x2={Math.cos(ang) * r1}
            y2={Math.sin(ang) * r1}
            stroke="#06080d"
            strokeWidth={1.4}
          />
        );
      })}
      {labels.map(({ f, text }) => {
        const ang = f * 2 * Math.PI - Math.PI / 2;
        const r = R + W / 2 + 6.5;
        return (
          <text
            key={text}
            x={Math.cos(ang) * r}
            y={Math.sin(ang) * r}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#9ba5b9"
            style={{ font: "500 4px var(--font-geist-mono), ui-monospace, monospace", letterSpacing: "0.08em" }}
          >
            {text}
          </text>
        );
      })}
    </svg>
  );
}

// --- Pick-up tally -----------------------------------------------------------------

/** Pick-ups as tally marks, in gates of five, drawn on a blue field. */
export function Tally({ count }: { count: number }) {
  const shown = Math.min(count, 40);
  const gates = Math.ceil(shown / 5);
  const tall = shown <= 10;
  return (
    <div className="flex flex-wrap items-end gap-x-[2.6cqw] gap-y-[2cqh]" aria-hidden>
      {Array.from({ length: gates }, (_, gi) => {
        const n = Math.min(5, shown - gi * 5);
        return (
          <span key={gi} className="relative flex items-end gap-[1cqw]" style={{ height: tall ? "34cqh" : "11cqh" }}>
            {Array.from({ length: Math.min(n, 4) }, (_, k) => (
              <span
                key={k}
                className="wr-y block h-full w-[1.3cqw] bg-white"
                style={{ animationDelay: `${360 + (gi * 5 + k) * 70}ms` }}
              />
            ))}
            {n === 5 ? (
              <span className="absolute inset-x-[-0.8cqw] top-1/2 block h-[1.3cqw] -rotate-[24deg]">
                <span className="wr-x block h-full w-full bg-white" style={{ animationDelay: `${360 + (gi * 5 + 4) * 70}ms` }} />
              </span>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

// --- Rank ladder -------------------------------------------------------------------

/** The real fans just above and below this one on the season ranking, drawn on a blue field. */
export function RankLadder({ rows }: { rows: BoardRow[] }) {
  const me = rows.findIndex((r) => r.isMe);
  if (me < 0) return null;
  const start = Math.max(0, Math.min(me - 2, rows.length - 5));
  const near = rows.slice(start, start + 5);
  return (
    <ol className="flex flex-col" aria-label="Season ranking around you">
      {near.map((r, i) => (
        <li
          key={r.id}
          className={`wr-in grid h-[8.6cqh] grid-cols-[4.2cqw_minmax(0,1fr)_auto] items-center gap-[1.6cqw] px-[1.4cqw] ${
            r.isMe ? "bg-white text-ink" : "border-b border-white/35 text-white"
          }`}
          style={{ animationDelay: `${380 + i * 80}ms` }}
          aria-current={r.isMe ? "true" : undefined}
        >
          <span className="num text-[2.3cqw] font-bold leading-none">{r.rank}</span>
          <span className="display truncate text-[2.3cqw] leading-none">
            {r.name}
            {r.isMe ? <span className="ml-[1cqw] font-mono text-[max(10px,0.9cqw)] font-medium tracking-[0.14em] text-brand-deep">YOU</span> : null}
          </span>
          <span className="num text-[2.3cqw] font-semibold leading-none">
            {fmt(r.points)}
            <span className="ml-[0.4cqw] font-mono text-[max(10px,0.85cqw)] font-medium tracking-[0.12em]">PTS</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
