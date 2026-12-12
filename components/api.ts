"use client";

import { useCallback, useEffect, useState } from "react";

export async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(
    url,
    body === undefined
      ? { cache: "no-store" }
      : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

/** Fetch a URL now and then again every `ms` milliseconds (0 = only once). */
export function usePoll<T>(url: string | null, ms: number) {
  const [data, setRaw] = useState<T | null>(null);
  const [receivedAt, setReceivedAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const setData = useCallback((d: T) => {
    setRaw(d);
    setReceivedAt(Date.now());
  }, []);
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    const tick = async () => {
      try {
        const d = await api<T>(url);
        if (alive) {
          setData(d);
          setError(null);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Something went wrong");
      }
    };
    tick();
    const timer = ms > 0 ? setInterval(tick, ms) : null;
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [url, ms, nonce, setData]);

  return { data, error, reload, setData, receivedAt };
}
