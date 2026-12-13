import type { FanMatch, FanSummary } from "./service";
import { team } from "./teams";
import type { WrappedStory } from "./wrapped";

/*
  The Wrapped every fan gets without AI: a deterministic story built only from FanSummary.
  Every number, match, player and score below is read from the data or computed from it.
  Same data in, same story out: no randomness, no clock.
*/

export type FanTypeId = "statue" | "late" | "drifter" | "terrace" | "glance" | "second-screen";

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** Small counts read better as words: "two pick-ups", but "14 pick-ups". */
function word(n: number): string {
  return n >= 0 && n < WORDS.length ? WORDS[n] : String(n);
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function num(n: number): string {
  return n.toLocaleString("en");
}

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th"}`;
}

const mins = (sec: number) => Math.round(sec / 60);

/** The numbers the story is written from, totalled over the fan's finished matches. */
export function wrappedFacts(summary: FanSummary) {
  const finished = summary.matches.filter((m) => m.finished);
  const focusedSec = finished.reduce((a, m) => a + m.score.focusedSec, 0);
  const playSec = finished.reduce((a, m) => a + m.score.playSec, 0);
  const longestMatch = finished.reduce<FanMatch | null>(
    (best, m) => (!best || m.score.longestStretchSec > best.score.longestStretchSec ? m : best),
    null,
  );
  const bestMatch = finished.reduce<FanMatch | null>((best, m) => (!best || m.rank < best.rank ? m : best), null);
  return {
    finished,
    played: finished.length,
    focusedMin: mins(focusedSec),
    playMin: mins(playSec),
    missedMin: Math.max(0, mins(playSec) - mins(focusedSec)),
    focusPct: finished.length === 1 ? finished[0].score.focusPct : playSec > 0 ? Math.round((focusedSec / playSec) * 100) : 0,
    pickups: finished.reduce((a, m) => a + m.score.pickups, 0),
    streakBonus: finished.reduce((a, m) => a + m.score.streakBonus, 0),
    cleanPeriods: finished.reduce((a, m) => a + m.score.cleanPeriods, 0),
    cleanBonus: finished.reduce((a, m) => a + m.score.cleanBonus, 0),
    stadium: finished.filter((m) => m.venue === "stadium").length,
    longestMatch,
    longestMin: longestMatch ? mins(longestMatch.score.longestStretchSec) : 0,
    bestMatch,
    moments: finished.filter((m) => m.favourite),
  };
}

type Facts = ReturnType<typeof wrappedFacts>;

/**
 * The fan type, decided in this order (first rule that matches wins), over all finished matches:
 *  1. statue         no pick-ups and at least 97% of the play watched
 *  2. late           no pick-ups, but under 97% watched (the gap can only be time before they settled in)
 *  3. drifter        under 60% of the play watched
 *  4. terrace        more than half the matches watched from the stadium, at most two pick-ups a match
 *  5. glance         at most two pick-ups a match
 *  6. second-screen  everything else: three or more pick-ups a match
 */
export function fanTypeOf(f: Facts): FanTypeId {
  const perMatch = f.played ? f.pickups / f.played : 0;
  if (f.pickups === 0 && f.focusPct >= 97) return "statue";
  if (f.pickups === 0) return "late";
  if (f.focusPct < 60) return "drifter";
  if (f.stadium * 2 > f.played && perMatch <= 2) return "terrace";
  if (perMatch <= 2) return "glance";
  return "second-screen";
}

function matchesPhrase(f: Facts): string {
  return f.played === 1 ? "" : ` across ${word(f.played)} matches`;
}

function fanTypeFor(id: FanTypeId, f: Facts): WrappedStory["fanType"] {
  const pk = `${word(f.pickups)} ${plural(f.pickups, "pick-up", "pick-ups")}`;
  switch (id) {
    case "statue":
      return {
        name: "The Statue",
        description: `You watched ${f.focusPct}% of the play${matchesPhrase(f)} and never once reached for the phone. Statues outside grounds move more than you did.`,
      };
    case "late":
      return {
        name: "The Late Arrival",
        description: `Not a single pick-up. The only minutes you lost were the ${f.missedMin} that went by before you were settled in, and once you were, you did not budge.`,
      };
    case "drifter":
      return {
        name: "The Drifter",
        description: `You were with the match for ${f.focusedMin} of its ${f.playMin} minutes, ${f.focusPct}%, with ${pk} along the way. The rest of it went on without you.`,
      };
    case "terrace": {
      const where =
        f.played === 1 ? "You watched from the stand" : `${cap(word(f.stadium))} of your ${word(f.played)} matches were watched from the stand`;
      return {
        name: "The Terrace Regular",
        description: `${where}, and the phone stayed in your pocket for ${f.focusPct}% of the play, ${pk} aside. Good seat, better habits.`,
      };
    }
    case "glance":
      return f.pickups === 1
        ? {
            name: "The One Glance",
            description: `One pick-up in ${f.focusedMin} watched minutes. Human, then, but only just.`,
          }
        : {
            name: "The Quick Glancer",
            description: `${cap(pk)}${matchesPhrase(f)}, each one quick, and ${f.focusPct}% of the play still had your full attention.`,
          };
    case "second-screen":
      return {
        name: "The Second Screen",
        description: `The phone asked ${word(f.pickups)} times and you answered every one. The match still got ${f.focusPct}% of you, which is most, if not all.`,
      };
  }
}

function headlineFor(id: FanTypeId, f: Facts): string {
  switch (id) {
    case "statue":
      return `${f.focusedMin} minutes and not one look down`;
    case "late":
      return "Late in, then not a flicker";
    case "drifter":
      return "Some of the match, some of the phone";
    case "terrace":
      return "In the stand, eyes on the pitch";
    case "glance":
      return f.pickups === 1 ? "One look down, the rest all football" : `${cap(word(f.pickups))} looks down, the rest all football`;
    case "second-screen":
      return `${num(f.pickups)} pick-ups and a match in between`;
  }
}

type Card = WrappedStory["cards"][number];

function longestCard(f: Facts): Card {
  const m = f.longestMatch!;
  const whole = m.score.longestStretchSec >= 0.97 * m.score.playSec;
  let body: string;
  if (whole) body = `That was all of ${m.title} in one unbroken go. Nothing in between.`;
  else if (f.longestMin >= 45) body = `Longer than a half without so much as a glance, in ${m.title}.`;
  else if (f.longestMin >= 20) body = `Your best run without the phone, in ${m.title}. A good spell, with a longer one still in you.`;
  else body = `Your best run without the phone, in ${m.title}. Short, but it is a start.`;
  return { kicker: "Longest stretch", stat: `${f.longestMin} min`, body };
}

function minutesCard(f: Facts): Card {
  const clean =
    f.cleanPeriods > 0
      ? ` ${cap(word(f.cleanPeriods))} ${plural(f.cleanPeriods, "period", "periods")} went by without a single pick-up, worth ${num(f.cleanBonus)} bonus points.`
      : " No period went by entirely clean, so there was no bonus this time.";
  return {
    kicker: "Eyes on the pitch",
    stat: `${num(f.focusedMin)} min`,
    body: `${f.focusPct}% of the ${num(f.playMin)} minutes of play${matchesPhrase(f)}.${clean}`,
  };
}

function pickupsCard(f: Facts): Card {
  let body: string;
  // Pauses never cost points; they only start the streak again. Say so, never "penalty".
  if (f.pickups === 0) body = "Not once. Whatever lit up in your pocket is still waiting for you.";
  else if (f.pickups === 1) body = "Just the one pause. Your streak started again, and so did you.";
  else if (f.pickups <= 3) body = `${cap(word(f.pickups))} pauses, each one starting your streak again. The match got the rest of you.`;
  else body = `You paused ${word(f.pickups)} times. Each pause starts the streak again; next time, see how long one run can go.`;
  return { kicker: "Phone pick-ups", stat: String(f.pickups), body };
}

function finishCard(f: Facts): Card {
  const m = f.bestMatch!;
  let tail: string;
  if (m.rank === 1) tail = "Nobody watched it better.";
  else if (m.rank <= 3) tail = "A podium finish.";
  else tail = `${num(m.fans - m.rank)} ${plural(m.fans - m.rank, "fan", "fans")} finished below you.`;
  return { kicker: "Best finish", stat: `#${m.rank}`, body: `Out of ${num(m.fans)} fans in ${m.title}. ${tail}` };
}

function cardsFor(id: FanTypeId, f: Facts): Card[] {
  // Lead with the number that best explains the fan type.
  switch (id) {
    case "statue":
      // One unbroken stretch is the same number as the minutes watched: say it once.
      return f.longestMin === f.focusedMin
        ? [longestCard(f), pickupsCard(f), finishCard(f)]
        : [longestCard(f), minutesCard(f), pickupsCard(f), finishCard(f)];
    case "late":
    case "terrace":
      return [longestCard(f), minutesCard(f), pickupsCard(f), finishCard(f)];
    case "glance":
      return [pickupsCard(f), longestCard(f), minutesCard(f), finishCard(f)];
    case "drifter":
    case "second-screen":
      return [minutesCard(f), pickupsCard(f), longestCard(f), finishCard(f)];
  }
}

function minutePhrase(ev: { minute: number; added?: number; minuteLabel: string }): string {
  return ev.added ? `stoppage time (${ev.minuteLabel})` : `the ${ordinal(ev.minute)} minute`;
}

function momentSentence(m: FanMatch, clubId: string, first: boolean): string {
  const f = m.favourite!;
  const score = f.scoreAfter.join("-");
  const club = team(clubId).name;
  const clubPlayed = m.title.includes(club);
  const lead = first ? "You picked" : "Then";
  const when = minutePhrase(f);
  switch (f.type) {
    case "goal":
    case "penalty_goal": {
      const kind = f.type === "penalty_goal" ? "penalty" : "goal";
      const s = `${lead} ${f.player}'s ${kind} in ${when}, the one that made it ${score} in ${m.title}.`;
      if (!first) return s;
      if (f.teamId === clubId) return `${s} A ${club} goal, so no surprises there.`;
      if (clubPlayed) return `${s} Choosing one against ${club} takes a generous heart.`;
      return `${s} A neutral's pick, and a fair one.`;
    }
    case "own_goal": {
      const s = `${lead} ${f.player}'s own goal in ${when}, ${score} in ${m.title}.`;
      if (!first) return s;
      return clubPlayed && f.teamId !== clubId ? `${s} Not a pretty one, but it counted for ${club}.` : `${s} Not the prettiest, but it is honest.`;
    }
    case "penalty_saved":
    case "penalty_missed": {
      const what = f.type === "penalty_saved" ? "saved" : "missed";
      const s = `${lead} ${f.player}'s ${what} penalty in ${when}, with the score at ${score} in ${m.title}.`;
      if (!first) return s;
      return f.teamId === clubId
        ? `${s} Picking the penalty your own side did not score is a brave call.`
        : `${s} A goal that never was can be the best moment of the lot.`;
    }
    case "red_card": {
      const s = `${lead} ${f.player}'s red card in ${when}, with the score at ${score} in ${m.title}.`;
      return first ? `${s} Not everyone's idea of a highlight.` : s;
    }
  }
}

function favouriteFor(f: Facts, clubId: string): string {
  if (f.moments.length === 0) return "";
  const lines = f.moments.slice(0, 3).map((m, i) => momentSentence(m, clubId, i === 0));
  if (f.moments.length > 3) lines.push(`And ${word(f.moments.length - 3)} more after that.`);
  return lines.join(" ");
}

function closingFor(id: FanTypeId, f: Facts): string {
  // The closing slide shows season points and rank beside this line, so the line looks ahead instead of repeating them.
  switch (id) {
    case "statue":
      return f.played === 1 ? "Same again next match. No pressure." : "Same again next match. You know how by now.";
    case "late":
      return "Next time, be in your seat for kick-off and see what that does.";
    case "drifter":
      return "Next match, leave the phone in the other room. The football will still be there.";
    case "terrace":
      return "Same seat next time, and the phone stays in the pocket. See you in the stand.";
    case "glance":
      return f.pickups === 1 ? "One pick-up. Next time, see if you can make it none." : "Next time, see if you can get through a half with none.";
    case "second-screen":
      return `Next match, try halving those ${num(f.pickups)} pick-ups. Whatever was on it can wait ninety minutes.`;
  }
}

/** A complete Wrapped from the data alone. Call only when the fan has at least one finished match. */
export function defaultStory(summary: FanSummary): WrappedStory {
  const f = wrappedFacts(summary);
  if (f.played === 0) throw new Error("defaultStory needs at least one finished match.");
  const id = fanTypeOf(f);
  return {
    headline: headlineFor(id, f),
    fanType: fanTypeFor(id, f),
    cards: cardsFor(id, f),
    favouriteMoment: favouriteFor(f, summary.fan.teamId),
    closing: closingFor(id, f),
  };
}
