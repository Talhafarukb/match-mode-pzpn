"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { DEMO_SPEEDS } from "@/lib/demo";
import { TAGLINE, buildTimeline, clockAt } from "@/lib/engine";
import { team } from "@/lib/teams";
import type { BoardRow, MatchState, PublicEvent } from "@/lib/service";
import { api, usePoll } from "./api";
import { BoardList, VenueBattle } from "./board-ui";
import { Clip, Scoreboard, momentNames } from "./match-ui";
import { Loading, Logo } from "./Shell";
import { Eyebrow, TeamBadge } from "./ui";

type Board = { rows: BoardRow[] };

/** A reset button with a confirm step. Works for anyone, before, during and after the match. */
function ConfirmReset({ label, question, onConfirm }: { label: string; question: string; onConfirm: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const btn = "min-h-11 rounded-md border border-edge px-3 text-sm font-bold text-mute transition-colors duration-150 hover:border-flare hover:text-chalk";
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={btn}>
        {label}
      </button>
    );
  }
  return (
    <div role="alertdialog" aria-label={question} className="rounded-md border border-flare/60 bg-pitch p-3">
      <p className="text-sm font-bold text-chalk">{question}</p>
      {error ? <p className="mt-1 text-sm text-flare">{error}</p> : null}
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={busy}
          autoFocus
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await onConfirm();
              setAsking(false);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Could not reset.");
            } finally {
              setBusy(false);
            }
          }}
          className="min-h-11 flex-1 rounded-md bg-chalk px-3 text-sm font-extrabold uppercase tracking-[0.1em] text-ink"
        >
          {busy ? "Resetting…" : "Yes, reset"}
        </button>
        <button type="button" onClick={() => setAsking(false)} className={`${btn} flex-1`}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Full time on the big screen: the score, Stands v Sofas, the three most focused fans and the favourite moments. */
function FullTimeSummary({ state }: { state: MatchState }) {
  const home = team(state.match.homeId);
  const away = team(state.match.awayId);
  const v = state.board?.venues;
  const both = !!v && v.stadium.fans > 0 && v.home.fans > 0;
  // A winner only when both sides played; with one side empty there is nothing to win.
  const only = !v || both ? null : v.stadium.fans ? "stadium" : v.home.fans ? "home" : null;
  const winner = !v || !both ? null : v.stadium.average === v.home.average ? "draw" : v.stadium.average > v.home.average ? "stadium" : "home";
  const r = state.result;
  const byId = new Map(state.events.map((e) => [e.id, e]));
  const names = momentNames(state.events);
  const votes = r ? r.favourites.filter((f) => f.votes > 0 && byId.has(f.eventId)).sort((a, b) => b.votes - a.votes).slice(0, 4) : [];
  return (
    <div className="w-full max-w-3xl text-left">
      <Eyebrow className="text-gold">Full time</Eyebrow>
      <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 font-display text-5xl uppercase leading-none lg:text-6xl">
        <span className="flex items-center gap-3">
          <TeamBadge teamId={home.id} size={44} />
          {home.short}
        </span>
        <span className="num">
          {state.score[0]}:{state.score[1]}
        </span>
        <span className="flex items-center gap-3">
          {away.short}
          <TeamBadge teamId={away.id} size={44} />
        </span>
      </p>

      <div className="mt-6 grid gap-5 md:grid-cols-3">
        <section>
          <p className="eyebrow">Stands v Sofas</p>
          {only && v ? (
            <>
              <p className="mt-2 font-display text-3xl">{only === "stadium" ? "Only the stands played this one" : "Only the sofas played this one"}</p>
              <p className="mt-1 text-sm text-mute">
                Average points: <span className="num text-chalk">{only === "stadium" ? v.stadium.average : v.home.average}</span> ·{" "}
                {only === "stadium" ? v.stadium.fans : v.home.fans} {(only === "stadium" ? v.stadium.fans : v.home.fans) === 1 ? "fan" : "fans"}
              </p>
            </>
          ) : winner && v ? (
            <>
              <p className="mt-2 font-display text-3xl">
                {winner === "draw" ? "All square" : winner === "stadium" ? "The stands win" : "The sofas win"}
              </p>
              <p className="mt-1 text-sm text-mute">
                Average points: stands <span className="num text-chalk">{v.stadium.fans ? v.stadium.average : "–"}</span> · sofas{" "}
                <span className="num text-chalk">{v.home.fans ? v.home.average : "–"}</span>
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-mute">No fans played this one.</p>
          )}
        </section>

        <section>
          <p className="eyebrow">Most focused fans</p>
          {r && r.topFocus.length ? (
            <ol className="mt-2 flex flex-col gap-1.5">
              {r.topFocus.map((f, i) => (
                <li key={f.name} className="flex items-center gap-2.5">
                  <span className="num w-5 text-gold">{i + 1}</span>
                  <TeamBadge teamId={f.teamId} size={24} />
                  <span className="min-w-0 flex-1 truncate font-display text-2xl">{f.name}</span>
                  <span className="num text-gold">{f.focusPct}%</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-sm text-mute">No fans played this one.</p>
          )}
        </section>

        <section>
          <p className="eyebrow">Favourite moment</p>
          {votes.length ? (
            <ol className="mt-2 flex flex-col gap-2">
              {votes.map((f) => (
                <li key={f.eventId}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate font-bold">{names.get(f.eventId)}</span>
                    <span className="num text-gold">{f.pct}%</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-turf" aria-hidden>
                    <div className="h-full origin-left rounded-full bg-gold" style={{ transform: `scaleX(${f.pct / 100})` }} />
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-sm text-mute">Votes appear here as fans pick their moment.</p>
          )}
        </section>
      </div>
    </div>
  );
}

/** Big-screen view for a demo: stands in for the broadcast and shows the live ranking. */
export default function TvScreen({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const poll = usePoll<MatchState>(`/api/match/${id}/state`, 1000);
  const qr = usePoll<{ target: string; svg: string }>(`/api/qr?path=/match/${id}`, 0);
  // The stadium check-in code: scanning it at the ground marks the match as verified (no extra points).
  const checkinQr = usePoll<{ target: string; svg: string }>(`/api/qr?checkin=${id}`, 0);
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

  async function control(action: "kickoff" | "reset" | "second-half", speed?: number) {
    await api(`/api/match/${id}/run`, { action, speed }).catch(() => undefined);
    poll.reload();
  }

  async function resetThis() {
    await api(`/api/match/${id}/run`, { action: "reset" });
    poll.reload();
  }

  async function resetAll() {
    await api("/api/demo", { action: "reset-all" });
    poll.reload();
  }

  return (
    <div className="mx-auto grid min-h-dvh w-full max-w-[1500px] grid-cols-1 gap-5 p-5 lg:grid-cols-[1fr_400px]">
      <div className="flex min-w-0 flex-col gap-5">
        <header className="flex items-center justify-between">
          <Link href="/" aria-label="Match Mode home" className="rounded-md">
            <Logo />
          </Link>
          <span className="flex items-center gap-4">
            <span className="hidden text-sm font-bold text-chalk lg:inline">{TAGLINE}</span>
            <span className="rounded-full border border-edge px-3 py-1 text-xs font-extrabold uppercase tracking-widest text-mute">
              Demo broadcast
            </span>
          </span>
        </header>

        <Scoreboard state={state} display={clock.display} big />

        <div className="relative flex-1 overflow-hidden rounded-2xl border border-edge bg-pitch">
          {clip && youtubeId ? (
            <div className="flex h-full flex-col justify-center p-4">
              <Clip key={clip.id} youtubeId={youtubeId} start={clip.clipStart!} end={clip.clipEnd!} title={clip.title} />
              <p className="mt-3 font-display text-4xl">
                <span className="text-brand-soft">{clip.minuteLabel}</span> {clip.title}
              </p>
            </div>
          ) : (
            <div className="grid h-full min-h-72 place-items-center p-8 text-center">
              {state.clock.phase === "idle" ? (
                <div>
                  <p className="font-display text-6xl uppercase">Ready for kick-off</p>
                  <p className="mt-2 text-mute">Replays this real match on a fast clock. Clips come from the official highlights.</p>
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    {DEMO_SPEEDS.map((s) => (
                      <button
                        key={s.speed}
                        type="button"
                        onClick={() => control("kickoff", s.speed)}
                        className="min-h-14 rounded-md bg-chalk px-6 text-sm font-extrabold uppercase tracking-[0.12em] text-ink transition-colors duration-150 hover:bg-[#f3e3e4]"
                      >
                        {s.label} · {s.total}
                      </button>
                    ))}
                  </div>
                </div>
              ) : state.clock.phase === "break" && state.halfTime ? (
                <div className="w-full max-w-2xl text-left">
                  <Eyebrow className="text-gold">Half-time poll · presented by {state.halfTime.partner}</Eyebrow>
                  <p className="mt-3 font-display text-6xl uppercase leading-none">{state.halfTime.question}</p>
                  {state.run?.holdAt != null && state.canControl ? (
                    <button
                      type="button"
                      onClick={() => control("second-half")}
                      className="mb-5 min-h-14 rounded-md bg-chalk px-6 text-sm font-extrabold uppercase tracking-[0.12em] text-ink transition-colors duration-150 hover:bg-[#f3e3e4]"
                    >
                      Start second half
                    </button>
                  ) : state.run?.holdAt != null ? (
                    <p className="mb-5 text-sm font-bold text-gold">Waiting for {state.host?.name ?? "the host"} to start the second half</p>
                  ) : null}
                  <p className="mt-2 text-mute">
                    Stands and sofas together · <span className="num text-chalk">{state.halfTime.total}</span>{" "}
                    {state.halfTime.total === 1 ? "answer" : "answers"} · +10 points for answering
                  </p>
                  <ol className="mt-6 flex flex-col gap-4">
                    {state.halfTime.options.map((o) => (
                      <li key={o.id}>
                        <div className="flex items-baseline justify-between gap-4 text-2xl">
                          <span className="font-bold">{o.label}</span>
                          <span className="num">{o.pct}%</span>
                        </div>
                        <div className="mt-2 h-3 overflow-hidden rounded-full bg-turf" aria-hidden>
                          <div className="h-full origin-left rounded-full bg-gold transition-transform duration-400" style={{ transform: `scaleX(${o.pct / 100})` }} />
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : state.clock.phase === "full_time" ? (
                <FullTimeSummary state={state} />
              ) : (
                <div>
                  <Eyebrow>Phones down in the stands and on the sofa</Eyebrow>
                  <p className="mt-3 font-display text-7xl uppercase leading-none">
                    {state.clock.phase === "pre" ? "Kick-off in a moment" : last ? last.title : "No goals yet"}
                  </p>
                  {last && state.clock.phase !== "pre" ? <p className="mt-2 font-display text-4xl text-brand-soft">{last.minuteLabel}</p> : null}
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
        {state.mostFocused.length ? (
          <div className="rounded-2xl border border-gold/60 bg-pitch p-4">
            <Eyebrow className="text-gold">Most focused fans today</Eyebrow>
            <ol className="mt-3 flex flex-col gap-2">
              {state.mostFocused.map((f) => (
                <li key={f.name} className="flex items-center gap-3">
                  <TeamBadge teamId={f.teamId} size={28} />
                  <span className="min-w-0 flex-1 truncate font-display text-2xl">{f.name}</span>
                  <span className="num text-lg text-gold">{f.focusPct}%</span>
                </li>
              ))}
            </ol>
            <p className="mt-2 text-xs text-mute">Top 10% for focus get 5% off the fan shop.</p>
          </div>
        ) : null}
        <div className="rounded-2xl border border-gold/40 bg-pitch p-4">
          <Eyebrow className="text-gold">Stadium check-in</Eyebrow>
          {checkinQr.data ? (
            <div className="mt-3 flex items-center gap-4">
              <div className="w-28 shrink-0 overflow-hidden rounded-lg" dangerouslySetInnerHTML={{ __html: checkinQr.data.svg }} aria-hidden />
              <p className="text-sm text-mute">
                At the ground? Scan to check in. It verifies your match for Gold and Platinum rewards. No extra points. Demo shortcut for a
                ticket scan.
              </p>
            </div>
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
        <div className="flex flex-col gap-2">
          <ConfirmReset label="Reset this match" question="Reset? This clears points for this match." onConfirm={resetThis} />
          <ConfirmReset label="Reset all matches" question="Reset all? This clears points for every match." onConfirm={resetAll} />
        </div>
      </aside>
    </div>
  );
}
