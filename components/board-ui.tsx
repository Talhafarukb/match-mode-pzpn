"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { BoardRow } from "@/lib/service";
import { team } from "@/lib/teams";
import { AnimatedNumber, useReducedMotion } from "./motion";
import { TeamBadge, VIEW_LABEL, VenueTag, fmt } from "./ui";

type Venues = { stadium: { fans: number; average: number }; home: { fans: number; average: number } };

/* --- Motion helpers ---------------------------------------------------------- */

const SNAP = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Slides rows to their new place when the order changes (FLIP), and does nothing on a poll that
 * leaves the order alone. Rows opt in with `data-flip={id}`; rows that should never slide (a sticky
 * row) leave the attribute off. Only transform is animated.
 */
export function useRowFlip<T extends HTMLElement>(order: string) {
  const ref = useRef<T>(null);
  const last = useRef(new Map<string, number>());
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const next = new Map<string, number>();
    root.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => {
      const id = el.dataset.flip!;
      const top = el.offsetTop;
      next.set(id, top);
      const before = last.current.get(id);
      if (reduced || before === undefined || before === top) return;
      el.animate([{ transform: `translateY(${before - top}px)` }, { transform: "translateY(0)" }], {
        duration: 360,
        easing: SNAP,
      });
    });
    last.current = next;
  }, [order, reduced]);

  return ref;
}

/** Entrance stagger for list items: small, and capped so long lists do not trail. */
function stagger(i: number, step = 25, max = 300) {
  return { animationDelay: `${Math.min(i * step, max)}ms` };
}

/* --- Rank movement between polls ------------------------------------------------ */

export type Move = { dir: 1 | -1; at: number };
export type Moves = ReadonlyMap<string, Move>;

/** How long an up or down marker stays after a fan changes place. */
const MOVE_HOLD = 3500;
const NO_MOVES: Moves = new Map();

type MoveTrack = { stamp: number; group: string; ranks: Map<string, number>; moves: Moves };

function rankMap(rows: { id: string; rank: number }[]) {
  return new Map(rows.map((r) => [r.id, r.rank]));
}

/**
 * Which fans moved up or down since the previous poll. `stamp` changes on every poll (the time the
 * data arrived); `group` names the table (scope and filter) so switching tables never reads as movement.
 * A marker is held for a few seconds so it can be read on a projector, then dropped on a later poll.
 */
export function useRankMoves(rows: { id: string; rank: number }[], stamp: number, group: string): Moves {
  const [track, setTrack] = useState<MoveTrack>(() => ({ stamp, group, ranks: rankMap(rows), moves: NO_MOVES }));
  if (track.stamp === stamp && track.group === group) return track.moves;

  // New poll: compare with the previous one. Adjusting state while rendering is the React pattern
  // for "remember the previous value"; it re-renders this component once, before the screen updates.
  const ranks = rankMap(rows);
  const moves = new Map<string, Move>();
  if (track.group === group) {
    for (const [id, m] of track.moves) if (stamp - m.at < MOVE_HOLD && ranks.has(id)) moves.set(id, m);
    for (const [id, rank] of ranks) {
      const before = track.ranks.get(id);
      if (before !== undefined && before !== rank) moves.set(id, { dir: before > rank ? 1 : -1, at: stamp });
    }
  }
  const next = { stamp, group, ranks, moves: moves.size ? moves : NO_MOVES };
  setTrack(next);
  return next.moves;
}

/** A small up or down marker. Always takes the same space, so nothing shifts when it appears. */
export function MoveMark({ move, size = 10 }: { move?: Move; size?: number }) {
  if (!move) return <span className="inline-block shrink-0" style={{ width: size }} aria-hidden />;
  const up = move.dir > 0;
  return (
    <span
      key={move.at}
      className={`pop inline-grid shrink-0 place-items-center ${up ? "text-brand-soft" : "text-mute"}`}
      style={{ width: size }}
      role="img"
      aria-label={up ? "Moved up" : "Moved down"}
    >
      <svg viewBox="0 0 10 8" width={size} height={size * 0.8} aria-hidden>
        <path d={up ? "M5 0 10 8H0Z" : "M5 8 0 0h10Z"} fill="currentColor" />
      </svg>
    </span>
  );
}

function YouTag({ className = "" }: { className?: string }) {
  return (
    <span className={`shrink-0 rounded bg-brand px-1.5 py-px font-mono text-[0.625rem] font-medium uppercase tracking-[0.1em] text-white ${className}`}>
      You
    </span>
  );
}

/* --- Compact list (match screen, TV, any ~340px column) ------------------------ */

export function BoardList({ rows, dense = false, moves = NO_MOVES }: { rows: BoardRow[]; dense?: boolean; moves?: Moves }) {
  const ref = useRowFlip<HTMLOListElement>(rows.map((r) => r.id).join());
  return (
    <ol ref={ref} className="relative divide-y divide-line" aria-label="Ranking">
      {rows.map((r, i) => (
        <li
          key={r.id}
          data-flip={r.id}
          style={stagger(i)}
          className={`rise relative flex items-center gap-2.5 ${dense ? "min-h-11 py-1.5" : "min-h-13 py-2"} ${
            r.isMe ? "-mx-2 rounded-inset bg-brand/10 px-2 shadow-[inset_2px_0_0_var(--color-brand)]" : ""
          }`}
          aria-current={r.isMe ? "true" : undefined}
        >
          <span className={`num w-6 shrink-0 text-right text-lg font-bold leading-none ${r.rank <= 3 ? "text-gold" : r.isMe ? "text-chalk" : "text-mute"}`}>
            {r.rank}
          </span>
          {moves !== NO_MOVES ? <MoveMark move={moves.get(r.id)} size={8} /> : null}
          <TeamBadge teamId={r.teamId} size={dense ? 26 : 30} />
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate text-sm font-medium">{r.name}</span>
            {r.isMe ? (
              dense ? (
                <span className="shrink-0 font-mono text-[0.625rem] font-medium uppercase tracking-[0.1em] text-brand-soft">You</span>
              ) : (
                <YouTag />
              )
            ) : null}
          </span>
          {dense ? (
            // In a narrow column the venue is a dot in the stands-v-sofas colours, to leave room for names.
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${r.venue === "stadium" ? "bg-gold" : "bg-brand"}`}
              role="img"
              aria-label={VIEW_LABEL[r.venue]}
              title={VIEW_LABEL[r.venue]}
            />
          ) : (
            <VenueTag venue={r.venue} />
          )}
          <AnimatedNumber value={r.points} className="w-14 shrink-0 text-right text-lg font-semibold leading-none" />
        </li>
      ))}
    </ol>
  );
}

/* --- Stands v sofas ------------------------------------------------------------ */

/** One plain sentence about who is ahead, or why there is nothing to compare yet. */
export function venueLead(venues: Venues): string {
  const { stadium, home } = venues;
  if (stadium.fans + home.fans === 0) return "No fans on the board yet";
  if (stadium.fans === 0) return "Only sofas so far. Nobody is playing from the stadium yet";
  if (home.fans === 0) return "Only the stands so far. Nobody is playing from home yet";
  const diff = home.average - stadium.average;
  if (diff === 0) return "Level on points per fan";
  const n = Math.abs(diff);
  return `${diff > 0 ? "Sofas" : "Stands"} lead by ${fmt(n)} ${n === 1 ? "point" : "points"} per fan`;
}

const BATTLE_LOOK = {
  compact: { number: "text-5xl", gap: "gap-3", vText: "text-2xl", vPad: "pt-6", barGap: "mt-4", barH: "h-2", count: "text-xs", lead: "text-sm" },
  hero: { number: "text-[clamp(2.4rem,9vw,7.5rem)]", gap: "gap-4 sm:gap-8", vText: "text-4xl", vPad: "pt-10", barGap: "mt-8", barH: "h-3", count: "text-sm", lead: "text-lg" },
  projector: { number: "text-[clamp(3.5rem,7.5vh,5.5rem)]", gap: "gap-4", vText: "text-3xl", vPad: "pt-9", barGap: "mt-6", barH: "h-3", count: "text-base", lead: "text-xl" },
};

/**
 * Stadium fans against fans at home, by average points per fan. `size="hero"` is the big version
 * for the ranking page, `projector` fits the side column of the projector view; the default fits
 * a narrow side column. A side with no fans shows a dash and the bar stays empty.
 */
export function VenueBattle({ venues, size = "compact" }: { venues: Venues; size?: "compact" | "hero" | "projector" }) {
  const { stadium, home } = venues;
  const look = BATTLE_LOOK[size];
  const both = stadium.fans > 0 && home.fans > 0;
  const total = stadium.average + home.average;
  const share = both && total > 0 ? stadium.average / total : 0.5;
  const lead = !both || home.average === stadium.average ? null : home.average > stadium.average ? "home" : "stadium";

  const side = (v: "stadium" | "home") => {
    const d = venues[v];
    const right = v === "home";
    return (
      <div className={`min-w-0 ${right ? "text-right" : ""}`}>
        <p className={`eyebrow flex items-center gap-2 ${right ? "justify-end" : ""}`}>
          <span className={`h-2 w-2 rounded-full ${v === "stadium" ? "bg-gold" : "bg-brand"}`} aria-hidden />
          {v === "stadium" ? "Stands" : "Sofas"}
        </p>
        {d.fans > 0 ? (
          <AnimatedNumber
            value={d.average}
            className={`mt-2 block font-bold leading-[0.85] tracking-tight ${look.number} ${lead && lead !== v ? "text-mute" : "text-chalk"}`}
          />
        ) : (
          <span className={`num mt-2 block font-bold leading-[0.85] text-dim ${look.number}`} aria-label="No fans">
            –
          </span>
        )}
        <p className={`mt-2 text-mute ${look.count}`}>
          <span className="num text-chalk">{fmt(d.fans)}</span> {d.fans === 1 ? "fan" : "fans"} {v === "stadium" ? "in the stadium" : "watching elsewhere"}
        </p>
      </div>
    );
  };

  return (
    <div>
      <div className={`grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start ${look.gap}`}>
        {side("stadium")}
        <div className={`flex flex-col items-center text-center ${look.vPad}`} aria-hidden>
          <span className={`display text-dim ${look.vText}`}>v</span>
        </div>
        {side("home")}
      </div>

      <div className={`relative ${look.barGap}`}>
        <div
          className={`relative overflow-hidden rounded-full ${both ? "bg-brand" : "bg-rise"} ${look.barH}`}
          role="img"
          aria-label={
            both ? `Average points per fan: stands ${fmt(stadium.average)}, sofas ${fmt(home.average)}` : "Nothing to compare yet"
          }
        >
          {both ? (
            <div
              className="absolute inset-0 origin-left bg-gold transition-transform duration-400 ease-snap motion-reduce:transition-none"
              style={{ transform: `scaleX(${share})` }}
            />
          ) : null}
        </div>
        {/* Halfway line, so a small lead is still visible against an even split. */}
        {both ? <span className="absolute -inset-y-1.5 left-1/2 w-px -translate-x-1/2 bg-chalk/60" aria-hidden /> : null}
      </div>

      <p className={`mt-3 text-center font-medium ${look.lead} ${both ? "" : "text-mute"}`}>{venueLead(venues)}</p>
    </div>
  );
}

/* --- Podium -------------------------------------------------------------------- */

const PODIUM_LOOK: Record<number, { order: string; height: string; badge: number; points: string }> = {
  1: { order: "order-2", height: "min-h-[300px]", badge: 72, points: "text-6xl" },
  2: { order: "order-1", height: "min-h-[260px]", badge: 56, points: "text-5xl" },
  3: { order: "order-3", height: "min-h-[236px]", badge: 56, points: "text-5xl" },
};

const FIRST_FILL = "border-gold/40 bg-[color-mix(in_srgb,var(--color-gold)_6%,var(--color-pitch))]";

/**
 * Top three, first in the middle and tallest. Steps are keyed by place so they never swap sides;
 * when someone new takes a step, only that step's contents fade in. Use with three or more fans.
 */
export function Podium({ rows, moves = NO_MOVES }: { rows: BoardRow[]; moves?: Moves }) {
  return (
    <ol className="grid grid-cols-3 items-end gap-4 lg:gap-6" aria-label="Top three">
      {[1, 2, 3].map((place) => {
        const r = rows[place - 1];
        const look = PODIUM_LOOK[place];
        if (!r) return null;
        return (
          <li
            key={place}
            className={`rise ${look.order} ${look.height} card relative flex flex-col items-center justify-end overflow-hidden p-5 text-center lg:p-6 ${
              place === 1 ? FIRST_FILL : ""
            } ${r.isMe ? "border-brand/60" : ""}`}
            style={stagger(place === 1 ? 0 : place === 2 ? 1 : 2, 60)}
            aria-current={r.isMe ? "true" : undefined}
          >
            {/* A flat gold step edge along the top: the only accent the podium needs. */}
            <span className={`absolute inset-x-0 top-0 bg-gold ${place === 1 ? "h-1" : "h-0.5 opacity-60"}`} aria-hidden />
            <span
              className={`num absolute left-5 top-4 flex items-center gap-2 font-bold leading-none text-gold lg:left-6 lg:top-5 ${
                place === 1 ? "text-4xl" : "text-3xl"
              }`}
            >
              <span aria-label={`Place ${place}`}>{place}</span>
              <MoveMark move={moves.get(r.id)} size={12} />
            </span>
            <div key={r.id} className="fade flex w-full flex-col items-center">
              <TeamBadge teamId={r.teamId} size={look.badge} />
              <p className="mt-4 flex w-full min-w-0 items-center justify-center gap-2">
                <span className={`truncate font-semibold ${place === 1 ? "text-lg" : "text-base"}`}>{r.name}</span>
                {r.isMe ? <YouTag /> : null}
              </p>
              <p className="mt-0.5 w-full truncate text-xs text-mute">{team(r.teamId).name}</p>
              <div className="mt-3">
                <VenueTag venue={r.venue} />
              </div>
              <AnimatedNumber value={r.points} className={`mt-4 block font-bold leading-none ${look.points} ${place === 1 ? "text-gold" : ""}`} />
              <p className="eyebrow mt-1.5">Points</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* --- Full table ---------------------------------------------------------------- */

const OWN_ROW = "bg-[color-mix(in_srgb,var(--color-brand)_12%,var(--color-pitch))]";

function TableRow({ r, i, move, pinned = false }: { r: BoardRow; i: number; move?: Move; pinned?: boolean }) {
  // The fan's own row sticks to the bottom of the screen while it is scrolled out of view below.
  const sticky = r.isMe ? "sticky bottom-0 z-10" : "";
  const cell = r.isMe ? OWN_ROW : "";
  return (
    <tr
      data-flip={r.isMe ? undefined : r.id}
      style={pinned ? undefined : stagger(i, 20)}
      className={`rise border-t ${r.isMe ? "border-brand/30" : "border-line transition-colors duration-150 hover:bg-turf"} ${sticky}`}
      aria-current={r.isMe ? "true" : undefined}
    >
      <td className={`${cell} h-14 pl-3 pr-2 sm:pl-6 sm:pr-3 ${r.isMe ? "shadow-[inset_3px_0_0_var(--color-brand)]" : ""}`}>
        <span className="flex items-center gap-2">
          <span className={`num w-7 text-right text-xl font-bold ${r.rank <= 3 ? "text-gold" : r.isMe ? "text-chalk" : "text-mute"}`}>{r.rank}</span>
          <MoveMark move={move} />
        </span>
      </td>
      <td className={`${cell} px-2 sm:px-3`}>
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          {/* On phones the badge gives its room to the nickname. */}
          <span className="hidden shrink-0 sm:block">
            <TeamBadge teamId={r.teamId} size={32} />
          </span>
          <span className="min-w-0 truncate font-bold">{r.name}</span>
          {r.isMe ? <YouTag /> : null}
        </div>
      </td>
      <td className={`${cell} hidden truncate px-3 text-sm text-mute lg:table-cell`}>{team(r.teamId).name}</td>
      <td className={`${cell} hidden px-3 md:table-cell`}>
        <VenueTag venue={r.venue} />
      </td>
      <td className={`${cell} num hidden px-3 text-right text-lg sm:table-cell`}>{r.focusPct}%</td>
      <td className={`${cell} num px-2 text-right text-lg sm:px-3 ${r.pickups === 0 ? "text-dim" : ""}`}>{r.pickups}</td>
      <td className={`${cell} pl-2 pr-3 text-right sm:pl-3 sm:pr-6`}>
        <AnimatedNumber value={r.points} className="text-2xl font-bold" />
      </td>
    </tr>
  );
}

/**
 * The ranking as a real table. `pinned` is the fan's own row when it ranks below the rows shown;
 * it sits after a gap and sticks to the bottom of the screen.
 */
export function BoardTable({ rows, pinned, caption, moves = NO_MOVES }: { rows: BoardRow[]; pinned?: BoardRow; caption: string; moves?: Moves }) {
  const ref = useRowFlip<HTMLTableSectionElement>(rows.map((r) => r.id).join());
  return (
    <table className="w-full table-fixed border-collapse">
      <caption className="sr-only">{caption}</caption>
      {/* Narrower screens drop Club, then Venue, then Focus; Rank, Fan, Pauses and Points always show. */}
      <colgroup>
        <col className="w-[46px] sm:w-[96px]" />
        <col />
        <col className="hidden w-[200px] lg:table-column" />
        <col className="hidden w-[116px] md:table-column" />
        <col className="hidden w-[96px] sm:table-column" />
        <col className="w-[64px] sm:w-[104px]" />
        <col className="w-[84px] sm:w-[128px]" />
      </colgroup>
      <thead>
        <tr className="eyebrow h-10 text-left">
          <th scope="col" className="pl-3 pr-2 font-extrabold sm:pl-6 sm:pr-3">
            Rank
          </th>
          <th scope="col" className="px-2 font-extrabold sm:px-3">
            Fan
          </th>
          <th scope="col" className="hidden px-3 font-extrabold lg:table-cell">
            Club
          </th>
          <th scope="col" className="hidden px-3 font-extrabold md:table-cell">
            Venue
          </th>
          <th scope="col" className="hidden px-3 text-right font-extrabold sm:table-cell">
            Focus
          </th>
          <th scope="col" className="px-2 text-right font-extrabold sm:px-3" title="Times Match Mode was paused. Pauses never cost points.">
            Pauses
          </th>
          <th scope="col" className="pl-2 pr-3 text-right font-extrabold sm:pl-3 sm:pr-6">
            Points
          </th>
        </tr>
      </thead>
      <tbody ref={ref}>
        {rows.map((r, i) => (
          <TableRow key={r.id} r={r} i={i} move={moves.get(r.id)} />
        ))}
        {pinned ? (
          <>
            <tr aria-hidden className="border-t border-line">
              <td colSpan={7} className="h-8 text-center text-mute">
                ···
              </td>
            </tr>
            <TableRow key={pinned.id} r={pinned} i={0} move={moves.get(pinned.id)} pinned />
          </>
        ) : null}
      </tbody>
    </table>
  );
}

/* --- Projector ranking ------------------------------------------------------------ */

/** Rows the projector shows without scrolling. */
export const PROJECTOR_ROWS = 12;

/**
 * The ranking in type that reads from the back of a room. Twelve equal slots fill the height it is
 * given, so the rows keep one size whether two fans or twelve are playing.
 */
export function ProjectorBoard({ rows, moves = NO_MOVES }: { rows: BoardRow[]; moves?: Moves }) {
  const shown = rows.slice(0, PROJECTOR_ROWS);
  const ref = useRowFlip<HTMLOListElement>(shown.map((r) => r.id).join());
  return (
    <ol
      ref={ref}
      className="grid h-full min-h-0"
      style={{ gridTemplateRows: `repeat(${PROJECTOR_ROWS}, minmax(0, 1fr))` }}
      aria-label="Ranking"
    >
      {shown.map((r, i) => (
        <li
          key={r.id}
          data-flip={r.id}
          style={stagger(i, 30)}
          className={`rise relative flex min-h-0 items-center gap-[1.6vh] border-b px-4 ${
            r.isMe ? "border-brand/40 bg-brand/12 shadow-[inset_4px_0_0_var(--color-brand)]" : "border-line"
          }`}
          aria-current={r.isMe ? "true" : undefined}
        >
          <span
            className={`num w-[6.5vh] shrink-0 text-right text-[clamp(1.5rem,4.4vh,2.75rem)] font-bold leading-none ${
              r.rank <= 3 ? "text-gold" : "text-mute"
            }`}
          >
            {r.rank}
          </span>
          <span className="w-[2.2vh] shrink-0">
            <MoveMark move={moves.get(r.id)} size={14} />
          </span>
          <TeamBadge teamId={r.teamId} size={40} />
          <span className="flex min-w-0 flex-1 items-center gap-3">
            <span className="truncate text-[clamp(1.25rem,3.6vh,2.25rem)] font-semibold leading-tight">{r.name}</span>
            {r.isMe ? <YouTag /> : null}
          </span>
          <span
            className={`w-28 shrink-0 text-center font-mono text-[clamp(0.75rem,1.6vh,1rem)] font-medium uppercase tracking-[0.1em] ${
              r.venue === "stadium" ? "text-gold" : "text-brand-soft"
            }`}
          >
            {VIEW_LABEL[r.venue]}
          </span>
          <AnimatedNumber
            value={r.points}
            className="w-[14vh] min-w-24 shrink-0 text-right text-[clamp(1.75rem,5vh,3.25rem)] font-bold leading-none"
          />
        </li>
      ))}
    </ol>
  );
}
