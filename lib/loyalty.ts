import { LADDER, rewardsFor, seasonTier, type Level, type Reward } from "./rewards";
import type { Fan } from "./service";

/*
  The three loyalty layers on a fan's profile:
  1. Season tier: Silver, Gold, Platinum from season points. Resets each season.
  2. Lifetime achievements: badges that never reset.
  3. Matchday rewards: the small instant reward a fan can earn at every match.
*/

export type Badge = { id: string; title: string; how: string; earned: boolean; progress: { current: number; target: number } | null };

export type Profile = {
  fan: Fan;
  season: {
    points: number;
    level: Level | null;
    /** The step reached: Silver I, Silver, Gold I, Gold or Platinum. */
    name: string | null;
    next: { level: Level; name: string; points: number; toGo: number } | null;
    /** Share of the way from the last step reached to the next one, 0–100. */
    pct: number;
  };
  badges: Badge[];
  matchday: Reward[];
  verifiedMatches: number;
};

export function profileFor(fan: Fan): Profile {
  const { rewards, summary } = rewardsFor(fan);
  const finished = summary.matches.filter((m) => m.finished);
  const tier = seasonTier(summary.seasonPoints);
  const prev = [...LADDER].reverse().find((s) => summary.seasonPoints >= s.points)?.points ?? 0;
  const pct = tier.next ? Math.round(((summary.seasonPoints - prev) / (tier.next.points - prev)) * 100) : 100;
  const cleanHalves = finished.reduce((a, m) => a + m.score.cleanPeriods, 0);
  const count = (current: number, target: number) => ({ current: Math.min(current, target), target });

  const badges: Badge[] = [
    { id: "first-match", title: "First match", how: "Finish your first match in Match Mode.", earned: finished.length >= 1, progress: null },
    {
      id: "clean-10",
      title: "10 clean halves",
      how: "Watch ten halves from the first minute to the last.",
      earned: cleanHalves >= 10,
      progress: count(cleanHalves, 10),
    },
    { id: "matches-50", title: "50 matches", how: "Finish fifty matches in Match Mode.", earned: finished.length >= 50, progress: count(finished.length, 50) },
    {
      id: "away-game",
      title: "First away game",
      how: "Watch your club play away from the stand.",
      earned: finished.some((m) => m.awayGame),
      progress: null,
    },
  ];

  return {
    fan,
    season: {
      points: summary.seasonPoints,
      level: tier.level,
      name: tier.name,
      next: tier.next ? { level: tier.next.level, name: tier.next.name, points: tier.next.points, toGo: tier.next.points - summary.seasonPoints } : null,
      pct: Math.max(0, Math.min(100, pct)),
    },
    badges,
    matchday: rewards.filter((r) => r.tier === "Matchday reward"),
    verifiedMatches: Math.max(finished.filter((m) => m.verified).length, summary.demoVerified ? 1 : 0),
  };
}
