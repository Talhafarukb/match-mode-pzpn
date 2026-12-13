"use client";

import { useState, type ReactNode } from "react";
import { playSegments, type Interval, type Phase, type Segment } from "@/lib/engine";
import type { EventType } from "@/lib/matches";
import type { MatchState, PublicEvent } from "@/lib/service";
import { team } from "@/lib/teams";
import { TeamBadge } from "./ui";

// --- Helpers -----------------------------------------------------------------

const KIND: Record<EventType, string> = {
  goal: "Goal",
  penalty_goal: "Penalty goal",
  own_goal: "Own goal",
  red_card: "Red card",
  penalty_saved: "Penalty saved",
  penalty_missed: "Penalty missed",
};

export function eventKind(type: EventType): string {
  return KIND[type];
}

function isGoalType(type: EventType): boolean {
  return type === "goal" || type === "penalty_goal" || type === "own_goal";
}

function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

// --- Clip --------------------------------------------------------------------

/** A slice of the official highlights video, played in YouTube's own embedded player. */
export function Clip({ youtubeId, start, end, title }: { youtubeId: string; start: number; end: number; title: string }) {
  const src =
    `https://www.youtube-nocookie.com/embed/${youtubeId}` +
    `?start=${Math.floor(start)}&end=${Math.ceil(end)}&autoplay=1&mute=1&playsinline=1&rel=0`;
  return (
    <div className="aspect-video w-full overflow-hidden rounded-inset bg-black">
      <iframe
        src={src}
        title={title}
        // YouTube refuses to play (error 153) when the embedding page sends no referrer.
        referrerPolicy="strict-origin-when-cross-origin"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        className="h-full w-full border-0"
      />
    </div>
  );
}

// --- Scoreboard ----------------------------------------------------------------

function Side({ teamId, size }: { teamId: string; size: number }) {
  const t = team(teamId);
  return (
    <div className="flex min-w-0 flex-col items-center gap-3 text-center">
      <TeamBadge teamId={teamId} size={size} />
      <span lang="pl" className="display line-clamp-2 block w-full text-base leading-tight [overflow-wrap:anywhere] [hyphens:auto] sm:text-xl lg:text-2xl" title={t.name}>
        {t.name}
      </span>
    </div>
  );
}

/**
 * The match hero: both teams, a huge score and the running clock. `footer` sits underneath,
 * inside the same surface (the match screen puts its timeline there).
 */
export function Scoreboard({
  state,
  display,
  big = false,
  footer,
}: {
  state: MatchState;
  display: string;
  big?: boolean;
  footer?: ReactNode;
}) {
  const home = team(state.match.homeId);
  const away = team(state.match.awayId);
  const phase = state.clock.phase;
  const live = phase === "play";
  const status = phase === "full_time" && state.match.note ? `${state.clock.label} · ${state.match.note}` : state.clock.label;
  return (
    <section
      className="card relative overflow-hidden p-6 lg:p-8"
      aria-label={`${home.name} ${state.score[0]}, ${away.name} ${state.score[1]}. ${status}.`}
    >
      <div className="flex items-center justify-between gap-4">
        <p className="eyebrow min-w-0 truncate">
          {state.match.competition}
          <span className="text-dim"> · </span>
          {state.match.venue}
        </p>
        <span
          className={`eyebrow inline-flex h-7 shrink-0 items-center gap-2 rounded-full border px-3 ${
            live ? "border-brand-soft/40 text-brand-soft" : "border-line"
          }`}
        >
          {live ? <span className="breathe h-1.5 w-1.5 rounded-full bg-brand-soft" aria-hidden /> : null}
          {status}
        </span>
      </div>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 lg:gap-8">
        <Side teamId={home.id} size={big ? 104 : 72} />
        <div className="text-center" aria-hidden>
          <div className={`num flex items-center justify-center font-bold leading-[0.85] ${big ? "text-[8.5rem]" : "text-[4.25rem] sm:text-[5.5rem] lg:text-[7.5rem]"}`}>
            <span key={`h${state.score[0]}`} className="pop inline-block min-w-[0.6em]">
              {state.score[0]}
            </span>
            <span className="mx-2 -translate-y-[0.06em] text-dim lg:mx-3">:</span>
            <span key={`a${state.score[1]}`} className="pop inline-block min-w-[0.6em]">
              {state.score[1]}
            </span>
          </div>
          <div className="num mt-3 text-2xl font-semibold tracking-wide text-chalk/85 lg:text-3xl">{display}</div>
        </div>
        <Side teamId={away.id} size={big ? 104 : 72} />
      </div>

      {footer ? <div className="mt-8">{footer}</div> : null}
    </section>
  );
}

// --- Match timeline --------------------------------------------------------------

const MARKS_H = 26; // px: event markers above the track
const TRACK_GAP = 6;
const TRACK_H = 8;
const HEAD_H = MARKS_H + TRACK_GAP + TRACK_H;

/**
 * The match on one line. Play periods are drawn to scale (0-90, or 0-120 with extra time) with a
 * small gap for each break. Shows the playhead, a marker for each moment that has happened and,
 * when `intervals` is given, the fan's focus: brand where they were focused, a flare tick at each
 * pause (phone picked up or page left; it never costs points).
 */
export function MatchTimeline({
  segments,
  abs,
  phase,
  events,
  intervals = null,
  pickups = null,
}: {
  segments: Segment[];
  abs: number;
  phase: Phase;
  events: PublicEvent[];
  intervals?: Interval[] | null;
  pickups?: number[] | null;
}) {
  const plays = playSegments(segments);
  const end = segments[segments.length - 1].to;
  const now = phase === "idle" ? -Infinity : phase === "full_time" ? end : Math.min(abs, end);
  const totalPlay = plays.reduce((a, s) => a + (s.to - s.from), 0);
  const playedBy = (t: number) => plays.reduce((a, s) => a + overlap(-Infinity, t, s.from, s.to), 0);
  const showHead = phase === "pre" || phase === "play" || phase === "break";
  let headSeg = 0;
  plays.forEach((s, i) => {
    if (s.from <= now) headSeg = i;
  });

  // Minute labels on markers: skip a label that would collide with the previous one.
  const labelled = new Set<string>();
  let lastFrac = -1;
  for (const e of events) {
    const f = playedBy(e.abs) / totalPlay;
    if (f - lastFrac >= 0.04) {
      labelled.add(e.id);
      lastFrac = f;
    }
  }

  const joined = intervals !== null;
  const focusedSec = joined
    ? intervals.reduce((a, [s, e]) => a + plays.reduce((b, p) => b + overlap(s, Math.min(e ?? now, now), p.from, p.to), 0), 0)
    : 0;
  const playedSec = Math.max(0, playedBy(now));
  const minutesPlayed = Math.floor(playedSec / 60);
  const summary =
    phase === "idle"
      ? `Match timeline, ${totalPlay / 60} minutes. Not started.`
      : `Match timeline: ${minutesPlayed} of ${totalPlay / 60} minutes played, ${events.length} moment${events.length === 1 ? "" : "s"}.` +
        (joined
          ? ` You were focused for ${playedSec > 0 ? Math.round((focusedSec / playedSec) * 100) : 0}% of play` +
            `${pickups && pickups.length ? `, ${pickups.length} pause${pickups.length === 1 ? "" : "s"}` : ""}.`
          : "");

  return (
    <div role="img" aria-label={summary} className="relative -mx-1.5 overflow-hidden px-1.5">
      <div className="grid gap-x-2" style={{ gridTemplateColumns: plays.map((s) => `${s.to - s.from}fr`).join(" ") }}>
        {plays.map((seg, i) => {
          const len = seg.to - seg.from;
          const pct = (t: number) => ((t - seg.from) / len) * 100;
          const played = clamp01((now - seg.from) / len);
          const pieces = joined
            ? intervals
                .map(([s, e]): [number, number] => [Math.max(s, seg.from), Math.min(e ?? now, now, seg.to)])
                .filter(([a, b]) => b > a)
            : [];
          const evs = events.filter((e) => e.abs >= seg.from && e.abs <= seg.to);
          const pks = (pickups ?? []).filter((p) => p >= seg.from && p < seg.to);
          const endMinute = seg.baseMinute + len / 60;
          return (
            <div key={seg.from} className="relative min-w-0">
              <div className="relative" style={{ height: MARKS_H }}>
                {evs.map((e) => (
                  <EventMarker key={e.id} event={e} left={pct(e.abs)} label={labelled.has(e.id)} />
                ))}
              </div>

              <div className="relative overflow-hidden rounded-full bg-white/[0.07]" style={{ marginTop: TRACK_GAP, height: TRACK_H }}>
                <div className="absolute inset-0 origin-left bg-white/[0.16]" style={{ transform: `scaleX(${played})` }} />
                {pieces.map(([a, b]) => (
                  <div
                    key={a}
                    className="absolute inset-0 origin-left bg-brand"
                    style={{ transform: `translateX(${pct(a)}%) scaleX(${(b - a) / len})` }}
                  />
                ))}
              </div>

              {pks.map((p) => (
                <span
                  key={p}
                  className="pop absolute w-[3px] -translate-x-1/2 rounded-full bg-flare"
                  style={{ left: `${pct(p)}%`, top: MARKS_H + TRACK_GAP - 5, height: TRACK_H + 10 }}
                />
              ))}

              {showHead && i === headSeg ? (
                <div className="pointer-events-none absolute inset-x-0 top-0" style={{ height: HEAD_H, transform: `translateX(${played * 100}%)` }}>
                  <span className="absolute left-0 w-px -translate-x-1/2 bg-chalk/50" style={{ top: MARKS_H - 2, height: TRACK_GAP + TRACK_H / 2 + 2 }} />
                  <span
                    className="absolute left-0 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-pitch bg-chalk"
                    style={{ top: MARKS_H + TRACK_GAP + TRACK_H / 2 }}
                  />
                </div>
              ) : null}

              <div className="mt-2.5 flex justify-between font-mono text-[0.6875rem] tabular-nums text-mute">
                <span>{i === 0 ? "0'" : ""}</span>
                <span>{endMinute}&apos;</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EventMarker({ event, left, label }: { event: PublicEvent; left: number; label: boolean }) {
  const t = team(event.teamId);
  const goal = isGoalType(event.type);
  return (
    <span
      className="absolute bottom-0 flex -translate-x-1/2 flex-col items-center gap-1"
      style={{ left: `${left}%` }}
      title={`${event.minuteLabel} ${event.title}`}
    >
      <span className={`font-mono text-[0.625rem] leading-none tabular-nums text-mute ${label ? "" : "invisible"}`}>{event.minuteLabel}</span>
      <span className="pop block">
        {goal ? (
          <span className="block h-3 w-3 rounded-full border-2 border-chalk" style={{ background: t.shirt }} />
        ) : event.type === "red_card" ? (
          <span className="block h-3 w-2 rounded-[2px] border-[1.5px] border-chalk/80" />
        ) : (
          <span className="block h-2.5 w-2.5 rounded-full border-[1.5px] border-chalk/70" />
        )}
      </span>
    </span>
  );
}

/** Key for the timeline. Focus items only appear once the fan has joined. */
export function TimelineLegend({ joined }: { joined: boolean }) {
  const item = (swatch: ReactNode, text: string) => (
    <li className="flex items-center gap-2">
      {swatch}
      {text}
    </li>
  );
  return (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-mute">
      {item(<span className="h-2 w-4 rounded-full bg-white/[0.16]" aria-hidden />, "Played")}
      {item(<span className="h-3 w-3 rounded-full border-2 border-chalk bg-dim" aria-hidden />, "Goal, in the scorer's colours")}
      {item(<span className="h-2.5 w-2.5 rounded-full border-[1.5px] border-chalk/70" aria-hidden />, "Other moment")}
      {joined ? item(<span className="h-2 w-4 rounded-full bg-brand" aria-hidden />, "Your focus") : null}
      {joined ? item(<span className="h-3.5 w-[3px] rounded-full bg-flare" aria-hidden />, "Pause") : null}
    </ul>
  );
}

// --- Moments -----------------------------------------------------------------------

/** One moment as a big card, for when it has just happened. Mount it with a stable key so it animates once. */
export function EventCard({ event, homeId, awayId, className = "" }: { event: PublicEvent; homeId: string; awayId: string; className?: string }) {
  const t = team(event.teamId);
  return (
    <article className={`card relative flex items-center gap-6 overflow-hidden p-5 lg:p-6 ${className}`}>
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: t.shirt }} aria-hidden />
      <p className="num w-24 shrink-0 text-5xl font-bold leading-none text-chalk">{event.minuteLabel}</p>
      <div className="min-w-0 flex-1">
        <p className="eyebrow truncate">
          {eventKind(event.type)} · {t.name}
        </p>
        <p className="display mt-1.5 truncate text-3xl">{event.player}</p>
      </div>
      <p className="num shrink-0 text-4xl font-bold" aria-label={`${team(homeId).name} ${event.scoreAfter[0]}, ${team(awayId).name} ${event.scoreAfter[1]}`}>
        {event.scoreAfter[0]}
        <span className="mx-1 text-dim">:</span>
        {event.scoreAfter[1]}
      </p>
    </article>
  );
}

const SMALL_BTN =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-medium transition duration-150 ease-snap active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40";

function PlayIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden fill="currentColor">
      {open ? <path d="M4 4h3v8H4zm5 0h3v8H9z" /> : <path d="M5 3.5v9l7-4.5z" />}
    </svg>
  );
}

/**
 * Moments as a grid of cards. With `onSelect` the cards are a single-choice group; with
 * `youtubeId` each moment that is in the highlights gets a "Watch clip" button (one clip at a time).
 */
/**
 * Moments named by player only: "Mikael Ishak", and when a player has more than one moment,
 * "Mikael Ishak (1st)", "Mikael Ishak (2nd)" so the cards can still be told apart.
 */
export function momentNames(events: PublicEvent[]): Map<string, string> {
  const total = new Map<string, number>();
  for (const e of events) total.set(e.player, (total.get(e.player) ?? 0) + 1);
  const seen = new Map<string, number>();
  const ord = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
  return new Map(
    events.map((e) => {
      const n = (seen.get(e.player) ?? 0) + 1;
      seen.set(e.player, n);
      return [e.id, (total.get(e.player) ?? 0) > 1 ? `${e.player} (${ord(n)})` : e.player];
    }),
  );
}

export function MomentGrid({
  events,
  youtubeId,
  selected,
  onSelect,
  label = "Moments",
  namesOnly = false,
}: {
  events: PublicEvent[];
  youtubeId: string | null;
  selected?: string | null;
  onSelect?: (id: string) => void;
  label?: string;
  /** Show the player's name and nothing else: no minute, score or team (the full-time favourite-moment pick). */
  namesOnly?: boolean;
}) {
  const [playing, setPlaying] = useState<string | null>(null);
  if (events.length === 0) return <p className="text-sm text-mute">No big moments yet.</p>;
  const names = momentNames(events);
  return (
    <ul className="grid gap-3 sm:grid-cols-2" role={onSelect ? "radiogroup" : undefined} aria-label={onSelect ? label : undefined}>
      {events.map((e, i) => {
        const t = team(e.teamId);
        const hasClip = !!youtubeId && e.clipStart !== null && e.clipEnd !== null;
        const isSel = selected === e.id;
        const isPlaying = playing === e.id;
        const body = namesOnly ? (
          <span className="display block pr-8 text-2xl leading-tight">{names.get(e.id)}</span>
        ) : (
          <>
            <span className="flex items-baseline justify-between gap-3">
              <span className="num text-3xl font-bold leading-none">{e.minuteLabel}</span>
              <span className="num text-xl font-semibold text-mute">
                {e.scoreAfter[0]}:{e.scoreAfter[1]}
              </span>
            </span>
            <span className="eyebrow mt-3 block truncate">{eventKind(e.type)}</span>
            <span className="mt-1 block truncate font-medium">{e.player}</span>
            <span className="block truncate text-sm text-mute">{t.name}</span>
          </>
        );
        return (
          <li
            key={e.id}
            className={`rise relative flex flex-col overflow-hidden rounded-inset border bg-turf transition-colors duration-150 ${
              isSel ? "border-brand-soft" : "border-line"
            } ${isPlaying ? "sm:col-span-2" : ""}`}
            style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
          >
            <span className="absolute inset-y-0 left-0 w-1" style={{ background: t.shirt }} aria-hidden />
            {onSelect ? (
              <button
                type="button"
                role="radio"
                aria-checked={isSel}
                onClick={() => onSelect(e.id)}
                className="group relative block w-full p-4 pl-5 text-left transition duration-150 ease-snap hover:bg-rise/60 active:scale-[0.98]"
              >
                {body}
                <span
                  className={`absolute right-4 ${namesOnly ? "top-1/2 -translate-y-1/2" : "top-12"} grid h-6 w-6 place-items-center rounded-full border transition duration-150 ${
                    isSel ? "border-brand bg-brand text-white" : "border-edge text-transparent group-hover:border-mute"
                  }`}
                  aria-hidden
                >
                  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="m3.5 8.5 3 3 6-7" />
                  </svg>
                </span>
              </button>
            ) : (
              <div className="p-4 pl-5">{body}</div>
            )}
            {hasClip ? (
              <div className="mt-auto px-4 pb-4 pl-5">
                <button
                  type="button"
                  onClick={() => setPlaying(isPlaying ? null : e.id)}
                  aria-expanded={isPlaying}
                  aria-label={`${isPlaying ? "Hide" : "Watch"} clip: ${namesOnly ? names.get(e.id) : `${e.minuteLabel} ${e.title}`}`}
                  className={`${SMALL_BTN} border border-line bg-pitch text-chalk hover:border-white/20 hover:bg-rise`}
                >
                  <PlayIcon open={isPlaying} />
                  {isPlaying ? "Hide clip" : "Watch clip"}
                </button>
                {isPlaying ? (
                  <div className="fade mt-3">
                    <Clip youtubeId={youtubeId!} start={e.clipStart!} end={e.clipEnd!} title={e.title} />
                  </div>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Moments as a compact list. Kept for other screens; the match screen uses MomentGrid. */
export function EventList({
  events,
  youtubeId,
  selected,
  onSelect,
  votes,
}: {
  events: PublicEvent[];
  youtubeId: string | null;
  selected?: string | null;
  onSelect?: (id: string) => void;
  votes?: Map<string, number>;
}) {
  const [playing, setPlaying] = useState<string | null>(null);
  if (events.length === 0) return <p className="text-sm text-mute">No big moments yet.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {events.map((e) => {
        const hasClip = !!youtubeId && e.clipStart !== null && e.clipEnd !== null;
        const isSel = selected === e.id;
        const pct = votes?.get(e.id);
        return (
          <li key={e.id} className={`rounded-inset border p-3 transition-colors duration-150 ${isSel ? "border-brand-soft bg-brand/[0.08]" : "border-line bg-turf"}`}>
            <div className="flex items-start gap-3">
              <span className="num w-14 shrink-0 pt-0.5 text-2xl font-bold leading-none">{e.minuteLabel}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium leading-snug">{e.title}</p>
                <p className="text-sm text-mute">
                  {eventKind(e.type)} · <span className="num">{e.scoreAfter[0]}:{e.scoreAfter[1]}</span>
                  {pct !== undefined ? ` · ${pct}% of fans` : ""}
                </p>
              </div>
            </div>
            {hasClip || onSelect ? (
              <div className="mt-3 flex gap-2">
                {hasClip ? (
                  <button
                    type="button"
                    onClick={() => setPlaying(playing === e.id ? null : e.id)}
                    aria-expanded={playing === e.id}
                    className={`${SMALL_BTN} flex-1 border border-line bg-pitch text-chalk hover:border-white/20 hover:bg-rise`}
                  >
                    <PlayIcon open={playing === e.id} />
                    {playing === e.id ? "Hide clip" : "Watch clip"}
                  </button>
                ) : null}
                {onSelect ? (
                  <button
                    type="button"
                    onClick={() => onSelect(e.id)}
                    aria-pressed={isSel}
                    className={`${SMALL_BTN} flex-1 ${isSel ? "bg-brand text-white hover:bg-brand-deep" : "border border-line bg-pitch text-chalk hover:border-white/20 hover:bg-rise"}`}
                  >
                    {isSel ? "Your pick" : "Pick this"}
                  </button>
                ) : null}
              </div>
            ) : null}
            {hasClip && playing === e.id ? (
              <div className="fade mt-3">
                <Clip youtubeId={youtubeId!} start={e.clipStart!} end={e.clipEnd!} title={e.title} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
