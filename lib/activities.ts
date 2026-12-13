import { createHash } from "node:crypto";
import { hashSeed, rng } from "./engine";
import { MATCHES, isGoal, type Match } from "./matches";
import { team } from "./teams";

/*
  The match-day extras: the full-time quiz, the half-time poll and the stadium check-in.
  Quiz questions are built from the replay's own data, so every answer can be checked.
*/

/** The sponsor placeholder, used until a real partner is signed. */
export const PARTNER = "[Sportswear Partner]";

export type Choice = { id: string; label: string };
export type QuizQuestion = { id: "first" | "ht"; question: string; options: Choice[] };
export type QuizAnswers = { first: string; ht: string };

function shuffled<T>(xs: T[], seed: string): T[] {
  const r = rng(hashSeed(seed));
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Players from this match first, then from the other replays, never the right answer. */
function otherPlayers(match: Match, not: string): string[] {
  const seen = new Set([not]);
  const out: string[] = [];
  for (const m of [match, ...MATCHES.filter((x) => x.id !== match.id)]) {
    for (const e of m.events) {
      if (seen.has(e.player)) continue;
      seen.add(e.player);
      out.push(e.player);
    }
  }
  return out;
}

const scoreLabel = (s: [number, number]) => `${s[0]}–${s[1]}`;

/** Two questions about the match, with the right answers. Same match in, same quiz out. */
export function quizFor(match: Match): { questions: QuizQuestion[]; correct: QuizAnswers } {
  const home = team(match.homeId).name;
  const away = team(match.awayId).name;
  const goals = match.events.filter((e) => isGoal(e.type));

  // 1. Who scored first (or, in a goalless match, how many goals there were).
  let first: QuizQuestion;
  let firstCorrect: string;
  if (goals.length) {
    const g = goals[0];
    const right = g.type === "own_goal" ? `${g.player} (own goal)` : g.player;
    const options = [right, ...otherPlayers(match, g.player).slice(0, 3)];
    firstCorrect = "a0";
    first = {
      id: "first",
      question: "Who scored first?",
      options: shuffled(
        options.map((label, i) => ({ id: `a${i}`, label })),
        `${match.id}:first`,
      ),
    };
  } else {
    firstCorrect = "a0";
    first = {
      id: "first",
      question: "How many goals were scored?",
      options: shuffled(
        ["0", "1", "2", "3"].map((label, i) => ({ id: `a${i}`, label })),
        `${match.id}:first`,
      ),
    };
  }

  // 2. The score at half-time.
  const firstHalfEnd = match.timeline.find((s) => s.kind === "play")!.to;
  const beforeHt = match.events.filter((e) => e.abs < firstHalfEnd);
  const ht: [number, number] = beforeHt.length ? beforeHt[beforeHt.length - 1].scoreAfter : [0, 0];
  const wrong: [number, number][] = [
    [ht[0] + 1, ht[1]],
    [ht[0], ht[1] + 1],
    match.finalScore[0] !== ht[0] || match.finalScore[1] !== ht[1] ? match.finalScore : [ht[0] + 1, ht[1] + 1],
    [Math.max(0, ht[0] - 1), ht[1]],
  ];
  const labels = [scoreLabel(ht)];
  for (const w of wrong) {
    const l = scoreLabel(w);
    if (!labels.includes(l) && labels.length < 4) labels.push(l);
  }
  const htQ: QuizQuestion = {
    id: "ht",
    question: `What was the score at half-time? (${home} first, ${away} second)`,
    options: shuffled(
      labels.map((label, i) => ({ id: `b${i}`, label })),
      `${match.id}:ht`,
    ),
  };
  return { questions: [first, htQ], correct: { first: firstCorrect, ht: "b0" } };
}

/** The half-time prediction, presented by the partner. Answering earns the poll bonus; being right is just for fun. */
export function pollFor(match: Match): { question: string; partner: string; options: Choice[] } {
  return {
    question: "Who scores next?",
    partner: PARTNER,
    options: [
      { id: "home", label: team(match.homeId).name },
      { id: "away", label: team(match.awayId).name },
      { id: "none", label: "No more goals" },
    ],
  };
}

/**
 * The stadium check-in code for a match: what the QR on the big screen at the ground carries. A demo
 * shortcut: a real check-in would use the ticket scan or the ground's own network.
 */
export function checkinToken(matchId: string): string {
  const secret = process.env.CHECKIN_SECRET ?? "match-mode-demo";
  return createHash("sha256").update(`checkin:${matchId}:${secret}`).digest("base64url").slice(0, 16);
}
