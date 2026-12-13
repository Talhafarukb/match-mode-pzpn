// Accessibility settings, saved per fan. Plain data, safe to import from client components.

export type Prefs = {
  /** Goals and key moments read aloud. */
  audio: boolean;
  /** Distinct vibration patterns for goal, half-time, full time and the half-time poll. */
  haptics: boolean;
  /** For deaf and hard of hearing fans: goals flash on screen in the scorer's colours with a big caption. */
  visualAlerts: boolean;
  /** Sensory sensitivity: no animations, no vibration, no flashing, muted colours. */
  calm: boolean;
  /** All text 25% larger. */
  largeText: boolean;
};

export const DEFAULT_PREFS: Prefs = { audio: false, haptics: false, visualAlerts: false, calm: false, largeText: false };

export const PREF_KEYS = Object.keys(DEFAULT_PREFS) as (keyof Prefs)[];

export const PREF_LABELS: Record<keyof Prefs, { title: string; detail: string }> = {
  audio: { title: "Audio description", detail: "Goals and key moments are read aloud. Listening never breaks your focus." },
  haptics: { title: "Haptics", detail: "A different vibration for a goal, half-time, full time and the poll. Phone stays down." },
  visualAlerts: { title: "Visual alerts", detail: "Goals flash on screen in the scorer's colours with a big caption. No sound needed." },
  calm: { title: "Calm mode", detail: "No animations, no vibration, no flashing, softer colours." },
  largeText: { title: "Large text", detail: "All text 25% larger." },
};

export function parsePrefs(raw: unknown): Prefs {
  const src = (typeof raw === "string" ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : raw) as Record<string, unknown> | null;
  const out = { ...DEFAULT_PREFS };
  for (const k of PREF_KEYS) if (typeof src?.[k] === "boolean") out[k] = src[k] as boolean;
  return out;
}
