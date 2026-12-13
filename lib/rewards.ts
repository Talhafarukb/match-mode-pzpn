import { randomBytes } from "node:crypto";
import { PARTNER } from "./activities";
import { db } from "./db";
import { fanSummary, type Fan, type FanSummary } from "./service";
import { LADDER, type LadderChoice, type Level } from "./ladder";
import { team } from "./teams";

export { LADDER, LADDER_NOTE, seasonTier, type Level } from "./ladder";

export type RewardIcon = "voucher" | "scarf" | "ball" | "shirt" | "ticket" | "signed";
export type RewardTier = "Matchday reward" | "Season ladder" | "Focus Challenge";

export type Reward = {
  id: string;
  tier: RewardTier;
  title: string;
  how: string;
  icon: RewardIcon;
  status: "locked" | "unlocked" | "claimed";
  progress: { current: number; target: number; unit: string } | null;
  code: string | null;
  /** Season ladder: the level this step belongs to, and the step's own name (Silver I, Silver, Gold I, Gold, Platinum). */
  level?: Level;
  name?: string;
  /** "Choose one": the fan picks one of these when claiming; `choice` is what they picked. */
  choices?: LadderChoice[];
  choice?: string | null;
  /** Standing tier perks shown with the step (no code to claim). */
  benefits?: string[];
  /** Gold and Platinum need at least one verified match (stadium check-in or both quiz answers right). */
  needsVerified?: boolean;
};

export const THRESHOLDS = {
  /** Focus Challenge: matches with both halves fully focused. */
  challengeMatches: 3,
};

export function rewardsFor(fan: Fan): { rewards: Reward[]; summary: FanSummary } {
  const summary = fanSummary(fan, (id) => team(id).name);
  const club = team(fan.teamId).name;
  const claims = new Map(
    (db().prepare("SELECT reward_id, code, choice FROM claims WHERE fan_id = ?").all(fan.id) as { reward_id: string; code: string; choice: string | null }[]).map(
      (c) => [c.reward_id, c],
    ),
  );
  const out: Reward[] = [];
  const add = (r: Omit<Reward, "status" | "code"> & { unlocked: boolean }) => {
    const { unlocked, ...rest } = r;
    const claim = claims.get(r.id);
    out.push({ ...rest, status: claim ? "claimed" : unlocked ? "unlocked" : "locked", code: claim?.code ?? null, choice: claim?.choice ?? null });
  };
  const finished = summary.matches.filter((m) => m.finished);
  // A presenter's demo shortcut also counts as one verified match.
  const verified = finished.some((m) => m.verified) || summary.demoVerified;

  // Matchday reward: a small, instant thank-you for the best-focused tenth of each match's fans.
  const top = finished.filter((m) => m.topFocus);
  for (const m of top) {
    add({
      id: `matchday:${m.matchId}`,
      tier: "Matchday reward",
      title: `5% off the ${club} fan shop`,
      how: `Top 10% for focus in ${m.title}, at ${m.score.focusPct}%. Your name was on the big screen as one of today's most focused fans.`,
      icon: "voucher",
      progress: null,
      unlocked: true,
    });
  }
  if (top.length === 0) {
    add({
      id: "matchday:next",
      tier: "Matchday reward",
      title: `5% off the ${club} fan shop`,
      how: "Finish a match in the top 10% of fans for focus: the code is yours straight away, and your name goes on the big screen.",
      icon: "voucher",
      progress: null,
      unlocked: false,
    });
  }

  // Season ladder: Silver, Gold, Platinum. Gold and Platinum also need one verified match.
  const pts = summary.seasonPoints;
  for (const s of LADDER) {
    const needsVerified = s.level !== "Silver";
    add({
      id: s.id,
      tier: "Season ladder",
      level: s.level,
      name: s.name,
      title: s.title(club),
      how: `Reach ${s.points.toLocaleString("en")} season points${
        needsVerified ? (verified ? ". Verified match: done." : ", plus one verified match (stadium check-in or both quiz answers right).") : "."
      }`,
      icon: s.icon,
      choices: s.choices?.(club),
      benefits: s.benefits,
      needsVerified,
      progress: { current: Math.min(pts, s.points), target: s.points, unit: "points" },
      unlocked: pts >= s.points && (!needsVerified || verified),
    });
  }

  // Focus Challenge, presented by the partner: both halves fully focused in three matches enters the shirt draw.
  const bothHalves = finished.filter((m) => m.score.cleanPeriods >= 2).length;
  add({
    id: "challenge-focus",
    tier: "Focus Challenge",
    title: "Draw for signed shirts",
    how: `Focus Challenge presented by ${PARTNER}: stay focused for both halves in ${THRESHOLDS.challengeMatches} matches to enter the draw.`,
    icon: "signed",
    progress: { current: Math.min(bothHalves, THRESHOLDS.challengeMatches), target: THRESHOLDS.challengeMatches, unit: "matches" },
    unlocked: bothHalves >= THRESHOLDS.challengeMatches,
  });

  return { rewards: out, summary };
}

export function claimReward(fan: Fan, rewardId: string, choice?: string): { ok: true; code: string } | { ok: false; error: string } {
  const reward = rewardsFor(fan).rewards.find((r) => r.id === rewardId);
  if (!reward) return { ok: false, error: "Unknown reward." };
  if (reward.status === "claimed") return { ok: true, code: reward.code! };
  if (reward.status === "locked") {
    return {
      ok: false,
      error: reward.needsVerified
        ? "Gold and Platinum rewards need a verified match: check in at the stadium, or get both quiz answers right."
        : "This reward is still locked.",
    };
  }
  if (reward.choices && !reward.choices.some((c) => c.id === choice)) return { ok: false, error: "Pick one of the options first." };
  const raw = randomBytes(4).toString("hex").toUpperCase();
  const code = `MM-${raw.slice(0, 4)}-${raw.slice(4)}`;
  db()
    .prepare("INSERT INTO claims (fan_id, reward_id, code, created_at, choice) VALUES (?, ?, ?, ?, ?)")
    .run(fan.id, rewardId, code, Date.now(), reward.choices ? choice! : null);
  return { ok: true, code };
}
