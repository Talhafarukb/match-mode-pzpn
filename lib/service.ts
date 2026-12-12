import { randomUUID } from "node:crypto";
import { db } from "./db";
import { LEAD_MS } from "./demo";
import {
  absAt,
  clockAt,
  hashSeed,
  rng,
  scoreSession,
  timelineEnd,
  type Clock,
  type Interval,
  type Run,
  type Score,
} from "./engine";
import { MATCHES, getMatch, type Match, type MatchEvent } from "./matches";

export type Venue = "stadium" | "home";
export type Fan = { id: string; email: string; name: string; teamId: string; createdAt: number };

// --- Fans -------------------------------------------------------------------
// A fan is identified by email alone. There is no password: this is a hackathon demo.

type FanRow = { id: string; email: string; name: string; team_id: string; created_at: number };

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

export function getFanByEmail(email: string): Fan | null {
  return toFan(db().prepare("SELECT * FROM fans WHERE email = ?").get(email) as FanRow | undefined);
}

export function createFan(email: string, name: string, teamId: string): Fan {
  const fan: Fan = { id: randomUUID(), email, name, teamId, createdAt: Date.now() };
  db().prepare("INSERT INTO fans (id, email, name, team_id, created_at) VALUES (?, ?, ?, ?, ?)").run(fan.id, email, name, teamId, fan.createdAt);
  return fan;
}

export function updateFan(fan: Fan, name: string, teamId: string): Fan {
  db().prepare("UPDATE fans SET name = ?, team_id = ? WHERE id = ?").run(name, teamId, fan.id);
  return { ...fan, name, teamId };
}

// --- Runs (a match being played on the demo clock) --------------------------

type RunRow = { started_at: number; speed: number; host_fan_id: string | null };

function getRunRow(matchId: string): RunRow | null {
  return (db().prepare("SELECT started_at, speed, host_fan_id FROM runs WHERE match_id = ?").get(matchId) as RunRow | undefined) ?? null;
}

export function getRun(matchId: string): Run | null {
  const r = getRunRow(matchId);
  return r ? { startedAt: r.started_at, speed: r.speed } : null;
}

function clearMatch(matchId: string) {
  db().prepare("DELETE FROM runs WHERE match_id = ?").run(matchId);
  db().prepare("DELETE FROM sessions WHERE match_id = ?").run(matchId);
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
  const over = absAt({ startedAt: row.started_at, speed: row.speed }, Date.now()) >= timelineEnd(match.timeline);
  if (over || !row.host_fan_id || row.host_fan_id === fan.id) return null;
  const host = getFan(row.host_fan_id);
  return `${host?.name ?? "Another fan"} kicked this match off. Only they can restart it while it is being played.`;
}

export type ControlResult = { ok: true } | { ok: false; error: string };

export function kickoff(matchId: string, speed: number, fan: Fan): ControlResult {
  const match = getMatch(matchId);
  if (!match) return { ok: false, error: "Match not found." };
  const denied = controlError(match, fan);
  if (denied) return { ok: false, error: denied };

  clearMatch(matchId);
  const run: Run = { startedAt: Date.now() + LEAD_MS, speed };
  db().prepare("INSERT INTO runs (match_id, started_at, speed, host_fan_id) VALUES (?, ?, ?, ?)").run(matchId, run.startedAt, speed, fan.id);

  // Everyone waiting in the lobby starts in Match Mode: their focus counts from the first whistle.
  const waiting = db().prepare("SELECT fan_id, venue FROM lobby WHERE match_id = ?").all(matchId) as { fan_id: string; venue: Venue }[];
  const abs = absAt(run, Date.now());
  for (const w of waiting) {
    saveSession({ fanId: w.fan_id, matchId, venue: w.venue, intervals: [[abs, null]], pickups: [], favouriteEventId: null });
  }
  db().prepare("DELETE FROM lobby WHERE match_id = ?").run(matchId);
  return { ok: true };
}

export function resetMatch(matchId: string, fan: Fan): ControlResult {
  const match = getMatch(matchId);
  if (!match) return { ok: false, error: "Match not found." };
  const denied = controlError(match, fan);
  if (denied) return { ok: false, error: denied };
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
};

type Session = {
  fanId: string;
  matchId: string;
  venue: Venue;
  intervals: Interval[];
  pickups: number[];
  favouriteEventId: string | null;
};

function parseSession(r: SessionRow): Session {
  return {
    fanId: r.fan_id,
    matchId: r.match_id,
    venue: r.venue,
    intervals: JSON.parse(r.intervals),
    pickups: JSON.parse(r.pickups),
    favouriteEventId: r.favourite_event_id,
  };
}

function getSession(fanId: string, matchId: string): Session | null {
  const r = db().prepare("SELECT * FROM sessions WHERE fan_id = ? AND match_id = ?").get(fanId, matchId) as SessionRow | undefined;
  return r ? parseSession(r) : null;
}

function saveSession(s: Session) {
  db()
    .prepare(
      `INSERT INTO sessions (fan_id, match_id, venue, intervals, pickups, favourite_event_id, joined_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (fan_id, match_id) DO UPDATE SET
         venue = excluded.venue, intervals = excluded.intervals,
         pickups = excluded.pickups, favourite_event_id = excluded.favourite_event_id`,
    )
    .run(s.fanId, s.matchId, s.venue, JSON.stringify(s.intervals), JSON.stringify(s.pickups), s.favouriteEventId, Date.now());
}

function isFocusing(s: Session): boolean {
  const last = s.intervals[s.intervals.length - 1];
  return !!last && last[1] === null;
}

export type SessionActionName = "ready" | "leave" | "focus" | "pickup" | "favourite";
export type ActionResult = { ok: true; penalised?: boolean } | { ok: false; error: string };

export function sessionAction(
  matchId: string,
  fan: Fan,
  action: SessionActionName,
  body: { venue?: Venue; eventId?: string },
): ActionResult {
  const match = getMatch(matchId);
  if (!match) return { ok: false, error: "Match not found." };
  const run = getRun(matchId);
  const venue: Venue = body.venue === "stadium" ? "stadium" : "home";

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

  if (action === "focus") {
    if (clock.phase === "full_time") return { ok: false, error: "The match is over." };
    if (!s) s = { fanId: fan.id, matchId, venue, intervals: [], pickups: [], favouriteEventId: null };
    if (!isFocusing(s)) s.intervals.push([abs, null]);
    saveSession(s);
    return { ok: true };
  }

  if (!s) return { ok: false, error: "You have not joined this match." };

  if (action === "pickup") {
    if (!isFocusing(s)) return { ok: true, penalised: false };
    s.intervals[s.intervals.length - 1][1] = abs;
    // Touching the phone only costs something while the ball is in play.
    const penalised = clock.phase === "play";
    if (penalised) s.pickups.push(abs);
    saveSession(s);
    return { ok: true, penalised };
  }

  if (clock.phase !== "full_time") return { ok: false, error: "You can pick a favourite moment after the final whistle." };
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
    const session = parseSession(r);
    const score = scoreSession(match.timeline, session.intervals, session.pickups, abs, run.speed, !!session.favouriteEventId);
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

export type VenueAverages = { stadium: { fans: number; average: number }; home: { fans: number; average: number } };

function venueAverages(rows: BoardRow[]): VenueAverages {
  const avg = (v: Venue) => {
    const xs = rows.filter((r) => r.venue === v);
    return { fans: xs.length, average: xs.length ? Math.round(xs.reduce((a, r) => a + r.points, 0) / xs.length) : 0 };
  };
  return { stadium: avg("stadium"), home: avg("home") };
}

export function matchBoard(matchId: string, meId: string | null): { rows: BoardRow[]; venues: VenueAverages } | null {
  const match = getMatch(matchId);
  const run = getRun(matchId);
  if (!match || !run) return null;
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
  me: {
    venue: Venue;
    focusing: boolean;
    favouriteEventId: string | null;
    score: Score;
    rank: number;
    /** Focus intervals and penalised pick-ups in abs seconds, for drawing the fan's focus timeline. */
    intervals: Interval[];
    pickupTimes: number[];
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
  } | null;
};

export function matchState(matchId: string, fan: Fan | null): MatchState | null {
  const match = getMatch(matchId);
  if (!match) return null;
  const now = Date.now();
  const row = getRunRow(matchId);
  const run: Run | null = row ? { startedAt: row.started_at, speed: row.speed } : null;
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
    me: null,
    board: null,
    result: null,
  };
  if (!run) return state;

  const scored = scoredRows(match, run, now, fan?.id ?? null);
  const rows = scored.map((x) => x.row);
  state.board = { top: rows.slice(0, 10), total: rows.length, venues: venueAverages(rows) };

  const mine = scored.find((x) => x.row.isMe);
  if (mine) {
    state.me = {
      venue: mine.session.venue,
      focusing: isFocusing(mine.session) && !over,
      favouriteEventId: mine.session.favouriteEventId,
      score: mine.score,
      rank: mine.row.rank,
      intervals: mine.session.intervals,
      pickupTimes: mine.session.pickups,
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
};

export type FanSummary = {
  fan: Fan;
  seasonPoints: number;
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

  return {
    fan,
    seasonPoints: matches.reduce((a, m) => a + m.score.points, 0),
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

/** Everyone who has logged in, for the "who is here" list. Names and clubs only, never emails. */
export function allFans(meId: string | null): { id: string; name: string; teamId: string; isMe: boolean }[] {
  const rows = db().prepare("SELECT id, name, team_id FROM fans ORDER BY created_at").all() as { id: string; name: string; team_id: string }[];
  return rows.map((r) => ({ id: r.id, name: r.name, teamId: r.team_id, isMe: r.id === meId }));
}
