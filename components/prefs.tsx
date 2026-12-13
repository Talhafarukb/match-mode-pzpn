"use client";

import { useEffect, useSyncExternalStore } from "react";
import { DEFAULT_PREFS, PREF_KEYS, PREF_LABELS, type Prefs } from "@/lib/prefs-shared";

/*
  The fan's accessibility settings, shared by every component on the page. Loaded once from the server,
  saved there on every change (logged out: kept for this visit only), and applied to <html> as classes.
*/

let current: Prefs = DEFAULT_PREFS;
let started = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function load() {
  if (started) return;
  started = true;
  fetch("/api/prefs")
    .then((r) => r.json())
    .then((j: { prefs?: Prefs }) => {
      if (j.prefs) {
        current = { ...DEFAULT_PREFS, ...j.prefs };
        emit();
      }
    })
    .catch(() => undefined);
}

/** Reload after logging in or out, so the new fan's settings apply. */
export function reloadPrefs() {
  started = false;
  load();
}

export function setPref(key: keyof Prefs, value: boolean) {
  current = { ...current, [key]: value };
  emit();
  fetch("/api/prefs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ [key]: value }) }).catch(
    () => undefined,
  );
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      load();
      return () => subs.delete(cb);
    },
    () => current,
    () => DEFAULT_PREFS,
  );
}

/** Puts calm mode and large text on <html>. Rendered once by the app shell. */
export function PrefsRoot() {
  const p = usePrefs();
  useEffect(() => {
    const el = document.documentElement;
    el.classList.toggle("calm", p.calm);
    el.classList.toggle("large-text", p.largeText);
  }, [p.calm, p.largeText]);
  return null;
}

/** Haptics: a distinct pattern for each kind of moment. Never in calm mode; a no-op where vibration is not supported (iPhone). */
const PATTERNS = {
  goal: [220, 90, 220, 90, 520],
  halfTime: [600],
  fullTime: [300, 140, 300, 140, 800],
  poll: [90, 60, 90],
} satisfies Record<string, number[]>;

export function buzz(kind: keyof typeof PATTERNS, p: Prefs) {
  if (!p.haptics || p.calm) return;
  if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(PATTERNS[kind]);
}

/** A row of switches for the settings. \`only\` picks a subset (the quick toggles at kick-off). */
export function PrefSwitches({ only, compact = false }: { only?: (keyof Prefs)[]; compact?: boolean }) {
  const p = usePrefs();
  const keys = only ?? PREF_KEYS;
  return (
    <ul className={compact ? "grid gap-2 sm:grid-cols-2" : "flex flex-col gap-2"}>
      {keys.map((k) => {
        const on = p[k];
        const id = `pref-${k}`;
        return (
          <li key={k}>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-labelledby={`${id}-t`}
              aria-describedby={`${id}-d`}
              onClick={() => setPref(k, !on)}
              className={`flex min-h-14 w-full items-center gap-4 rounded-inset border px-4 py-3 text-left transition-colors duration-150 ${
                on ? "border-brand-soft bg-rise" : "border-line bg-turf hover:border-white/25"
              }`}
            >
              <span className={`relative h-6 w-10 shrink-0 rounded-full border-2 ${on ? "border-chalk bg-chalk" : "border-white/45"}`} aria-hidden>
                <span className={`absolute top-0.5 h-4 w-4 rounded-full ${on ? "left-[18px] bg-ink" : "left-0.5 bg-white/60"}`} />
              </span>
              <span className="min-w-0">
                <span id={`${id}-t`} className="block font-bold">
                  {PREF_LABELS[k].title}
                </span>
                <span id={`${id}-d`} className="block text-sm text-mute">
                  {PREF_LABELS[k].detail}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
