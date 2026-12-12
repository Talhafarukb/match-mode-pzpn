import { randomBytes } from "node:crypto";
import { db } from "./db";
import { fanSummary, type Fan, type FanSummary } from "./service";
import { team } from "./teams";

export type RewardIcon = "voucher" | "scarf" | "ball" | "shirt" | "ticket" | "signed";
export type RewardTier = "Every match" | "Streaks" | "Season milestones" | "Top of the table" | "Matchday draw";

export type Reward = {
  id: string;
  tier: RewardTier;
  title: string;
  how: string;
  icon: RewardIcon;
  status: "locked" | "unlocked" | "claimed";
  progress: { current: number; target: number; unit: string } | null;
  code: string | null;
};

// Tuned so a two-match demo can reach the shirt. A real season would use higher numbers.
export const THRESHOLDS = {
  voucherPoints: 1000,
  shirtPoints: 2500,
  ticketPoints: 6000,
  scarfStreak: 2,
  ballStreak: 5,
};

export function rewardsFor(fan: Fan): { rewards: Reward[]; summary: FanSummary } {
  const summary = fanSummary(fan, (id) => team(id).name);
  const club = team(fan.teamId).name;
  const claims = new Map(
    (db().prepare("SELECT reward_id, code FROM claims WHERE fan_id = ?").all(fan.id) as { reward_id: string; code: string }[]).map(
      (c) => [c.reward_id, c.code],
    ),
  );
  const out: Reward[] = [];
  const add = (r: Omit<Reward, "status" | "code"> & { unlocked: boolean }) => {
    const { unlocked, ...rest } = r;
    const code = claims.get(r.id) ?? null;
    out.push({ ...rest, status: code ? "claimed" : unlocked ? "unlocked" : "locked", code });
  };

  // Every match
  const done = summary.matches.filter((m) => m.finished && m.score.completed);
  for (const m of done) {
    add({
      id: `discount:${m.matchId}`,
      tier: "Every match",
      title: `15% off at the ${club} fan shop`,
      how: `You watched ${m.title} from start to finish in Match Mode.`,
      icon: "voucher",
      progress: null,
      unlocked: true,
    });
  }
  if (done.length === 0) {
    add({
      id: "discount:next",
      tier: "Every match",
      title: `15% off at the ${club} fan shop`,
      how: "Complete a full match in Match Mode.",
      icon: "voucher",
      progress: null,
      unlocked: false,
    });
  }

  // Streaks
  add({
    id: "streak-scarf",
    tier: "Streaks",
    title: `${club} scarf`,
    how: `Complete ${THRESHOLDS.scarfStreak} matches in a row.`,
    icon: "scarf",
    progress: { current: Math.min(summary.bestStreak, THRESHOLDS.scarfStreak), target: THRESHOLDS.scarfStreak, unit: "matches in a row" },
    unlocked: summary.bestStreak >= THRESHOLDS.scarfStreak,
  });
  add({
    id: "streak-ball",
    tier: "Streaks",
    title: "Official match ball",
    how: `Complete ${THRESHOLDS.ballStreak} matches in a row.`,
    icon: "ball",
    progress: { current: Math.min(summary.bestStreak, THRESHOLDS.ballStreak), target: THRESHOLDS.ballStreak, unit: "matches in a row" },
    unlocked: summary.bestStreak >= THRESHOLDS.ballStreak,
  });

  // Season milestones
  const pts = summary.seasonPoints;
  const milestone = (id: string, title: string, icon: RewardIcon, target: number) =>
    add({
      id,
      tier: "Season milestones",
      title,
      how: `Reach ${target.toLocaleString("en")} season points.`,
      icon,
      progress: { current: Math.min(pts, target), target, unit: "points" },
      unlocked: pts >= target,
    });
  milestone("points-voucher", "50 zł fan shop voucher", "voucher", THRESHOLDS.voucherPoints);
  milestone("points-shirt", `${club} home shirt`, "shirt", THRESHOLDS.shirtPoints);
  milestone("points-tickets", `2 tickets to a ${club} home game`, "ticket", THRESHOLDS.ticketPoints);

  // Top of the table
  const podiums = summary.matches.filter((m) => m.finished && m.rank <= 3);
  for (const m of podiums) {
    add({
      id: `podium:${m.matchId}`,
      tier: "Top of the table",
      title: `2 tickets to ${club}'s next home game`,
      how: `You finished #${m.rank} of ${m.fans} fans for ${m.title}.`,
      icon: "ticket",
      progress: null,
      unlocked: true,
    });
  }
  if (podiums.length === 0) {
    add({
      id: "podium:next",
      tier: "Top of the table",
      title: `2 tickets to ${club}'s next home game`,
      how: "Finish in the top 3 of any match.",
      icon: "ticket",
      progress: null,
      unlocked: false,
    });
  }
  add({
    id: "season-signed",
    tier: "Top of the table",
    title: `Signed ${club} shirt`,
    how:
      summary.seasonRank !== null
        ? `Finish the season in the top 10. You are #${summary.seasonRank} of ${summary.seasonFans} right now.`
        : "Finish the season in the top 10.",
    icon: "signed",
    progress: null,
    unlocked: false,
  });

  // Matchday draw
  const wins = summary.matches.flatMap((m) => m.drawWins.map((d) => ({ m, d })));
  for (const { m, d } of wins) {
    add({
      id: `draw-${d.prizeId}:${m.matchId}`,
      tier: "Matchday draw",
      title: d.prize,
      how: `You won the draw after ${m.title}.`,
      icon: d.prizeId === "ball" ? "ball" : "ticket",
      progress: null,
      unlocked: true,
    });
  }
  if (wins.length === 0) {
    add({
      id: "draw:next",
      tier: "Matchday draw",
      title: "Match ball or 2 tickets",
      how:
        done.length > 0
          ? `You were in ${done.length} draw${done.length === 1 ? "" : "s"} so far. Every completed match is another entry.`
          : "Complete a match and you are entered automatically.",
      icon: "ball",
      progress: null,
      unlocked: false,
    });
  }

  return { rewards: out, summary };
}

export function claimReward(fan: Fan, rewardId: string): { ok: true; code: string } | { ok: false; error: string } {
  const reward = rewardsFor(fan).rewards.find((r) => r.id === rewardId);
  if (!reward) return { ok: false, error: "Unknown reward." };
  if (reward.status === "claimed") return { ok: true, code: reward.code! };
  if (reward.status === "locked") return { ok: false, error: "This reward is still locked." };
  const raw = randomBytes(4).toString("hex").toUpperCase();
  const code = `MM-${raw.slice(0, 4)}-${raw.slice(4)}`;
  db().prepare("INSERT INTO claims (fan_id, reward_id, code, created_at) VALUES (?, ?, ?, ?)").run(fan.id, rewardId, code, Date.now());
  return { ok: true, code };
}
