// Match clock and scoring. Pure functions, shared by server and client.
//
// Everything is measured in "abs" seconds: seconds of match time since kick-off,
// including breaks. A run maps real time onto abs time with a speed factor, so a
// 90-minute match can be replayed in a couple of minutes for a demo.

export type Segment = {
  kind: "play" | "break";
  from: number;
  to: number;
  period: number;
  label: string;
  baseMinute: number;
};

export type Run = { startedAt: number; speed: number };

export type Phase = "idle" | "pre" | "play" | "break" | "full_time";

export type Clock = {
  phase: Phase;
  period: number;
  label: string;
  display: string;
  abs: number;
};

const M = 60;

export function buildTimeline(extraTime: boolean): Segment[] {
  const tl: Segment[] = [
    { kind: "play", from: 0, to: 45 * M, period: 0, label: "First half", baseMinute: 0 },
    { kind: "break", from: 45 * M, to: 60 * M, period: 0, label: "Half-time", baseMinute: 45 },
    { kind: "play", from: 60 * M, to: 105 * M, period: 1, label: "Second half", baseMinute: 45 },
  ];
  if (extraTime) {
    tl.push(
      { kind: "break", from: 105 * M, to: 110 * M, period: 1, label: "Break before extra time", baseMinute: 90 },
      { kind: "play", from: 110 * M, to: 125 * M, period: 2, label: "Extra time, first half", baseMinute: 90 },
      { kind: "break", from: 125 * M, to: 127 * M, period: 2, label: "Extra-time break", baseMinute: 105 },
      { kind: "play", from: 127 * M, to: 142 * M, period: 3, label: "Extra time, second half", baseMinute: 105 },
    );
  }
  return tl;
}

export function timelineEnd(tl: Segment[]): number {
  return tl[tl.length - 1].to;
}

export function playSegments(tl: Segment[]): Segment[] {
  return tl.filter((s) => s.kind === "play");
}

export function absAt(run: Run, now: number): number {
  return ((now - run.startedAt) / 1000) * run.speed;
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function clockAt(tl: Segment[], run: Run | null, now: number): Clock {
  if (!run) return { phase: "idle", period: 0, label: "Not started", display: "--:--", abs: 0 };
  const abs = absAt(run, now);
  if (abs < 0) {
    const secs = Math.ceil(-abs / run.speed);
    return { phase: "pre", period: 0, label: "Kick-off soon", display: `-${secs}s`, abs };
  }
  if (abs >= timelineEnd(tl)) {
    return { phase: "full_time", period: tl[tl.length - 1].period, label: "Full time", display: "FT", abs };
  }
  const seg = tl.find((s) => abs >= s.from && abs < s.to)!;
  if (seg.kind === "break") {
    return { phase: "break", period: seg.period, label: seg.label, display: seg.baseMinute === 45 ? "HT" : "BRK", abs };
  }
  const total = seg.baseMinute * M + Math.floor(abs - seg.from);
  return {
    phase: "play",
    period: seg.period,
    label: seg.label,
    display: `${pad(Math.floor(total / M))}:${pad(total % M)}`,
    abs,
  };
}

// --- Events -----------------------------------------------------------------

export type EventTiming = { minute: number; added?: number };

/** When, in abs seconds, an event at a given match minute happens. */
export function eventAbs(tl: Segment[], ev: EventTiming): number {
  const plays = playSegments(tl);
  let period = ev.minute <= 45 ? 0 : ev.minute <= 90 ? 1 : ev.minute <= 105 ? 2 : 3;
  period = Math.min(period, plays.length - 1);
  const seg = plays[period];
  const len = seg.to - seg.from;
  // Stoppage time is squeezed into the last seconds of the period.
  let offset = ev.added ? len - 40 + Math.min(ev.added, 9) * 4 : (ev.minute - seg.baseMinute - 0.5) * M;
  offset = Math.max(5, Math.min(len - 2, offset));
  return seg.from + offset;
}

export function minuteLabel(ev: EventTiming): string {
  return ev.added ? `${ev.minute}+${ev.added}'` : `${ev.minute}'`;
}

// --- Scoring ----------------------------------------------------------------

/** A focus interval in abs seconds. An open interval has `null` as its end. */
export type Interval = [number, number | null];

export const POINTS = {
  perMinute: 10,
  cleanPeriod: 100,
  pickupPenalty: 20,
  favourite: 50,
};

export type Score = {
  points: number;
  base: number;
  cleanBonus: number;
  penalty: number;
  favouriteBonus: number;
  focusedSec: number;
  playSec: number;
  focusPct: number;
  pickups: number;
  cleanPeriods: number;
  longestStretchSec: number;
  completed: boolean;
};

function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

export function scoreSession(
  tl: Segment[],
  intervals: Interval[],
  pickups: number[],
  nowAbs: number,
  speed: number,
  hasFavourite: boolean,
): Score {
  const end = timelineEnd(tl);
  const t = Math.min(nowAbs, end);
  // Starting a few real seconds late (the countdown) should not cost the clean-period bonus.
  const grace = Math.max(120, 6 * speed);
  let focusedSec = 0;
  let playSec = 0;
  let cleanPeriods = 0;
  let pickupCount = 0;
  let longest = 0;

  for (const seg of playSegments(tl)) {
    const segEnd = Math.min(seg.to, t);
    if (segEnd <= seg.from) continue;
    let f = 0;
    for (const [s, e] of intervals) {
      const o = overlap(s, e ?? t, seg.from, segEnd);
      f += o;
    }
    const pk = pickups.filter((p) => p >= seg.from && p < seg.to).length;
    focusedSec += f;
    playSec += segEnd - seg.from;
    pickupCount += pk;
    if (t >= seg.to && pk === 0 && seg.to - seg.from - f <= grace) cleanPeriods += 1;
  }

  // Longest unbroken stretch of play watched without touching the phone.
  for (const [s, e] of intervals) {
    let stretch = 0;
    for (const seg of playSegments(tl)) stretch += overlap(s, e ?? t, seg.from, Math.min(seg.to, t));
    longest = Math.max(longest, stretch);
  }

  const base = Math.floor((focusedSec / M) * POINTS.perMinute);
  const cleanBonus = cleanPeriods * POINTS.cleanPeriod;
  const penalty = pickupCount * POINTS.pickupPenalty;
  const favouriteBonus = hasFavourite ? POINTS.favourite : 0;
  const totalPlay = playSegments(tl).reduce((a, s) => a + (s.to - s.from), 0);

  return {
    points: Math.max(0, base + cleanBonus - penalty) + favouriteBonus,
    base,
    cleanBonus,
    penalty,
    favouriteBonus,
    focusedSec,
    playSec,
    focusPct: playSec > 0 ? Math.round((focusedSec / playSec) * 100) : 0,
    pickups: pickupCount,
    cleanPeriods,
    longestStretchSec: longest,
    completed: t >= end && focusedSec >= 0.9 * totalPlay,
  };
}

// --- Seeded randomness (demo fans, prize draw) ------------------------------

export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
