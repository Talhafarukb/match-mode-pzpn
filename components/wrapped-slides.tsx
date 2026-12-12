"use client";

import { useState } from "react";
import type { BoardRow, FanMatch, FanSummary } from "@/lib/service";
import { team } from "@/lib/teams";
import type { WrappedStory } from "@/lib/wrapped";
import type { wrappedFacts } from "@/lib/wrapped-default";
import { CountUp, DrawingLegend, FocusDial, In, MatchDrawing, RankLadder, Tally, geometry, minuteAt } from "./wrapped-art";
import { Clip, eventKind } from "./match-ui";
import { PlayIcon, useSlide, type Slide } from "./wrapped-player";
import { Segmented, TeamBadge, fmt } from "./ui";

/*
  The slides, built from the fan's data. Each one is a flat colour field with type as the image.
  A slide whose data is missing is left out rather than shown empty.
*/

type Facts = ReturnType<typeof wrappedFacts>;
type Card = WrappedStory["cards"][number];

const BLEED = "translate-y-[calc(92px+0.13em)]"; // pushes a giant numeral past the bottom edge of the slide

/** Wrapped counts finished matches only, so a match in progress does not move its numbers. */
export function finishedPoints(summary: FanSummary): number {
  return summary.matches.filter((m) => m.finished).reduce((total, m) => total + m.score.points, 0);
}

function Score({ m, score }: { m: { homeId: string; awayId: string }; score: [number, number] }) {
  return (
    <>
      {team(m.homeId).name} <span className="num">{score[0]}:{score[1]}</span> {team(m.awayId).name}
    </>
  );
}

/** "87 min" -> big "87", small "min". Anything else is shown as written. */
function splitStat(stat: string): { big: string; small: string } {
  const m = stat.trim().match(/^([#+-]?[\d.,:]+%?)\s*(.*)$/);
  return m ? { big: m[1], small: m[2] } : { big: stat, small: "" };
}

/** Story cards are matched to the drawn slides by what they are about; the rest get a slide of their own. Mutates `cards`. */
function sortCards(cards: Card[]) {
  const take = (re: RegExp) => {
    const i = cards.findIndex((c) => re.test(c.kicker));
    return i >= 0 ? cards.splice(i, 1)[0] : null;
  };
  return {
    pickups: take(/pick|phone/i),
    longest: take(/longest|stretch|unbroken|run/i),
    minutes: take(/eyes|minute|watch|focus/i),
    finish: take(/finish|rank|place|position/i),
    rest: cards,
  };
}

// --- Slides ----------------------------------------------------------------------

function TitleSlide({ story, summary, facts }: { story: WrappedStory; summary: FanSummary; facts: Facts }) {
  const club = team(summary.fan.teamId);
  const only = facts.played === 1 ? facts.finished[0] : null;
  return (
    <div className="flex h-full flex-col justify-between text-white">
      <In className="flex items-baseline justify-between gap-6">
        <p className="eyebrow text-white">Match Mode · Wrapped</p>
        <p className="eyebrow text-white">{facts.played === 1 ? "1 finished match" : `${facts.played} finished matches`}</p>
      </In>
      <In step={1}>
        <h2 className="display max-w-[15ch] text-[10.6cqw] leading-[0.84]">{story.headline}</h2>
      </In>
      <In step={2} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-[1.8cqw] border-t-2 border-white pt-[3cqh]">
        <TeamBadge teamId={club.id} size={64} />
        <div className="min-w-0">
          <p className="display truncate text-[3.4cqw] leading-none">{summary.fan.name}</p>
          <p className="mt-1.5 truncate text-[max(13px,1.25cqw)] text-white">
            {club.name}
            {only ? ` · ${only.competition}, ${only.title}` : ""}
          </p>
        </div>
      </In>
    </div>
  );
}

function MinutesSlide({ facts, caption }: { facts: Facts; caption: string }) {
  return (
    <div className="grid h-full grid-cols-12 gap-x-[2cqw]">
      <div className="col-span-7 flex min-w-0 flex-col justify-between">
        <In>
          <p className="eyebrow text-brand-soft">Eyes on the pitch</p>
          <p className="mt-[2.4cqh] max-w-[30ch] text-[max(13px,1.55cqw)] leading-snug text-chalk">{caption}</p>
        </In>
        <In step={1}>
          <p className={`num flex items-start font-bold leading-[0.74] text-chalk ${BLEED}`}>
            <CountUp value={facts.focusedMin} className="text-[min(50cqh,40cqw)] tracking-[-0.02em]" />
            <span className="display ml-[1.4cqw] mt-[1cqh] text-[5.4cqw] text-brand-soft">min</span>
          </p>
        </In>
      </div>
      <div className="col-span-5 flex items-center justify-center">
        <In step={2} className="relative aspect-square w-[min(64cqh,38cqw)]">
          <FocusDial matches={facts.finished} pct={facts.focusPct} />
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <p className="num text-[5.6cqw] font-bold leading-none text-chalk">
                <CountUp value={facts.focusPct} delay={420} />%
              </p>
              <p className="eyebrow mt-[1cqh]">of {fmt(facts.playMin)} min played</p>
            </div>
          </div>
        </In>
      </div>
    </div>
  );
}

function TimelineSlide({ facts, caption }: { facts: Facts; caption: string | null }) {
  const many = facts.finished.length > 1;
  if (many) {
    const rows = facts.finished.slice(-4);
    return (
      <div className="flex h-full flex-col text-ink">
        <In className="flex items-end justify-between gap-8">
          <div>
            <p className="eyebrow text-ink/75">{rows.length < facts.finished.length ? `Your last ${rows.length} matches` : "Your matches"}, drawn</p>
            <h2 className="display mt-[1.6cqh] text-[4.4cqw]">Every minute you watched</h2>
          </div>
          <DrawingLegend />
        </In>
        <div className="flex flex-1 flex-col justify-center gap-[4cqh]">
          {rows.map((m, i) => (
            <In key={m.matchId} step={1 + i}>
              <p className="mb-[1cqh] flex justify-between gap-6 text-[max(13px,1.25cqw)] font-medium">
                <span className="truncate">
                  <Score m={m} score={m.finalScore} />
                </span>
                <span className="num shrink-0 text-ink/75">{m.score.focusPct}% watched</span>
              </p>
              <MatchDrawing m={m} size="sm" delay={200 + i * 120} />
            </In>
          ))}
        </div>
      </div>
    );
  }
  const m = facts.finished[0];
  const g = geometry(m);
  return (
    <div className="flex h-full flex-col text-ink">
      <In className="flex items-start justify-between gap-8">
        <div className="min-w-0">
          <p className="eyebrow text-ink/75">
            Your match, drawn · {m.competition} · {m.venue === "stadium" ? "From the stadium" : "From home"}
          </p>
          <h2 className="display mt-[1.6cqh] text-[5.2cqw] leading-[0.9]">
            <Score m={m} score={m.finalScore} />
          </h2>
        </div>
      </In>
      <div className="flex flex-1 flex-col justify-center">
        <MatchDrawing m={m} delay={260} />
      </div>
      <In step={3} className="flex items-end justify-between gap-10">
        <div className="min-w-0">
          <dl className="flex gap-[4cqw]">
            <div>
              <dd className="num text-[4.2cqw] font-bold leading-none">
                {fmt(facts.focusedMin)}
                <span className="text-ink/45">/{fmt(facts.playMin)}</span>
              </dd>
              <dt className="eyebrow mt-[1cqh] text-ink/75">Minutes watched</dt>
            </div>
            <div>
              <dd className="num text-[4.2cqw] font-bold leading-none">
                {g.pickups.length === 0 ? "None" : g.pickups.length > 4 ? g.pickups.length : g.pickups.map((p) => minuteAt(g.plays, p)).join(" ")}
              </dd>
              <dt className="eyebrow mt-[1cqh] text-ink/75">{g.pickups.length > 4 ? "Pick-ups" : g.pickups.length === 1 ? "The phone came out" : "Phone out"}</dt>
            </div>
          </dl>
          {caption ? <p className="mt-[2cqh] max-w-[52ch] text-[max(13px,1.15cqw)] leading-snug text-ink/80">{caption}</p> : null}
        </div>
        <div className="mb-[76px] shrink-0">
          <DrawingLegend />
        </div>
      </In>
    </div>
  );
}

function PickupsSlide({ facts, caption }: { facts: Facts; caption: string }) {
  const single = facts.played === 1 ? geometry(facts.finished[0]) : null;
  const when = single ? single.pickups.map((p) => minuteAt(single.plays, p)) : [];
  return (
    <div className="grid h-full gap-x-[8.8cqw]" style={{ gridTemplateColumns: "calc(50cqw - 8.8cqw) minmax(0,1fr)" }}>
      <div className="flex min-w-0 flex-col justify-between">
        <In>
          <p className="eyebrow text-brand-soft">Phone pick-ups</p>
          <p className="mt-[2.4cqh] max-w-[26ch] text-[max(13px,1.55cqw)] leading-snug text-chalk">{caption}</p>
        </In>
        <In step={1}>
          <p className={`num font-bold leading-[0.74] text-chalk ${BLEED}`}>
            <CountUp value={facts.pickups} className="text-[min(62cqh,40cqw)] tracking-[-0.02em]" />
          </p>
        </In>
      </div>
      <div className="flex min-w-0 flex-col justify-between text-white">
        <In>
          <p className="eyebrow text-white">{facts.pickups === 0 ? "Not once" : facts.pickups === 1 ? "One look down" : "Every look down"}</p>
        </In>
        <div className="flex flex-1 items-end pb-[4cqh] pt-[5cqh]">
          {facts.pickups > 0 ? (
            <Tally count={facts.pickups} />
          ) : (
            <In step={1}>
              <p className="display text-[8cqw] leading-[0.84]">Phone stayed in the pocket</p>
            </In>
          )}
        </div>
        <In step={3} className="mb-[84px] grid grid-cols-2 gap-x-[3cqw] border-t-2 border-white pt-[2.4cqh]">
          {when.length > 0 && when.length <= 6 ? (
            <div>
              <p className="eyebrow text-white">When</p>
              <p className="num mt-[1cqh] text-[3.6cqw] font-bold leading-none">{when.join(" ")}</p>
            </div>
          ) : (
            <div>
              <p className="eyebrow text-white">Matches</p>
              <p className="num mt-[1cqh] text-[3.6cqw] font-bold leading-none">{facts.played}</p>
            </div>
          )}
          <div>
            <p className="eyebrow text-white">Points lost</p>
            <p className="num mt-[1cqh] text-[3.6cqw] font-bold leading-none">{facts.penalty > 0 ? `−${fmt(facts.penalty)}` : "0"}</p>
          </div>
        </In>
      </div>
    </div>
  );
}

function CardSlide({ card }: { card: Card }) {
  const { big, small } = splitStat(card.stat);
  const long = big.length > 4;
  return (
    <div className="grid h-full grid-cols-12 gap-x-[2cqw]">
      <div className="col-span-8 flex min-w-0 flex-col justify-between">
        <In>
          <p className="eyebrow text-brand-soft">{card.kicker}</p>
          <p className="mt-[2.4cqh] max-w-[34ch] text-[max(13px,1.55cqw)] leading-snug text-chalk">{card.body}</p>
        </In>
        <In step={1}>
          <p className={`num flex items-baseline font-bold leading-[0.74] text-chalk ${BLEED}`}>
            <span className={long ? "text-[18cqw]" : "text-[min(46cqh,34cqw)]"}>{big}</span>
            {small ? <span className="display ml-[1.2cqw] text-[5cqw] text-brand-soft">{small}</span> : null}
          </p>
        </In>
      </div>
    </div>
  );
}

function FanTypeSlide({ story }: { story: WrappedStory }) {
  return (
    <div className="flex h-full flex-col justify-between text-ink">
      <In>
        <p className="eyebrow text-ink/75">Your fan type</p>
        <span className="wr-x mt-[2cqh] block h-[1.2cqh] w-[10cqw] bg-brand" style={{ animationDelay: "300ms" }} />
      </In>
      <In step={1}>
        <h2 className="display max-w-[11ch] text-[11.5cqw] leading-[0.82]">{story.fanType.name}</h2>
      </In>
      <div className="grid grid-cols-12 gap-x-[2cqw]">
        <In step={2} className="col-span-6 col-start-1 mb-[76px]">
          <p className="text-[max(13px,1.6cqw)] leading-snug text-ink/85">{story.fanType.description}</p>
        </In>
      </div>
    </div>
  );
}

function MomentSlide({ moments, story }: { moments: FanMatch[]; story: WrappedStory }) {
  const { clipOpen, setClipOpen } = useSlide();
  const [idx, setIdx] = useState(0);
  const m = moments[Math.min(idx, moments.length - 1)];
  const f = m.favourite!;
  const canPlay = !!f.youtubeId && f.clipStart !== null && f.clipEnd !== null;
  const scorer = team(f.teamId);
  return (
    <div className="grid h-full grid-cols-12 items-center gap-x-[3cqw]">
      <div className="col-span-4 flex min-w-0 flex-col">
        <In>
          <p className="eyebrow text-brand-soft">The moment you picked</p>
        </In>
        <In step={1}>
          <p className="num mt-[2cqh] text-[13cqw] font-bold leading-[0.8] text-gold">{f.minuteLabel}</p>
        </In>
        <In step={2}>
          <h2 className="display mt-[3cqh] text-[3.8cqw] leading-[0.88] text-chalk">{f.player}</h2>
          <p className="eyebrow mt-[1.4cqh] text-chalk">
            {eventKind(f.type)} · {scorer.name}
          </p>
          <p className="mt-[2.6cqh] border-t border-white/20 pt-[2cqh] text-[max(13px,1.3cqw)] text-chalk">
            <Score m={m} score={f.scoreAfter} /> <span className="text-mute">after it</span>
          </p>
        </In>
        {story.favouriteMoment && moments.length === 1 ? (
          <In step={3}>
            <p className="mt-[2cqh] line-clamp-4 text-[max(13px,1.1cqw)] leading-relaxed text-mute">{story.favouriteMoment}</p>
          </In>
        ) : null}
      </div>
      <In step={2} className="pointer-events-auto col-span-8 flex min-w-0 flex-col gap-3 pb-[40px]">
        {moments.length > 1 ? (
          <Segmented
            label="Choose a moment"
            value={m.matchId}
            onChange={(id) => {
              setIdx(moments.findIndex((x) => x.matchId === id));
              setClipOpen(false);
            }}
            options={moments.map((x) => ({ value: x.matchId, label: `${x.favourite!.minuteLabel} ${x.favourite!.player}` }))}
          />
        ) : null}
        {canPlay && clipOpen ? (
          <div className="fade flex flex-col gap-3">
            <Clip youtubeId={f.youtubeId!} start={f.clipStart!} end={f.clipEnd!} title={f.title} />
            <button
              type="button"
              onClick={() => setClipOpen(false)}
              className="h-10 self-start px-1 font-mono text-[11px] uppercase tracking-[0.14em] text-mute transition duration-150 hover:text-chalk active:scale-[0.98]"
            >
              Close the clip
            </button>
          </div>
        ) : canPlay ? (
          <button
            type="button"
            onClick={() => setClipOpen(true)}
            aria-label={`Play the clip: ${f.title}`}
            className="group relative grid aspect-video w-full place-items-center bg-pitch outline-offset-4 transition-colors duration-150 ease-snap hover:bg-turf active:scale-[0.99]"
          >
            <span className="flex flex-col items-center gap-[2.4cqh]">
              <span className="grid h-[7cqw] w-[7cqw] place-items-center rounded-full bg-brand text-white transition-transform duration-200 ease-snap group-hover:scale-105">
                <PlayIcon size={28} />
              </span>
              <span className="eyebrow text-chalk">Play the clip · {Math.round(f.clipEnd! - f.clipStart!)} s</span>
            </span>
            <span className="eyebrow absolute bottom-4 left-5 text-mute">From the match highlights</span>
          </button>
        ) : (
          <div className="grid aspect-video w-full place-items-center border border-dashed border-white/15">
            <p className="eyebrow">No clip for this moment</p>
          </div>
        )}
      </In>
    </div>
  );
}

function RankSlide({ summary, facts, rows, caption }: { summary: FanSummary; facts: Facts; rows: BoardRow[] | null; caption: string | null }) {
  const rank = summary.seasonRank!;
  const hasLadder = !!rows && rows.some((r) => r.isMe);
  const bm = facts.bestMatch;
  return (
    <div className="grid h-full grid-cols-12 gap-x-[3cqw] text-white">
      <div className="col-span-5 flex min-w-0 flex-col justify-between">
        <In>
          <p className="eyebrow text-white">Among real fans</p>
          <p className="mt-[2.4cqh] max-w-[26ch] text-[max(13px,1.55cqw)] leading-snug">
            Season ranking right now, out of {fmt(summary.seasonFans)} {summary.seasonFans === 1 ? "fan" : "fans"} who logged in and watched.
          </p>
        </In>
        <In step={1}>
          <p className={`num font-bold leading-[0.74] ${BLEED}`}>
            <CountUp value={rank} format={(n) => `#${Math.max(1, n)}`} className="text-[min(54cqh,30cqw)] tracking-[-0.02em]" />
          </p>
        </In>
      </div>
      <div className="col-span-7 flex min-w-0 flex-col justify-center pb-[40px]">
        {hasLadder ? <RankLadder rows={rows!} /> : null}
        {bm ? (
          <In step={4}>
            <p className="mt-[3cqh] max-w-[52ch] text-[max(13px,1.2cqw)] leading-snug">
              {caption ?? `In ${bm.title} you finished #${bm.rank} of ${fmt(bm.fans)}.`}
            </p>
          </In>
        ) : null}
      </div>
    </div>
  );
}

function PosterSlide({ story, summary, facts }: { story: WrappedStory; summary: FanSummary; facts: Facts }) {
  const { restart } = useSlide();
  const club = team(summary.fan.teamId);
  const mm = facts.moments[0] ?? null;
  const f = mm?.favourite ?? null;
  const numbers: { value: string; label: string }[] = [
    { value: fmt(facts.focusedMin), label: "Minutes, eyes on the pitch" },
    { value: String(facts.pickups), label: facts.pickups === 1 ? "Phone pick-up" : "Phone pick-ups" },
    summary.seasonRank !== null
      ? { value: `#${summary.seasonRank}`, label: `Of ${fmt(summary.seasonFans)} real fans` }
      : { value: fmt(finishedPoints(summary)), label: "Points" },
  ];
  return (
    <div className="grid h-full gap-x-[8.8cqw]" style={{ gridTemplateColumns: "calc(58cqw - 8.8cqw) minmax(0,1fr)" }}>
      <div className="flex min-w-0 flex-col justify-between text-ink">
        <In className="flex items-center gap-[1.4cqw]">
          <TeamBadge teamId={club.id} size={52} />
          <div className="min-w-0">
            <p className="eyebrow text-ink/75">Match Mode · Wrapped</p>
            <p className="mt-1 truncate text-[max(13px,1.15cqw)] font-medium">{club.name}</p>
          </div>
        </In>
        <In step={1}>
          <h2 className="display text-[9.6cqw] leading-[0.84]">{summary.fan.name}</h2>
        </In>
        <In step={2} className="grid grid-cols-3 border-t-2 border-ink">
          {numbers.map((n, i) => (
            <div key={n.label} className={`pt-[2cqh] ${i > 0 ? "border-l border-ink/20 pl-[1.6cqw]" : ""}`}>
              <p className="num text-[6.4cqw] font-bold leading-[0.82]">{n.value}</p>
              <p className="eyebrow mt-[1.2cqh] text-ink/75">{n.label}</p>
            </div>
          ))}
        </In>
        <In step={3} className="pointer-events-auto flex items-center gap-[2cqw]">
          <button
            type="button"
            onClick={restart}
            className="inline-flex h-11 shrink-0 items-center gap-2 bg-ink px-5 font-display text-lg font-semibold uppercase tracking-wide text-chalk transition duration-150 ease-snap hover:bg-rise active:scale-[0.98]"
          >
            <ReplayIcon />
            Watch again
          </button>
          <p className="min-w-0 text-[max(13px,1.1cqw)] leading-snug text-ink/80">{story.closing}</p>
        </In>
      </div>
      <div className="flex min-w-0 flex-col justify-between text-white">
        <In step={1}>
          <p className="eyebrow text-white">Fan type</p>
          <p className="display mt-[1.6cqh] text-[4.4cqw] leading-[0.86]">{story.fanType.name}</p>
        </In>
        {f && mm ? (
          <In step={3} className="mb-[84px]">
            <p className="eyebrow text-white">Your moment</p>
            <p className="num mt-[1.2cqh] text-[7cqw] font-bold leading-[0.8]">{f.minuteLabel}</p>
            <p className="display mt-[1.4cqh] text-[2.4cqw] leading-none">{f.player}</p>
            <p className="mt-[1cqh] text-[max(13px,1.1cqw)]">
              <Score m={mm} score={f.scoreAfter} />
            </p>
          </In>
        ) : null}
      </div>
    </div>
  );
}

function ReplayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" aria-hidden>
      <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5" />
    </svg>
  );
}

// --- The story -------------------------------------------------------------------

export function buildSlides({
  story,
  summary,
  facts,
  board,
}: {
  story: WrappedStory;
  summary: FanSummary;
  facts: Facts;
  board: BoardRow[] | null;
}): Slide[] {
  const cards = sortCards([...story.cards]);
  const slides: Slide[] = [];
  const push = (s: Slide) => slides.push(s);

  push({
    key: "title",
    label: story.headline,
    field: "brand",
    chrome: "light",
    content: <TitleSlide story={story} summary={summary} facts={facts} />,
  });

  push({
    key: "minutes",
    label: `${facts.focusedMin} minutes with eyes on the pitch, ${facts.focusPct}% of the play`,
    field: "ink",
    chrome: "light",
    content: <MinutesSlide facts={facts} caption={cards.minutes?.body ?? `${facts.focusPct}% of the ${fmt(facts.playMin)} minutes of play.`} />,
  });

  if (facts.finished.length > 0) {
    push({
      key: "timeline",
      label: facts.played === 1 ? `Your match, drawn: ${facts.finished[0].title}` : "Your matches, drawn",
      field: "chalk",
      chrome: "dark",
      content: <TimelineSlide facts={facts} caption={cards.longest?.body ?? null} />,
    });
  }

  push({
    key: "pickups",
    label: `Phone pick-ups: ${facts.pickups}`,
    field: ["ink", "brand"],
    chrome: "light",
    content: (
      <PickupsSlide
        facts={facts}
        caption={cards.pickups?.body ?? (facts.pickups === 0 ? "Not once." : `${facts.pickups} across ${facts.played === 1 ? "the match" : `${facts.played} matches`}.`)}
      />
    ),
  });

  cards.rest.forEach((c, i) =>
    push({ key: `card-${i}`, label: `${c.kicker}: ${c.stat}`, field: "ink", chrome: "light", content: <CardSlide card={c} /> }),
  );

  push({
    key: "type",
    label: `Your fan type: ${story.fanType.name}`,
    field: "chalk",
    chrome: "dark",
    content: <FanTypeSlide story={story} />,
  });

  if (facts.moments.length > 0) {
    const f = facts.moments[0].favourite!;
    push({
      key: "moment",
      label: `The moment you picked: ${f.minuteLabel}, ${f.title}`,
      field: "ink",
      chrome: "light",
      content: <MomentSlide moments={facts.moments} story={story} />,
    });
  }

  if (summary.seasonRank !== null) {
    push({
      key: "rank",
      label: `Season ranking: number ${summary.seasonRank} of ${summary.seasonFans}`,
      field: "brand",
      chrome: "light",
      content: <RankSlide summary={summary} facts={facts} rows={board} caption={cards.finish?.body ?? null} />,
    });
  }

  push({
    key: "poster",
    label: `${summary.fan.name}, ${story.fanType.name}. ${story.closing}`,
    field: ["chalk", "brand"],
    split: "58%",
    chrome: "dark",
    content: <PosterSlide story={story} summary={summary} facts={facts} />,
  });

  return slides;
}
