"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { Reward } from "@/lib/rewards";
import type { Fan, FanSummary, MatchCard } from "@/lib/service";
import { team } from "@/lib/teams";
import { useState } from "react";
import { api, usePoll } from "./api";
import { reloadPrefs } from "./prefs";
import { WhosHere } from "./home-fans";
import { LoginScreen } from "./home-login";
import { AnimatedNumber } from "./motion";
import { Loading, Shell } from "./Shell";
import { ATTENTION_NOTE, RULES_LINE, TAGLINE } from "@/lib/engine";
import { Button, Eyebrow, LinkButton, PageHeader, Progress, RewardIcon, Skeleton, Stat, TeamBadge, fmt } from "./ui";

type Me = { fan: Fan | null; summary: FanSummary | null; host?: boolean };

export default function HomeScreen() {
  const me = usePoll<Me>("/api/me", 5000);
  if (!me.data) return <Loading />;
  if (!me.data.fan)
    return (
      <LoginScreen
        onDone={() => {
          me.reload();
          reloadPrefs();
        }}
      />
    );
  return <Dashboard summary={me.data.summary!} presenter={!!me.data.host} />;
}

/* --- Small shared bits ------------------------------------------------------ */

/** The foundation's global :focus-visible sets a 6px radius; keep each surface's own radius when focused. */
const CARD_FOCUS = "focus-visible:rounded-card!";

function Arrow({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden className={className}>
      <path d="M3 8h10M9 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function stagger(i: number) {
  return { animationDelay: `${i * 50}ms` };
}

function matchDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/* --- Dashboard -------------------------------------------------------------- */

const PHASE_LABEL: Record<MatchCard["phase"], string> = {
  idle: "Ready to kick off",
  pre: "Kicking off",
  play: "Live now",
  break: "Half time",
  full_time: "Full time",
};

const isLive = (m: MatchCard) => m.phase === "pre" || m.phase === "play" || m.phase === "break";

function Status({ m }: { m: MatchCard }) {
  const live = isLive(m);
  return (
    <span className={`inline-flex items-center gap-2 font-mono text-[0.6875rem] font-medium uppercase tracking-[0.14em] ${live ? "text-brand-soft" : "text-mute"}`}>
      {live ? <span className="breathe h-2 w-2 rounded-full bg-brand-soft" aria-hidden /> : null}
      {PHASE_LABEL[m.phase]}
    </span>
  );
}

/** "4 fans in the lobby" before kick-off, "7 playing" after. */
function crowd(m: MatchCard): string {
  if (m.phase === "idle") {
    if (m.fans === 0) return "Nobody in the lobby yet";
    return `${fmt(m.fans)} ${m.fans === 1 ? "fan" : "fans"} in the lobby`;
  }
  if (m.phase === "full_time") return `${fmt(m.fans)} ${m.fans === 1 ? "fan" : "fans"} played`;
  return `${fmt(m.fans)} playing`;
}

/** Two rows, one per team, with the score on the right. Reads like a scoreboard and keeps edges aligned. */
function Fixture({ m, size }: { m: MatchCard; size: "lg" | "md" }) {
  const showScore = m.phase !== "idle";
  const winner = m.phase === "full_time" ? (m.score[0] > m.score[1] ? 0 : m.score[1] > m.score[0] ? 1 : -1) : -1;
  const badge = size === "lg" ? 40 : 32;
  const nameCls = size === "lg" ? "text-[1.7rem] sm:text-4xl lg:text-5xl" : "text-2xl";
  return (
    <div className={size === "lg" ? "space-y-3" : "space-y-2"}>
      {[m.homeId, m.awayId].map((id, i) => (
        <div key={id} className="flex items-center gap-4">
          <TeamBadge teamId={id} size={badge} />
          <p className={`display min-w-0 flex-1 truncate ${nameCls} ${winner !== -1 && winner !== i ? "text-mute" : ""}`}>{team(id).name}</p>
          <span className={`num w-12 shrink-0 text-right font-bold leading-none ${nameCls} ${showScore ? (winner !== -1 && winner !== i ? "text-mute" : "") : "text-dim"}`}>
            {showScore ? m.score[i] : "–"}
          </span>
        </div>
      ))}
    </div>
  );
}

function Dashboard({ summary, presenter }: { summary: FanSummary; presenter: boolean }) {
  const matches = usePoll<{ matches: MatchCard[] }>("/api/matches", 3000);
  const rewards = usePoll<{ rewards: Reward[] }>("/api/rewards", 5000);
  const list = matches.data?.matches ?? null;

  return (
    <Shell>
      <PageHeader eyebrow={`Matchday · ${summary.fan.name}`} title="Eyes on the pitch">
        <span className="block font-bold text-chalk">{TAGLINE}</span>
        Start Match Mode at kick-off, leave your phone alone, and every focused minute counts towards your season.
      </PageHeader>

      <section aria-labelledby="up-next">
        <h2 id="up-next" className="sr-only">
          Up next
        </h2>
        {list ? <Hero list={list} presenter={presenter} onReset={matches.reload} /> : <Skeleton className="h-[360px] rounded-card" />}
      </section>

      <SeasonStats summary={summary} />

      <WhosHere />

      <RewardsStrip rewards={rewards.data?.rewards ?? null} teamId={summary.fan.teamId} />

      <section aria-labelledby="all-matches" className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between">
          <h2 id="all-matches" className="display text-4xl lg:text-5xl">
            All matches
          </h2>
          {list ? <p className="eyebrow">{list.length} {list.length === 1 ? "replay" : "replays"}</p> : null}
        </div>
        <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {list
            ? list.map((m, i) => (
                <li key={m.id} className="rise" style={stagger(i)}>
                  <MatchTile m={m} />
                </li>
              ))
            : [0, 1].map((i) => (
                <li key={i}>
                  <Skeleton className="h-[216px] rounded-card" />
                </li>
              ))}
        </ul>
      </section>

      <HowItWorks />
    </Shell>
  );
}

function Hero({ list, presenter, onReset }: { list: MatchCard[]; presenter: boolean; onReset: () => void }) {
  const next = list.find(isLive) ?? list.find((m) => m.phase !== "full_time") ?? null;

  if (!next) {
    // Every replay has been played. In presenter mode there is always a one-click way back to a ready match.
    if (presenter) return <ResetAllHero onReset={onReset} />;
    return (
      <div key="wrapped" className="card rise flex min-h-[360px] flex-col justify-between p-6 lg:p-8">
        <div>
          <Eyebrow>Every match played</Eyebrow>
          <p className="display mt-4 max-w-xl text-5xl lg:text-6xl">Your season, wrapped.</p>
          <p className="mt-3 max-w-lg text-base text-mute">Every replay is done. See your minutes, your best moment and where you finished.</p>
        </div>
        <div className="mt-8">
          <LinkButton href="/wrapped" size="lg" className={CARD_FOCUS}>
            See your Wrapped <Arrow />
          </LinkButton>
        </div>
      </div>
    );
  }

  const live = isLive(next);
  const action = live ? "Open match" : next.joined ? "Back to the lobby" : "Start Match Mode";
  return (
    <div key={next.id} className="card rise grid min-h-[360px] grid-cols-1 overflow-hidden lg:grid-cols-12">
      <div className="flex flex-col gap-8 p-6 lg:col-span-8 lg:p-8">
        <div className="flex items-center justify-between gap-4">
          <Eyebrow>{live ? "Happening now" : "Up next"}</Eyebrow>
          <Status m={next} />
        </div>

        <Fixture m={next} size="lg" />

        <dl className="mt-auto grid grid-cols-2 gap-x-8 gap-y-1 border-t border-line pt-6 text-sm">
          <dt className="eyebrow">Competition</dt>
          <dt className="eyebrow">Venue</dt>
          <dd className="truncate">{next.competition}</dd>
          <dd className="truncate">
            {next.venue.split(",")[0]} · {matchDate(next.date)}
          </dd>
        </dl>
      </div>

      <div className="flex flex-col justify-between gap-8 border-t border-line bg-turf p-6 lg:col-span-4 lg:border-l lg:border-t-0 lg:p-8">
        <div>
          <Eyebrow>{live ? "In the match" : "In the lobby"}</Eyebrow>
          <p className="mt-3 flex items-baseline gap-2">
            <AnimatedNumber value={next.fans} className="text-6xl font-bold leading-none" />
          </p>
          <p className="mt-2 text-sm text-mute">{crowd(next)}</p>
          <p className="mt-6 text-xs leading-relaxed text-dim">
            {live
              ? "Join now: points count from the moment you start."
              : next.joined
                ? "You are in. The match starts for everyone at kick-off."
                : "A real match, replayed on the demo clock. Each half takes about 15 seconds."}
          </p>
        </div>
        <LinkButton href={`/match/${next.id}`} size="lg" className="w-full">
          {action} <Arrow />
        </LinkButton>
      </div>
    </div>
  );
}

function ResetAllHero({ onReset }: { onReset: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function reset() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/demo", { action: "reset-all" });
      onReset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reset the matches.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card rise flex min-h-[360px] flex-col justify-between border-gold/50! p-6 lg:p-8">
      <div>
        <Eyebrow className="text-gold">Presenter · every replay played</Eyebrow>
        <p className="display mt-4 max-w-xl text-5xl lg:text-6xl">Ready for the next demo?</p>
        <p className="mt-3 max-w-lg text-base text-mute">
          Reset all matches puts every replay back to &ldquo;Ready to kick off&rdquo;. Everyone&apos;s points from these matches are cleared.
        </p>
        {error ? <p className="mt-3 text-sm font-semibold text-flare">{error}</p> : null}
      </div>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button size="lg" disabled={busy} onClick={reset}>
          {busy ? "Resetting…" : "Reset all matches"}
        </Button>
        <LinkButton href="/wrapped" kind="ghost" size="lg" className={CARD_FOCUS}>
          See your Wrapped
        </LinkButton>
      </div>
    </div>
  );
}

function SeasonStats({ summary }: { summary: FanSummary }) {
  const items: { label: string; value: ReactNode }[] = [
    { label: "Season points", value: <AnimatedNumber value={summary.seasonPoints} /> },
    { label: "Match streak", value: summary.streak },
    {
      label: summary.seasonRank ? `Rank of ${fmt(summary.seasonFans)} fans` : "Rank",
      value: summary.seasonRank ? `#${summary.seasonRank}` : "–",
    },
    { label: "Matches completed", value: summary.completed },
  ];
  return (
    <section aria-labelledby="season" className="card rise p-6" style={stagger(1)}>
      <h2 id="season" className="eyebrow">
        Your season
      </h2>
      <dl className="mt-5 grid grid-cols-2 gap-y-6 lg:grid-cols-4">
        {items.map((s, i) => (
          <div key={s.label} className={`min-w-0 ${i > 0 ? "lg:border-l lg:border-line lg:pl-6" : ""}`}>
            <Stat label={s.label} value={s.value} size="lg" />
          </div>
        ))}
      </dl>
    </section>
  );
}

function RewardsStrip({ rewards, teamId }: { rewards: Reward[] | null; teamId: string }) {
  if (!rewards) {
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Skeleton className="h-[148px] rounded-card lg:col-span-5" />
        <Skeleton className="h-[148px] rounded-card lg:col-span-7" />
      </div>
    );
  }
  const ready = rewards.filter((r) => r.status === "unlocked");
  const next = rewards.find((r) => r.status === "locked" && r.progress && r.tier === "Season ladder");
  const allMilestones = !next && rewards.some((r) => r.tier === "Season ladder");

  return (
    <section aria-label="Rewards" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <Link
        href="/rewards"
        className={`card card-interactive rise group flex min-h-[148px] flex-col justify-between p-6 lg:col-span-5 ${CARD_FOCUS}`}
        style={stagger(2)}
      >
        <div className="flex items-center justify-between">
          <Eyebrow>Rewards</Eyebrow>
          <Arrow className="text-mute transition-transform duration-200 ease-snap group-hover:translate-x-0.5 group-hover:text-chalk" />
        </div>
        {ready.length > 0 ? (
          <div className="flex items-end gap-4">
            <span className="num text-6xl font-bold leading-none text-gold">{ready.length}</span>
            <span className="pb-1 font-medium leading-snug">
              reward{ready.length === 1 ? "" : "s"} ready
              <br />
              <span className="text-mute">to claim</span>
            </span>
          </div>
        ) : (
          <p className="text-base text-mute">Nothing to claim right now. See what you are working towards.</p>
        )}
      </Link>

      <div className="card rise flex min-h-[148px] items-center gap-5 p-6 lg:col-span-7" style={stagger(3)}>
        {next?.progress ? (
          <>
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-inset bg-turf">
              <RewardIcon icon={next.icon} teamId={teamId} size={44} />
            </div>
            <div className="min-w-0 flex-1">
              <Eyebrow>Next on the season ladder{next.name ? ` · ${next.name}` : ""}</Eyebrow>
              <div className="mt-1.5 flex items-baseline justify-between gap-4">
                <p className="display truncate text-2xl">{next.title}</p>
                <p className="shrink-0 text-sm text-mute">
                  <span className="num text-lg font-semibold text-chalk">{fmt(next.progress.current)}</span> / {fmt(next.progress.target)}
                </p>
              </div>
              <div className="mt-3">
                <Progress current={next.progress.current} target={next.progress.target} tone="gold" />
              </div>
              <p className="mt-2 text-xs text-dim">{fmt(next.progress.target - next.progress.current)} points to go</p>
            </div>
          </>
        ) : (
          <div>
            <Eyebrow>Season ladder</Eyebrow>
            <p className="mt-2 text-base text-mute">{allMilestones ? "Platinum: the whole ladder is yours." : "Silver, Gold and Platinum appear once you start earning."}</p>
          </div>
        )}
      </div>
    </section>
  );
}

function MatchTile({ m }: { m: MatchCard }) {
  const done = m.phase === "full_time";
  return (
    <Link href={`/match/${m.id}`} className={`card card-interactive group flex h-full min-h-[216px] flex-col gap-5 p-6 ${CARD_FOCUS}`}>
      <div className="flex items-center justify-between gap-4">
        <p className="eyebrow truncate">{m.competition}</p>
        <Status m={m} />
      </div>
      <Fixture m={m} size="md" />
      <div className="mt-auto flex items-center justify-between gap-4 border-t border-line pt-4 text-sm">
        <span className="truncate text-mute">
          {m.venue.split(",")[0]} · {matchDate(m.date)}
        </span>
        <span className="flex shrink-0 items-center gap-2 font-medium">
          {m.myPoints !== null ? (
            <>
              <span className="num text-xl font-bold leading-none">{fmt(m.myPoints)}</span>
              <span className="text-mute">pts</span>
            </>
          ) : (
            <span className="text-mute group-hover:text-chalk">{done ? "See result" : isLive(m) ? "Open match" : "Start Match Mode"}</span>
          )}
          <Arrow className="text-mute transition-transform duration-200 ease-snap group-hover:translate-x-0.5 group-hover:text-chalk" />
        </span>
      </div>
    </Link>
  );
}

function HowItWorks() {
  const steps = [
    ["Start at kick-off", "In the stadium, at home, on this phone, or in Driving Mode (audio only). Then hands off."],
    ["Earn while you watch", `${RULES_LINE}. Picking up the phone only pauses the clock; nothing is ever taken away.`],
    ["Climb the season ladder", "Silver, Gold and Platinum unlock shirts, tickets and experiences. A typical match earns ~700 points."],
  ];
  return (
    <section aria-labelledby="how" className="bands mt-4 rounded-card border border-white/10 bg-pitch p-6 lg:p-10">
      <h2 id="how" className="display text-4xl lg:text-5xl">
        How it works
      </h2>
      <ol className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-3 lg:gap-10">
        {steps.map(([t, d], i) => (
          <li key={t} className="border-t border-white/15 pt-5">
            <span className="display block text-6xl leading-none text-brand-soft" aria-hidden>
              {String(i + 1).padStart(2, "0")}
            </span>
            <p className="mt-4 text-lg font-bold leading-snug">{t}</p>
            <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-mute">{d}</p>
          </li>
        ))}
      </ol>
      <p className="mt-8 max-w-3xl border-t border-white/15 pt-5 text-sm leading-relaxed text-mute">{ATTENTION_NOTE}</p>
    </section>
  );
}
