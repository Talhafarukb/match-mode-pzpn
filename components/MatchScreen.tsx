"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ARM_COUNTDOWN, DEFAULT_SPEED, DEMO_SPEEDS, REARM_COUNTDOWN } from "@/lib/demo";
import {
  ATTENTION_NOTE,
  POINTS,
  RULES_LINE,
  TAGLINE,
  buildTimeline,
  clockAt,
  liveStreakSec,
  rateNow,
  scoreSession,
  type Clock,
  type Phase,
  type Score,
} from "@/lib/engine";
import type { BoardRow, Fan, LobbyFan, MatchState, Venue } from "@/lib/service";
import { team } from "@/lib/teams";
import { api, usePoll } from "./api";
import { BoardList, VenueBattle } from "./board-ui";
import { EventCard, MatchTimeline, MomentGrid, Scoreboard, TimelineLegend, momentNames } from "./match-ui";
import { AnimatedNumber, useReducedMotion } from "./motion";
import { AccessibleMatchday, ChantsPanel } from "./matchday-extras";
import { PrefSwitches, buzz, setPref, usePrefs } from "./prefs";
import { Shell } from "./Shell";
import { Button, Card, ErrorNote, Eyebrow, LinkButton, Skeleton, Stat, TeamBadge, VenueTag, fmt } from "./ui";

type ActionResponse = { ok: true; paused?: boolean; state: MatchState };
type SessionAction = "ready" | "leave" | "focus" | "pickup" | "favourite" | "quiz" | "poll" | "checkin";
/** `kickoff`: the countdown started because the match kicked off while this fan sat in the lobby. */
type Countdown = { n: number; auto: boolean; kickoff?: boolean };
/** `paused`: Match Mode stopped while the ball was in play, so the streak starts again. Nothing is ever lost. */
type Notice = { paused: boolean; at: number };
type Me = NonNullable<MatchState["me"]>;

/** How each viewing option reads in a sentence: "watched in the stadium". */
const WATCHED: Record<Venue, string> = { stadium: "in the stadium", home: "at home", phone: "on this phone", driving: "in Driving Mode" };

const QUIET_BTN =
  "inline-flex h-11 items-center justify-center rounded-lg border border-line px-3.5 text-sm font-medium text-mute transition duration-150 ease-snap hover:border-white/20 hover:bg-turf hover:text-chalk active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** iOS only hands out motion data after a tap. Used to notice the phone being flipped over. */
async function askForMotion() {
  const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
  if (D?.requestPermission) await D.requestPermission().catch(() => "denied");
}

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export default function MatchScreen({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  // `beat=1`: this page's polls double as the anti-cheat heartbeat (the big screen's do not).
  const poll = usePoll<MatchState>(`/api/match/${id}/state?beat=1`, 500);
  const meQuery = usePoll<{ fan: Fan | null; host?: boolean }>("/api/me", 0);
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
  const htBreak = timeline.find((s) => s.kind === "break")!;
  const clock = state ? clockAt(timeline, state.run, nowMs + offset) : null;
  const phase: Phase | null = clock?.phase ?? null;

  const [armed, setArmed] = useState(false);
  const armedRef = useRef(false);
  /** When Match Mode last armed: touches in the first moment after pressing the button do not count. */
  const armedSince = useRef(0);
  const [count, setCount] = useState<Countdown | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [venue, setVenue] = useState<Venue>("home");
  // Accessibility settings are the fan's own, saved with their profile.
  const prefs = usePrefs();
  const audio = prefs.audio;
  const setAudio = (v: boolean) => setPref("audio", v);
  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);
  const [faceDown, setFaceDown] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  // Visual goal alert (for deaf and hard of hearing fans): shown for a few seconds, then cleared.
  const [goalAlert, setGoalAlert] = useState<{ event: MatchState["events"][number]; at: number } | null>(null);
  useEffect(() => {
    if (!goalAlert) return;
    const t = setTimeout(() => setGoalAlert(null), 4000);
    return () => clearTimeout(t);
  }, [goalAlert]);
  const [pick, setPick] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [controlError, setControlError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kickSpeed, setKickSpeed] = useState<number>(DEFAULT_SPEED);
  // Demo: wait at half-time until the host starts the second half.
  const [holdHt, setHoldHt] = useState(true);

  useEffect(() => {
    armedRef.current = armed;
  }, [armed]);

  // The viewing option in force: the one the server has for this fan, else the one picked on screen.
  const mode: Venue = state?.me?.venue ?? state?.lobby.find((l) => l.isMe)?.venue ?? venue;
  // Driving Mode is audio only: the commentary is always on.
  const speak = audio || mode === "driving";
  const audioRef = useRef(speak);
  const modeRef = useRef<Venue>(mode);
  useEffect(() => {
    audioRef.current = speak;
    modeRef.current = mode;
  }, [speak, mode]);

  // Stadium check-in: the QR on the big screen opens this page with ?checkin=<code>.
  const [checkinNote, setCheckinNote] = useState<string | null>(null);
  const checkinTried = useRef(false);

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

  // Straight back in, no countdown. A short, silent grace (see the pause listeners) lets the tap that
  // pressed the button finish without counting as a touch.
  async function putDown(joinVenue?: Venue) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await askForMotion();
      await act("focus", joinVenue ? { venue: joinVenue } : {});
      if (speak) announce(mode === "driving" ? "Driving Mode is on. Stay safe: no touching while driving." : "Match Mode is on. Audio description is on.");
      armedSince.current = Date.now();
      setCount(null);
      setArmed(true);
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
          .then(() => {
            armedSince.current = Date.now();
            setArmed(true);
          })
          .catch(() => undefined);
      } else {
        // Kick-off from the lobby: the server opened focus already, so there is nothing to post.
        armedSince.current = Date.now();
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
      setNotice({ paused: !!r.paused, at: Date.now() });
    } catch {
      /* the next poll will show the real state */
    }
  }, [act]);

  // What pauses Match Mode depends on how the fan watches:
  // - Stadium, home, driving: any touch, click or key, the phone being turned over, or the page coming back.
  // - On this phone: taps are fine (that is how they watch); leaving the page or switching apps pauses it.
  useEffect(() => {
    if (!armed) return;
    if (modeRef.current === "phone") {
      const onHidden = () => {
        if (document.visibilityState === "hidden") void pickup();
      };
      document.addEventListener("visibilitychange", onHidden);
      window.addEventListener("pagehide", onHidden);
      return () => {
        document.removeEventListener("visibilitychange", onHidden);
        window.removeEventListener("pagehide", onHidden);
      };
    }
    const onTouch = () => {
      if (Date.now() - armedSince.current < 700) return;
      void pickup();
    };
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

  // Anti-cheat heartbeat: every 10 s while Match Mode is on (the state polls count too). If the page is
  // closed, loses its connection or goes to sleep, the server pauses Match Mode after 20 s of silence.
  useEffect(() => {
    if (!armed) return;
    const t = setInterval(() => {
      api(`/api/match/${id}/session`, { action: "beat" }).catch(() => undefined);
    }, 10_000);
    return () => clearInterval(t);
  }, [armed, id]);

  // Keep the screen awake while Match Mode is on: a sleeping phone stops the heartbeat, and the commentary.
  useEffect(() => {
    if (!armed || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const take = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock
        .request("screen")
        .then((l) => {
          lock = l;
        })
        .catch(() => undefined);
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      document.removeEventListener("visibilitychange", take);
      lock?.release().catch(() => undefined);
    };
  }, [armed]);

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
          .then((r) => setNotice({ paused: !!r.paused, at: Date.now() }))
          .catch(() => undefined);
      }
      return;
    }

    if (armedRef.current && !state.me) disarm();
    // The server paused Match Mode (no heartbeat for 20 s): this page comes out of Match Mode too.
    if (armedRef.current && state.me && !state.me.focusing && state.clock.phase !== "full_time" && Date.now() - armedSince.current > 3000) {
      queueMicrotask(() => {
        armedRef.current = false;
        setArmed(false);
        setNotice({ paused: true, at: Date.now() });
      });
    }
  }, [state, act, announce]);

  useEffect(() => {
    if (checkinTried.current || !meQuery.data?.fan) return;
    const token = new URLSearchParams(window.location.search).get("checkin");
    if (!token) return;
    checkinTried.current = true;
    act("checkin", { token })
      .then(() => {
        setVenue("stadium");
        setCheckinNote("Checked in at the stadium. This match counts as verified for Gold and Platinum rewards.");
      })
      .catch((e) => setCheckinNote(message(e, "Could not check you in.")))
      .finally(() => window.history.replaceState(null, "", window.location.pathname));
  }, [meQuery.data, act]);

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
    if (phase === "break") {
      announce(`${s.clock.label}. ${score}. Your phone is free until play restarts.${s.me && !s.me.poll ? " The half-time poll is open." : ""}`);
      buzz("halfTime", prefsRef.current);
      if (s.halfTime && s.me && !s.me.poll) setTimeout(() => buzz("poll", prefsRef.current), 1600);
    }
    if (phase === "play" && prev === "break") {
      announce("Play is under way again.");
      if (s.me && !armedRef.current) setCount((c) => c ?? { n: REARM_COUNTDOWN, auto: true });
    }
    if (phase === "full_time") {
      armedRef.current = false;
      setArmed(false);
      setCount(null);
      setNotice(null);
      announce(`Full time. ${score}. Pick up your phone: choose your favourite moment and take the match quiz.`);
      buzz("fullTime", prefsRef.current);
    }
  }, [phase, announce]);

  const seenEvents = useRef<number | null>(null);
  useEffect(() => {
    if (!state) return;
    const n = state.events.length;
    if (seenEvents.current !== null && n > seenEvents.current && state.clock.phase !== "full_time") {
      const e = state.events[n - 1];
      announce(`${e.minuteLabel.replace("'", "")} minutes. ${e.title}. ${team(state.match.homeId).name} ${e.scoreAfter[0]}, ${team(state.match.awayId).name} ${e.scoreAfter[1]}.`);
      if (e.type === "goal" || e.type === "penalty_goal" || e.type === "own_goal") {
        buzz("goal", prefsRef.current);
        if (prefsRef.current.visualAlerts) queueMicrotask(() => setGoalAlert({ event: e, at: Date.now() }));
      }
    }
    seenEvents.current = n;
  }, [state, announce]);

  // --- Host controls ----------------------------------------------------------

  async function control(action: "kickoff" | "reset" | "second-half", speed?: number) {
    setError(null);
    setControlError(null);
    setBusy(true);
    try {
      const r = await api<ActionResponse>(`/api/match/${id}/run`, { action, speed, hold: holdHt });
      if (action === "second-half") {
        setState(r.state);
        return;
      }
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

  /** Presenter mode: every replay back to "Ready to kick off". */
  async function resetAll() {
    setControlError(null);
    setBusy(true);
    try {
      await api("/api/demo", { action: "reset-all" });
      armedRef.current = false;
      setArmed(false);
      setCount(null);
      setNotice(null);
      setPick(null);
      poll.reload();
    } catch (e) {
      setControlError(message(e, "Could not reset the matches."));
    } finally {
      setBusy(false);
    }
  }

  async function answerQuiz(answers: { first: string; ht: string }) {
    setBusy(true);
    try {
      await act("quiz", { answers });
    } catch (e) {
      setError(message(e, "Could not save your answers."));
    } finally {
      setBusy(false);
    }
  }

  async function answerPoll(choice: string) {
    setBusy(true);
    try {
      await act("poll", { choice });
    } catch (e) {
      setError(message(e, "Could not save your answer."));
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
      ? scoreSession(timeline, me.intervals, me.pickupTimes, clock.abs, state.run.speed, {
          favourite: !!me.favouriteEventId,
          quiz: !!me.quiz?.right,
          poll: !!me.poll,
          mode: me.venue,
          version: me.score.version,
        })
      : me.score
    : null;
  const streakSec = me && armed ? liveStreakSec(timeline, me.intervals, clock.abs) : 0;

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
            {clock.phase === "break" && state.run?.holdAt != null && clock.abs >= htBreak.from && clock.abs < htBreak.to ? (
              <HalfTimeHold state={state} busy={busy} error={controlError} onStart={() => control("second-half")} />
            ) : null}
            {checkinNote ? (
              <p role="status" className="rise flex items-center gap-3 rounded-lg border border-gold/50 bg-pitch px-4 py-3 text-sm font-semibold">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gold text-ink">
                  <CheckIcon />
                </span>
                {checkinNote}
              </p>
            ) : null}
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
                onQuiz={answerQuiz}
                onPoll={answerPoll}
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
                hold={holdHt}
                setHold={setHoldHt}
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
              presenter={!!meQuery.data.host}
              onResetAll={resetAll}
            />
          </aside>
        </div>
        {/* After the lobby and the ranking, so on a phone the match itself comes first. */}
        <div className="grid gap-6 lg:grid-cols-2">
          <AccessibleMatchday venue={state.match.venue} />
          <ChantsPanel homeId={state.match.homeId} />
        </div>
      </Shell>

      {goalAlert ? <GoalAlert key={goalAlert.at} event={goalAlert.event} /> : null}
      {lightsDown ? (
        <div role="region" aria-label="Match Mode focus view" className="fade fixed inset-0 z-50 select-none overflow-y-auto bg-ink">
          {count ? (
            <CountdownView count={count} host={state.host} mode={mode} onCancel={() => setCount(null)} />
          ) : (
            <FocusView state={state} clock={clock} me={me} score={score} streakSec={streakSec} mode={mode} faceDown={faceDown} timelineEl={timelineEl} />
          )}
        </div>
      ) : null}
    </>
  );
}

// --- Visual goal alert --------------------------------------------------------------

/**
 * A goal, without sound: the screen flashes in the scorer's colours with a big caption. Under reduced
 * motion or calm mode it is a static banner instead. Taps go straight through it, so it never pauses
 * Match Mode; screen readers already hear the goal through the live region.
 */
function GoalAlert({ event }: { event: MatchState["events"][number] }) {
  const t = team(event.teamId);
  const calm = useReducedMotion();
  const surname = event.player.split(" ").slice(-1)[0];
  const label = event.type === "own_goal" ? "OWN GOAL" : "GOAL";
  const caption = `${label} ${event.minuteLabel} · ${surname}`;
  if (calm) {
    return (
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[70] border-b-4 px-5 py-5 text-center" style={{ background: t.shirt, color: t.ink, borderColor: t.trim }}>
        <p className="display text-4xl uppercase sm:text-6xl">{caption}</p>
      </div>
    );
  }
  return (
    <div
      aria-hidden
      className="goal-flash pointer-events-none fixed inset-0 z-[70] grid place-items-center px-6 text-center"
      style={{ ["--flash-a" as string]: t.shirt, ["--flash-b" as string]: t.trim, color: t.ink }}
    >
      <p className="display text-6xl uppercase leading-none sm:text-8xl" style={{ textShadow: "0 3px 0 rgb(0 0 0 / 0.35)" }}>
        {caption}
      </p>
    </div>
  );
}

// --- Lights down -----------------------------------------------------------------

function CountdownView({ count, host, mode, onCancel }: { count: Countdown; host: MatchState["host"]; mode: Venue; onCancel: () => void }) {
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
        <h2 className="display mt-6 text-5xl">{mode === "phone" ? "Eyes on the match" : mode === "driving" ? "Eyes on the road" : "Hands off"}</h2>
        <p className="mt-3 max-w-sm text-mute">
          {mode === "phone"
            ? "Keep this page open and on screen. Switching apps pauses Match Mode."
            : mode === "driving"
              ? "Stay safe: no touching while driving. Goals and big moments are read aloud."
              : count.kickoff
                ? "Match Mode is on for everyone in the lobby. Put your phone down from here."
                : "Put your phone down. Points start when the count reaches zero."}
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
  mode,
  faceDown,
  timelineEl,
}: {
  state: MatchState;
  clock: Clock;
  me: Me | null;
  score: Score | null;
  streakSec: number;
  mode: Venue;
  faceDown: boolean;
  timelineEl: ReactNode;
}) {
  const home = team(state.match.homeId);
  const away = team(state.match.awayId);
  const latest = state.events[state.events.length - 1];
  const earlier = state.events.slice(0, -1).slice(-3).reverse();
  const streakMin = Math.floor(streakSec / 60);
  const rate = rateNow(mode, streakSec);
  const line =
    mode === "driving"
      ? "Stay safe: no touching while driving."
      : clock.phase === "break"
        ? "Break in play: your phone is free."
        : mode === "phone"
          ? "Keep this page open. Leaving it pauses Match Mode and starts your streak again."
          : clock.phase === "pre"
            ? "Kick-off in a moment. Any touch, click or key pauses Match Mode."
            : "Any touch, click or key pauses Match Mode and starts your streak again. Nothing is ever taken away.";
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 py-6 sm:px-8 sm:py-8 lg:px-12">
      <header className="flex items-center justify-between gap-6">
        <span className="flex items-center gap-3">
          <span className="relative grid h-5 w-5 place-items-center" aria-hidden>
            <span className="breathe absolute inset-0 rounded-full border border-brand-soft/60" />
            <span className="h-1.5 w-1.5 rounded-full bg-brand-soft" />
          </span>
          <span className="eyebrow text-brand-soft">{mode === "driving" ? "Driving Mode · audio only" : "Match Mode on"}</span>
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
          <p className="num mt-2 text-[min(17vh,22vw,11rem)] font-bold leading-[0.85] tracking-tight">{clock.display}</p>
        </div>

        <dl className="grid grid-cols-3 divide-x divide-line border-y border-line">
          <div className="px-2 py-5 text-center sm:px-6 sm:py-6">
            <dd>
              <AnimatedNumber value={score?.points ?? 0} duration={400} className="text-4xl font-bold leading-none text-brand-soft sm:text-6xl" />
            </dd>
            <dt className="eyebrow mt-2">Points</dt>
          </div>
          <div className="px-2 py-5 text-center sm:px-6 sm:py-6" aria-label={`Streak ${streakMin} minutes, ${rate} points a minute`}>
            <dd className="num text-4xl font-bold leading-none sm:text-6xl">
              {streakMin}
              <span className="ml-1 text-lg text-mute sm:text-2xl">min</span>
            </dd>
            <dt className="eyebrow mt-2">
              Streak · <span className={rate > POINTS.perMinute ? "text-gold" : ""}>{rate} pts/min</span>
            </dt>
          </div>
          <div className="px-2 py-5 text-center sm:px-6 sm:py-6">
            <dd className="text-4xl font-bold leading-none sm:text-6xl">
              <AnimatedNumber value={me?.rank ?? 0} duration={400} format={(n) => `#${Math.round(n)}`} />
              <span className="num ml-1 text-lg text-mute sm:ml-2 sm:text-2xl">/{state.board?.total ?? "–"}</span>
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

      <footer className={`text-center ${mode === "driving" ? "display text-3xl text-chalk" : "text-sm text-mute"}`}>
        {line}
        {faceDown && mode !== "driving" ? " Face down detected." : ""}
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
      <p className="mt-2 text-mute">Pick a nickname on the home screen. Everyone in the ranking is a real fan who joined.</p>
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
    { v: "phone", title: "Watching on this phone", detail: "Keep this page open and on screen. Same points." },
    { v: "driving", title: "Driving Mode", detail: "Audio only · 4 points a minute, no bonuses" },
  ];
  // A proper radio group: one tab stop (the selected option), arrow keys move and select, each option
  // is named by its title and described by its detail.
  const move = (from: number, d: number) => {
    const next = options[(from + d + options.length) % options.length];
    onChange(next.v);
    requestAnimationFrame(() => document.getElementById(`venue-${next.v}`)?.focus());
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Where are you watching">
      {options.map((o, i) => {
        const on = value === o.v;
        return (
          <button
            key={o.v}
            id={`venue-${o.v}`}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.title}
            aria-describedby={`venue-${o.v}-detail`}
            tabIndex={on ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(o.v)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                e.preventDefault();
                e.stopPropagation();
                move(i, 1);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                e.preventDefault();
                e.stopPropagation();
                move(i, -1);
              }
            }}
            className={`flex min-h-16 items-center gap-4 rounded-inset border px-4 py-2 text-left transition duration-150 ease-snap active:scale-[0.98] disabled:pointer-events-none sm:min-h-20 sm:px-5 ${
              on ? "border-brand-soft bg-brand/[0.08]" : "border-line bg-turf hover:border-white/20 hover:bg-rise"
            }`}
          >
            <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? "border-brand-soft" : "border-edge"}`} aria-hidden>
              {on ? <span className="h-2 w-2 rounded-full bg-brand-soft" /> : null}
            </span>
            <span className="min-w-0">
              <span className="display block text-xl sm:text-2xl">{o.title}</span>
              <span id={`venue-${o.v}-detail`} className="block text-sm text-mute">
                {o.detail}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The quick accessibility toggles at kick-off. They are the fan's saved settings, also on the profile page. */
function AudioToggle({ mode }: { audio?: boolean; setAudio?: (v: boolean) => void; mode?: Venue }) {
  if (mode === "driving") {
    return (
      <p className="mt-3 rounded-inset border border-gold/50 bg-turf px-5 py-4 font-bold" role="note">
        Stay safe: no touching while driving. Goals and key moments are read aloud.
      </p>
    );
  }
  return (
    <details className="mt-3 rounded-inset border border-line bg-turf">
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 py-3 font-bold">
        Accessibility
        <span className="text-sm font-normal text-mute">Audio, haptics, visual alerts, calm mode, large text</span>
      </summary>
      <div className="border-t border-line p-3">
        <PrefSwitches compact />
      </div>
    </details>
  );
}

/** The scoring rules, the same everywhere: what earns points, and what the measurement can and cannot tell. */
function RulesStrip() {
  const items: [string, string][] = [
    [`${POINTS.perMinute}`, "per focused minute"],
    [`up to ${POINTS.perMinute + POINTS.streakBonus2}`, "a minute with a streak"],
    [`+${POINTS.cleanHalf}`, "clean half"],
    [`+${POINTS.favourite}`, "favourite moment"],
    [`+${POINTS.quiz}`, "match quiz"],
  ];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p className="eyebrow text-brand-soft">{TAGLINE}</p>
      <dl className="grid grid-cols-3 gap-x-4 gap-y-3 sm:grid-cols-5 sm:gap-x-6" aria-label={RULES_LINE}>
        {items.map(([v, k]) => (
          <div key={k}>
            <dd className="num text-xl font-bold leading-none sm:text-2xl">{v}</dd>
            <dt className="mt-1 text-xs text-mute">{k}</dt>
          </div>
        ))}
      </dl>
      <details className="max-w-2xl text-xs leading-relaxed text-dim">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-bold text-mute">More about points</summary>
        <p>
          Streak: from the 16th unbroken minute of a half +2 a minute, from the 31st +4. Pausing never costs points; it only starts
          the streak again. Half-time poll +{POINTS.poll}. Driving Mode: {POINTS.drivingPerMinute} a minute, no bonuses.{" "}
          {ATTENTION_NOTE}
        </p>
      </details>
    </div>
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
      <h2 className="display mt-2 text-4xl sm:text-5xl">Where are you watching?</h2>
      <p className="mt-3 max-w-xl text-mute">
        Join the lobby and Match Mode starts on your phone by itself at kick-off, at the same moment as everyone else in.
      </p>
      <div className="mt-6">
        <VenuePicker value={mine?.venue ?? venue} onChange={onVenue} disabled={busy} />
      </div>
      <AudioToggle audio={audio} setAudio={setAudio} mode={mine?.venue ?? venue} />
      <CheckinHint state={state} venue={mine?.venue ?? venue} />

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
              Nothing to do after this: put your phone down and keep your hands off.
            </p>
            <Button size="lg" disabled={busy} onClick={onReady} className="min-w-40">
              I&apos;m in
            </Button>
          </>
        )}
      </div>

      <div className="mt-6 border-t border-line pt-6">
        <RulesStrip />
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
  hold,
  setHold,
  error,
  onKickoff,
}: {
  state: MatchState;
  busy: boolean;
  speed: number;
  setSpeed: (s: number) => void;
  hold: boolean;
  setHold: (v: boolean) => void;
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
                    className={`h-11 rounded-lg border text-sm font-medium transition duration-150 ease-snap active:scale-[0.98] ${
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
            <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 rounded-inset border border-line bg-turf px-3 py-2 text-sm">
              <input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} className="h-5 w-5 shrink-0 accent-brand" />
              <span>
                <span className="font-bold">Wait at half-time</span>
                <span className="block text-xs text-mute">The second half starts when you click.</span>
              </span>
            </label>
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
  onQuiz: (answers: { first: string; ht: string }) => void;
  onPoll: (choice: string) => void;
};

function Stage(p: StageProps) {
  const { clock, fan, me } = p;
  if (!fan) return <LoginPrompt />;
  if (clock.phase === "full_time") return <FullTime {...p} />;
  if (!me) return <JoinPanel {...p} />;
  if (clock.phase === "break") return <BreakPanel {...p} me={me} />;
  return <PausedPanel {...p} me={me} />;
}

function JoinPanel({ state, clock, busy, venue, setVenue, audio, setAudio, onPutDown }: StageProps) {
  return (
    <Card className="rise">
      <Eyebrow>
        {clock.phase === "pre" ? `Kick-off in ${clock.display.replace("-", "")}` : `Match under way · ${clock.display}`}
      </Eyebrow>
      <h2 className="display mt-2 text-4xl sm:text-5xl">Where are you watching?</h2>
      <p className="mt-3 max-w-xl text-mute">You can still join. Points count from the moment you put your phone down.</p>
      <div className="mt-6">
        <VenuePicker value={venue} onChange={setVenue} />
      </div>
      <AudioToggle audio={audio} setAudio={setAudio} mode={venue} />
      <CheckinHint state={state} venue={venue} />

      <div className="mt-6 flex flex-col gap-6 border-t border-line pt-6">
        <RulesStrip />
        <Button size="lg" disabled={busy} onClick={() => onPutDown(venue)} className="self-start">
          {venue === "driving" ? "Start Driving Mode" : "Start Match Mode"}
        </Button>
      </div>
    </Card>
  );
}

function MyStats({ me, score }: { me: Me; score: Score | null }) {
  const s = score ?? me.score;
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <Stat label="Points" value={<AnimatedNumber value={s.points} duration={400} />} />
      <Stat label="Focus" value={`${s.focusPct}%`} />
      <Stat label="Pauses" value={s.pickups} />
      <Stat label="Rank" value={`#${me.rank}`} />
    </dl>
  );
}

/** Match Mode is paused. Points never go down: the clock just stops, and the streak starts again from zero. */
function PausedPanel({ clock, me, score, notice, busy, onPutDown }: StageProps & { me: Me }) {
  const inPlay = !!notice?.paused;
  const phone = me.venue === "phone";
  return (
    <Card key={notice?.at ?? "paused"} className="rise">
      <Eyebrow>Match Mode paused</Eyebrow>
      <h2 className="display mt-2 text-4xl sm:text-5xl">{phone ? "Welcome back" : inPlay ? "Your streak starts again" : "Your phone is not down"}</h2>
      <p className="mt-3 max-w-lg text-mute">
        {inPlay
          ? `Nothing is lost: your points are all still there. The clock is paused, and your streak starts again from zero when you ${phone ? "come back to the match" : "put your phone down"}.`
          : `You are not earning points right now. ${clock.phase === "play" ? "Every minute you watch counts." : ""}`}
      </p>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-6 border-t border-line pt-6">
        <div className="min-w-0 flex-1">
          <MyStats me={me} score={score} />
        </div>
        <Button size="lg" disabled={busy} onClick={() => onPutDown()}>
          {phone ? "Back to the match" : me.venue === "driving" ? "Resume Driving Mode" : "Put it down again"}
        </Button>
      </div>
    </Card>
  );
}

function BreakPanel({ state, clock, me, score, busy, youtubeId, onPutDown, onPoll }: StageProps & { me: Me }) {
  const seg = buildTimeline(state.match.extraTime).find((s) => clock.abs >= s.from && clock.abs < s.to);
  // While the clock waits at half-time for the host, there is no countdown to show.
  const held = state.run?.holdAt != null && seg?.kind === "break" && seg.to - 1 === state.run.holdAt;
  const restartIn = !held && seg && state.run ? Math.max(0, Math.ceil((seg.to - clock.abs) / state.run.speed)) : null;
  return (
    <>
      <Card className="rise">
        <div className="flex flex-wrap items-end justify-between gap-6 lg:flex-nowrap">
          <div className="min-w-0 max-w-lg flex-1">
            <Eyebrow>{clock.label}</Eyebrow>
            <h2 className="display mt-2 text-4xl sm:text-5xl">Your phone is free</h2>
            <p className="mt-3 text-mute">
              Take a breather.{" "}
              {held ? (
                <>The second half starts when {state.host?.isMe ? "you click Start second half" : `${state.host?.name ?? "the host"} is ready`}, and Match Mode counts you back in.</>
              ) : restartIn !== null ? (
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
      {state.halfTime ? <HalfTimePoll state={state} me={me} busy={busy} onPoll={onPoll} /> : null}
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

function FullTime({ state, me, pick, setPick, busy, youtubeId, onLock, onQuiz }: StageProps) {
  const asking = !!me && !me.favouriteEventId && state.events.length > 0;
  const quizOpen = !!me?.quiz && !me.quiz.mine && me.score.version === 2;
  // Everything asked at full time is answered: tell the fan they are done, and how to leave.
  const done = !!me && !asking && !quizOpen;
  return (
    <>
      {done ? <DoneCard /> : null}
      {asking ? (
        <Card className="rise">
          {/* A match played under the earlier rules keeps their favourite-moment bonus (50). */}
          <Eyebrow>Favourite moment · +{me?.score.version === 1 ? 50 : POINTS.favourite} points</Eyebrow>
          <h2 className="display mt-2 text-4xl sm:text-5xl">What was your favourite moment?</h2>
          <p className="mt-3 text-mute">Your answer goes into your Wrapped. Watch a clip if you need a reminder.</p>
          <div className="mt-6">
            <MomentGrid events={state.events} youtubeId={youtubeId} selected={pick} onSelect={setPick} label="Your favourite moment" namesOnly />
          </div>
          <div className="mt-6 flex items-center justify-between gap-4 border-t border-line pt-6">
            <p className="text-sm text-mute">{pick ? "Locked in once you confirm." : "Pick one moment to continue."}</p>
            <Button size="lg" disabled={!pick || busy} onClick={onLock}>
              That&apos;s my moment
            </Button>
          </div>
        </Card>
      ) : null}

      {me?.quiz && me.score.version === 2 ? <QuizCard quiz={me.quiz} busy={busy} onQuiz={onQuiz} /> : null}

      {me ? (
        <Summary state={state} me={me} muted={asking || quizOpen} />
      ) : (
        <Card className="rise">
          <Eyebrow>Full time</Eyebrow>
          <p className="mt-2 text-mute">You did not play this one. Reset the match to open a new lobby and play the next replay.</p>
        </Card>
      )}

      {state.halfTime && state.halfTime.total > 0 ? <HalfTimePoll state={state} me={me} busy={busy} onPoll={() => undefined} /> : null}
      {!asking && state.result ? <PollCard state={state} me={me} /> : null}
    </>
  );
}

/** The full-time points breakdown. Every line only ever adds. */
function Summary({ state, me, muted }: { state: MatchState; me: Me; muted: boolean }) {
  const s = me.score;
  const add = (n: number) => (n ? `+${fmt(n)}` : "–");
  const rows: [string, string][] =
    s.version === 1
      ? [["Scored under the earlier rules", fmt(s.points)]]
      : [
          [`${fmt(Math.round(s.focusedSec / 60))} focused minutes`, add(s.base)],
          ["Streak bonus", add(s.streakBonus)],
          [`${s.cleanPeriods} clean ${s.cleanPeriods === 1 ? "half" : "halves"}`, add(s.cleanBonus)],
          ["Favourite moment", add(s.favouriteBonus)],
          ["Match quiz", me.quiz?.mine ? (s.quizBonus ? add(s.quizBonus) : "Not this time") : add(0)],
          ["Half-time poll", add(s.pollBonus)],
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
            {WATCHED[me.venue]} · {s.focusPct}% focus
          </p>
          {state.checkedIn || me.quiz?.right ? (
            <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-gold/15 px-3 py-1 text-xs font-extrabold uppercase tracking-[0.12em] text-gold">
              <CheckIcon /> Verified match{state.checkedIn ? " · stadium check-in" : " · quiz"}
            </p>
          ) : null}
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

/** Demo: the clock is waiting at half-time. The host starts the second half; everyone else sees who they are waiting for. */
function HalfTimeHold({ state, busy, error, onStart }: { state: MatchState; busy: boolean; error: string | null; onStart: () => void }) {
  return (
    <Card className="rise border-gold/50!">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <Eyebrow className="text-gold">Half-time</Eyebrow>
          <p className="display mt-1 text-3xl">
            {state.canControl ? "Start the second half when everyone is ready" : `Waiting for ${state.host?.name ?? "the host"} to start the second half`}
          </p>
        </div>
        {state.canControl ? (
          <Button size="lg" disabled={busy} onClick={onStart}>
            Start second half
          </Button>
        ) : null}
      </div>
      {error ? (
        <div className="mt-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}
    </Card>
  );
}

/** In the stadium: how to check in. It earns no points; it makes the match count as verified. */
function CheckinHint({ state, venue }: { state: MatchState; venue: Venue }) {
  if (state.checkedIn) {
    return (
      <p className="mt-3 flex items-center gap-3 rounded-inset border border-gold/50 bg-turf px-5 py-3 text-sm font-semibold">
        <CheckIcon className="shrink-0 text-gold" /> Checked in at the stadium. This match counts as verified.
      </p>
    );
  }
  if (venue !== "stadium") return null;
  return (
    <p className="mt-3 rounded-inset border border-dashed border-white/25 px-5 py-3 text-sm text-mute">
      At the ground? Scan the check-in code on the big screen. It earns no extra points, but it verifies the match, which Gold and
      Platinum rewards need.
    </p>
  );
}

/** The half-time poll: one prediction, presented by the partner. +10 for answering; the results are everyone's together. */
function HalfTimePoll({ state, me, busy, onPoll }: { state: MatchState; me: Me | null; busy: boolean; onPoll: (choice: string) => void }) {
  const ht = state.halfTime!;
  const mine = me?.poll ?? null;
  const canVote = !!me && !mine && ht.open && me.score.version === 2;
  return (
    <Card className="rise">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <Eyebrow className="text-gold">Half-time poll · presented by {ht.partner}</Eyebrow>
          <h3 className="display mt-2 text-3xl">{ht.question}</h3>
        </div>
        <p className="text-sm text-mute">
          {canVote ? (
            <>+{POINTS.poll} points for answering</>
          ) : (
            <>
              <span className="num text-chalk">{ht.total}</span> {ht.total === 1 ? "answer" : "answers"} · stands and sofas together
            </>
          )}
        </p>
      </div>
      {canVote ? (
        <div className="mt-5 grid gap-2 sm:grid-cols-3" role="group" aria-label={ht.question}>
          {ht.options.map((o) => (
            <Button key={o.id} kind="ghost" size="lg" disabled={busy} onClick={() => onPoll(o.id)} className="w-full normal-case tracking-normal">
              {o.label}
            </Button>
          ))}
        </div>
      ) : (
        <ol className="mt-5 flex flex-col gap-3">
          {ht.options.map((o) => (
            <li key={o.id}>
              <div className="flex items-baseline justify-between gap-4">
                <p className="min-w-0 truncate font-medium">
                  {o.label}
                  {mine === o.id ? <span className="ml-3 text-sm text-brand-soft">Your pick</span> : null}
                </p>
                <p className="num shrink-0 text-xl font-semibold">{o.pct}%</p>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-turf" aria-hidden>
                <div
                  className={`h-full origin-left rounded-full transition-transform duration-400 ease-snap ${mine === o.id ? "bg-gold" : "bg-white/25"}`}
                  style={{ transform: `scaleX(${o.pct / 100})` }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/** The full-time quiz: two questions from the match itself. Both right: +25, and the match counts as verified. */
function QuizCard({ quiz, busy, onQuiz }: { quiz: NonNullable<Me["quiz"]>; busy: boolean; onQuiz: (a: { first: string; ht: string }) => void }) {
  const [answers, setAnswers] = useState<{ first?: string; ht?: string }>({});
  const done = !!quiz.mine;
  return (
    <Card className="rise">
      <Eyebrow>Match quiz · +{POINTS.quiz} points if both are right</Eyebrow>
      <h2 className="display mt-2 text-4xl">
        {done ? (quiz.right ? "Both right. Verified." : "Not this time") : "Were you watching?"}
      </h2>
      <p className="mt-2 text-mute">
        {done
          ? quiz.right
            ? `+${POINTS.quiz} points, and this match now counts as verified for Gold and Platinum rewards.`
            : "No bonus this time, and nothing is taken away. The right answers are marked below."
          : "Two quick questions about the match. One try."}
      </p>
      <div className="mt-5 flex flex-col gap-6">
        {quiz.questions.map((q) => {
          const picked = done ? quiz.mine![q.id] : answers[q.id];
          const right = quiz.correct?.[q.id];
          return (
            <fieldset key={q.id}>
              <legend className="font-bold">{q.question}</legend>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {q.options.map((o) => {
                  const on = picked === o.id;
                  const isRight = done && right === o.id;
                  const isWrong = done && on && right !== o.id;
                  return (
                    <label
                      key={o.id}
                      className={`flex min-h-12 items-center gap-3 rounded-inset border px-4 text-[0.9375rem] font-semibold transition duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-chalk ${
                        isRight
                          ? "border-gold bg-gold/15"
                          : isWrong
                            ? "border-white/40 bg-turf text-mute line-through"
                            : on
                              ? "border-chalk bg-rise"
                              : "border-white/12 bg-turf hover:border-white/35"
                      } ${done ? "cursor-default" : "cursor-pointer"}`}
                    >
                      <input
                        type="radio"
                        name={`quiz-${q.id}`}
                        value={o.id}
                        checked={on}
                        disabled={done}
                        onChange={() => setAnswers((a) => ({ ...a, [q.id]: o.id }))}
                        className="sr-only"
                      />
                      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on || isRight ? "border-chalk" : "border-white/40"}`} aria-hidden>
                        {on || isRight ? <span className="h-2 w-2 rounded-full bg-chalk" /> : null}
                      </span>
                      <span className="min-w-0">{o.label}</span>
                      {isRight ? <span className="ml-auto text-xs font-extrabold uppercase tracking-[0.12em] text-gold">Right answer</span> : null}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
      </div>
      {!done ? (
        <div className="mt-6 flex items-center justify-between gap-4 border-t border-line pt-6">
          <p className="text-sm text-mute">{answers.first && answers.ht ? "Locked in once you send." : "Answer both to send."}</p>
          <Button size="lg" disabled={busy || !answers.first || !answers.ht} onClick={() => onQuiz({ first: answers.first!, ht: answers.ht! })}>
            Send answers
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

/** The end of a fan's match: everything is answered, here is the way out. */
function DoneCard() {
  return (
    <Card className="rise border-gold/50!">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <Eyebrow className="text-gold">Full time</Eyebrow>
          <p className="display mt-1 text-3xl">That&apos;s your match done</p>
          <p className="mt-1 text-sm text-mute">Your points are in. Thanks for watching with your phone down.</p>
        </div>
        <LinkButton href="/" size="lg">
          Done
        </LinkButton>
      </div>
    </Card>
  );
}

function PollCard({ state, me }: { state: MatchState; me: Me | null }) {
  const r = state.result!;
  const byId = new Map(state.events.map((e) => [e.id, e]));
  const names = momentNames(state.events);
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
          const mine = me?.favouriteEventId === f.eventId;
          return (
            <li key={f.eventId} className="rise" style={{ animationDelay: `${i * 40}ms` }}>
              <div className="flex items-baseline justify-between gap-4">
                <p className="min-w-0 truncate">
                  <span className="font-medium">{names.get(f.eventId)}</span>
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
            className="inline-flex h-11 shrink-0 items-center rounded-md text-sm font-medium text-chalk underline-offset-4 transition duration-150 ease-snap hover:underline active:scale-[0.98]"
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
  presenter,
  onResetAll,
}: {
  state: MatchState;
  phase: Phase;
  busy: boolean;
  id: string;
  error: string | null;
  onReset: () => void;
  onRestart: (speed: number) => void;
  presenter: boolean;
  onResetAll: () => void;
}) {
  const [confirmAll, setConfirmAll] = useState(false);
  const [confirmOne, setConfirmOne] = useState(false);
  const running = !!state.run;
  const speed = state.run?.speed ?? null;
  const current = DEMO_SPEEDS.find((s) => s.speed === speed);
  const locked = running && !state.canControl;
  const host = state.host;
  const who =
    phase === "full_time"
      ? "The match is over: anyone can restart it or reset it to a new lobby."
      : locked
        ? `Only ${host?.name ?? "the host"}, who kicked off, can restart at a new speed until full time. Anyone can reset.`
        : host?.isMe
          ? "You kicked off, so only you can restart at a new speed until full time. Anyone can reset."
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
        {running && !confirmOne ? (
          <button type="button" disabled={busy} onClick={() => setConfirmOne(true)} className={`${QUIET_BTN} hover:border-flare/50`}>
            Reset match
          </button>
        ) : null}
        <Link href={`/tv/${id}`} className={QUIET_BTN}>
          Big-screen view
        </Link>
      </div>
      {confirmOne ? (
        <div role="alertdialog" aria-label="Reset? This clears points for this match." className="mt-3 rounded-md border border-flare/50 p-3">
          <p className="text-sm font-bold">Reset? This clears points for this match.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              autoFocus
              onClick={() => {
                setConfirmOne(false);
                onReset();
              }}
              className={`${QUIET_BTN} border-flare/60 text-chalk`}
            >
              Yes, reset
            </button>
            <button type="button" onClick={() => setConfirmOne(false)} className={QUIET_BTN}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {who ? <p className="mt-3 text-xs text-mute">{who}</p> : null}
      {error ? (
        <div className="mt-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}
      {running ? <p className="mt-3 text-xs text-dim">Restarting or resetting clears everyone&apos;s points for this match.</p> : null}
      {presenter ? (
        <div className="mt-4 border-t border-line pt-4">
          <p className="eyebrow text-gold">Presenter</p>
          {confirmAll ? (
            <div className="mt-2 flex flex-col gap-2">
              <p className="text-sm">Reset every replay to &ldquo;Ready to kick off&rdquo;? Everyone&apos;s points from these matches are cleared.</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setConfirmAll(false);
                    onResetAll();
                  }}
                  className={`${QUIET_BTN} border-flare/60 text-chalk`}
                >
                  Yes, reset all
                </button>
                <button type="button" onClick={() => setConfirmAll(false)} className={QUIET_BTN}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button type="button" disabled={busy} onClick={() => setConfirmAll(true)} className={`${QUIET_BTN} mt-2`}>
              Reset all matches
            </button>
          )}
        </div>
      ) : null}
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
