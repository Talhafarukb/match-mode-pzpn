"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { DEMO_SPEEDS } from "@/lib/demo";
import { buildTimeline, clockAt } from "@/lib/engine";
import type { BoardRow, MatchState, PublicEvent } from "@/lib/service";
import { api, usePoll } from "./api";
import { BoardList, VenueBattle } from "./board-ui";
import { Clip, Scoreboard } from "./match-ui";
import { Loading } from "./Shell";
import { Eyebrow } from "./ui";

type Board = { rows: BoardRow[] };

/** Big-screen view for a demo: stands in for the broadcast and shows the live ranking. */
export default function TvScreen({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const poll = usePoll<MatchState>(`/api/match/${id}/state`, 1000);
  const qr = usePoll<{ target: string; svg: string }>(`/api/qr?path=/match/${id}`, 0);
  const state = poll.data;
  const running = !!state?.run;
  const board = usePoll<Board>(running ? `/api/leaderboard?scope=${id}` : null, 2000);

  const offset = state ? state.now - poll.receivedAt : 0;
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 100);
    return () => clearInterval(t);
  }, []);
  const extraTime = state?.match.extraTime ?? false;
  const timeline = useMemo(() => buildTimeline(extraTime), [extraTime]);
  const clock = state ? clockAt(timeline, state.run, nowMs + offset) : null;

  if (!state || !clock) return <Loading label="Warming up" />;

  // Play each moment's clip as it happens: the latest moment stays on screen for the length of its clip.
  let clip: PublicEvent | null = null;
  const latest = state.events[state.events.length - 1];
  if (state.run && state.run.speed <= 30 && clock.phase !== "full_time" && latest && latest.clipStart !== null && latest.clipEnd !== null) {
    const realSecondsAgo = (clock.abs - latest.abs) / state.run.speed;
    if (realSecondsAgo >= 0 && realSecondsAgo < latest.clipEnd - latest.clipStart + 3) clip = latest;
  }
  const youtubeId = state.match.video?.youtubeId ?? null;
  const last = state.events[state.events.length - 1];

  async function control(action: "kickoff" | "reset", speed?: number) {
    await api(`/api/match/${id}/run`, { action, speed }).catch(() => undefined);
    poll.reload();
  }

  return (
    <div className="mx-auto grid min-h-dvh w-full max-w-[1500px] grid-cols-1 gap-5 p-5 lg:grid-cols-[1fr_400px]">
      <div className="flex min-w-0 flex-col gap-5">
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-brand" aria-hidden>
              <span className="h-3 w-3 rounded-full bg-ink" />
            </span>
            <span className="font-display text-2xl font-bold uppercase tracking-wide">Match Mode</span>
          </Link>
          <span className="rounded-full border border-edge px-3 py-1 text-xs font-semibold uppercase tracking-widest text-mute">
            Demo broadcast
          </span>
        </header>

        <Scoreboard state={state} display={clock.display} big />

        <div className="relative flex-1 overflow-hidden rounded-2xl border border-edge bg-pitch">
          {clip && youtubeId ? (
            <div className="flex h-full flex-col justify-center p-4">
              <Clip key={clip.id} youtubeId={youtubeId} start={clip.clipStart!} end={clip.clipEnd!} title={clip.title} />
              <p className="mt-3 font-display text-3xl font-semibold uppercase">
                <span className="text-brand-soft">{clip.minuteLabel}</span> {clip.title}
              </p>
            </div>
          ) : (
            <div className="grid h-full min-h-72 place-items-center p-8 text-center">
              {state.clock.phase === "idle" ? (
                <div>
                  <p className="font-display text-5xl font-bold uppercase">Ready for kick-off</p>
                  <p className="mt-2 text-mute">Replays this real match on a fast clock. Clips come from the official highlights.</p>
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    {DEMO_SPEEDS.map((s) => (
                      <button
                        key={s.speed}
                        type="button"
                        onClick={() => control("kickoff", s.speed)}
                        className="min-h-14 rounded-xl bg-brand px-6 font-display text-xl font-semibold uppercase text-ink hover:brightness-110"
                      >
                        {s.label} · {s.total}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div>
                  <Eyebrow>{state.clock.phase === "full_time" ? "Full time" : "Phones down in the stands and on the sofa"}</Eyebrow>
                  <p className="mt-3 font-display text-6xl font-bold uppercase leading-none">
                    {state.clock.phase === "pre" ? "Kick-off in a moment" : last ? last.title : "No goals yet"}
                  </p>
                  {last && state.clock.phase !== "pre" ? <p className="mt-2 font-display text-3xl text-brand-soft">{last.minuteLabel}</p> : null}
                </div>
              )}
            </div>
          )}
        </div>

        {state.board ? (
          <div className="rounded-2xl border border-edge bg-pitch p-4">
            <VenueBattle venues={state.board.venues} />
          </div>
        ) : null}
      </div>

      <aside className="flex flex-col gap-5">
        <div className="rounded-2xl border border-edge bg-pitch p-4">
          <Eyebrow>Join from your phone</Eyebrow>
          {qr.data ? (
            <>
              <div className="mx-auto mt-3 w-44 overflow-hidden rounded-xl" dangerouslySetInnerHTML={{ __html: qr.data.svg }} aria-hidden />
              <p className="mt-2 break-all text-center text-sm text-mute">{qr.data.target}</p>
            </>
          ) : (
            <p className="mt-2 text-sm text-mute">Preparing the code…</p>
          )}
        </div>
        <div className="flex-1 rounded-2xl border border-edge bg-pitch p-4">
          <Eyebrow>Live ranking</Eyebrow>
          {board.data && running ? (
            <div className="mt-2">
              <BoardList rows={board.data.rows.slice(0, 10)} dense />
            </div>
          ) : (
            <p className="mt-2 text-sm text-mute">The table fills up after kick-off.</p>
          )}
        </div>
        {state.clock.phase !== "idle" ? (
          <button type="button" onClick={() => control("reset")} className="min-h-11 rounded-xl border border-edge text-sm font-semibold text-mute hover:border-flare hover:text-chalk">
            Reset this match
          </button>
        ) : null}
      </aside>
    </div>
  );
}
