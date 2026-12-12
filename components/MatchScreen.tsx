"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ARM_COUNTDOWN, DEFAULT_SPEED, DEMO_SPEEDS, REARM_COUNTDOWN } from "@/lib/demo";
import { POINTS, buildTimeline, clockAt, playSegments, scoreSession, type Clock, type Interval, type Phase, type Score, type Segment } from "@/lib/engine";
import type { BoardRow, Fan, LobbyFan, MatchState, Venue } from "@/lib/service";
import { team } from "@/lib/teams";
import { api, usePoll } from "./api";
import { BoardList, VenueBattle } from "./board-ui";
import { EventCard, MatchTimeline, eventKind, MomentGrid, Scoreboard, TimelineLegend } from "./match-ui";
import { AnimatedNumber } from "./motion";
import { Shell } from "./Shell";
import { Button, Card, ErrorNote, Eyebrow, LinkButton, RewardIcon, Skeleton, Stat, TeamBadge, VenueTag, fmt } from "./ui";

type ActionResponse = { ok: true; penalised?: boolean; state: MatchState };
type SessionAction = "ready" | "leave" | "focus" | "pickup" | "favourite";
/** `kickoff`: the countdown started because the match kicked off while this fan sat in the lobby. */
type Countdown = { n: number; auto: boolean; kickoff?: boolean };
type Notice = { penalised: boolean; at: number };
type Me = NonNullable<MatchState["me"]>;

const QUIET_BTN =
  "inline-flex h-10 items-center justify-center rounded-lg border border-line px-3.5 text-sm font-medium text-mute transition duration-150 ease-snap hover:border-white/20 hover:bg-turf hover:text-chalk active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Seconds of play in the fan's current, still-open focus interval. */
function currentStreak(tl: Segment[], intervals: Interval[], abs: number): number {
  const last = intervals[intervals.length - 1];
  if (!last || last[1] !== null) return 0;
  return playSegments(tl).reduce((a, s) => a + Math.max(0, Math.min(abs, s.to) - Math.max(last[0], s.from)), 0);
}

/** iOS only hands out motion data after a tap. Used to notice the phone being flipped over. */
async function askForMotion() {
  const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
  if (D?.requestPermission) await D.requestPermission().catch(() => "denied");
}

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export default function MatchScreen({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const poll = usePoll<MatchState>(`/api/match/${id}/state`, 500);
  const meQuery = usePoll<{ fan: Fan | null }>("/api/me", 0);
  const state = poll.data;
  const setState = poll.setData;

  // Local clock, kept in step with the server's time so it ticks smoothly between polls.
  const offset = state ? state.now - poll.receivedAt : 0;
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 100);
    return () => clearInterval(t);
  }, []);
  const extraTime = state?.match.extraTime ?? false;
  const timeline = useMemo(() => buildTimeline(extraTime), [extraTime]);
  const clock = state ? clockAt(timeline, state.run, nowMs + offset) : null;
  const phase: Phase | null = clock?.phase ?? null;

  const [armed, setArmed] = useState(false);
  const armedRef = useRef(false);
  const [count, setCount] = useState<Countdown | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [venue, setVenue] = useState<Venue>("home");
  const [audio, setAudio] = useState(false);
  const [faceDown, setFaceDown] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [pick, setPick] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [controlError, setControlError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kickSpeed, setKickSpeed] = useState<number>(DEFAULT_SPEED);

  useEffect(() => {
    armedRef.current = armed;
  }, [armed]);

  const audioRef = useRef(audio);
  useEffect(() => {
    audioRef.current = audio;
  }, [audio]);

  const announce = useCallback((text: string) => {
    setAnnouncement(text);
    if (audioRef.current && typeof window !== "undefined" && "speechSynthesis" in window) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-GB";
      window.speechSynthesis.speak(u);
    }
  }, []);

  const act = useCallback(
    async (action: SessionAction, extra: Record<string, unknown> = {}) => {
      const r = await api<ActionResponse>(`/api/match/${id}/session`, { action, ...extra });
      setState(r.state);
      return r;
    },
    [id, setState],
  );

  // --- The lobby ----------------------------------------------------------------

  async function ready(v: Venue) {
    setError(null);
    setVenue(v);
    setBusy(true);
    try {
      await askForMotion();
      await act("ready", { venue: v });
    } catch (e) {
      setError(message(e, "Could not join the lobby."));
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    setError(null);
    setBusy(true);
    try {
      await act("leave");
    } catch (e) {
      setError(message(e, "Could not leave the lobby."));
    } finally {
      setBusy(false);
    }
  }

  // --- Putting the phone down ------------------------------------------------

  async function putDown(joinVenue?: Venue) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await askForMotion();
      await act("focus", joinVenue ? { venue: joinVenue } : {});
      if (audio) announce("Match Mode is on. Audio description is on.");
      setCount({ n: ARM_COUNTDOWN, auto: false });
    } catch (e) {
      setError(message(e, "Could not start Match Mode."));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!count) return;
    const t = setTimeout(() => {
      if (count.n > 1) {
        setCount({ ...count, n: count.n - 1 });
        return;
      }
      setCount(null);
      if (count.auto) {
        act("focus")
          .then(() => setArmed(true))
          .catch(() => undefined);
      } else {
        // Kick-off from the lobby: the server opened focus already, so there is nothing to post.
        setArmed(true);
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [count, act]);

  // --- Noticing the phone being picked up ------------------------------------

  const pickup = useCallback(async () => {
    if (!armedRef.current) return;
    armedRef.current = false;
    setArmed(false);
    setFaceDown(false);
    try {
      const r = await act("pickup");
      setNotice({ penalised: !!r.penalised, at: Date.now() });
    } catch {
      /* the next poll will show the real state */
    }
  }, [act]);

  useEffect(() => {
    if (!armed) return;
    const onTouch = () => void pickup();
    const onVisible = () => {
      if (document.visibilityState === "visible") void pickup();
    };
    let downSince = 0;
    let upSince = 0;
    let wasDown = false;
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.beta === null) return;
      const down = Math.abs(e.beta) > 150; // screen facing the table
      const t = Date.now();
      if (down) {
        upSince = 0;
        if (!downSince) downSince = t;
        if (!wasDown && t - downSince > 1500) {
          wasDown = true;
          setFaceDown(true);
        }
      } else {
        downSince = 0;
        if (wasDown) {
          if (!upSince) upSince = t;
          if (t - upSince > 700) void pickup();
        }
      }
    };
    window.addEventListener("pointerdown", onTouch, true);
    window.addEventListener("keydown", onTouch, true);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("deviceorientation", onTilt);
    return () => {
      window.removeEventListener("pointerdown", onTouch, true);
      window.removeEventListener("keydown", onTouch, true);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("deviceorientation", onTilt);
    };
  }, [armed, pickup]);

  // With audio description on, keep the screen awake so the speech keeps playing.
  useEffect(() => {
    if (!armed || !audio || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    navigator.wakeLock
      .request("screen")
      .then((l) => {
        lock = l;
      })
      .catch(() => undefined);
    return () => {
      lock?.release().catch(() => undefined);
    };
  }, [armed, audio]);

  // Squaring this tab with the server:
  // - A page opened during a match while the server thinks the phone is down means it was picked up.
  // - A tab that sat in the lobby when the match kicked off arms by itself: the server already
  //   opened focus from the first whistle, so it counts down and arms without posting anything.
  // - If the match is restarted or reset under an armed tab, the lights come back up.
  const reconciled = useRef(false);
  const wasInLobby = useRef(false);
  useEffect(() => {
    if (!state) return;
    const disarm = () =>
      queueMicrotask(() => {
        armedRef.current = false;
        setArmed(false);
        setCount(null);
      });

    if (!state.run) {
      reconciled.current = true;
      wasInLobby.current = state.lobby.some((l) => l.isMe);
      if (armedRef.current) disarm();
      return;
    }

    if (wasInLobby.current) {
      wasInLobby.current = false;
      reconciled.current = true;
      if (state.me?.focusing && state.clock.phase !== "full_time" && !armedRef.current) {
        const host = state.host ? (state.host.isMe ? "You kicked off." : `${state.host.name} kicked off.`) : "Kick-off.";
        queueMicrotask(() => {
          setNotice(null);
          setCount((c) => c ?? { n: ARM_COUNTDOWN, auto: false, kickoff: true });
          announce(`${host} Match Mode is on. Hands off.`);
        });
      }
      return;
    }

    if (!reconciled.current) {
      reconciled.current = true;
      if (state.me?.focusing) {
        act("pickup")
          .then((r) => setNotice({ penalised: !!r.penalised, at: Date.now() }))
          .catch(() => undefined);
      }
      return;
    }

    if (armedRef.current && !state.me) disarm();
  }, [state, act, announce]);

  // --- Reacting to the match --------------------------------------------------

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const prevPhase = useRef<Phase | null>(null);
  useEffect(() => {
    const prev = prevPhase.current;
    prevPhase.current = phase;
    if (!phase || !prev || phase === prev) return;
    const s = stateRef.current;
    if (!s) return;
    const score = `${team(s.match.homeId).name} ${s.score[0]}, ${team(s.match.awayId).name} ${s.score[1]}`;
    if (phase === "break") announce(`${s.clock.label}. ${score}. Your phone is free until play restarts.`);
    if (phase === "play" && prev === "break") {
      announce("Play is under way again.");
      if (s.me && !armedRef.current) setCount((c) => c ?? { n: REARM_COUNTDOWN, auto: true });
    }
    if (phase === "full_time") {
      armedRef.current = false;
      setArmed(false);
      setCount(null);
      setNotice(null);
      announce(`Full time. ${score}. Pick up your phone and choose your favourite moment.`);
    }
  }, [phase, announce]);

  const seenEvents = useRef<number | null>(null);
  useEffect(() => {
    if (!state) return;
    const n = state.events.length;
    if (seenEvents.current !== null && n > seenEvents.current && state.clock.phase !== "full_time") {
      const e = state.events[n - 1];
      announce(`${e.minuteLabel.replace("'", "")} minutes. ${e.title}. ${team(state.match.homeId).name} ${e.scoreAfter[0]}, ${team(state.match.awayId).name} ${e.scoreAfter[1]}.`);
    }
    seenEvents.current = n;
  }, [state, announce]);

  // --- Host controls ----------------------------------------------------------

  async function control(action: "kickoff" | "reset", speed?: number) {
    setError(null);
    setControlError(null);
    setBusy(true);
    try {
      const r = await api<ActionResponse>(`/api/match/${id}/run`, { action, speed });
      armedRef.current = false;
      setArmed(false);
      setCount(null);
      setNotice(null);
      setPick(null);
      setState(r.state);
    } catch (e) {
      setControlError(message(e, "Could not update the match."));
    } finally {
      setBusy(false);
    }
  }

  async function lockFavourite() {
    if (!pick) return;
    setBusy(true);
    try {
      await act("favourite", { eventId: pick });
    } catch (e) {
      setError(message(e, "Could not save your moment."));
    } finally {
      setBusy(false);
    }
  }

  // --- Render -----------------------------------------------------------------

  if (!state || !clock || !meQuery.data) {
    return (
      <Shell>
        {poll.error ? (
          <Card>
            <ErrorNote>{poll.error}</ErrorNote>
            <LinkButton href="/" kind="ghost" className="mt-4">
              Back to matches
            </LinkButton>
          </Card>
        ) : (
          <MatchSkeleton />
        )}
      </Shell>
    );
  }

  const fan = meQuery.data.fan;
  const me = state.me;
  const live = (
    <p className="sr-only" aria-live="polite">
      {announcement}
    </p>
  );
  const youtubeId = state.match.video?.youtubeId ?? null;

  // Points tick locally between polls; at full time the server's figure is final.
  const score: Score | null = me
    ? state.run && phase !== "full_time" && phase !== "idle"
      ? scoreSession(timeline, me.intervals, me.pickupTimes, clock.abs, state.run.speed, !!me.favouriteEventId)
      : me.score
    : null;
  const streakSec = me && armed ? currentStreak(timeline, me.intervals, clock.abs) : 0;

  const timelineEl = (
    <MatchTimeline
      segments={timeline}
      abs={clock.abs}
      phase={clock.phase}
      events={state.events}
      intervals={me?.intervals ?? null}
      pickups={me?.pickupTimes ?? null}
    />
  );

  const lightsDown = !!count || (armed && phase !== "full_time");
  const idle = clock.phase === "idle";

  return (
    <>
      <Shell title={state.match.venue}>
        {live}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-6">
            <Scoreboard
              state={state}
              display={clock.display}
              footer={
                <>
                  {timelineEl}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                    <TimelineLegend joined={!!me} />
                    {state.host ? (
                      <p className="text-xs text-mute">
                        {state.host.isMe ? (
                          "You kicked off"
                        ) : (
                          <>
                            Kicked off by <span className="font-medium text-chalk">{state.host.name}</span>
                          </>
                        )}
                      </p>
                    ) : null}
                  </div>
                </>
              }
            />
            {error ? <ErrorNote>{error}</ErrorNote> : null}
            {idle ? (
              <LobbyPanel
                state={state}
                fan={fan}
                busy={busy}
                venue={venue}
                audio={audio}
                setAudio={setAudio}
                onVenue={(v) => (state.lobby.some((l) => l.isMe) ? void ready(v) : setVenue(v))}
                onReady={() => ready(venue)}
                onLeave={leave}
              />
            ) : (
              <Stage
                state={state}
                clock={clock}
                fan={fan}
                me={me}
                score={score}
                notice={notice}
                busy={busy}
                venue={venue}
                setVenue={setVenue}
                audio={audio}
                setAudio={setAudio}
                pick={pick}
                setPick={setPick}
                youtubeId={youtubeId}
                onPutDown={putDown}
                onLock={lockFavourite}
              />
            )}
          </div>

          <aside className="flex min-w-0 flex-col gap-6" aria-label={idle ? "Lobby" : "Live ranking"}>
            {idle ? (
              <LobbyCard
                state={state}
                busy={busy}
                speed={kickSpeed}
                setSpeed={setKickSpeed}
                error={controlError}
                onKickoff={() => control("kickoff", kickSpeed)}
              />
            ) : (
              <RankingCard state={state} fan={fan} />
            )}
            <DemoControls
              state={state}
              phase={clock.phase}
              busy={busy}
              id={id}
              error={idle ? null : controlError}
              onReset={() => control("reset")}
              onRestart={(s) => control("kickoff", s)}
            />
          </aside>
        </div>
      </Shell>

      {lightsDown ? (
        <div role="region" aria-label="Match Mode focus view" className="fade fixed inset-0 z-50 select-none overflow-y-auto bg-ink">
          {count ? (
            <CountdownView count={count} host={state.host} onCancel={() => setCount(null)} />
          ) : (
            <FocusView state={state} clock={clock} me={me} score={score} streakSec={streakSec} faceDown={faceDown} timelineEl={timelineEl} />
          )}
        </div>
      ) : null}
    </>
  );
}

// --- Lights down -----------------------------------------------------------------

function CountdownView({ count, host, onCancel }: { count: Countdown; host: MatchState["host"]; onCancel: () => void }) {
  const eyebrow = count.auto
    ? "Play is under way again"
    : count.kickoff
      ? host
        ? host.isMe
          ? "You kicked off"
          : `${host.name} kicked off`
        : "Kick-off"
      : "Match Mode";
  return (
    <div className="grid min-h-dvh place-items-center px-8 text-center">
      <div className="flex flex-col items-center">
        <Eyebrow className="text-brand-soft">{eyebrow}</Eyebrow>
        <p key={count.n} className="pop num mt-4 text-[clamp(8rem,26vh,14rem)] font-bold leading-[0.85] text-chalk" aria-hidden>
          {count.n}
        </p>
        <h2 className="display mt-6 text-5xl">Hands off</h2>
        <p className="mt-3 max-w-sm text-mute">
          {count.kickoff
            ? "Match Mode is on for everyone in the lobby. Leave the mouse and keyboard alone from here."
            : "Leave the mouse and keyboard alone. Points start when the count reaches zero."}
        </p>
        <div className="mt-8 h-11">
          {count.auto ? (
            <Button kind="ghost" onClick={onCancel}>
              Not now
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function FocusView({
  state,
  clock,
  me,
  score,
  streakSec,
  faceDown,
  timelineEl,
}: {
  state: MatchState;
  clock: Clock;
  me: Me | null;
  score: Score | null;
  streakSec: number;
  faceDown: boolean;
  timelineEl: ReactNode;
}) {
  const home = team(state.match.homeId);
  const away = team(state.match.awayId);
  const latest = state.events[state.events.length - 1];
  const earlier = state.events.slice(0, -1).slice(-3).reverse();
  const line =
    clock.phase === "break"
      ? "Break in play: picking up now costs nothing."
      : clock.phase === "pre"
        ? "Kick-off in a moment. Any click or key counts as picking up your phone."
        : "Any click or key counts as picking up your phone.";
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-8 py-8 lg:px-12">
      <header className="flex items-center justify-between gap-6">
        <span className="flex items-center gap-3">
          <span className="relative grid h-5 w-5 place-items-center" aria-hidden>
            <span className="breathe absolute inset-0 rounded-full border border-brand-soft/60" />
            <span className="h-1.5 w-1.5 rounded-full bg-brand-soft" />
          </span>
          <span className="eyebrow text-brand-soft">Match Mode on</span>
        </span>
        <span className="flex items-center gap-3" aria-label={`${home.name} ${state.score[0]}, ${away.name} ${state.score[1]}`}>
          <span className="eyebrow hidden sm:inline">{home.short}</span>
          <TeamBadge teamId={home.id} size={28} />
          <span className="num text-2xl font-bold">
            {state.score[0]}
            <span className="mx-1.5 text-dim">:</span>
            {state.score[1]}
          </span>
          <TeamBadge teamId={away.id} size={28} />
          <span className="eyebrow hidden sm:inline">{away.short}</span>
        </span>
      </header>

      <div className="flex flex-1 flex-col justify-center gap-10 py-10">
        <div className="text-center">
          <p className="eyebrow">{clock.label}</p>
          <p className="num mt-2 text-[clamp(6rem,17vh,11rem)] font-bold leading-[0.85] tracking-tight">{clock.display}</p>
        </div>

        <dl className="grid grid-cols-3 divide-x divide-line border-y border-line">
          <div className="px-6 py-6 text-center">
            <dd>
              <AnimatedNumber value={score?.points ?? 0} duration={400} className="text-6xl font-bold leading-none text-brand-soft" />
            </dd>
            <dt className="eyebrow mt-2">Points</dt>
          </div>
          <div className="px-6 py-6 text-center">
            <dd className="num text-6xl font-bold leading-none">
              {Math.floor(streakSec / 60)}
              <span className="ml-1 text-2xl text-mute">min</span>
            </dd>
            <dt className="eyebrow mt-2">Unbroken streak</dt>
          </div>
          <div className="px-6 py-6 text-center">
            <dd className="text-6xl font-bold leading-none">
              <AnimatedNumber value={me?.rank ?? 0} duration={400} format={(n) => `#${Math.round(n)}`} />
              <span className="num ml-2 text-2xl text-mute">of {state.board?.total ?? "–"}</span>
            </dd>
            <dt className="eyebrow mt-2">Live rank</dt>
          </div>
        </dl>

        <div>{timelineEl}</div>

        <div className="min-h-[124px]" aria-hidden>
          {latest ? (
            <div className="flex flex-col gap-3">
              <EventCard key={latest.id} event={latest} homeId={home.id} awayId={away.id} className="pop" />
              {earlier.length ? (
                <ul className="flex flex-wrap gap-x-6 gap-y-1 px-1 text-sm text-mute">
                  {earlier.map((e) => (
                    <li key={e.id} className="fade">
                      <span className="num mr-2 text-chalk">{e.minuteLabel}</span>
                      {e.player}
                      <span className="num ml-2">
                        {e.scoreAfter[0]}:{e.scoreAfter[1]}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <div className="grid h-[124px] place-items-center rounded-card border border-dashed border-line text-sm text-mute">
              Goals and big moments appear here as they happen.
            </div>
          )}
        </div>
      </div>

      <footer className="text-center text-sm text-mute">
        {line}
        {faceDown ? " Face down detected." : ""}
      </footer>
    </div>
  );
}

// --- Shared pieces ------------------------------------------------------------------

function LoginPrompt() {
  return (
    <Card className="rise">
      <Eyebrow>Match Mode</Eyebrow>
      <h2 className="display mt-2 text-4xl">Log in to play</h2>
      <p className="mt-2 text-mute">Enter your email on the home screen. Everyone in the ranking is a real fan who logged in.</p>
      <LinkButton href="/" className="mt-5">
        Log in
      </LinkButton>
    </Card>
  );
}

function VenuePicker({ value, onChange, disabled = false }: { value: Venue; onChange: (v: Venue) => void; disabled?: boolean }) {
  const options: { v: Venue; title: string; detail: string }[] = [
    { v: "stadium", title: "In the stadium", detail: "Your points count for the stands" },
    { v: "home", title: "At home", detail: "Your points count for the sofas" },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Where are you watching">
      {options.map((o) => {
        const on = value === o.v;
        return (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(o.v)}
            className={`flex min-h-20 items-center gap-4 rounded-inset border px-5 text-left transition duration-150 ease-snap active:scale-[0.98] disabled:pointer-events-none ${
              on ? "border-brand-soft bg-brand/[0.08]" : "border-line bg-turf hover:border-white/20 hover:bg-rise"
            }`}
          >
            <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? "border-brand-soft" : "border-edge"}`} aria-hidden>
              {on ? <span className="h-2 w-2 rounded-full bg-brand-soft" /> : null}
            </span>
            <span className="min-w-0">
              <span className="display block text-2xl">{o.title}</span>
              <span className="block truncate text-sm text-mute">{o.detail}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function AudioToggle({ audio, setAudio }: { audio: boolean; setAudio: (v: boolean) => void }) {
  return (
    <label className="mt-3 flex min-h-16 cursor-pointer items-center gap-4 rounded-inset border border-line bg-turf px-5 py-3 transition-colors duration-150 hover:border-white/20">
      <input type="checkbox" checked={audio} onChange={(e) => setAudio(e.target.checked)} className="h-5 w-5 shrink-0 accent-brand" />
      <span>
        <span className="font-medium">Audio description</span>
        <span className="block text-sm text-mute">Goals and key moments are read aloud. Listening never breaks your focus.</span>
      </span>
    </label>
  );
}

function RulesStrip() {
  const items: [string, string][] = [
    [`${POINTS.perMinute}`, "per focused minute"],
    [`+${POINTS.cleanPeriod}`, "for a clean half"],
    [`−${POINTS.pickupPenalty}`, "per pick-up"],
    [`+${POINTS.favourite}`, "for your favourite moment"],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
      {items.map(([v, k]) => (
        <div key={k}>
          <dd className="num text-2xl font-bold leading-none">{v}</dd>
          <dt className="mt-1 text-xs text-mute">{k}</dt>
        </div>
      ))}
    </dl>
  );
}

function CheckIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.25" className={className} aria-hidden>
      <path d="m3.5 8.5 3 3 6-7" />
    </svg>
  );
}

// --- Lobby (before kick-off) -----------------------------------------------------------

function LobbyPanel({
  state,
  fan,
  busy,
  venue,
  audio,
  setAudio,
  onVenue,
  onReady,
  onLeave,
}: {
  state: MatchState;
  fan: Fan | null;
  busy: boolean;
  venue: Venue;
  audio: boolean;
  setAudio: (v: boolean) => void;
  onVenue: (v: Venue) => void;
  onReady: () => void;
  onLeave: () => void;
}) {
  if (!fan) return <LoginPrompt />;
  const mine = state.lobby.find((l) => l.isMe) ?? null;
  return (
    <Card className="rise">
      <Eyebrow>Before kick-off</Eyebrow>
      <h2 className="display mt-2 text-5xl">Where are you watching?</h2>
      <p className="mt-3 max-w-xl text-mute">
        Join the lobby and Match Mode starts on this laptop by itself at kick-off, at the same moment as everyone else in.
      </p>
      <div className="mt-6">
        <VenuePicker value={mine?.venue ?? venue} onChange={onVenue} disabled={busy} />
      </div>
      <AudioToggle audio={audio} setAudio={setAudio} />

      <div className="mt-6 border-t border-line pt-6">
        <RulesStrip />
      </div>

      <div className="mt-6 flex min-h-14 flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
        {mine ? (
          <>
            <p key="in" className="fade flex min-w-0 items-center gap-3" role="status">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand text-white">
                <CheckIcon />
              </span>
              <span className="display text-2xl">You&apos;re in. Hands off at kick-off.</span>
            </p>
            <button type="button" disabled={busy} onClick={onLeave} className={QUIET_BTN}>
              Leave
            </button>
          </>
        ) : (
          <>
            <p key="out" className="fade max-w-sm text-sm text-mute">
              Nothing to do after this: put the laptop where you can see it and keep your hands off.
            </p>
            <Button size="lg" disabled={busy} onClick={onReady} className="min-w-40">
              I&apos;m in
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

function LobbyRow({ f, i }: { f: LobbyFan; i: number }) {
  return (
    <li className="rise flex h-12 items-center gap-3" style={{ animationDelay: `${Math.min(i, 6) * 30}ms` }}>
      <TeamBadge teamId={f.teamId} size={32} />
      <span className="min-w-0 flex-1 truncate font-medium">
        {f.name}
        {f.isMe ? <span className="ml-2 text-xs font-medium text-brand-soft">You</span> : null}
      </span>
      <VenueTag venue={f.venue} />
    </li>
  );
}

function LobbyCard({
  state,
  busy,
  speed,
  setSpeed,
  error,
  onKickoff,
}: {
  state: MatchState;
  busy: boolean;
  speed: number;
  setSpeed: (s: number) => void;
  error: string | null;
  onKickoff: () => void;
}) {
  const lobby = state.lobby;
  const n = lobby.length;
  const inLobby = lobby.some((l) => l.isMe);
  const chosen = DEMO_SPEEDS.find((s) => s.speed === speed) ?? DEMO_SPEEDS[0];
  return (
    <Card className="rise flex flex-col p-0 lg:p-0">
      <div className="flex items-baseline justify-between px-5 pt-5 lg:px-6 lg:pt-6">
        <h2 className="eyebrow">In the lobby</h2>
        <span className="text-sm text-mute" aria-live="polite">
          <span className="num text-base font-semibold text-chalk">{n}</span> {n === 1 ? "fan" : "fans"} ready
        </span>
      </div>

      {/* Fixed height: the list scrolls as people join, so nothing below it moves. */}
      <div className="mt-3 h-[288px] overflow-y-auto px-5 lg:px-6">
        {n ? (
          <ul className="divide-y divide-line" aria-label="Fans ready for kick-off">
            {lobby.map((f, i) => (
              <LobbyRow key={f.id} f={f} i={i} />
            ))}
          </ul>
        ) : (
          <div className="grid h-full place-items-center rounded-inset border border-dashed border-line px-6 text-center">
            <div>
              <p className="display text-2xl">No one is in yet</p>
              <p className="mt-1 text-sm text-mute">Fans appear here as they press I&apos;m in.</p>
            </div>
          </div>
        )}
      </div>

      <div className="mt-5 border-t border-line px-5 pb-5 pt-5 lg:px-6 lg:pb-6">
        {state.canControl ? (
          <>
            <p className="eyebrow">Host</p>
            <p className="mt-1.5 text-sm text-mute">Anyone can kick off. Whoever does is the host until full time.</p>
            <div className="mt-4 grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Replay speed">
              {DEMO_SPEEDS.map((s) => {
                const on = s.speed === speed;
                return (
                  <button
                    key={s.speed}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setSpeed(s.speed)}
                    className={`h-10 rounded-lg border text-sm font-medium transition duration-150 ease-snap active:scale-[0.98] ${
                      on ? "border-brand-soft/60 bg-rise text-chalk" : "border-line text-mute hover:border-white/20 hover:bg-turf hover:text-chalk"
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-mute">
              {chosen.detail}, {chosen.total} in all.
            </p>
            <Button kind={inLobby ? "primary" : "ghost"} size="lg" disabled={busy} onClick={onKickoff} className="mt-4 w-full">
              {n ? `Kick off for ${plural(n, "fan")}` : "Kick off"}
            </Button>
            {n === 0 ? <p className="mt-2 text-xs text-mute">With nobody in, fans can still join after kick-off.</p> : null}
          </>
        ) : (
          <p className="text-sm text-mute">Log in to kick off. Whoever kicks off becomes the host.</p>
        )}
        {error ? (
          <div className="mt-3">
            <ErrorNote>{error}</ErrorNote>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

// --- Stage: what the fan can do once the match is on ------------------------------------

type StageProps = {
  state: MatchState;
  clock: Clock;
  fan: Fan | null;
  me: Me | null;
  score: Score | null;
  notice: Notice | null;
  busy: boolean;
  venue: Venue;
  setVenue: (v: Venue) => void;
  audio: boolean;
  setAudio: (v: boolean) => void;
  pick: string | null;
  setPick: (id: string) => void;
  youtubeId: string | null;
  onPutDown: (venue?: Venue) => void;
  onLock: () => void;
};

function Stage(p: StageProps) {
  const { clock, fan, me } = p;
  if (!fan) return <LoginPrompt />;
  if (clock.phase === "full_time") return <FullTime {...p} />;
  if (!me) return <JoinPanel {...p} />;
  if (clock.phase === "break") return <BreakPanel {...p} me={me} />;
  return <PausedPanel {...p} me={me} />;
}

function JoinPanel({ clock, busy, venue, setVenue, audio, setAudio, onPutDown }: StageProps) {
  return (
    <Card className="rise">
      <Eyebrow>
        {clock.phase === "pre" ? `Kick-off in ${clock.display.replace("-", "")}` : `Match under way · ${clock.display}`}
      </Eyebrow>
      <h2 className="display mt-2 text-5xl">Where are you watching?</h2>
      <p className="mt-3 max-w-xl text-mute">You can still join. Points count from the moment you put your phone down.</p>
      <div className="mt-6">
        <VenuePicker value={venue} onChange={setVenue} />
      </div>
      <AudioToggle audio={audio} setAudio={setAudio} />

      <div className="mt-6 flex flex-wrap items-center justify-between gap-6 border-t border-line pt-6">
        <RulesStrip />
        <Button size="lg" disabled={busy} onClick={() => onPutDown(venue)}>
          Start Match Mode
        </Button>
      </div>
    </Card>
  );
}

function MyStats({ me, score }: { me: Me; score: Score | null }) {
  const s = score ?? me.score;
  return (
    <dl className="grid grid-cols-4 gap-4">
      <Stat label="Points" value={<AnimatedNumber value={s.points} duration={400} />} />
      <Stat label="Focus" value={`${s.focusPct}%`} />
      <Stat label="Pick-ups" value={s.pickups} />
      <Stat label="Rank" value={`#${me.rank}`} />
    </dl>
  );
}

function PausedPanel({ clock, me, score, notice, busy, onPutDown }: StageProps & { me: Me }) {
  const penalised = !!notice?.penalised;
  return (
    <Card key={notice?.at ?? "paused"} className={`relative overflow-hidden ${penalised ? "shake" : "rise"}`}>
      {penalised ? <span className="absolute inset-x-0 top-0 h-0.5 bg-flare" aria-hidden /> : null}
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0 max-w-lg">
          <Eyebrow className={penalised ? "text-flare" : ""}>{penalised ? "Focus broken" : "Match Mode paused"}</Eyebrow>
          <h2 className="display mt-2 text-5xl">{penalised ? "You picked up your phone" : "Your phone is not down"}</h2>
          <p className="mt-3 text-mute">
            {penalised
              ? `That cost ${POINTS.pickupPenalty} points, and this half can no longer earn the ${POINTS.cleanPeriod}-point clean-half bonus. You earn nothing until you put it down again.`
              : notice
                ? "Nothing was lost: the ball was not in play. You are not earning points right now."
                : `You are not earning points right now. ${clock.phase === "play" ? "Every minute counts." : ""}`}
          </p>
        </div>
        {penalised ? (
          <div className="shrink-0 text-right">
            <p className="num text-6xl font-bold leading-none text-flare">−{POINTS.pickupPenalty}</p>
            <p className="eyebrow mt-2">points</p>
          </div>
        ) : null}
      </div>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-6 border-t border-line pt-6">
        <div className="min-w-0 flex-1">
          <MyStats me={me} score={score} />
        </div>
        <Button size="lg" disabled={busy} onClick={() => onPutDown()}>
          Put it down again
        </Button>
      </div>
    </Card>
  );
}

function BreakPanel({ state, clock, me, score, busy, youtubeId, onPutDown }: StageProps & { me: Me }) {
  const seg = buildTimeline(state.match.extraTime).find((s) => clock.abs >= s.from && clock.abs < s.to);
  const restartIn = seg && state.run ? Math.max(0, Math.ceil((seg.to - clock.abs) / state.run.speed)) : null;
  return (
    <>
      <Card className="rise">
        <div className="flex flex-wrap items-end justify-between gap-6 lg:flex-nowrap">
          <div className="min-w-0 max-w-lg flex-1">
            <Eyebrow>{clock.label}</Eyebrow>
            <h2 className="display mt-2 text-5xl">Your phone is free</h2>
            <p className="mt-3 text-mute">
              Nothing you do now costs points.{" "}
              {restartIn !== null ? (
                <>
                  Play restarts in <span className="num text-chalk">{restartIn}</span> s, and Match Mode counts you back in.
                </>
              ) : null}
            </p>
          </div>
          <Button size="lg" disabled={busy} onClick={() => onPutDown()}>
            Ready for the restart
          </Button>
        </div>
        <div className="mt-6 border-t border-line pt-6">
          <MyStats me={me} score={score} />
        </div>
      </Card>
      <Card className="rise" as="section">
        <Eyebrow>Moments so far</Eyebrow>
        <h3 className="display mt-2 text-3xl">Catch up while the ball is out</h3>
        <div className="mt-5">
          <MomentGrid events={state.events} youtubeId={youtubeId} />
        </div>
      </Card>
    </>
  );
}

function FullTime({ state, me, pick, setPick, busy, youtubeId, onLock }: StageProps) {
  const asking = !!me && !me.favouriteEventId && state.events.length > 0;
  return (
    <>
      {asking ? (
        <Card className="rise">
          <Eyebrow>One question · +{POINTS.favourite} points</Eyebrow>
          <h2 className="display mt-2 text-5xl">What was your favourite moment?</h2>
          <p className="mt-3 text-mute">Your answer goes into your Wrapped. Watch a clip if you need a reminder.</p>
          <div className="mt-6">
            <MomentGrid events={state.events} youtubeId={youtubeId} selected={pick} onSelect={setPick} label="Your favourite moment" />
          </div>
          <div className="mt-6 flex items-center justify-between gap-4 border-t border-line pt-6">
            <p className="text-sm text-mute">{pick ? "Locked in once you confirm." : "Pick one moment to continue."}</p>
            <Button size="lg" disabled={!pick || busy} onClick={onLock}>
              That&apos;s my moment
            </Button>
          </div>
        </Card>
      ) : null}

      {me ? (
        <Summary state={state} me={me} muted={asking} />
      ) : (
        <Card className="rise">
          <Eyebrow>Full time</Eyebrow>
          <p className="mt-2 text-mute">You did not play this one. Reset the match to open a new lobby and play the next replay.</p>
        </Card>
      )}

      {state.result && state.result.draw.length > 0 ? <DrawCard state={state} /> : null}
      {!asking && state.result ? <PollCard state={state} me={me} /> : null}
    </>
  );
}

function Summary({ state, me, muted }: { state: MatchState; me: Me; muted: boolean }) {
  const s = me.score;
  const rows: [string, string][] = [
    [`${fmt(Math.round(s.focusedSec / 60))} focused minutes`, `+${fmt(s.base)}`],
    [`${s.cleanPeriods} clean period${s.cleanPeriods === 1 ? "" : "s"}`, `+${fmt(s.cleanBonus)}`],
    [`${s.pickups} pick-up${s.pickups === 1 ? "" : "s"}`, s.penalty ? `−${fmt(s.penalty)}` : "0"],
    ["Favourite moment", s.favouriteBonus ? `+${s.favouriteBonus}` : "–"],
  ];
  return (
    <Card className="rise">
      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div>
          <Eyebrow>Your match</Eyebrow>
          <AnimatedNumber value={s.points} className={`mt-3 block text-8xl font-bold leading-[0.85] ${muted ? "text-chalk" : "text-brand-soft"}`} />
          <p className="eyebrow mt-2">Points</p>
          <p className="mt-5 text-mute">
            <span className="num text-xl font-semibold text-chalk">#{me.rank}</span> of {state.board?.total ?? "–"} fans · watched{" "}
            {me.venue === "stadium" ? "in the stadium" : "at home"} · {s.focusPct}% focus
          </p>
        </div>
        <dl className="flex flex-col">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between border-b border-line py-2.5">
              <dt className="text-mute">{k}</dt>
              <dd className="num text-xl font-semibold">{v}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between py-2.5">
            <dt className="font-medium">Total</dt>
            <dd className="num text-xl font-bold">{fmt(s.points)}</dd>
          </div>
        </dl>
      </div>
      <div className="mt-6 flex flex-wrap gap-3 border-t border-line pt-6">
        <LinkButton href="/rewards" kind="ghost">
          My rewards
        </LinkButton>
        <LinkButton href="/wrapped" kind="ghost">
          My Wrapped
        </LinkButton>
      </div>
    </Card>
  );
}

function DrawCard({ state }: { state: MatchState }) {
  const r = state.result!;
  const fanTeam = state.match.homeId;
  return (
    <Card className="rise">
      <div className="flex items-end justify-between gap-4">
        <div>
          <Eyebrow className="text-gold">Matchday draw</Eyebrow>
          <h3 className="display mt-2 text-3xl">Prizes for fans who finished</h3>
        </div>
        <p className="text-sm text-mute">
          <span className="num text-chalk">{r.entrants}</span> {r.entrants === 1 ? "fan" : "fans"} entered
        </p>
      </div>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {r.draw.map((d) => (
          <li
            key={d.prizeId}
            className={`flex items-center gap-4 rounded-inset border p-4 ${d.isMe ? "border-gold/60 bg-gold/[0.07]" : "border-line bg-turf"}`}
          >
            <RewardIcon icon={d.prizeId === "ball" ? "ball" : "ticket"} teamId={fanTeam} size={44} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-mute">{d.prize}</p>
              <p className={`display mt-1 truncate text-2xl ${d.isMe ? "text-gold" : ""}`}>{d.isMe ? "You won!" : d.winner}</p>
              <p className="mt-1 flex items-center gap-2 text-xs text-mute">
                <VenueTag venue={d.venue} />
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PollCard({ state, me }: { state: MatchState; me: Me | null }) {
  const r = state.result!;
  const byId = new Map(state.events.map((e) => [e.id, e]));
  const rows = r.favourites.filter((f) => byId.has(f.eventId)).sort((a, b) => b.votes - a.votes);
  const votes = r.favourites.reduce((a, f) => a + f.votes, 0);
  return (
    <Card className="rise">
      <div className="flex items-end justify-between gap-4">
        <div>
          <Eyebrow>Fans&apos; favourite moments</Eyebrow>
          <h3 className="display mt-2 text-3xl">What everyone picked</h3>
        </div>
        <p className="text-sm text-mute">
          <span className="num text-chalk">{votes}</span> {votes === 1 ? "vote" : "votes"}
        </p>
      </div>
      {votes === 0 ? <p className="mt-4 text-sm text-mute">No one has picked a favourite moment yet. Votes appear here as fans answer.</p> : null}
      <ol className={`mt-5 flex flex-col gap-4 ${votes === 0 ? "hidden" : ""}`}>
        {rows.map((f, i) => {
          const e = byId.get(f.eventId)!;
          const mine = me?.favouriteEventId === f.eventId;
          return (
            <li key={f.eventId} className="rise" style={{ animationDelay: `${i * 40}ms` }}>
              <div className="flex items-baseline justify-between gap-4">
                <p className="min-w-0 truncate">
                  <span className="num mr-3 text-mute">{e.minuteLabel}</span>
                  <span className="font-medium">{e.player}</span>
                  <span className="text-mute">
                    {" "}
                    · {eventKind(e.type)}, {e.scoreAfter[0]}:{e.scoreAfter[1]}
                  </span>
                  {mine ? <span className="ml-3 text-sm text-brand-soft">Your pick</span> : null}
                </p>
                <p className="num shrink-0 text-xl font-semibold">{f.pct}%</p>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-turf" aria-hidden>
                <div
                  className={`h-full origin-left rounded-full transition-transform duration-400 ease-snap ${mine ? "bg-brand" : "bg-white/25"}`}
                  style={{ transform: `scaleX(${f.pct / 100})` }}
                />
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

// --- Right column ------------------------------------------------------------------

function RankingCard({ state, fan }: { state: MatchState; fan: Fan | null }) {
  const board = state.board;
  const me = state.me;
  const mineInTop = board?.top.some((r) => r.isMe) ?? false;
  const myRow: BoardRow | null =
    me && fan && !mineInTop
      ? {
          id: fan.id,
          name: fan.name,
          teamId: fan.teamId,
          venue: me.venue,
          points: me.score.points,
          focusPct: me.score.focusPct,
          pickups: me.score.pickups,
          completed: me.score.completed,
          favouriteEventId: me.favouriteEventId,
          isMe: true,
          rank: me.rank,
        }
      : null;
  const total = board?.total ?? 0;
  return (
    <>
      <Card className="rise">
        <div className="flex items-baseline justify-between">
          <h2 className="eyebrow">Live ranking</h2>
          <span className="text-sm text-mute">
            <span className="num text-base font-semibold text-chalk">{total}</span> {total === 1 ? "fan" : "fans"}
          </span>
        </div>
        {board && board.top.length ? (
          <>
            <div className="mt-3">
              <BoardList rows={board.top} dense />
            </div>
            {myRow ? (
              <div className="mt-1 border-t border-dashed border-edge pt-1">
                <BoardList rows={[myRow]} dense />
              </div>
            ) : null}
          </>
        ) : (
          <div className="mt-4 grid h-40 place-items-center rounded-inset border border-dashed border-line px-6 text-center">
            <div>
              <p className="display text-2xl">No one is playing yet</p>
              <p className="mt-1 text-sm text-mute">Start Match Mode to be first on the board.</p>
            </div>
          </div>
        )}
        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-xs text-dim">Stadium and home fans share one ranking.</p>
          <Link
            href="/leaderboard"
            className="inline-flex h-10 shrink-0 items-center rounded-md text-sm font-medium text-chalk underline-offset-4 transition duration-150 ease-snap hover:underline active:scale-[0.98]"
          >
            Full ranking
          </Link>
        </div>
      </Card>
      {board && total > 0 ? (
        <Card className="rise">
          <h2 className="eyebrow mb-4">Stands v sofas</h2>
          <VenueBattle venues={board.venues} />
        </Card>
      ) : null}
    </>
  );
}

function DemoControls({
  state,
  phase,
  busy,
  id,
  error,
  onReset,
  onRestart,
}: {
  state: MatchState;
  phase: Phase;
  busy: boolean;
  id: string;
  error: string | null;
  onReset: () => void;
  onRestart: (speed: number) => void;
}) {
  const running = !!state.run;
  const speed = state.run?.speed ?? null;
  const current = DEMO_SPEEDS.find((s) => s.speed === speed);
  const locked = running && !state.canControl;
  const host = state.host;
  const who =
    phase === "full_time"
      ? "The match is over: anyone can restart it or reset it to a new lobby."
      : locked
        ? `Only ${host?.name ?? "the host"}, who kicked off, can restart or reset until full time.`
        : host?.isMe
          ? "You kicked off, so only you can restart or reset until full time."
          : null;
  return (
    <section aria-labelledby="demo-controls" className="rounded-card border border-line p-5">
      <h2 id="demo-controls" className="eyebrow">
        Demo controls
      </h2>
      <p className="mt-2 text-sm text-mute">
        {running
          ? current
            ? `Replaying at ${current.label.toLowerCase()} speed: ${current.detail.toLowerCase()}.`
            : `Replaying at ${speed}× speed.`
          : "Not kicked off. The host starts the match from the lobby."}
      </p>
      {running ? (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Restart at a speed">
          {DEMO_SPEEDS.map((s) => (
            <button
              key={s.speed}
              type="button"
              disabled={busy || locked}
              onClick={() => onRestart(s.speed)}
              className={QUIET_BTN}
              aria-pressed={s.speed === speed}
            >
              {s.label}
              {s.speed === speed ? <span className="ml-1.5 h-1.5 w-1.5 rounded-full bg-chalk" aria-hidden /> : null}
            </button>
          ))}
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {running ? (
          <button type="button" disabled={busy || locked} onClick={onReset} className={`${QUIET_BTN} hover:border-flare/50`}>
            Reset match
          </button>
        ) : null}
        <Link href={`/tv/${id}`} className={QUIET_BTN}>
          Big-screen view
        </Link>
      </div>
      {who ? <p className="mt-3 text-xs text-mute">{who}</p> : null}
      {error ? (
        <div className="mt-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}
      {running ? <p className="mt-3 text-xs text-dim">Restarting or resetting clears everyone&apos;s points for this match.</p> : null}
    </section>
  );
}

function MatchSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]" role="status" aria-label="Loading the match">
      <div className="flex flex-col gap-6">
        <Skeleton className="h-[440px] rounded-card" />
        <Skeleton className="h-64 rounded-card" />
      </div>
      <div className="flex flex-col gap-6">
        <Skeleton className="h-[460px] rounded-card" />
        <Skeleton className="h-44 rounded-card" />
      </div>
    </div>
  );
}
