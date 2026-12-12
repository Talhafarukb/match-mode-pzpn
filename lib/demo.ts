// Demo pacing. Safe to import from client components.
//
// `speed` is match seconds per real second: at 180 a 45-minute half takes 15 seconds.

export const DEMO_SPEEDS = [
  { speed: 180, label: "Sprint", detail: "A half in 15 seconds", total: "about 40 seconds" },
  { speed: 90, label: "Quick", detail: "A half in 30 seconds", total: "about 75 seconds" },
  { speed: 30, label: "Showcase", detail: "A half in 90 seconds", total: "about 4 minutes" },
] as const;

export const DEFAULT_SPEED = 180;
export const ALLOWED_SPEEDS: number[] = [1, ...DEMO_SPEEDS.map((s) => s.speed)];

/** Real milliseconds between pressing kick-off and the first whistle. */
export const LEAD_MS = 6_000;

/** Seconds counted down before Match Mode arms, and before it re-arms after a break. */
export const ARM_COUNTDOWN = 3;
export const REARM_COUNTDOWN = 3;
