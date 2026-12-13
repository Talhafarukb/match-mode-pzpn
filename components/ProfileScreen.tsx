"use client";

import { TAGLINE } from "@/lib/engine";
import type { Profile } from "@/lib/loyalty";
import { LADDER_NOTE } from "@/lib/ladder";
import { team } from "@/lib/teams";
import { usePoll } from "./api";
import { PrefSwitches } from "./prefs";
import { AnimatedNumber } from "./motion";
import { Shell } from "./Shell";
import { Card, Eyebrow, LinkButton, PageHeader, Progress, Shirt, Skeleton, fmt } from "./ui";

/** The fan's profile: the three loyalty layers, from this season to a lifetime. */
export default function ProfileScreen() {
  const q = usePoll<Profile>("/api/profile", 5000);

  if (q.error && !q.data) {
    return (
      <Shell>
        <PageHeader eyebrow="Profile" title="Your loyalty" />
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <p className="font-medium">Log in to see your season tier and badges.</p>
          <LinkButton href="/">Log in</LinkButton>
        </Card>
      </Shell>
    );
  }
  if (!q.data) {
    return (
      <Shell>
        <Skeleton className="h-40 w-full rounded-card" />
        <Skeleton className="h-64 w-full rounded-card" />
      </Shell>
    );
  }

  const p = q.data;
  const club = team(p.fan.teamId);
  return (
    <Shell>
      <PageHeader eyebrow={`Profile · ${club.name}`} title={p.fan.name}>
        <span className="block font-bold text-chalk">{TAGLINE}</span>
        Three layers of loyalty: your season tier, badges that last a lifetime, and a small reward at every match.
      </PageHeader>

      {/* 1. Season tier */}
      <Card className="rise" as="section">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="flex items-center gap-5">
            <Shirt teamId={club.id} size={72} star={p.season.level === "Platinum"} />
            <div>
              <Eyebrow>Season tier · resets each season</Eyebrow>
              <p className={`display mt-2 text-5xl ${p.season.name ? "text-gold" : ""}`}>{p.season.name ?? "On the way to Silver I"}</p>
            </div>
          </div>
          <div className="text-right">
            <AnimatedNumber value={p.season.points} className="text-5xl font-bold leading-none" />
            <p className="eyebrow mt-1.5">Season points</p>
          </div>
        </div>
        <div className="mt-6 border-t border-line pt-5">
          {p.season.next ? (
            <>
              <Progress current={p.season.pct} target={100} tone="gold" />
              <p className="mt-2 flex flex-wrap justify-between gap-2 text-sm text-mute">
                <span>
                  <span className="num font-bold text-chalk">{fmt(p.season.next.toGo)}</span> points to {p.season.next.name} at{" "}
                  {fmt(p.season.next.points)}
                </span>
                <span>{LADDER_NOTE}</span>
              </p>
            </>
          ) : (
            <p className="text-mute">Platinum: the whole season ladder is yours.</p>
          )}
          <p className="mt-4 text-sm text-mute">
            <span className="num font-bold text-chalk">{p.verifiedMatches}</span> verified{" "}
            {p.verifiedMatches === 1 ? "match" : "matches"}. Gold and Platinum rewards need at least one: check in at the stadium, or get
            both quiz answers right at full time.
          </p>
        </div>
      </Card>

      <Card className="rise" as="section" aria-labelledby="a11y-settings">
        <Eyebrow>Saved to your profile</Eyebrow>
        <h2 id="a11y-settings" className="display mt-2 text-3xl">
          Accessibility settings
        </h2>
        <p className="mt-1 text-sm text-mute">They apply on every match page, and you can change them at kick-off too.</p>
        <div className="mt-5">
          <PrefSwitches />
        </div>
      </Card>

      {/* 2. Lifetime achievements */}
      <section aria-labelledby="badges" className="rise">
        <div className="mb-4">
          <h2 id="badges" className="display text-3xl">
            Lifetime achievements
          </h2>
          <p className="mt-1 text-sm text-mute">Badges never reset. They stay with you from season to season.</p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {p.badges.map((b) => (
            <li key={b.id} className={`card flex flex-col gap-3 p-5 ${b.earned ? "border-gold/50!" : ""}`}>
              <BadgeMark earned={b.earned} />
              <div>
                <p className={`display text-2xl ${b.earned ? "text-gold" : ""}`}>{b.title}</p>
                <p className="mt-1 text-sm text-mute">{b.how}</p>
              </div>
              <div className="mt-auto">
                {b.earned ? (
                  <p className="eyebrow text-gold">Earned</p>
                ) : b.progress ? (
                  <>
                    <Progress current={b.progress.current} target={b.progress.target} tone="gold" />
                    <p className="mt-1.5 text-xs text-mute">
                      <span className="num text-chalk">{b.progress.current}</span> of {b.progress.target}
                    </p>
                  </>
                ) : (
                  <p className="eyebrow">Not yet</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* 3. Matchday reward */}
      <Card className="rise" as="section">
        <Eyebrow>Matchday reward</Eyebrow>
        <h2 className="display mt-2 text-3xl">A small thank-you, every match</h2>
        <p className="mt-2 max-w-2xl text-mute">Finish in the top 10% of a match&apos;s fans for focus and get 5% off at the fan shop, straight away.</p>
        {p.matchday.some((r) => r.status !== "locked") ? (
          <ul className="mt-5 flex flex-col divide-y divide-line">
            {p.matchday
              .filter((r) => r.status !== "locked")
              .map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span>
                    <span className="font-bold">Top 10% focus</span> <span className="text-mute">· {r.how.replace(/^Top 10% for focus in /, "")}</span>
                  </span>
                  <span className={`eyebrow ${r.status === "claimed" ? "text-gold" : "text-brand-soft"}`}>
                    {r.status === "claimed" ? "Claimed" : "Ready to claim"}
                  </span>
                </li>
              ))}
          </ul>
        ) : (
          <p className="mt-5 rounded-inset border border-dashed border-line px-4 py-3 text-sm text-mute">None yet. Your next match is the next chance.</p>
        )}
        <LinkButton href="/rewards" kind="ghost" className="mt-5">
          All rewards
        </LinkButton>
      </Card>
    </Shell>
  );
}

function BadgeMark({ earned }: { earned: boolean }) {
  return (
    <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden>
      <path
        d="M24 3 30 9l8.5-.5L39 17l6 6-6 6-.5 8.5L30 39l-6 6-6-6-8.5-.5L9 30l-6-6 6-6 .5-8.5L18 9Z"
        fill={earned ? "#f5c451" : "none"}
        stroke={earned ? "#f5c451" : "rgb(255 255 255 / 0.35)"}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="m16 24 6 6 10-12" fill="none" stroke={earned ? "#7f1416" : "rgb(255 255 255 / 0.35)"} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
