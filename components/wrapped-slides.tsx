"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import type { BoardRow, FanMatch, FanSummary } from "@/lib/service";
import { team } from "@/lib/teams";
import type { WrappedStory } from "@/lib/wrapped";
import type { wrappedFacts } from "@/lib/wrapped-default";
import { CountUp, DrawingLegend, MatchDrawing, RankLadder, geometry, minuteAt } from "./wrapped-art";
import { Clip, eventKind } from "./match-ui";
import { PlayIcon, useSlide, type Slide } from "./wrapped-player";
import { shareCardAlt, useShareCard, type ShareData } from "./wrapped-share";
import {
  CrestPlaceholder,
  CrossedPhone,
  HandBall,
  Mascot,
  Note,
  OpArtPitch,
  Paper,
  Scarf,
  ScribbleArrow,
  ScribbleCircle,
  SeasonStamp,
  StampBox,
  Tape,
  Ticket,
  tornEdges,
} from "./wrapped-zine";
import { fmt } from "./ui";

/*
  The slides, built from the fan's data, laid out like pages of a 90s matchday programme. Each one reads
  on a phone held upright and on a wide screen: one column by default, two from a 48rem-wide stage.
  A slide whose data is missing is left out rather than shown empty.
*/

type Facts = ReturnType<typeof wrappedFacts>;
type Card = WrappedStory["cards"][number];
export type VenueSplit = { stadium: { fans: number; average: number }; home: { fans: number; average: number } };

const shadow = (c: string): CSSProperties => ({ ["--z-shadow" as string]: c });
const stroke = (c: string): CSSProperties => ({ ["--z-stroke" as string]: c });

/** Wrapped counts finished matches only, so a match in progress does not move its numbers. */
export function finishedPoints(summary: FanSummary): number {
  return summary.matches.filter((m) => m.finished).reduce((total, m) => total + m.score.points, 0);
}

function Score({ m, score }: { m: { homeId: string; awayId: string }; score: [number, number] }) {
  return (
    <>
      {team(m.homeId).name} <span className="tabular-nums">{score[0]}:{score[1]}</span> {team(m.awayId).name}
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

/** Small typewritten label above a headline. */
function Kicker({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`z-type text-[max(13px,min(1.35cqw,2.2cqh))] font-bold uppercase tracking-[0.14em] ${className}`}>{children}</p>;
}

/** Body copy in the typewriter face. */
function Typed({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`z-type text-[max(14px,min(1.5cqw,2.6cqh))] leading-snug ${className}`}>{children}</p>;
}

// --- 1. Cover -------------------------------------------------------------------------

function CoverSlide({ story, summary, facts }: { story: WrappedStory; summary: FanSummary; facts: Facts }) {
  const club = team(summary.fan.teamId);
  return (
    <div className="relative flex h-full flex-col justify-between gap-4 text-white">
      {/* The op-art centre circle, bleeding off the right edge, clear of the player's controls. */}
      <div
        aria-hidden
        className="absolute bottom-[4%] right-[calc(-1*max(18px,4.4cqw))] aspect-square w-[44cqw] translate-x-[30%] overflow-hidden rounded-full border-[3px] border-coal @3xl:bottom-auto @3xl:top-[2%] @3xl:w-[min(64cqh,38cqw)] @3xl:translate-x-[22%]"
      >
        <OpArtPitch className="h-full w-full" />
      </div>

      <Paper className="flex items-start justify-between gap-4">
        <div>
          <Kicker>Match Mode · Wrapped</Kicker>
          <Kicker className="mt-1 text-white/85">{facts.played === 1 ? "1 finished match" : `${facts.played} finished matches`}</Kicker>
        </div>
        <SeasonStamp size={110} color="#d4a72c" fill="#7f1416" className="-mr-2 -mt-2 shrink-0 @3xl:hidden" />
      </Paper>

      <Paper step={1} className="relative">
        <h2 className="leading-none">
          <span lang="pl" className="z-display z-outline block text-[min(15cqw,17cqh)]" style={stroke("#f3ece0")}>
            Twój sezon
          </span>
          <span className="z-display z-stamp block text-[min(12.4cqw,14cqh)]" style={shadow("#1a1a1a")}>
            Your season
          </span>
        </h2>
        <p className="z-type mt-[2cqh] max-w-[34ch] text-[max(15px,min(1.7cqw,2.8cqh))] font-bold leading-snug text-oldgold">{story.headline}</p>
        <SeasonStamp size={170} color="#d4a72c" fill="#7f1416" step={1} className="absolute right-[2%] top-[-6%] hidden @3xl:block" />
      </Paper>

      <div className="relative flex items-end gap-[clamp(10px,2cqw,24px)]">
        <Paper step={2} rot={3} className="shrink-0">
          <CrestPlaceholder teamId={club.id} size={70} className="@3xl:hidden" />
          <CrestPlaceholder teamId={club.id} size={104} className="hidden @3xl:block" />
        </Paper>
        <Paper step={3} rot={-2.5} className="relative min-w-0 max-w-full bg-paper px-[clamp(14px,2cqw,26px)] pb-3 pt-4 text-coal shadow-[6px_6px_0_#1a1a1a]">
          <Tape className="-left-5 -top-2" />
          <Tape className="-right-6 -top-1" rot={10} />
          <p className="z-display truncate text-[min(7.2cqw,8.4cqh)]">{summary.fan.name}</p>
          <p className="z-type mt-1 truncate text-[max(13px,min(1.3cqw,2.2cqh))] font-bold uppercase tracking-[0.1em]">{club.name}</p>
        </Paper>
      </div>
    </div>
  );
}

// --- 2. Eyes on the pitch -----------------------------------------------------------------

function MinutesSlide({ facts, summary, caption }: { facts: Facts; summary: FanSummary; caption: string }) {
  const home = facts.played - facts.stadium;
  return (
    <div className="relative flex h-full flex-col justify-center gap-[3cqh] text-coal @3xl:flex-row @3xl:items-center @3xl:gap-[5cqw]">
      <div aria-hidden className="z-halftone absolute -left-[4%] top-[6%] h-[34%] w-[38%] text-ink/25" />
      <Paper className="relative @3xl:w-[36%]">
        <Kicker className="text-ink">Eyes on the pitch</Kicker>
        <h2 className="z-display z-stamp mt-2 text-[min(8.6cqw,9cqh)]" style={shadow("#dc143c")}>
          Minutes you watched
        </h2>
        <Typed className="mt-[2cqh] max-w-[38ch]">{caption}</Typed>
      </Paper>

      <Paper step={1} rot={-3} className="relative min-w-0 @3xl:flex-1">
        <Ticket
          stub={
            <>
              <span className="z-type text-[0.6875rem] font-bold uppercase tracking-[0.14em]">{facts.played === 1 ? "Match" : "Matches"}</span>
              <span className="z-display text-[min(6cqw,7cqh)] leading-none">{facts.played}</span>
              <span
                aria-hidden
                className="mt-1 block h-[min(10cqh,64px)] w-[70%]"
                style={{ backgroundImage: "repeating-linear-gradient(90deg, #fff 0 2px, transparent 2px 4px, #fff 4px 7px, transparent 7px 9px)" }}
              />
            </>
          }
        >
          <p className="z-type flex flex-wrap justify-between gap-x-4 text-[max(12px,min(1.2cqw,2cqh))] font-bold uppercase tracking-[0.12em]">
            <span lang="pl">Wstęp · Admit one</span>
            <span>{summary.fan.name}</span>
          </p>
          <p className="relative mt-[1.6cqh] inline-flex items-start">
            <span className="relative">
              <CountUp value={facts.focusedMin} className="z-display text-[min(24cqw,30cqh)] leading-[0.8]" />
              <ScribbleCircle className="inset-[-16%_-14%]" step={1} />
            </span>
            <span className="z-display ml-3 mt-[0.4em] text-[min(5.4cqw,6cqh)] text-ink">min</span>
          </p>
          <p className="z-type mt-[2cqh] text-[max(13px,min(1.35cqw,2.3cqh))] font-bold">
            of {fmt(facts.playMin)} minutes of play · {facts.focusPct}%
            {facts.played > 1 ? ` · ${home} at home, ${facts.stadium} in the stand` : ` · ${facts.stadium ? "in the stand" : "at home"}`}
          </p>
        </Ticket>
        <Note step={3} rot={-4} className="ml-[12%] mt-3 flex items-center gap-1 text-[max(22px,min(2.6cqw,4cqh))] text-ink">
          <ScribbleArrow className="h-9 w-14 -scale-y-100 rotate-180" step={3} />
          {facts.focusPct}% of the play!
        </Note>
      </Paper>
    </div>
  );
}

// --- 3. Your match, drawn ---------------------------------------------------------------

function TimelineSlide({ facts, caption }: { facts: Facts; caption: string | null }) {
  const many = facts.finished.length > 1;
  const m = facts.finished[facts.finished.length - 1];
  const g = geometry(m);
  const rows = facts.finished.slice(-3);
  return (
    <div className="relative flex h-full flex-col justify-end text-coal">
      {/* The op-art penalty box fills the top of the page and runs under the programme sheet. */}
      <div
        aria-hidden
        className="absolute -top-[64px] left-[calc(-1*max(18px,4.4cqw))] right-[calc(-1*max(18px,4.4cqw))] h-[58%] @3xl:bottom-[-84px] @3xl:left-auto @3xl:h-auto @3xl:w-[34%]"
      >
        <OpArtPitch kind="box" className="h-full w-full @3xl:hidden" />
        <OpArtPitch kind="centre" className="hidden h-full w-full @3xl:block" />
      </div>

      <Paper rot={-1} className="relative @3xl:mb-[4cqh] @3xl:mr-[16%] @3xl:self-start" style={{ filter: "drop-shadow(6px 7px 0 #1a1a1a)" }}>
        <div className="bg-paper px-[clamp(14px,2.6cqw,34px)] pb-[clamp(18px,3cqh,30px)] pt-[clamp(22px,4cqh,40px)]" style={{ clipPath: tornEdges(3, 1.6) }}>
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <div className="min-w-0">
              <Kicker className="text-ink">
                {many ? `Your last ${rows.length} matches, drawn` : `Your match, drawn · ${m.competition} · ${m.venue === "stadium" ? "from the stand" : "from home"}`}
              </Kicker>
              <h2 className="z-display mt-1 text-[min(5cqw,6cqh)]">{many ? "Every minute you watched" : <Score m={m} score={m.finalScore} />}</h2>
            </div>
            <div className="hidden @3xl:block">
              <DrawingLegend />
            </div>
          </div>

          <div className="mt-[2.4cqh]">
            {many ? (
              <div className="flex flex-col gap-[2cqh]">
                {rows.map((x, i) => (
                  <div key={x.matchId}>
                    <p className="z-type mb-1 flex justify-between gap-4 text-[max(12px,min(1.2cqw,2cqh))] font-bold">
                      <span className="truncate">
                        <Score m={x} score={x.finalScore} />
                      </span>
                      <span className="shrink-0">{x.score.focusPct}% watched</span>
                    </p>
                    <MatchDrawing m={x} size="sm" delay={200 + i * 120} />
                  </div>
                ))}
              </div>
            ) : (
              <MatchDrawing m={m} delay={260} />
            )}
          </div>

          <div className="mt-[1.6cqh] flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
            {!many ? (
              <dl className="z-type flex gap-[4cqw] text-[max(12px,min(1.2cqw,2cqh))]">
                <div>
                  <dd className="z-display text-[min(3.6cqw,4.6cqh)] leading-none">
                    {fmt(facts.focusedMin)}
                    <span className="text-coal/55">/{fmt(facts.playMin)}</span>
                  </dd>
                  <dt className="mt-1 font-bold uppercase tracking-[0.1em]">Minutes watched</dt>
                </div>
                <div>
                  <dd className="z-display text-[min(3.6cqw,4.6cqh)] leading-none">
                    {g.pickups.length === 0 ? "None" : g.pickups.length > 4 ? g.pickups.length : g.pickups.map((p) => minuteAt(g.plays, p)).join(" ")}
                  </dd>
                  <dt className="mt-1 font-bold uppercase tracking-[0.1em]">{g.pickups.length === 1 ? "The phone came out" : "Phone out"}</dt>
                </div>
              </dl>
            ) : null}
            {caption ? <Typed className="max-w-[56ch] text-coal/90">{caption}</Typed> : null}
          </div>
          <div className="mt-3 @3xl:hidden">
            <DrawingLegend />
          </div>
        </div>
      </Paper>
    </div>
  );
}

// --- 4. Phone pick-ups -------------------------------------------------------------------

function PickupsSlide({ facts, caption }: { facts: Facts; caption: string }) {
  const single = facts.played === 1 ? geometry(facts.finished[0]) : null;
  const when = single ? single.pickups.map((p) => minuteAt(single.plays, p)) : [];
  return (
    <div className="flex h-full flex-col justify-center gap-[3cqh] text-white @3xl:flex-row @3xl:items-center @3xl:justify-between">
      <Paper className="min-w-0 @3xl:w-[46%]">
        <Kicker className="text-oldgold">Phone pick-ups</Kicker>
        <p className="mt-1 flex items-end gap-[3cqw]">
          <CountUp value={facts.pickups} className="z-display z-stamp text-[min(30cqw,34cqh)] leading-[0.8]" />
          <span className="z-hand mb-[0.6em] text-[max(24px,min(3.4cqw,5cqh))] text-oldgold">
            {facts.pickups === 0 ? "not once!" : facts.pickups === 1 ? "just the once" : "times"}
          </span>
        </p>
        <Typed className="mt-[2.4cqh] max-w-[34ch] text-white">{caption}</Typed>
      </Paper>

      <Paper step={1} rot={3} className="relative flex items-center gap-[clamp(12px,2.4cqw,30px)] self-start bg-paper px-[clamp(14px,2.4cqw,30px)] py-[clamp(12px,2.6cqh,28px)] text-coal shadow-[7px_7px_0_#1a1a1a] @3xl:self-center">
        <Tape className="-top-3 left-[30%]" rot={-4} />
        <CrossedPhone className="h-[min(30cqh,26cqw)] w-auto shrink-0" step={1} />
        <dl className="z-type flex flex-col gap-[2cqh] text-[max(13px,min(1.3cqw,2.2cqh))]">
          <div>
            <dt className="font-bold uppercase tracking-[0.12em]">{when.length > 0 && when.length <= 6 ? "When" : "Matches"}</dt>
            <dd className="z-display mt-1 text-[min(4cqw,5cqh)] leading-none">{when.length > 0 && when.length <= 6 ? when.join(" ") : facts.played}</dd>
          </div>
          <div>
            <dt className="font-bold uppercase tracking-[0.12em]">Longest streak</dt>
            <dd className="z-display mt-1 text-[min(4cqw,5cqh)] leading-none text-ink">{fmt(facts.longestMin)} min</dd>
          </div>
        </dl>
      </Paper>
    </div>
  );
}

// --- Extra story cards (Claude can write more than the drawn slides use) --------------------------

function CardSlide({ card }: { card: Card }) {
  const { big, small } = splitStat(card.stat);
  return (
    <div className="flex h-full flex-col justify-center gap-[3cqh] text-coal">
      <Paper>
        <Kicker className="text-ink">{card.kicker}</Kicker>
      </Paper>
      <Paper step={1} rot={-2} className="flex items-end gap-4">
        <span className="relative">
          <span className="z-display z-stamp text-[min(22cqw,30cqh)] leading-[0.8]" style={shadow("#dc143c")}>
            {big}
          </span>
          <ScribbleCircle className="inset-[-14%_-12%]" />
        </span>
        {small ? <span className="z-display mb-2 text-[min(5cqw,6cqh)] text-ink">{small}</span> : null}
      </Paper>
      <Paper step={2}>
        <Typed className="max-w-[44ch]">{card.body}</Typed>
      </Paper>
    </div>
  );
}

// --- 5. Fan type -------------------------------------------------------------------------

function FanTypeSlide({ story }: { story: WrappedStory }) {
  return (
    <div className="relative flex h-full flex-col justify-center gap-[3.4cqh] text-coal">
      <Scarf className="absolute -right-[10%] top-[2%] h-[44px] w-[min(70cqw,560px)]" rot={8} />
      <HandBall size={120} rot={-12} className="absolute bottom-[16%] right-[3%] hidden h-[min(26cqh,18cqw)] w-auto @3xl:block" />
      <Paper>
        <Kicker className="text-ink">
          Your fan type · <span lang="pl">typ kibica</span>
        </Kicker>
      </Paper>
      <div className="py-[0.35em] text-[min(9.4cqw,12cqh)]">
        <h2 className="z-display leading-[0.9] text-brand">
          <StampBox step={1}>{story.fanType.name}</StampBox>
        </h2>
      </div>
      <Paper step={2} rot={1} className="max-w-[62ch]">
        <Typed>{story.fanType.description}</Typed>
      </Paper>
      <HandBall size={64} rot={-12} className="absolute right-0 top-[18%] @3xl:hidden" />
    </div>
  );
}

// --- 6. The moment you picked --------------------------------------------------------------

function MomentSlide({ moments, story }: { moments: FanMatch[]; story: WrappedStory }) {
  const { clipOpen, setClipOpen } = useSlide();
  const [idx, setIdx] = useState(0);
  const m = moments[Math.min(idx, moments.length - 1)];
  const f = m.favourite!;
  const canPlay = !!f.youtubeId && f.clipStart !== null && f.clipEnd !== null;
  const scorer = team(f.teamId);

  if (canPlay && clipOpen) {
    return (
      <div className="pointer-events-auto flex h-full flex-col justify-center gap-3">
        <div className="mx-auto w-full max-w-[min(100%,calc((100cqh_-_200px)*16/9))] border-[6px] border-coal bg-coal shadow-[8px_8px_0_#d4a72c]">
          <Clip youtubeId={f.youtubeId!} start={f.clipStart!} end={f.clipEnd!} title={f.title} />
        </div>
        <button
          type="button"
          onClick={() => setClipOpen(false)}
          className="z-type mx-auto inline-flex h-11 items-center rounded-md border-2 border-white px-4 text-sm font-bold uppercase tracking-[0.12em] text-white transition duration-150 hover:bg-white hover:text-ink active:scale-[0.98]"
        >
          Close the clip
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col justify-center gap-[2.4cqh] @3xl:flex-row @3xl:items-center @3xl:gap-[4cqw]">
      <Paper rot={-1.5} className="relative min-w-0 @3xl:w-[56%]" style={{ filter: "drop-shadow(7px 8px 0 #1a1a1a)" }}>
        <div className="relative bg-paper px-[clamp(16px,2.6cqw,34px)] pb-[clamp(18px,3.4cqh,34px)] pt-[clamp(20px,4cqh,40px)] text-coal" style={{ clipPath: tornEdges(9, 1.8) }}>
          <div aria-hidden className="z-halftone absolute right-0 top-0 h-[40%] w-[34%] text-ink/30" />
          <Kicker className="relative border-b-2 border-coal pb-2 text-ink">The moment you picked · {m.competition}</Kicker>
          <div className="relative mt-[2cqh] flex flex-wrap items-end gap-x-[2.4cqw] gap-y-1">
            <span className="z-display z-stamp text-[min(14cqw,17cqh)] leading-[0.8] text-ink" style={shadow("#d4a72c")}>
              {f.minuteLabel}
            </span>
            <div className="min-w-0 pb-1">
              <h2 className="z-display text-[min(4.6cqw,5.6cqh)]">{f.player}</h2>
              <p className="z-type mt-1 text-[max(13px,min(1.3cqw,2.2cqh))] font-bold uppercase tracking-[0.1em]">
                {eventKind(f.type)} · {scorer.name}
              </p>
            </div>
          </div>
          <p className="z-type relative mt-[1.6cqh] text-[max(13px,min(1.35cqw,2.3cqh))] font-bold">
            <Score m={m} score={f.scoreAfter} /> after it
          </p>
          {story.favouriteMoment && moments.length === 1 ? (
            <Typed className="relative mt-[1.6cqh] line-clamp-3 text-coal/90 @3xl:line-clamp-4">{story.favouriteMoment}</Typed>
          ) : null}
        </div>
      </Paper>

      <Paper step={2} rot={2} className="pointer-events-auto flex min-w-0 flex-col gap-3 @3xl:flex-1">
        {moments.length > 1 ? (
          <div role="radiogroup" aria-label="Choose a moment" className="flex flex-wrap gap-2">
            {moments.map((x, i) => {
              const on = x.matchId === m.matchId;
              return (
                <button
                  key={x.matchId}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    setIdx(i);
                    setClipOpen(false);
                  }}
                  className={`z-type h-11 rounded-md border-2 px-3 text-sm font-bold transition duration-150 active:scale-[0.98] ${
                    on ? "border-white bg-white text-ink" : "border-white/60 text-white hover:border-white"
                  }`}
                >
                  {x.favourite!.minuteLabel} {x.favourite!.player}
                </button>
              );
            })}
          </div>
        ) : null}
        {canPlay ? (
          <button
            type="button"
            onClick={() => setClipOpen(true)}
            aria-label={`Play the clip: ${f.title}`}
            className="group relative grid w-full place-items-center rounded-[14px] border-[6px] border-coal bg-coal py-4 text-white shadow-[7px_7px_0_#d4a72c] transition duration-150 hover:bg-[#262626] active:scale-[0.99] @3xl:aspect-video"
          >
            <span aria-hidden className="z-halftone absolute inset-0 rounded-[8px] text-white/10" />
            <span className="relative flex items-center gap-3 @3xl:flex-col">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-brand transition-transform duration-200 group-hover:scale-105 @3xl:h-16 @3xl:w-16">
                <PlayIcon size={24} />
              </span>
              <span className="z-type text-sm font-bold uppercase tracking-[0.12em]">Play the clip · {Math.round(f.clipEnd! - f.clipStart!)} s</span>
            </span>
          </button>
        ) : (
          <p className="z-type rounded-md border-2 border-dashed border-white/60 p-4 text-sm font-bold uppercase tracking-[0.12em] text-white">No clip for this moment</p>
        )}
      </Paper>
    </div>
  );
}

// --- 7. Among real fans -------------------------------------------------------------------

function RankSlide({
  summary,
  facts,
  rows,
  venues,
  caption,
}: {
  summary: FanSummary;
  facts: Facts;
  rows: BoardRow[] | null;
  venues: VenueSplit | null;
  caption: string | null;
}) {
  const rank = summary.seasonRank!;
  const hasLadder = !!rows && rows.some((r) => r.isMe);
  const bm = facts.bestMatch;
  const both = !!venues && venues.stadium.fans > 0 && venues.home.fans > 0;
  const lead = !venues || !both || venues.home.average === venues.stadium.average ? null : venues.home.average > venues.stadium.average ? "home" : "stadium";
  const side = (v: "stadium" | "home") => {
    const d = venues![v];
    return (
      <div className="relative min-w-0 text-center">
        <p className="z-type text-[max(12px,min(1.15cqw,2cqh))] font-bold uppercase tracking-[0.12em]">{v === "stadium" ? "Stands" : "Sofas"}</p>
        <p className="z-display mt-1 text-[min(4.6cqw,6cqh)] leading-none">{d.fans ? fmt(d.average) : "–"}</p>
        <p className="z-type mt-1 text-[0.75rem] font-bold">
          {d.fans} {d.fans === 1 ? "fan" : "fans"}
        </p>
        {lead === v ? <span className="z-hand mt-0.5 block -rotate-6 text-[1.375rem] text-brand">ahead!</span> : null}
      </div>
    );
  };

  return (
    <div className="flex h-full flex-col justify-center gap-[2.4cqh] text-coal @3xl:grid @3xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] @3xl:items-center @3xl:gap-x-[4cqw]">
      <div className="flex items-end justify-between gap-4 @3xl:flex-col @3xl:items-start">
        <Paper className="min-w-0">
          <Kicker className="text-ink">Among real fans</Kicker>
          <p className="relative mt-2 inline-block">
            <CountUp value={rank} format={(n) => `#${Math.max(1, n)}`} className="z-display text-[min(22cqw,26cqh)] leading-[0.8]" />
            <ScribbleCircle className="inset-[-18%_-16%]" step={1} />
          </p>
          <Typed className="mt-[2.4cqh] max-w-[30ch]">
            on the season ranking, out of {fmt(summary.seasonFans)} real {summary.seasonFans === 1 ? "fan" : "fans"} who logged in and watched.
          </Typed>
        </Paper>
        <Paper step={3} rot={4} className="flex shrink-0 flex-col items-center">
          <Mascot streak={summary.streak} className="h-[min(24cqh,20cqw)] w-auto @3xl:h-[min(30cqh,16cqw)]" />
          <p className="z-hand -mt-1 text-[max(18px,min(2.2cqw,3.4cqh))] text-ink">
            streak: {summary.streak} {summary.streak === 1 ? "match" : "matches"}
          </p>
        </Paper>
      </div>

      <div className="flex min-w-0 flex-col gap-[2.4cqh]">
        {venues && (venues.stadium.fans > 0 || venues.home.fans > 0) ? (
          <Paper step={1} rot={-1.5} className="relative bg-white px-4 pb-3 pt-4 shadow-[6px_6px_0_#1a1a1a]">
            <Tape className="-top-3 right-8" rot={6} />
            <p className="z-type text-center text-[max(12px,min(1.15cqw,2cqh))] font-bold uppercase tracking-[0.12em] text-ink">
              Stands v Sofas · average points
            </p>
            <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              {side("stadium")}
              <span className="z-display text-[min(3cqw,4cqh)] text-ink">v</span>
              {side("home")}
            </div>
          </Paper>
        ) : null}
        {hasLadder ? (
          <Paper step={2} rot={1} className="hidden bg-paper px-3 py-2 @3xl:block">
            <RankLadder rows={rows!} />
          </Paper>
        ) : null}
        {bm ? (
          <Paper step={3}>
            <Typed className="max-w-[52ch]">{caption ?? `In ${bm.title} you finished #${bm.rank} of ${fmt(bm.fans)}.`}</Typed>
          </Paper>
        ) : null}
      </div>
    </div>
  );
}

// --- 8. Share card -----------------------------------------------------------------------

function ShareSlide({ story, data }: { story: WrappedStory; data: ShareData }) {
  const { restart } = useSlide();
  const { ref, card, error, share, download } = useShareCard(data);
  const btn =
    "z-type inline-flex h-12 items-center justify-center gap-2 rounded-md border-2 px-4 text-sm font-bold uppercase tracking-[0.12em] transition duration-150 active:scale-[0.98] disabled:opacity-50";
  return (
    <div ref={ref} className="flex h-full flex-col items-center justify-center gap-[2.4cqh] text-white @3xl:flex-row @3xl:gap-[5cqw]">
      <Paper rot={-3} className="relative shrink-0">
        <Tape className="-top-3 left-1/2 -translate-x-1/2" rot={-3} />
        {card ? (
          // A generated PNG (an object URL): next/image cannot optimise it, and does not need to.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={card.url}
            alt={shareCardAlt(data)}
            width={1080}
            height={1920}
            className="block h-[min(44cqh,60cqw)] w-auto border-4 border-white shadow-[8px_8px_0_#dc143c] @3xl:h-[min(100cqh_-_170px,60cqw)]"
          />
        ) : (
          <div className="grid aspect-[9/16] h-[min(44cqh,60cqw)] place-items-center border-4 border-dashed border-white/50 @3xl:h-[min(100cqh_-_170px,60cqw)]" role="status">
            <span className="z-type px-3 text-center text-sm font-bold uppercase tracking-[0.12em]">{error ?? "Printing your card…"}</span>
          </div>
        )}
      </Paper>

      <Paper step={1} className="pointer-events-auto flex max-w-[44ch] flex-col items-center gap-3 text-center @3xl:items-start @3xl:text-left">
        <Kicker className="text-oldgold">Share card · 1080 × 1920</Kicker>
        <h2 className="z-display z-stamp hidden text-[min(5.6cqw,8cqh)] @3xl:block" style={shadow("#dc143c")}>
          Your season on one card
        </h2>
        <Typed className="hidden text-white/90 @3xl:block">{story.closing}</Typed>
        <div className="flex flex-wrap justify-center gap-2 @3xl:justify-start">
          <button type="button" onClick={share} disabled={!card} className={`${btn} border-white bg-white text-ink hover:bg-paper`}>
            <ShareIcon /> Share
          </button>
          <button type="button" onClick={download} disabled={!card} className={`${btn} border-white text-white hover:bg-white/15`}>
            Download
          </button>
          <button type="button" onClick={restart} className={`${btn} border-white/60 text-white hover:border-white hover:bg-white/15`}>
            <ReplayIcon /> Watch again
          </button>
        </div>
      </Paper>
    </div>
  );
}

function ReplayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
      <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7" />
    </svg>
  );
}

// --- The story -------------------------------------------------------------------------

export function buildSlides({
  story,
  summary,
  facts,
  board,
  venues,
}: {
  story: WrappedStory;
  summary: FanSummary;
  facts: Facts;
  board: BoardRow[] | null;
  venues: VenueSplit | null;
}): Slide[] {
  const cards = sortCards([...story.cards]);
  const slides: Slide[] = [];
  const push = (s: Slide) => slides.push(s);
  const club = team(summary.fan.teamId);

  push({
    key: "title",
    label: `Your season: ${summary.fan.name}, ${club.name}. ${story.headline}`,
    field: "red",
    chrome: "light",
    content: <CoverSlide story={story} summary={summary} facts={facts} />,
  });

  push({
    key: "minutes",
    label: `${facts.focusedMin} minutes with eyes on the pitch, ${facts.focusPct}% of the play`,
    field: "paper",
    chrome: "dark",
    content: (
      <MinutesSlide facts={facts} summary={summary} caption={cards.minutes?.body ?? `${facts.focusPct}% of the ${fmt(facts.playMin)} minutes of play.`} />
    ),
  });

  if (facts.finished.length > 0) {
    push({
      key: "timeline",
      label: facts.played === 1 ? `Your match, drawn: ${facts.finished[0].title}` : "Your matches, drawn",
      field: "paper",
      chrome: "dark",
      content: <TimelineSlide facts={facts} caption={cards.longest?.body ?? null} />,
    });
  }

  push({
    key: "pickups",
    label: `Phone pick-ups: ${facts.pickups}`,
    field: "red",
    chrome: "light",
    content: (
      <PickupsSlide
        facts={facts}
        caption={cards.pickups?.body ?? (facts.pickups === 0 ? "Not once." : `${facts.pickups} across ${facts.played === 1 ? "the match" : `${facts.played} matches`}.`)}
      />
    ),
  });

  cards.rest.forEach((c, i) =>
    push({ key: `card-${i}`, label: `${c.kicker}: ${c.stat}`, field: "paper", chrome: "dark", content: <CardSlide card={c} /> }),
  );

  push({
    key: "type",
    label: `Your fan type: ${story.fanType.name}`,
    field: "paper",
    chrome: "dark",
    content: <FanTypeSlide story={story} />,
  });

  if (facts.moments.length > 0) {
    const f = facts.moments[0].favourite!;
    push({
      key: "moment",
      label: `The moment you picked: ${f.minuteLabel}, ${f.title}`,
      field: "red",
      chrome: "light",
      content: <MomentSlide moments={facts.moments} story={story} />,
    });
  }

  if (summary.seasonRank !== null) {
    push({
      key: "rank",
      label: `Season ranking: number ${summary.seasonRank} of ${summary.seasonFans}. Match streak: ${summary.streak}.`,
      field: "paper",
      chrome: "dark",
      content: <RankSlide summary={summary} facts={facts} rows={board} venues={venues} caption={cards.finish?.body ?? null} />,
    });
  }

  const moment = facts.moments[0]?.favourite ?? null;
  const share: ShareData = {
    nickname: summary.fan.name,
    clubName: club.name,
    played: facts.played,
    fanType: story.fanType.name,
    minutes: facts.focusedMin,
    focusPct: facts.focusPct,
    pickups: facts.pickups,
    rank: summary.seasonRank,
    fans: summary.seasonFans,
    points: finishedPoints(summary),
    moment: moment ? { minute: moment.minuteLabel, player: moment.player } : null,
  };
  push({
    key: "poster",
    label: `Share card. ${summary.fan.name}, ${story.fanType.name}. ${story.closing}`,
    field: "coal",
    chrome: "light",
    content: <ShareSlide story={story} data={share} />,
  });

  return slides;
}
