"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { buildTimeline, playSegments, type Segment } from "@/lib/engine";
import type { BoardRow, FanMatch } from "@/lib/service";
import { AnimatedNumber, useReducedMotion } from "./motion";
import { fmt } from "./ui";

/*
  The drawn pieces of Wrapped: the match timeline and the rank ladder, inked on programme paper.
  Everything that moves uses transform or opacity through the wr-* classes the player defines, all of
  which are off under prefers-reduced-motion.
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
 * The fan's whole match on one thick pen line, drawn on paper: play to scale with a gap at each break,
 * their focus in burgundy, a red strike at each pick-up, a dot at each moment with its minute, and a
 * bracket under the longest stretch. `size="sm"` is the stacked version for several matches.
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

  const markH = lg ? "max(46px, 8.4cqw)" : "max(10px, 1.6cqw)";
  const trackH = lg ? "max(18px, 4.6cqw)" : "max(8px, 1.5cqw)";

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
                const dot = lg ? (fav ? "h-[max(10px,1.5cqw)] w-[max(10px,1.5cqw)]" : "h-[max(7px,1.05cqw)] w-[max(7px,1.05cqw)]") : "h-[max(5px,0.8cqw)] w-[max(5px,0.8cqw)]";
                return (
                  <span
                    key={e.id}
                    className="absolute bottom-[0.5cqw] flex -translate-x-1/2 flex-col items-center"
                    style={{ left: `${pct(e.abs)}%` }}
                    title={`${e.minuteLabel} ${e.title}`}
                  >
                    {lg && row !== null ? (
                      <span className="wr-in flex flex-col items-center" style={{ animationDelay: `${segDelay + 420 + k * 70}ms` }}>
                        <span className={`z-type text-[max(11px,2cqw)] font-bold leading-none ${fav ? "text-ink" : "text-coal"}`}>{e.minuteLabel}</span>
                        <span className={`mt-[0.4cqw] w-px ${fav ? "bg-ink" : "bg-coal/40"}`} style={{ height: row === 1 ? "max(16px, 3.3cqw)" : "max(4px, 0.8cqw)" }} />
                      </span>
                    ) : null}
                    <span className="wr-pop block" style={{ animationDelay: `${segDelay + 380 + k * 70}ms` }}>
                      {e.type === "red_card" ? (
                        <span className={`block rounded-[2px] border-2 border-coal bg-brand ${lg ? "h-[max(12px,1.3cqw)] w-[max(8px,0.9cqw)]" : "h-[max(8px,1cqw)] w-[max(6px,0.7cqw)]"}`} />
                      ) : goal ? (
                        <span className={`block rounded-full ${dot} ${fav ? "bg-ink ring-2 ring-ink ring-offset-2 ring-offset-paper" : "bg-coal"}`} />
                      ) : (
                        <span className={`block rounded-full border-2 ${dot} ${fav ? "border-ink" : "border-coal"}`} />
                      )}
                    </span>
                  </span>
                );
              })}
            </div>

            {/* The line: played track, focus in blue */}
            <div className="relative" style={{ height: trackH }}>
              <div
                className="wr-x absolute inset-0 overflow-hidden rounded-[3px] border-2 border-coal"
                style={{ animationDelay: `${segDelay}ms`, backgroundImage: "repeating-linear-gradient(-45deg, rgb(26 26 26 / 0.28) 0 2px, transparent 2px 7px)" }}
              >
                {pieces.map(([a, b]) => (
                  <div key={a} className="absolute inset-y-0 bg-ink" style={{ left: `${pct(a)}%`, width: `${pct(b) - pct(a)}%` }} />
                ))}
              </div>
              {pks.map((p, k) => (
                <span
                  key={p}
                  className="wr-pop absolute -translate-x-1/2 rotate-[14deg] rounded-full bg-brand"
                  style={{
                    left: `${pct(p)}%`,
                    top: lg ? "max(-8px, -1.4cqw)" : "-4px",
                    bottom: lg ? "max(-8px, -1.4cqw)" : "-4px",
                    width: lg ? "max(4px, 0.55cqw)" : "3px",
                    animationDelay: `${segDelay + 640 + k * 60}ms`,
                  }}
                />
              ))}
            </div>

            {/* Minutes underneath */}
            {lg ? (
              <div className="z-type relative mt-[max(6px,1.4cqw)] h-[max(14px,1.4cqw)] text-[max(11px,1cqw)] font-bold tabular-nums text-coal/80">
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
              <div className="relative mt-[max(6px,1.2cqw)] h-[max(30px,3cqw)]">
                {lngHere ? (
                  <>
                    <span
                      className="wr-x absolute top-0 block h-[max(6px,0.9cqw)] border-x-2 border-b-2 border-coal"
                      style={{ left: `${pct(lngHere[0])}%`, width: `${pct(lngHere[1]) - pct(lngHere[0])}%`, animationDelay: `${segDelay + 700}ms` }}
                    />
                    {lngLabelHere ? (
                      <span
                        className="wr-in z-hand absolute top-[max(9px,1.5cqw)] whitespace-nowrap text-[max(17px,1.9cqw)] text-ink"
                        style={{ right: `${100 - pct(lngHere[1])}%`, animationDelay: `${segDelay + 860}ms` }}
                      >
                        longest stretch: {Math.round((g.playedBy(g.longest![1]) - g.playedBy(g.longest![0])) / 60)} min!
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
    <ul className="z-type flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[0.75rem] font-bold uppercase tracking-[0.06em] text-coal">
      {item(<span className="h-3 w-5 border-2 border-coal bg-ink" aria-hidden />, "Your focus")}
      {item(
        <span
          className="h-3 w-5 border-2 border-coal"
          style={{ backgroundImage: "repeating-linear-gradient(-45deg, rgb(26 26 26 / 0.35) 0 2px, transparent 2px 6px)" }}
          aria-hidden
        />,
        "Missed",
      )}
      {item(<span className="h-4 w-1 rotate-[14deg] rounded-full bg-brand" aria-hidden />, "Pick-up")}
      {item(<span className="h-2.5 w-2.5 rounded-full bg-coal" aria-hidden />, "Goal")}
      {item(<span className="h-3 w-3 rounded-full bg-ink ring-2 ring-ink ring-offset-2 ring-offset-paper" aria-hidden />, "Your moment")}
    </ul>
  );
}

// --- Rank ladder -------------------------------------------------------------------

/** The real fans just above and below this one on the season ranking, as a hand-ruled league table on paper. */
export function RankLadder({ rows }: { rows: BoardRow[] }) {
  const me = rows.findIndex((r) => r.isMe);
  if (me < 0) return null;
  const start = Math.max(0, Math.min(me - 2, rows.length - 5));
  const near = rows.slice(start, start + 5);
  return (
    <ol className="z-type flex flex-col text-coal" aria-label="Season ranking around you">
      {near.map((r, i) => (
        <li
          key={r.id}
          className={`wr-in grid min-h-10 grid-cols-[2.4em_minmax(0,1fr)_auto] items-center gap-3 border-b-2 border-dashed border-coal/30 px-2 py-1.5 text-[max(14px,min(2cqw,3.4cqh))] ${
            r.isMe ? "bg-ink font-bold text-white" : ""
          }`}
          style={{ animationDelay: `${380 + i * 80}ms` }}
          aria-current={r.isMe ? "true" : undefined}
        >
          <span className="font-bold leading-none">{r.rank}.</span>
          <span className="truncate leading-none">
            {r.name}
            {r.isMe ? <span className="ml-2 text-[0.8em] tracking-[0.12em] text-oldgold">YOU</span> : null}
          </span>
          <span className="font-bold leading-none tabular-nums">
            {fmt(r.points)}
            <span className="ml-1 text-[0.75em] tracking-[0.08em]">pts</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
