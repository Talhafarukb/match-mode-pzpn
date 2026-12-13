import { PARTNER } from "./activities";
import { db } from "./db";
import { PREF_KEYS, parsePrefs, type Prefs } from "./prefs-shared";
import { rewardsFor } from "./rewards";
import { anonymousSessions, getFan, type Venue } from "./service";

/*
  The partner dashboard: anonymous, aggregated numbers only. No names, emails or per-fan rows ever leave
  this function; small counts are shown as they are, because this is a demo room, not a market.
*/

export type PartnerStats = {
  partner: string;
  fansJoined: number;
  participants: number;
  participationPct: number;
  sessions: number;
  avgFocusedMin: number;
  split: Record<Venue, number>;
  verifiedPct: number;
  rewardsUnlocked: number;
  rewardsRedeemed: number;
  halfTime: { responses: number; eligible: number; options: { id: string; label: string; votes: number }[] };
  challenge: { entered: number; qualified: number; inProgress: number };
  /** How many fans have each accessibility setting on. Counts only, no names. */
  accessibility: Record<keyof Prefs, number>;
};

export function partnerStats(): PartnerStats {
  const fanIds = (db().prepare("SELECT id FROM fans").all() as { id: string }[]).map((r) => r.id);
  const sessions = anonymousSessions();
  const finished = sessions.filter((s) => s.finished);
  const participants = (db().prepare("SELECT COUNT(DISTINCT fan_id) AS n FROM sessions").get() as { n: number }).n;

  const split: Record<Venue, number> = { stadium: 0, home: 0, phone: 0, driving: 0 };
  for (const s of sessions) split[s.venue] += 1;

  // Rewards are worked out per fan and only the totals are kept.
  let unlocked = 0;
  let qualified = 0;
  let inProgress = 0;
  for (const id of fanIds) {
    const fan = getFan(id);
    if (!fan) continue;
    for (const r of rewardsFor(fan).rewards) {
      if (r.status !== "locked") unlocked += 1;
      if (r.id === "challenge-focus") {
        if (r.status !== "locked") qualified += 1;
        else if ((r.progress?.current ?? 0) > 0) inProgress += 1;
      }
    }
  }
  const redeemed = (db().prepare("SELECT COUNT(*) AS n FROM claims").get() as { n: number }).n;
  const entered = (db().prepare("SELECT COUNT(*) AS n FROM claims WHERE reward_id = 'challenge-focus'").get() as { n: number }).n;

  const labels: Record<string, string> = { home: "Home side", away: "Away side", none: "No more goals" };
  const votes = new Map<string, number>();
  for (const s of sessions) if (s.poll) votes.set(s.poll, (votes.get(s.poll) ?? 0) + 1);
  const responses = [...votes.values()].reduce((a, b) => a + b, 0);

  const accessibility = Object.fromEntries(PREF_KEYS.map((k) => [k, 0])) as Record<keyof Prefs, number>;
  for (const r of db().prepare("SELECT prefs FROM fans WHERE prefs IS NOT NULL").all() as { prefs: string }[]) {
    const p = parsePrefs(r.prefs);
    for (const k of PREF_KEYS) if (p[k]) accessibility[k] += 1;
  }

  return {
    accessibility,
    partner: PARTNER,
    fansJoined: fanIds.length,
    participants,
    participationPct: fanIds.length ? Math.round((participants / fanIds.length) * 100) : 0,
    sessions: sessions.length,
    avgFocusedMin: finished.length ? Math.round(finished.reduce((a, s) => a + s.score.focusedSec / 60, 0) / finished.length) : 0,
    split,
    verifiedPct: finished.length ? Math.round((finished.filter((s) => s.checkedIn || s.score.quizBonus > 0).length / finished.length) * 100) : 0,
    rewardsUnlocked: unlocked,
    rewardsRedeemed: redeemed,
    halfTime: {
      responses,
      eligible: sessions.filter((s) => s.score.version === 2).length,
      options: ["home", "away", "none"].map((id) => ({ id, label: labels[id], votes: votes.get(id) ?? 0 })),
    },
    challenge: { entered, qualified, inProgress },
  };
}
