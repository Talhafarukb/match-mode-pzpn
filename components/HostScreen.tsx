"use client";

import Link from "next/link";
import { useState } from "react";
import { api, usePoll } from "./api";
import { Logo } from "./Shell";
import { Button, Card, ErrorNote, Eyebrow } from "./ui";

/**
 * Presenter mode (/host, not linked from the app). Switching it on shows the demo tools on this device:
 * Reset all matches on the match page and the home page, and the Gold / Platinum shortcuts on Rewards.
 */
export default function HostScreen() {
  const q = usePoll<{ host: boolean; needsCode: boolean }>("/api/host", 0);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(on: boolean) {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ host: boolean }>("/api/host", { on, code });
      q.setData({ host: r.host, needsCode: q.data?.needsCode ?? false });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not switch presenter mode.");
    } finally {
      setBusy(false);
    }
  }

  const on = !!q.data?.host;
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiped, setWiped] = useState<string | null>(null);

  async function wipe() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ fans: number }>("/api/demo", { action: "wipe-all" });
      setWiped(`Done: ${r.fans} ${r.fans === 1 ? "fan" : "fans"} and all their data deleted. Every match is ready to kick off.`);
      setConfirmWipe(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reset the demo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-8 px-5 py-10">
      <Link href="/" aria-label="Match Mode home" className="self-start rounded-md">
        <Logo />
      </Link>
      <Card>
        <Eyebrow className={on ? "text-gold" : ""}>Presenter mode · {on ? "on" : "off"} on this device</Eyebrow>
        <h1 className="display mt-2 text-4xl">Demo tools for the host</h1>
        <p className="mt-3 text-mute">
          On this device only: <span className="text-chalk">Reset all matches</span> (match page and home page) and the{" "}
          <span className="text-chalk">Demo: jump to Gold / Platinum</span> shortcuts on Rewards. Fans in the room never see them.
        </p>
        {q.data?.needsCode && !on ? (
          <div className="mt-5">
            <label htmlFor="host-code" className="text-sm font-bold">
              Presenter code
            </label>
            <input
              id="host-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              className="mt-2 h-12 w-full rounded-inset border border-white/25 bg-turf px-4 text-chalk"
            />
          </div>
        ) : null}
        {error ? (
          <div className="mt-4">
            <ErrorNote>{error}</ErrorNote>
          </div>
        ) : null}
        {on ? (
          <section aria-labelledby="wipe" className="mt-6 rounded-inset border border-flare/50 p-4">
            <h2 id="wipe" className="font-bold">
              Reset demo
            </h2>
            <p className="mt-1 text-sm text-mute">Deletes every fan and everything they did (points, rewards, codes), and puts every match back to &ldquo;Ready to kick off&rdquo;. Everyone has to log in again.</p>
            {wiped ? (
              <p role="status" className="mt-3 text-sm font-bold text-gold">
                {wiped}
              </p>
            ) : null}
            {confirmWipe ? (
              <div role="alertdialog" aria-label="Delete all demo data?" className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold">Delete all demo data? This cannot be undone.</span>
                <Button kind="danger" disabled={busy} onClick={wipe}>
                  Yes, delete everything
                </Button>
                <Button kind="quiet" onClick={() => setConfirmWipe(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button kind="ghost" className="mt-3" disabled={busy} onClick={() => setConfirmWipe(true)}>
                Reset demo
              </Button>
            )}
          </section>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-3">
          <Button size="lg" disabled={busy || !q.data} onClick={() => toggle(!on)}>
            {on ? "Switch presenter mode off" : "Switch presenter mode on"}
          </Button>
          <Link href="/" className="inline-flex h-14 items-center rounded-md px-4 text-sm font-extrabold uppercase tracking-[0.12em] text-mute hover:text-chalk">
            Back to the app
          </Link>
        </div>
      </Card>
    </div>
  );
}
