import { buildTimeline, eventAbs, minuteLabel, type Segment } from "./engine";
import { team } from "./teams";
import { MATCH_DATA } from "./match-data";

export type EventType = "goal" | "penalty_goal" | "own_goal" | "red_card" | "penalty_saved" | "penalty_missed";

export type MatchEventData = {
  id: string;
  minute: number;
  added?: number;
  type: EventType;
  teamId: string;
  player: string;
  scoreAfter: [number, number];
  /** Seconds into the highlights video. Null when the moment is not in the video. */
  clipStart: number | null;
  clipEnd: number | null;
};

export type MatchData = {
  id: string;
  competition: string;
  date: string;
  venue: string;
  homeId: string;
  awayId: string;
  finalScore: [number, number];
  note?: string;
  extraTime: boolean;
  video: { youtubeId: string; channel: string; title: string } | null;
  events: MatchEventData[];
};

export type MatchEvent = MatchEventData & { abs: number; minuteLabel: string; title: string };

export type Match = Omit<MatchData, "events"> & { events: MatchEvent[]; timeline: Segment[] };

function describe(ev: MatchEventData): string {
  const t = team(ev.teamId).name;
  switch (ev.type) {
    case "goal":
      return `${ev.player} scores for ${t}`;
    case "penalty_goal":
      return `${ev.player} scores from the spot for ${t}`;
    case "own_goal":
      return `Own goal by ${ev.player}, ${t} benefit`;
    case "red_card":
      return `Red card for ${ev.player} (${t})`;
    case "penalty_saved":
      return `${ev.player}'s penalty is saved (${t})`;
    case "penalty_missed":
      return `${ev.player} misses a penalty for ${t}`;
  }
}

export const MATCHES: Match[] = MATCH_DATA.map((m) => {
  const timeline = buildTimeline(m.extraTime);
  const events = m.events
    .map((e) => ({ ...e, abs: eventAbs(timeline, e), minuteLabel: minuteLabel(e), title: describe(e) }))
    .sort((a, b) => a.abs - b.abs);
  return { ...m, events, timeline };
});

export function getMatch(id: string): Match | undefined {
  return MATCHES.find((m) => m.id === id);
}

export function isGoal(type: EventType): boolean {
  return type === "goal" || type === "penalty_goal" || type === "own_goal";
}
