// The season ladder and its reward catalog. Plain data, safe to import from client components.

export type Level = "Silver" | "Gold" | "Platinum";
export type RewardIconName = "voucher" | "scarf" | "ball" | "shirt" | "ticket" | "signed";

/** Shown wherever a limited prize is offered. */
export const LIMITED_DRAW = "Limited: drawn among qualifying fans";
export const TICKET_DRAW = "20 pairs per match, then a draw";

export type LadderChoice = { id: string; title: string; note?: string };

export type LadderStep = {
  id: string;
  points: number;
  level: Level;
  /** The step's own name: Silver I, Silver, Gold I, Gold, Platinum. */
  name: string;
  /** The reward every fan at this step gets. */
  title: (club: string) => string;
  icon: RewardIconName;
  /** "Choose one": the fan picks one of these when claiming. */
  choices?: (club: string) => LadderChoice[];
  /** Standing perks of the tier, not claimed with a code. */
  benefits?: string[];
};

/** A typical match earns ~700 points: Silver in a few months, Gold by mid-season, Platinum for the full year. */
export const LADDER: LadderStep[] = [
  {
    id: "ladder-3000",
    points: 3_000,
    level: "Silver",
    name: "Silver I",
    title: (c) => `10% off the ${c} fan shop`,
    icon: "voucher",
  },
  {
    id: "ladder-6000",
    points: 6_000,
    level: "Silver",
    name: "Silver",
    title: () => "15% off, your choice",
    icon: "voucher",
    choices: (c) => [
      { id: "shop-15", title: `15% off the ${c} fan shop` },
      { id: "partner-15", title: "15% off a partner product (mobile plan, drinks, sportswear)" },
    ],
  },
  {
    id: "ladder-10000",
    points: 10_000,
    level: "Gold",
    name: "Gold I",
    title: () => "One free partner product",
    icon: "voucher",
    choices: () => [
      { id: "data-10gb", title: "10 GB mobile data" },
      { id: "drink-pack", title: "Drink pack" },
      { id: "snack", title: "Stadium snack voucher" },
    ],
  },
  {
    id: "ladder-16000",
    points: 16_000,
    level: "Gold",
    name: "Gold",
    title: () => "30% off the fan shop and partner products, plus one reward",
    icon: "ticket",
    choices: (c) => [
      { id: "home-ticket", title: "1 home ticket", note: TICKET_DRAW },
      { id: "scarf", title: `${c} home scarf` },
      { id: "partner-product", title: "Free partner product" },
      { id: "companion-ticket", title: "Free companion ticket" },
    ],
    benefits: ["24-hour priority ticket presale"],
  },
  {
    id: "ladder-28000",
    points: 28_000,
    level: "Platinum",
    name: "Platinum",
    title: () => "50% off one partner product (up to 500 zł, once per season), plus one reward",
    icon: "signed",
    choices: () => [
      { id: "signed-shirt", title: "Signed shirt", note: LIMITED_DRAW },
      { id: "vip-seat", title: "1 VIP seat", note: LIMITED_DRAW },
      { id: "national-ticket", title: "National team ticket (friendly, U21 or women's national team)", note: TICKET_DRAW },
      { id: "companion-ticket", title: "Free companion ticket" },
    ],
    benefits: ["Stadium tour", "Pitch-side warm-up", "Draw for a child to walk out with the players", "Exclusive behind-the-scenes content"],
  },
];

export const LADDER_NOTE = "A typical match earns ~700 points. Silver in a few months, Gold by mid-season, Platinum for the full year.";

/** The fan's place on the ladder: the highest step reached (its level and name), and the next step up. */
export function seasonTier(points: number): { level: Level | null; name: string | null; next: LadderStep | null } {
  const reached = LADDER.filter((s) => points >= s.points);
  const top = reached[reached.length - 1] ?? null;
  return { level: top?.level ?? null, name: top?.name ?? null, next: LADDER.find((s) => points < s.points) ?? null };
}
