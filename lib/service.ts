import { randomUUID } from "node:crypto";
import { checkinToken, pollFor, quizFor, type Choice, type QuizAnswers, type QuizQuestion } from "./activities";
import { db } from "./db";
import { LEAD_MS } from "./demo";
import {
  absAt,
  clockAt,
  hashSeed,
  rng,
  scoreSession,
  playSegments,
  secondHalfAbs,
  timelineEnd,
  type Clock,
  type Interval,
  type Run,
  type Score,
  type ViewMode,
} from "./engine";
import { MATCHES, getMatch, type Match, type MatchEvent } from "./matches";
import { cleanNickname, nicknameHandle } from "./nickname";

/** Where a fan watches: in the stadium, at home, on this phone, or (audio only) while driving. */
export type Venue = ViewMode;
const VENUES: Venue[] = ["stadium", "home", "phone", "driving"];
/** `name` is the fan's nickname: unique (ignoring capitals) and how they log in. Email is only asked for to claim a reward. */
export type Fan = { id: string; email: string | null; name: string; teamId: string; createdAt: number };

// --- Fans -------------------------------------------------------------------
// A fan is identified by nickname alone. There is no password: this is a hackathon demo.

type FanRow = { id: string; email: string | null; name: string; team_id: string; created_at: number };

function toFan(r: FanRow | undefined): Fan | null {
  return r ? { id: r.id, email: r.email, name: r.name, teamId: r.team_id, createdAt: r.created_at } : null;
}

export function getFan(id: string | null): Fan | null {
  if (!id) return null;
  return toFan(db().prepare("SELECT * FROM fans WHERE id = ?").get(id) as FanRow | undefined);
}

export function normaliseEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 120 ? email : null;
}

export function getFanByNickname(nickname: string): Fan | null {
  return toFan(db().prepare("SELECT * FROM fans WHERE handle = ?").get(nicknameHandle(nickname)) as FanRow | undefined);
}

/** Null when another fan already has this nickname (the unique handle refuses it, also under a race). */
export function createFan(nickname: string, teamId: string): Fan | null {
  const name = cleanNickname(nickname);
  const fan: Fan = { id: randomUUID(), email: null, name, teamId, createdAt: Date.now() };
  try {
    db()
      .prepare("INSERT INTO fans (id, handle, name, email, team_id, created_at) VALUES (?, ?, ?, NULL, ?, ?)")
      .run(fan.id, nicknameHandle(name), name, teamId, fan.createdAt);
  } catch {
    return null;
  }
  return fan;
}

/** Null when the new nickname belongs to another fan. */
export function updateFan(fan: Fan, nickname: string, teamId: string): Fan | null {
  const name = cleanNickname(nickname);
  const other = getFanByNickname(name);
  if (other && other.id !== fan.id) return null;
  db().prepare("UPDATE fans SET name = ?, handle = ?, team_id = ? WHERE id = ?").run(name, nicknameHandle(name), teamId, fan.id);
  return { ...fan, name, teamId };
}

/** The address a reward is sent to. Asked for the first time a fan claims one. */
export function setFanEmail(fan: Fan, email: string): Fan {
  db().prepare("UPDATE fans SET email = ? WHERE id = ?").run(email, fan.id);
  return { ...fan, email };
}

// --- Runs (a match being played on the demo clock) --------------------------

type RunRow = { started_at: number; speed: number; host_fan_id: string | null; hold_at: number | null };

function getRunRow(matchId: string): RunRow | null {
  return (db().prepare("SELECT started_at, speed, host_fan_id, hold_at FROM runs WHERE match_id = ?").get(matchId) as RunRow | undefined) ?? null;
}

const toRun = (r: RunRow): Run => ({ startedAt: r.started_at, speed: r.speed, holdAt: r.hold_at });

export function getRun(matchId: string): Run | null {
  const r = getRunRow(matchId);
  return r ? toRun(r) : null;
}

/** `keepCheckins`: a first kick-off keeps the stadium check-ins fans made while waiting in the lobby. */
function clearMatch(matchId: string, keepCheckins = false) {
  db().prepare("DELETE FROM runs WHERE match_id = ?").run(matchId);
  db().prepare("DELETE FROM sessions WHERE match_id = ?").run(matchId);
  if (!keepCheckins) db().prepare("DELETE FROM checkins WHERE match_id = ?").run(matchId);
  db().prepare("DELETE FROM claims WHERE reward_id LIKE ?").run(`%:${matchId}`);
}

/**
 * Who may kick off, restart or reset a match. Anyone can start a match that is idle or finished.
 * While it is being played, only the fan who kicked it off can interrupt it, so one person
 * cannot wipe everybody's points by accident.
 */
function controlError(match: Match, fan: Fan): string | null {
  const row = getRunRow(match.id);
  if (!row) return null;
  const over = absAt(toRun(row), Date.now()) >= timelineEnd(match.timeline);
  if (over || !row.host_fan_id || row.host_fan_id === fan.id) return null;
  const host = getFan(row.host_fan_id);
  return `${host?.name ?? "Another fan"} kicked this match off. Only they can restart it while it is being played.`;
}

export type ControlResult = { ok: true } | { ok: false; error: string };

/** `holdAtHalfTime`: the clock waits at the end of the half-time break until the host starts the second half. */
export function kickoff(matchId: string, speed: number, fan: Fan, holdAtHalfTime = false): ControlResult {
  const match = getMatch(matchId);
  if (!match) return { ok: false, error: "Match not found." };
  const denied = controlError(match, fan);
  if (denied) return { ok: false, error: denied };

  // A restart wipes the last run's check-ins too; a first kick-off keeps the ones made in the lobby.
  clearMatch(matchId, !getRunRow(matchId));
  // Hold a moment before the restart, so the clock rests on "HT" rather than the second half's first second.
  const holdAt = holdAtHalfTime ? secondHalfAbs(match.timeline) - 1 : null;
  const run: Run = { startedAt: Date.now() + LEAD_MS, speed, holdAt };
  db()
    .prepare("INSERT INTO runs (match_id, started_at, speed, host_fan_id, hold_at) VALUES (?, ?, ?, ?, ?)")
    .run(matchId, run.startedAt, speed, fan.id, holdAt);

  // Everyone waiting in the lobby starts in Match Mode: their focus counts from the first whistle.
  const waiting = db().prepare("SELECT fan_id, venue FROM lobby WHERE match_id = ?").all(matchId) as { fan_id: string; venue: Venue }[];
  const abs = absAt(run, Date.now());
  for (const w of waiting) {
    saveSession({ ...newSession(w.fan_id, matchId, w.venue), intervals: [[abs, null]] });
  }
  db().prepare("DELETE FROM lobby WHERE match_id = ?").run(matchId);
  return { ok: true };
}

/**
 * The host starts the second half: the clock jumps to the restart and runs on from now. Allowed any time
 * in the half-time break (fans still earn nothing in a break, so nothing is skipped).
 */
export function startSecondHalf(matchId: string, fan: Fan): ControlResult {
  const match = getMatch(matchId);
  const row = getRunRow(matchId);
  if (!match || !row) return { ok: false, error: "This match has not kicked off." };
  const denied = controlError(match, fan);
  if (denied) return { ok: false, error: denied.replace("restart it", "start the second half") };
  const restart = secondHalfAbs(match.timeline);
  const abs = absAt(toRun(row), Date.now());
  const firstBreak = match.timeline.find((s) => s.kind === "break")!;
  if (abs < firstBreak.from || abs >= restart) return { ok: false, error: "The second half can only be started at half-time." };
  db()
    .prepare("UPDATE runs SET started_at = ?, hold_at = NULL WHERE match_id = ?")
    .run(Date.now() - (restart / row.speed) * 1000, matchId);
  return { ok: true };
}

/** Demo: delete every fan and everything they did, and put every match back to "Ready to kick off". */
export function wipeDemo(): { fans: number } {
  const fans = (db().prepare("SELECT COUNT(*) AS n FROM fans").get() as { n: number }).n;
  db().exec("BEGIN");
  try {
    for (const t of ["lobby", "sessions", "claims", "wrapped", "checkins", "demo_boost", "runs", "fans"]) db().exec(`DELETE FROM ${t}`);
    db().exec("COMMIT");
  } catch (e) {
    db().exec("ROLLBACK");
    throw e;
  }
  return { fans };
}

/** Presenter mode: every replay back to "Ready to kick off", whoever is playing it. Returns how many were reset. */
export function resetAllMatches(): number {
  let n = 0;
  for (const m of MATCHES) {
    if (getRunRow(m.id) || db().prepare("SELECT 1 FROM lobby WHERE match_id = ?").get(m.id)) n += 1;
    clearMatch(m.id);
    db().prepare("DELETE FROM lobby WHERE match_id = ?").run(m.id);
  }
  return n;
}

// --- Demo shortcut (presenter mode) --------------------------------------------

type BoostRow = { points: number; verified: number; checkin_match: string | null };

function boostOf(fanId: string): BoostRow | null {
  return (db().prepare("SELECT points, verified, checkin_match FROM demo_boost WHERE fan_id = ?").get(fanId) as BoostRow | undefined) ?? null;
}

/**
 * Demo: lift this fan's season points to `target` (16,000 for Gold, 28,000 for Platinum) and mark one
 * match as verified, so the reward choice and the claimed state can be shown live.
 */
export function demoJump(fan: Fan, target: number): { boost: number } {
  const real = fanSummary(fan, () => "").seasonPoints - (boostOf(fan.id)?.points ?? 0);
  const boost = Math.max(0, target - real);
  // Verify one finished match with a check-in if the fan has one; otherwise the shortcut itself counts as verified.
  const prev = boostOf(fan.id);
  let checkinMatch = prev?.checkin_match ?? null;
  if (!checkinMatch) {
    for (const m of MATCHES) {
      const run = getRun(m.id);
      if (!run || absAt(run, Date.now()) < timelineEnd(m.timeline) || !getSession(fan.id, m.id) || isCheckedIn(fan.id, m.id)) continue;
      db().prepare("INSERT INTO checkins (fan_id, match_id, at) VALUES (?, ?, ?)").run(fan.id, m.id, Date.now());
      checkinMatch = m.id;
      break;
    }
  }
  db()
    .prepare(
      `INSERT INTO demo_boost (fan_id, points, verified, checkin_match) VALUES (?, ?, 1, ?)
       ON CONFLICT (fan_id) DO UPDATE SET points = excluded.points, verified = 1, checkin_match = excluded.checkin_match`,
    )
    .run(fan.id, boost, checkinMatch);
  return { boost };
}

/** Demo: back to the fan's real points, undoing the check-in the shortcut added. */
export function demoClear(fan: Fan) {
  const b = boostOf(fan.id);
  if (b?.checkin_match) db().prepare("DELETE FROM checkins WHERE fan_id = ? AND match_id = ?").run(fan.id, b.checkin_match);
  db().prepare("DELETE FROM demo_boost WHERE fan_id = ?").run(fan.id);
  // So the demo can run again: the season-ladder claims made with demo points go too.
  db().prepare("DELETE FROM claims WHERE fan_id = ? AND reward_id LIKE 'ladder-%'").run(fan.id);
}

/** Anyone can reset a match, at any time: it goes back to "Ready to kick off" and its points are cleared. */
export function resetMatch(matchId: string): ControlResult {
  const match = getMatch(matchId);
  if (!match) return { ok: false, error: "Match not found." };
  clearMatch(matchId);
  db().prepare("DELETE FROM lobby WHERE match_id = ?").run(matchId);
  return { ok: true };
}

// --- Sessions ---------------------------------------------------------------

type SessionRow = {
  fan_id: string;
  match_id: string;
  venue: Venue;
  intervals: string;
  pickups: string;
  favourite_event_id: string | null;
  joined_at: number;
  scoring: number;
  quiz: string | null;
  poll: string | null;
  last_seen: number | null;
};

type Session = {
  fanId: string;
  matchId: string;
  venue: Venue;
  intervals: Interval[];
  /** When Match Mode was paused during play. Kept for the timeline; never costs points. */
  pickups: number[];
  favouriteEventId: string | null;
  /** The rules this session is scored under: 2 now; 1 for matches played before the current rules. */
  scoring: 1 | 2;
  quiz: { answers: QuizAnswers; right: boolean } | null;
  poll: string | null;
  /** Anti-cheat: when the fan's match page last checked in (ms). Null only on sessions from before the heartbeat. */
  lastSeen: number | null;
};

function newSession(fanId: string, matchId: string, venue: Venue): Session {
  return { fanId, matchId, venue, intervals: [], pickups: [], favouriteEventId: null, scoring: 2, quiz: null, poll: null, lastSeen: Date.now() };
}

/** The fan's page sends a heartbeat every 10 s (and every state poll counts too). Silence this long pauses Match Mode. */
export const HEARTBEAT_MS = 10_000;
export const HEARTBEAT_TIMEOUT_MS = 20_000;

/**
 * Anti-cheat: a focus interval whose page has gone quiet for 20 s is closed at the last heartbeat, as a
 * pause (the streak starts again). Closing the page, losing the connection or the phone sleeping never
 * earns points: nothing after the last sign of life counts. Mutates and saves `s`.
 */
function expireStale(match: Match, run: Run, s: Session, now: number): Session {
  if (!isFocusing(s) || s.lastSeen === null || now - s.lastSeen <= HEARTBEAT_TIMEOUT_MS) return s;
  const open = s.intervals[s.intervals.length - 1];
  const endAbs = Math.max(open[0], Math.min(absAt(run, s.lastSeen), timelineEnd(match.timeline)));
  open[1] = endAbs;
  if (playSegments(match.timeline).some((seg) => endAbs >= seg.from && endAbs < seg.to)) s.pickups.push(endAbs);
  saveSession(s);
  return s;
}

/** A heartbeat from the fan's match page. A page that went quiet first counts as paused; the heartbeat does not undo that. */
export function heartbeat(fanId: string, matchId: string) {
  const match = getMatch(matchId);
  const run = getRun(matchId);
  const s = getSession(fanId, matchId);
  if (!match || !run || !s) return;
  expireStale(match, run, s, Date.now());
  s.lastSeen = Date.now();
  saveSession(s);
}

function parseSession(r: SessionRow): Session {
  return {
    fanId: r.fan_id,
    matchId: r.match_id,
    venue: VENUES.includes(r.venue) ? r.venue : "home",
    intervals: JSON.parse(r.intervals),
    pickups: JSON.parse(r.pickups),
    favouriteEventId: r.favourite_event_id,
    scoring: r.scoring === 1 ? 1 : 2,
    quiz: r.quiz ? JSON.parse(r.quiz) : null,
    poll: r.poll,
    lastSeen: r.last_seen,
  };
}

function getSession(fanId: string, matchId: string): Session | null {
  const r = db().prepare("SELECT * FROM sessions WHERE fan_id = ? AND match_id = ?").get(fanId, matchId) as SessionRow | undefined;
  return r ? parseSession(r) : null;
}

function saveSession(s: Session) {
  db()
    .prepare(
      `INSERT INTO sessions (fan_id, match_id, venue, intervals, pickups, favourite_event_id, joined_at, scoring, quiz, poll, last_seen)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (fan_id, match_id) DO UPDATE SET
         venue = excluded.venue, intervals = excluded.intervals,
         pickups = excluded.pickups, favourite_event_id = excluded.favourite_event_id,
         quiz = excluded.quiz, poll = excluded.poll, last_seen = excluded.last_seen`,
    )
    .run(
      s.fanId,
      s.matchId,
      s.venue,
      JSON.stringify(s.intervals),
      JSON.stringify(s.pickups),
      s.favouriteEventId,
      Date.now(),
      s.scoring,
      s.quiz ? JSON.stringify(s.quiz) : null,
      s.poll,
      s.lastSeen,
    );
}

function isCheckedIn(fanId: string, matchId: string): boolean {
  return !!db().prepare("SELECT 1 FROM checkins WHERE fan_id = ? AND match_id = ?").get(fanId, matchId);
}

function scoreOf(match: Match, run: Run, s: Session, abs: number): Score {
  // An open interval never runs past the page's last heartbeat.
  let intervals = s.intervals;
  const open = intervals[intervals.length - 1];
  if (open && open[1] === null && s.lastSeen !== null) {
    const cap = absAt(run, s.lastSeen);
    if (cap < abs) intervals = [...intervals.slice(0, -1), [open[0], Math.max(open[0], cap)]];
  }
  return scoreSession(match.timeline, intervals, s.pickups, abs, run.speed, {
    favourite: !!s.favouriteEventId,
    quiz: !!s.quiz?.right,
    poll: !!s.poll,
    mode: s.venue,
    version: s.scoring,
  });
}

function isFocusing(s: Session): boolean {
  const last = s.intervals[s.intervals.length - 1];
  return !!last && last[1] === null;
}

export type SessionActionName = "ready" | "leave" | "focus" | "pickup" | "favourite" | "quiz" | "poll" | "checkin" | "beat";
/** `paused`: the clock stopped during play, so the streak starts again. Nothing is ever taken away. */
export type ActionResult = { ok: true; paused?: boolean } | { ok: false; error: string };

export function sessionAction(
  matchId: string,
  fan: Fan,
  action: SessionActionName,
  body: { venue?: string; eventId?: string; answers?: Partial<QuizAnswers>; choice?: string; token?: string },
): ActionResult {
  const match = getMatch(matchId);
  if (!match) return { ok: false, error: "Match not found." };
  const run = getRun(matchId);
  const venue: Venue = VENUES.find((v) => v === body.venue) ?? "home";

  if (action === "beat") {
    heartbeat(fan.id, matchId);
    return { ok: true };
  }

  // Stadium check-in: no points, but the match counts as verified (needed for Gold and Platinum rewards).
  if (action === "checkin") {
    if (body.token !== checkinToken(matchId)) return { ok: false, error: "That check-in code is not for this match." };
    db().prepare("INSERT INTO checkins (fan_id, match_id, at) VALUES (?, ?, ?) ON CONFLICT (fan_id, match_id) DO NOTHING").run(fan.id, matchId, Date.now());
    db().prepare("UPDATE lobby SET venue = 'stadium' WHERE fan_id = ? AND match_id = ?").run(fan.id, matchId);
    const s0 = getSession(fan.id, matchId);
    if (s0 && s0.venue !== "stadium") saveSession({ ...s0, venue: "stadium" });
    return { ok: true };
  }

  // Before kick-off: wait in the lobby. Kick-off turns every waiting fan into a player.
  if (action === "ready" || action === "leave") {
    if (run) return { ok: false, error: "This match has already kicked off." };
    if (action === "ready") {
      db()
        .prepare("INSERT INTO lobby (fan_id, match_id, venue, joined_at) VALUES (?, ?, ?, ?) ON CONFLICT (fan_id, match_id) DO UPDATE SET venue = excluded.venue")
        .run(fan.id, matchId, venue, Date.now());
    } else {
      db().prepare("DELETE FROM lobby WHERE fan_id = ? AND match_id = ?").run(fan.id, matchId);
    }
    return { ok: true };
  }

  if (!run) return { ok: false, error: "This match has not kicked off." };
  const clock = clockAt(match.timeline, run, Date.now());
  const abs = clock.abs;
  let s = getSession(fan.id, matchId);
  if (s) s = expireStale(match, run, s, Date.now());

  if (action === "focus") {
    if (clock.phase === "full_time") return { ok: false, error: "The match is over." };
    if (!s) s = newSession(fan.id, matchId, isCheckedIn(fan.id, matchId) ? "stadium" : venue);
    if (!isFocusing(s)) s.intervals.push([abs, null]);
    s.lastSeen = Date.now();
    saveSession(s);
    return { ok: true };
  }

  if (!s) return { ok: false, error: "You have not joined this match." };

  if (action === "pickup") {
    if (!isFocusing(s)) return { ok: true, paused: false };
    s.intervals[s.intervals.length - 1][1] = abs;
    // A pause in play is marked on the timeline (and ends the streak); in a break it is not even that.
    const paused = clock.phase === "play";
    if (paused) s.pickups.push(abs);
    saveSession(s);
    return { ok: true, paused };
  }

  if (action === "poll") {
    const firstBreak = match.timeline.find((x) => x.kind === "break")!;
    if (clock.abs < firstBreak.from) return { ok: false, error: "The half-time poll opens at half-time." };
    if (clock.phase === "full_time") return { ok: false, error: "The half-time poll has closed." };
    if (s.poll) return { ok: true };
    if (!pollFor(match).options.some((o) => o.id === body.choice)) return { ok: false, error: "Pick one of the answers." };
    s.poll = body.choice!;
    saveSession(s);
    return { ok: true };
  }

  if (clock.phase !== "full_time") return { ok: false, error: "This opens after the final whistle." };

  if (action === "quiz") {
    if (s.quiz) return { ok: true };
    const { correct } = quizFor(match);
    const a = body.answers;
    if (!a?.first || !a?.ht) return { ok: false, error: "Answer both questions." };
    s.quiz = { answers: { first: a.first, ht: a.ht }, right: a.first === correct.first && a.ht === correct.ht };
    saveSession(s);
    return { ok: true };
  }

  if (!match.events.some((e) => e.id === body.eventId)) return { ok: false, error: "Unknown moment." };
  s.favouriteEventId = body.eventId!;
  saveSession(s);
  return { ok: true };
}

// --- Leaderboards -----------------------------------------------------------
// Every row is a real fan who logged in and played.

export type BoardRow = {
  id: string;
  name: string;
  teamId: string;
  venue: Venue;
  points: number;
  focusPct: number;
  pickups: number;
  completed: boolean;
  favouriteEventId: string | null;
  isMe: boolean;
  rank: number;
};

type Scored = { row: BoardRow; score: Score; session: Session };

function scoredRows(match: Match, run: Run, now: number, meId: string | null): Scored[] {
  const abs = absAt(run, now);
  const rows = db()
    .prepare("SELECT s.*, f.name AS fan_name, f.team_id AS fan_team FROM sessions s JOIN fans f ON f.id = s.fan_id WHERE s.match_id = ?")
    .all(match.id) as unknown as (SessionRow & { fan_name: string; fan_team: string })[];

  const out: Scored[] = rows.map((r) => {
    const session = expireStale(match, run, parseSession(r), now);
    const score = scoreOf(match, run, session, abs);
    return {
      session,
      score,
      row: {
        id: session.fanId,
        name: r.fan_name,
        teamId: r.fan_team,
        venue: session.venue,
        points: score.points,
        focusPct: score.focusPct,
        pickups: score.pickups,
        completed: score.completed,
        favouriteEventId: session.favouriteEventId,
        isMe: session.fanId === meId,
        rank: 0,
      },
    };
  });

  out.sort((a, b) => b.row.points - a.row.points || a.row.name.localeCompare(b.row.name));
  out.forEach((x, i) => (x.row.rank = i + 1));
  return out;
}

/** Stands v Sofas: the stadium against everyone watching elsewhere (home, on the phone, or listening in the car). */
export type VenueAverages = { stadium: { fans: number; average: number }; home: { fans: number; average: number } };

function venueAverages(rows: BoardRow[]): VenueAverages {
  const avg = (xs: BoardRow[]) => ({ fans: xs.length, average: xs.length ? Math.round(xs.reduce((a, r) => a + r.points, 0) / xs.length) : 0 });
  return { stadium: avg(rows.filter((r) => r.venue === "stadium")), home: avg(rows.filter((r) => r.venue !== "stadium")) };
}

/** Null only for an unknown match; a match that has not kicked off (or was reset) has an empty ranking. */
export function matchBoard(matchId: string, meId: string | null): { rows: BoardRow[]; venues: VenueAverages } | null {
  const match = getMatch(matchId);
  if (!match) return null;
  const run = getRun(matchId);
  if (!run) return { rows: [], venues: venueAverages([]) };
  const rows = scoredRows(match, run, Date.now(), meId).map((x) => x.row);
  return { rows, venues: venueAverages(rows) };
}

export function seasonBoard(meId: string | null): { rows: BoardRow[]; venues: VenueAverages; matches: number } {
  const now = Date.now();
  const totals = new Map<string, BoardRow>();
  const focus = new Map<string, number[]>();
  let matches = 0;
  for (const match of MATCHES) {
    const run = getRun(match.id);
    if (!run) continue;
    matches += 1;
    for (const { row } of scoredRows(match, run, now, meId)) {
      focus.set(row.id, [...(focus.get(row.id) ?? []), row.focusPct]);
      const t = totals.get(row.id);
      if (t) {
        t.points += row.points;
        t.pickups += row.pickups;
        t.venue = row.venue;
      } else {
        totals.set(row.id, { ...row });
      }
    }
  }
  // A presenter's demo shortcut counts on the ranking too, so the header and the table agree.
  for (const r of totals.values()) r.points += boostOf(r.id)?.points ?? 0;
  const rows = [...totals.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  rows.forEach((r, i) => {
    r.rank = i + 1;
    const f = focus.get(r.id) ?? [];
    r.focusPct = f.length ? Math.round(f.reduce((a, b) => a + b, 0) / f.length) : 0;
  });
  return { rows, venues: venueAverages(rows), matches };
}

// --- Match state (what the match screen polls) ------------------------------

export type PublicEvent = MatchEvent;

export type DrawResult = { prizeId: string; prize: string; winner: string; venue: Venue; isMe: boolean };

export const DRAW_PRIZES = [
  { id: "ball", title: "Official match ball" },
  { id: "tickets", title: "2 tickets to the next home game" },
];

function drawFor(match: Match, run: Run, rows: BoardRow[]): DrawResult[] {
  const entrants = rows.filter((r) => r.completed).sort((a, b) => a.id.localeCompare(b.id));
  const r = rng(hashSeed(`draw:${match.id}:${run.startedAt}`));
  const pool = [...entrants];
  const out: DrawResult[] = [];
  for (const prize of DRAW_PRIZES) {
    if (pool.length === 0) break;
    const [w] = pool.splice(Math.floor(r() * pool.length), 1);
    out.push({ prizeId: prize.id, prize: prize.title, winner: w.name, venue: w.venue, isMe: w.isMe });
  }
  return out;
}

export type LobbyFan = { id: string; name: string; teamId: string; venue: Venue; isMe: boolean };

function lobbyFor(matchId: string, meId: string | null): LobbyFan[] {
  const rows = db()
    .prepare("SELECT l.fan_id, l.venue, f.name, f.team_id FROM lobby l JOIN fans f ON f.id = l.fan_id WHERE l.match_id = ? ORDER BY l.joined_at")
    .all(matchId) as { fan_id: string; venue: Venue; name: string; team_id: string }[];
  return rows.map((r) => ({ id: r.fan_id, name: r.name, teamId: r.team_id, venue: r.venue, isMe: r.fan_id === meId }));
}

export type MatchState = {
  now: number;
  match: {
    id: string;
    competition: string;
    date: string;
    venue: string;
    homeId: string;
    awayId: string;
    note: string | null;
    extraTime: boolean;
    video: Match["video"];
  };
  run: Run | null;
  clock: Pick<Clock, "phase" | "label" | "period">;
  score: [number, number];
  events: PublicEvent[];
  /** Fans waiting for kick-off. Empty once the match has started. */
  lobby: LobbyFan[];
  /** The fan who kicked the match off, once it has started. */
  host: { name: string; isMe: boolean } | null;
  /** Whether this fan may kick off, restart or reset the match right now. */
  canControl: boolean;
  /** This fan checked in at the stadium for this match (it counts as verified). */
  checkedIn: boolean;
  /** The top 10% of this match's fans for focus (at least one, ties included), for the big screen. */
  mostFocused: { name: string; teamId: string; focusPct: number }[];
  /** The half-time poll: open from half-time to full time. Results combine stadium, home and phone fans. */
  halfTime: {
    question: string;
    partner: string;
    options: (Choice & { votes: number; pct: number })[];
    total: number;
    open: boolean;
  } | null;
  me: {
    venue: Venue;
    focusing: boolean;
    favouriteEventId: string | null;
    score: Score;
    rank: number;
    /** Focus intervals and pause times in abs seconds, for drawing the fan's focus timeline. */
    intervals: Interval[];
    pickupTimes: number[];
    poll: string | null;
    /** At full time: the two questions, and once answered, what was right. */
    quiz: { questions: QuizQuestion[]; mine: QuizAnswers | null; right: boolean | null; correct: QuizAnswers | null } | null;
  } | null;
  board: {
    top: BoardRow[];
    total: number;
    venues: VenueAverages;
  } | null;
  result: {
    favourites: { eventId: string; votes: number; pct: number }[];
    draw: DrawResult[];
    entrants: number;
    /** The three most focused fans of the match, for the big screen's full-time summary. */
    topFocus: { name: string; teamId: string; focusPct: number; points: number }[];
  } | null;
};

export function matchState(matchId: string, fan: Fan | null): MatchState | null {
  const match = getMatch(matchId);
  if (!match) return null;
  const now = Date.now();
  const row = getRunRow(matchId);
  const run: Run | null = row ? toRun(row) : null;
  const clock = clockAt(match.timeline, run, now);
  const over = clock.phase === "full_time";
  const seen = run ? match.events.filter((e) => over || (clock.abs >= 0 && e.abs <= clock.abs)) : [];
  const last = seen[seen.length - 1];
  const host = row?.host_fan_id ? getFan(row.host_fan_id) : null;

  const state: MatchState = {
    now,
    match: {
      id: match.id,
      competition: match.competition,
      date: match.date,
      venue: match.venue,
      homeId: match.homeId,
      awayId: match.awayId,
      note: match.note ?? null,
      extraTime: match.extraTime,
      video: match.video,
    },
    run,
    clock: { phase: clock.phase, label: clock.label, period: clock.period },
    score: last ? last.scoreAfter : [0, 0],
    events: seen,
    lobby: run ? [] : lobbyFor(matchId, fan?.id ?? null),
    host: host ? { name: host.name, isMe: host.id === fan?.id } : null,
    canControl: !!fan && controlError(match, fan) === null,
    checkedIn: !!fan && isCheckedIn(fan.id, matchId),
    mostFocused: [],
    halfTime: null,
    me: null,
    board: null,
    result: null,
  };
  if (!run) return state;

  const scored = scoredRows(match, run, now, fan?.id ?? null);
  const rows = scored.map((x) => x.row);
  state.board = { top: rows.slice(0, 10), total: rows.length, venues: venueAverages(rows) };
  const byFocus = rows.filter((r) => r.focusPct > 0).sort((a, b) => b.focusPct - a.focusPct || a.name.localeCompare(b.name));
  const cut = byFocus[Math.max(0, Math.ceil(byFocus.length * 0.1) - 1)]?.focusPct ?? 101;
  state.mostFocused = byFocus.filter((r) => r.focusPct >= cut).slice(0, 8).map((r) => ({ name: r.name, teamId: r.teamId, focusPct: r.focusPct }));

  const firstBreak = match.timeline.find((x) => x.kind === "break")!;
  if (clock.abs >= firstBreak.from) {
    const poll = pollFor(match);
    const counts = new Map<string, number>();
    for (const x of scored) if (x.session.poll) counts.set(x.session.poll, (counts.get(x.session.poll) ?? 0) + 1);
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    state.halfTime = {
      question: poll.question,
      partner: poll.partner,
      options: poll.options.map((o) => {
        const votes = counts.get(o.id) ?? 0;
        return { ...o, votes, pct: total ? Math.round((votes / total) * 100) : 0 };
      }),
      total,
      open: !over,
    };
  }

  const mine = scored.find((x) => x.row.isMe);
  if (mine) {
    const quiz = over ? quizFor(match) : null;
    state.me = {
      venue: mine.session.venue,
      focusing: isFocusing(mine.session) && !over,
      favouriteEventId: mine.session.favouriteEventId,
      score: mine.score,
      rank: mine.row.rank,
      intervals: mine.session.intervals,
      pickupTimes: mine.session.pickups,
      poll: mine.session.poll,
      quiz: quiz
        ? {
            questions: quiz.questions,
            mine: mine.session.quiz?.answers ?? null,
            right: mine.session.quiz ? mine.session.quiz.right : null,
            correct: mine.session.quiz ? quiz.correct : null,
          }
        : null,
    };
  }

  if (over) {
    const votes = new Map<string, number>();
    for (const r of rows) if (r.favouriteEventId) votes.set(r.favouriteEventId, (votes.get(r.favouriteEventId) ?? 0) + 1);
    const totalVotes = [...votes.values()].reduce((a, b) => a + b, 0);
    state.result = {
      favourites: match.events.map((e) => {
        const v = votes.get(e.id) ?? 0;
        return { eventId: e.id, votes: v, pct: totalVotes ? Math.round((v / totalVotes) * 100) : 0 };
      }),
      draw: drawFor(match, run, rows),
      entrants: rows.filter((r) => r.completed).length,
      topFocus: rows
        .filter((r) => r.focusPct > 0)
        .sort((a, b) => b.focusPct - a.focusPct || b.points - a.points || a.name.localeCompare(b.name))
        .slice(0, 3)
        .map((r) => ({ name: r.name, teamId: r.teamId, focusPct: r.focusPct, points: r.points })),
    };
  }
  return state;
}

// --- A fan's season ---------------------------------------------------------

export type FanMatch = {
  matchId: string;
  title: string;
  competition: string;
  date: string;
  homeId: string;
  awayId: string;
  finalScore: [number, number];
  extraTime: boolean;
  youtubeId: string | null;
  finished: boolean;
  venue: Venue;
  score: Score;
  rank: number;
  fans: number;
  /** Everything needed to redraw this fan's focus timeline for the match. */
  intervals: Interval[];
  pickupTimes: number[];
  events: PublicEvent[];
  favourite: (PublicEvent & { youtubeId: string | null }) | null;
  drawWins: DrawResult[];
  /** Checked in at the stadium, or both quiz answers right: the match is verified. */
  verified: boolean;
  checkedIn: boolean;
  quizRight: boolean;
  /** Watched from the stadium while the fan's club played away. */
  awayGame: boolean;
  /** In the top 10% of this match's fans for focus. */
  topFocus: boolean;
};

export type FanSummary = {
  fan: Fan;
  /** Includes any demo shortcut points (`demoBoost`). */
  seasonPoints: number;
  /** Points added by a presenter's demo shortcut (0 normally), and whether it marked the fan as verified. */
  demoBoost: number;
  demoVerified: boolean;
  seasonRank: number | null;
  seasonFans: number;
  matches: FanMatch[];
  completed: number;
  streak: number;
  bestStreak: number;
  bestRank: number | null;
};

export function fanSummary(fan: Fan, teamName: (id: string) => string): FanSummary {
  const now = Date.now();
  const matches: FanMatch[] = [];
  // Every finished match in kick-off order, with whether this fan completed it.
  const finishedFlags: { startedAt: number; completed: boolean }[] = [];

  for (const match of MATCHES) {
    const run = getRun(match.id);
    if (!run) continue;
    const finished = absAt(run, now) >= timelineEnd(match.timeline);
    const scored = scoredRows(match, run, now, fan.id);
    const mine = scored.find((x) => x.row.isMe);
    if (finished) finishedFlags.push({ startedAt: run.startedAt, completed: !!mine?.score.completed });
    if (!mine) continue;
    const fav = match.events.find((e) => e.id === mine.session.favouriteEventId) ?? null;
    const rows = scored.map((x) => x.row);
    const checkedIn = isCheckedIn(fan.id, match.id);
    const quizRight = !!mine.session.quiz?.right;
    // Top 10% for focus: the best tenth of this match's fans (at least one), ties included.
    const byFocus = [...rows].sort((a, b) => b.focusPct - a.focusPct);
    const cut = byFocus[Math.max(0, Math.ceil(rows.length * 0.1) - 1)]?.focusPct ?? 101;
    const youtubeId = match.video?.youtubeId ?? null;
    matches.push({
      matchId: match.id,
      title: `${teamName(match.homeId)} v ${teamName(match.awayId)}`,
      competition: match.competition,
      date: match.date,
      homeId: match.homeId,
      awayId: match.awayId,
      finalScore: match.finalScore,
      extraTime: match.extraTime,
      youtubeId,
      finished,
      venue: mine.session.venue,
      score: mine.score,
      rank: mine.row.rank,
      fans: scored.length,
      intervals: mine.session.intervals,
      pickupTimes: mine.session.pickups,
      events: finished ? match.events : [],
      favourite: fav ? { ...fav, youtubeId } : null,
      drawWins: finished ? drawFor(match, run, rows).filter((d) => d.isMe) : [],
      verified: checkedIn || quizRight,
      checkedIn,
      quizRight,
      awayGame: mine.session.venue === "stadium" && match.awayId === fan.teamId,
      topFocus: finished && mine.score.focusPct > 0 && mine.score.focusPct >= cut,
    });
  }

  finishedFlags.sort((a, b) => a.startedAt - b.startedAt);
  let streak = 0;
  let bestStreak = 0;
  for (const f of finishedFlags) {
    streak = f.completed ? streak + 1 : 0;
    bestStreak = Math.max(bestStreak, streak);
  }

  const season = seasonBoard(fan.id);
  const me = season.rows.find((r) => r.isMe);
  const finishedMine = matches.filter((m) => m.finished);

  const boost = boostOf(fan.id);
  return {
    fan,
    seasonPoints: matches.reduce((a, m) => a + m.score.points, 0) + (boost?.points ?? 0),
    demoBoost: boost?.points ?? 0,
    demoVerified: !!boost?.verified,
    seasonRank: me ? me.rank : null,
    seasonFans: season.rows.length,
    matches,
    completed: finishedMine.filter((m) => m.score.completed).length,
    streak,
    bestStreak,
    bestRank: finishedMine.length ? Math.min(...finishedMine.map((m) => m.rank)) : null,
  };
}

// --- Match list -------------------------------------------------------------

export type MatchCard = {
  id: string;
  competition: string;
  date: string;
  venue: string;
  homeId: string;
  awayId: string;
  phase: Clock["phase"];
  score: [number, number];
  /** Fans waiting in the lobby (before kick-off) or playing (after). */
  fans: number;
  joined: boolean;
  myPoints: number | null;
};

export function matchCards(fan: Fan | null): MatchCard[] {
  return MATCHES.map((m) => {
    const st = matchState(m.id, fan)!;
    return {
      id: m.id,
      competition: m.competition,
      date: m.date,
      venue: m.venue,
      homeId: m.homeId,
      awayId: m.awayId,
      phase: st.clock.phase,
      score: st.score,
      fans: st.run ? (st.board?.total ?? 0) : st.lobby.length,
      joined: !!st.me || st.lobby.some((l) => l.isMe),
      myPoints: st.me ? st.me.score.points : null,
    };
  });
}

/** Every session of every match that has been played, without names: for the partner dashboard's totals. */
export function anonymousSessions(): { matchId: string; venue: Venue; finished: boolean; score: Score; poll: string | null; checkedIn: boolean }[] {
  const now = Date.now();
  const out: ReturnType<typeof anonymousSessions> = [];
  for (const match of MATCHES) {
    const run = getRun(match.id);
    if (!run) continue;
    const finished = absAt(run, now) >= timelineEnd(match.timeline);
    for (const x of scoredRows(match, run, now, null)) {
      out.push({
        matchId: match.id,
        venue: x.session.venue,
        finished,
        score: x.score,
        poll: x.session.poll,
        checkedIn: isCheckedIn(x.session.fanId, match.id),
      });
    }
  }
  return out;
}

/** Everyone who has logged in, for the "who is here" list. Names and clubs only, never emails. */
export function allFans(meId: string | null): { id: string; name: string; teamId: string; isMe: boolean }[] {
  const rows = db().prepare("SELECT id, name, team_id FROM fans ORDER BY created_at").all() as { id: string; name: string; team_id: string }[];
  return rows.map((r) => ({ id: r.id, name: r.name, teamId: r.team_id, isMe: r.id === meId }));
}
