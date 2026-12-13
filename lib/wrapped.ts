import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { db } from "./db";
import { fanSummary, type Fan, type FanSummary } from "./service";
import { team } from "./teams";

const WrappedSchema = z.object({
  headline: z.string().describe("At most 8 words. The fan's season in one line."),
  fanType: z.object({
    name: z.string().describe("A 2-4 word nickname for the kind of fan this is, based on the numbers."),
    description: z.string().describe("One or two sentences explaining the nickname, citing their numbers."),
  }),
  cards: z
    .array(
      z.object({
        kicker: z.string().describe("2-3 word label, e.g. 'Longest stretch'."),
        stat: z.string().describe("The headline number for this card, copied from the data, e.g. '87 min'."),
        body: z.string().describe("One or two sentences about what that number says."),
      }),
    )
    .describe("3 or 4 cards, each built on a different number from the data."),
  favouriteMoment: z.string().describe("Two or three sentences about the favourite moment(s) the fan picked. Empty string if they picked none."),
  closing: z.string().describe("One short sign-off line that looks ahead to the next match."),
});

export type WrappedStory = z.infer<typeof WrappedSchema>;
export type StoredWrapped = { story: WrappedStory; createdAt: number; basis: string };

/** Where the story on screen came from: built from the data, or written by Claude. */
export type WrappedSource = "default" | "ai";

/** GET /api/wrapped. `story` is null only when the fan has no finished match yet. */
export type WrappedResponse = {
  summary: FanSummary;
  story: WrappedStory | null;
  source: WrappedSource | null;
  createdAt: number | null;
  /** True when Claude wrote a story earlier but the fan has played since, so the default is shown instead. */
  stale: boolean;
};

/** POST /api/wrapped. */
export type RewriteResponse = { story: WrappedStory; source: "ai"; createdAt: number };

const SYSTEM = `You write a football fan's personal "Wrapped": a short, shareable look back at how they watched their matches.

The fan uses Match Mode, which rewards watching a match without touching the phone: "We reward attention, we don't compete for it." Points only ever go up. Picking up the phone pauses the clock and restarts the streak; it never costs points, so never describe anything as a penalty, a cost or points lost. The data you get is everything known about them. Every number, match, player and score you mention must come from that data. If something is not in the data, leave it out; never invent a match, a scoreline or a statistic.

Write to the fan as "you". The voice is a friend who also loves football: warm, specific, a little dry, never gushing. Plain words, British football vocabulary (match, pitch, stoppage time). Keep every field short enough to read on one phone screen.`;

/** A short fingerprint of the data a story was written from, so the UI can tell when it is stale. */
export function basisOf(summary: FanSummary): string {
  return summary.matches
    .filter((m) => m.finished)
    .map((m) => `${m.matchId}:${m.score.points}:${m.favourite?.id ?? "-"}`)
    .join("|");
}

function factsFor(summary: FanSummary) {
  return {
    name: summary.fan.name,
    club: team(summary.fan.teamId).name,
    seasonPoints: summary.seasonPoints,
    seasonRank: summary.seasonRank,
    fansInRanking: summary.seasonFans,
    matchesCompleted: summary.completed,
    bestStreak: summary.bestStreak,
    matches: summary.matches
      .filter((m) => m.finished)
      .map((m) => ({
        match: m.title,
        competition: m.competition,
        date: m.date,
        watchedFrom: m.venue,
        verifiedMatch: m.verified,
        points: m.score.points,
        rank: m.rank,
        fansInMatch: m.fans,
        focusedMinutes: Math.round(m.score.focusedSec / 60),
        focusPercent: m.score.focusPct,
        longestUnbrokenMinutes: Math.round(m.score.longestStretchSec / 60),
        phonePauses: m.score.pickups,
        cleanHalves: m.score.cleanPeriods,
        streakBonusPoints: m.score.streakBonus,
        favouriteMoment: m.favourite
          ? { minute: m.favourite.minuteLabel, what: m.favourite.title, scoreAfter: m.favourite.scoreAfter.join("-") }
          : null,
      })),
  };
}

export function loadWrapped(fanId: string): StoredWrapped | null {
  const r = db().prepare("SELECT payload, created_at FROM wrapped WHERE fan_id = ?").get(fanId) as
    | { payload: string; created_at: number }
    | undefined;
  if (!r) return null;
  const p = JSON.parse(r.payload) as { story: WrappedStory; basis: string };
  return { story: p.story, basis: p.basis, createdAt: r.created_at };
}

export type WrappedResult = { ok: true; wrapped: StoredWrapped } | { ok: false; status: number; error: string };

export async function generateWrapped(fan: Fan): Promise<WrappedResult> {
  const summary = fanSummary(fan, (id) => team(id).name);
  if (!summary.matches.some((m) => m.finished)) {
    return { ok: false, status: 409, error: "Finish a match in Match Mode first." };
  }

  try {
    // Credentials come from the environment: ANTHROPIC_API_KEY or an `ant auth login` profile.
    const client = new Anthropic();
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      output_config: { effort: "medium", format: betaZodOutputFormat(WrappedSchema) },
      messages: [
        {
          role: "user",
          content: `Write the Wrapped for this fan.\n\n<fan_data>\n${JSON.stringify(factsFor(summary), null, 2)}\n</fan_data>`,
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      return { ok: false, status: 502, error: "Claude declined to write this one. Try again." };
    }
    const story = response.parsed_output;
    if (!story) return { ok: false, status: 502, error: "Claude's answer could not be read. Try again." };

    const stored: StoredWrapped = { story, basis: basisOf(summary), createdAt: Date.now() };
    db()
      .prepare(
        `INSERT INTO wrapped (fan_id, payload, created_at) VALUES (?, ?, ?)
         ON CONFLICT (fan_id) DO UPDATE SET payload = excluded.payload, created_at = excluded.created_at`,
      )
      .run(fan.id, JSON.stringify({ story, basis: stored.basis }), stored.createdAt);
    return { ok: true, wrapped: stored };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return { ok: false, status: 503, error: "Claude rejected the credentials. Check ANTHROPIC_API_KEY or run `ant auth login`." };
    }
    if (error instanceof Anthropic.RateLimitError) {
      return { ok: false, status: 429, error: "Claude is rate limited right now. Try again in a minute." };
    }
    if (error instanceof Anthropic.APIConnectionError) {
      return { ok: false, status: 503, error: "Could not reach Claude. Check the network connection." };
    }
    if (error instanceof Anthropic.APIError) {
      return { ok: false, status: 502, error: `Claude returned an error (${error.status ?? "unknown"}).` };
    }
    // Anything else at this point is almost always missing credentials.
    return {
      ok: false,
      status: 503,
      error: "The AI is not connected yet. Run `ant auth login`, or put ANTHROPIC_API_KEY in .env.local, then restart the app.",
    };
  }
}
