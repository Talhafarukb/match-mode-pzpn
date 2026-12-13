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

/**
 * A match on the demo clock. `holdAt`: when set, the clock stops at this abs time (the end of the
 * half-time break) until the host starts the second half.
 */
export type Run = { startedAt: number; speed: number; holdAt?: number | null };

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
  const raw = ((now - run.startedAt) / 1000) * run.speed;
  return run.holdAt != null ? Math.min(raw, run.holdAt) : raw;
}

/** The abs time the second half kicks off: the end of the half-time break. */
export function secondHalfAbs(tl: Segment[]): number {
  return tl.find((s) => s.kind === "break")!.to;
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
// "We reward attention, we don't compete for it." Points only ever go up: picking up the phone or
// leaving Match Mode pauses the clock and restarts the streak, and never takes anything away.

/** A focus interval in abs seconds. An open interval has `null` as its end. */
export type Interval = [number, number | null];

/** Where a fan watches. Phone: the match page itself stays open. Driving: audio only. */
export type ViewMode = "stadium" | "home" | "phone" | "driving";

/** The scoring rules. Matches played before these rules keep the rules they were played under (`version: 1`). */
export const POINTS = {
  perMinute: 8,
  /** From the 16th unbroken minute of a half: +2 a minute (10 in all). */
  streakFrom1: 15,
  streakBonus1: 2,
  /** From the 31st unbroken minute: +4 a minute (12 in all). */
  streakFrom2: 30,
  streakBonus2: 4,
  cleanHalf: 50,
  favourite: 25,
  quiz: 25,
  poll: 10,
  /** Driving Mode: audio only, a flat rate, no streak and no clean-half bonus. */
  drivingPerMinute: 4,
};

/** The one-line rules, the same everywhere they are shown. */
export const RULES_LINE = "8 per focused minute · streak bonus up to 12/min · +50 clean half · +25 favourite moment · +25 match quiz";
export const ATTENTION_NOTE =
  "We measure time away from other apps. It signals attention but doesn't prove it, so big rewards also need a stadium check-in or a short match quiz.";
export const TAGLINE = "We reward attention, we don't compete for it.";

export type Score = {
  /** 2: the current rules. 1: an earlier match, scored and kept under the rules it was played with. */
  version: 1 | 2;
  points: number;
  base: number;
  streakBonus: number;
  cleanBonus: number;
  favouriteBonus: number;
  quizBonus: number;
  pollBonus: number;
  focusedSec: number;
  playSec: number;
  focusPct: number;
  /** Times Match Mode was paused during play (phone picked up or page left). Never costs points. */
  pickups: number;
  cleanPeriods: number;
  longestStretchSec: number;
  completed: boolean;
};

export type ScoreExtras = { favourite: boolean; quiz: boolean; poll: boolean; mode: ViewMode; version: 1 | 2 };

function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/** Points for one unbroken piece of a half, `sec` long: the base rate, plus the streak tiers once it runs long enough. */
function piecePoints(sec: number, mode: ViewMode): { base: number; streak: number } {
  if (mode === "driving") return { base: (sec / M) * POINTS.drivingPerMinute, streak: 0 };
  const t1 = POINTS.streakFrom1 * M;
  const t2 = POINTS.streakFrom2 * M;
  const streak = (Math.max(0, Math.min(sec, t2) - t1) / M) * POINTS.streakBonus1 + (Math.max(0, sec - t2) / M) * POINTS.streakBonus2;
  return { base: (sec / M) * POINTS.perMinute, streak };
}

/** Points per minute right now, for a streak of `streakSec` seconds in the current half. */
export function rateNow(mode: ViewMode, streakSec: number): number {
  if (mode === "driving") return POINTS.drivingPerMinute;
  if (streakSec >= POINTS.streakFrom2 * M) return POINTS.perMinute + POINTS.streakBonus2;
  if (streakSec >= POINTS.streakFrom1 * M) return POINTS.perMinute + POINTS.streakBonus1;
  return POINTS.perMinute;
}

/** Seconds of the streak running now: the open focus interval, counted from the start of the current half. */
export function liveStreakSec(tl: Segment[], intervals: Interval[], abs: number): number {
  const last = intervals[intervals.length - 1];
  if (!last || last[1] !== null) return 0;
  const seg = playSegments(tl).find((s) => abs >= s.from && abs < s.to);
  if (!seg) return 0;
  return Math.max(0, abs - Math.max(last[0], seg.from));
}

export function scoreSession(tl: Segment[], intervals: Interval[], pickups: number[], nowAbs: number, speed: number, x: ScoreExtras): Score {
  const end = timelineEnd(tl);
  const t = Math.min(nowAbs, end);
  // Starting a few real seconds late (the countdown) should not cost the clean-half bonus.
  const grace = Math.max(120, 6 * speed);
  let focusedSec = 0;
  let playSec = 0;
  let cleanPeriods = 0;
  let pickupCount = 0;
  let longest = 0;
  let baseExact = 0;
  let streakExact = 0;

  for (const seg of playSegments(tl)) {
    const segEnd = Math.min(seg.to, t);
    if (segEnd <= seg.from) continue;
    let f = 0;
    for (const [s, e] of intervals) {
      const o = overlap(s, e ?? t, seg.from, segEnd);
      f += o;
      // Each half starts its streak afresh, and so does every pause.
      if (o > 0) {
        const p = piecePoints(o, x.mode);
        baseExact += p.base;
        streakExact += p.streak;
      }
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
  const totalPlay = playSegments(tl).reduce((a, s) => a + (s.to - s.from), 0);
  const common = {
    focusedSec,
    playSec,
    focusPct: playSec > 0 ? Math.round((focusedSec / playSec) * 100) : 0,
    pickups: pickupCount,
    cleanPeriods,
    longestStretchSec: longest,
    completed: t >= end && focusedSec >= 0.9 * totalPlay,
  };

  if (x.version === 1) {
    // The earlier rules, kept so a match played under them keeps exactly the points it earned.
    const base = Math.floor((focusedSec / M) * 10);
    const cleanBonus = cleanPeriods * 100;
    const favouriteBonus = x.favourite ? 50 : 0;
    const points = Math.max(0, base + cleanBonus - pickupCount * 20) + favouriteBonus;
    return { version: 1, points, base, streakBonus: 0, cleanBonus, favouriteBonus, quizBonus: 0, pollBonus: 0, ...common };
  }

  // A clean half is one of the two 45-minute halves watched in full. Extra time earns minutes and streaks only.
  const regular = playSegments(tl).filter((s) => s.to - s.from === 45 * M);
  let cleanHalves = 0;
  if (x.mode !== "driving") {
    for (const seg of regular) {
      if (t < seg.to) continue;
      const f = intervals.reduce((a, [s, e]) => a + overlap(s, e ?? t, seg.from, seg.to), 0);
      const pk = pickups.some((p) => p >= seg.from && p < seg.to);
      if (!pk && seg.to - seg.from - f <= grace) cleanHalves += 1;
    }
  }
  const base = Math.floor(baseExact);
  const streakBonus = Math.floor(streakExact);
  const cleanBonus = cleanHalves * POINTS.cleanHalf;
  const favouriteBonus = x.favourite ? POINTS.favourite : 0;
  const quizBonus = x.quiz ? POINTS.quiz : 0;
  const pollBonus = x.poll ? POINTS.poll : 0;
  return {
    version: 2,
    points: base + streakBonus + cleanBonus + favouriteBonus + quizBonus + pollBonus,
    base,
    streakBonus,
    cleanBonus,
    favouriteBonus,
    quizBonus,
    pollBonus,
    ...common,
    cleanPeriods: cleanHalves,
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
