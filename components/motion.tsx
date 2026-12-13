"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePrefs } from "./prefs";

function subscribeReducedMotion(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** The device asks for reduced motion, or the fan turned on calm mode. */
export function useReducedMotion(): boolean {
  const calm = usePrefs().calm;
  const reduce = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
  return reduce || calm;
}

/**
 * A number that counts to its new value instead of jumping. Use it for points and ranks that
 * arrive from polling. Renders with tabular figures so the width never changes mid-count.
 */
export function AnimatedNumber({
  value,
  duration = 600,
  className = "",
  format = (n: number) => Math.round(n).toLocaleString("en"),
}: {
  value: number;
  duration?: number;
  className?: string;
  format?: (n: number) => string;
}) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);

  useEffect(() => {
    if (reduced) {
      from.current = value;
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = origin + (value - origin) * eased;
      from.current = next;
      setShown(next);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, duration, reduced]);

  return <span className={`num ${className}`}>{format(reduced ? value : shown)}</span>;
}
