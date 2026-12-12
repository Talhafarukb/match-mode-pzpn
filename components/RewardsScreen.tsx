"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { rewardPhoto, type RewardPhoto as Photo } from "@/lib/reward-photos";
import type { Reward, RewardTier } from "@/lib/rewards";
import type { FanSummary } from "@/lib/service";
import { team } from "@/lib/teams";
import { api, usePoll } from "./api";
import { AnimatedNumber } from "./motion";
import { RewardPhoto } from "./reward-photo";
import { Shell } from "./Shell";
import { Button, Card, DemoNote, ErrorNote, Eyebrow, LinkButton, PageHeader, Progress, Skeleton, Stat, fmt } from "./ui";

type Data = { rewards: Reward[]; summary: FanSummary };
type Status = Reward["status"];
/** A reward as the screen shows it: the API's state with any claim in flight applied on top. */
type View = Reward & { busy: boolean; fresh: boolean };

const TIERS: { tier: RewardTier; note: string }[] = [
  { tier: "Every match", note: "A fan shop discount for every match you finish in Match Mode." },
  { tier: "Streaks", note: "Finish matches back to back." },
  { tier: "Season milestones", note: "Season points add up across every match." },
  { tier: "Top of the table", note: "Out-sit the other fans on the night or across the season." },
  { tier: "Matchday draw", note: "Every completed match is an entry." },
];

const stagger = (i: number): CSSProperties => ({ animationDelay: `${Math.min(i, 10) * 40}ms` });

function toGo(r: Reward): string {
  const p = r.progress!;
  const left = Math.max(0, p.target - p.current);
  if (p.unit === "points") return `${fmt(left)} points to go`;
  if (p.unit === "matches in a row") return `${left} more ${left === 1 ? "match" : "matches"} in a row`;
  return `${fmt(left)} ${p.unit} to go`;
}

export default function RewardsScreen() {
  const q = usePoll<Data>("/api/rewards", 4000);
  // Claims made on this screen. `codes` wins over a poll that was already in flight when the claim landed.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [codes, setCodes] = useState<Readonly<Record<string, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");

  if (q.error && !q.data) {
    return (
      <Shell title="Rewards">
        <PageHeader eyebrow="Rewards" title="Real football rewards">
          Points from Match Mode turn into prizes from your club.
        </PageHeader>
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <p className="font-medium">Create your fan profile to see your rewards.</p>
          <LinkButton href="/">Set up profile</LinkButton>
        </Card>
      </Shell>
    );
  }
  if (!q.data) return <RewardsSkeleton />;

  const { summary } = q.data;
  const teamId = summary.fan.teamId;
  const club = team(teamId).name;

  const rewards: View[] = q.data.rewards.map((r) => {
    const code = codes[r.id] ?? r.code;
    const pending = busy.has(r.id);
    const status: Status = code || pending ? "claimed" : r.status;
    return { ...r, code, status, busy: pending && !code, fresh: fresh.has(r.id) };
  });

  async function claim(r: View) {
    const id = r.id;
    setError(null);
    setAnnounce(`Claiming ${r.title}`);
    setBusy((s) => new Set(s).add(id));
    setFresh((s) => new Set(s).add(id));
    try {
      const next = await api<Data>("/api/rewards", { rewardId: id });
      const code = next.rewards.find((x) => x.id === id)?.code;
      if (code) {
        setCodes((c) => ({ ...c, [id]: code }));
        setAnnounce(`${r.title} claimed. Your code is ${code.split("").join(" ")}.`);
      }
      q.setData(next);
    } catch (e) {
      setFresh((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
      setError(e instanceof Error ? e.message : "Could not claim this reward. Try again.");
      setAnnounce("");
    } finally {
      setBusy((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  }

  // Ready rewards stay in the featured band after they are claimed here, so the code appears in place.
  const ready = rewards.filter((r) => r.status === "unlocked" || r.fresh);
  const next =
    rewards
      .filter((r) => r.status === "locked" && r.progress && r.progress.target > 0)
      .sort((a, b) => {
        const ra = a.progress!.current / a.progress!.target;
        const rb = b.progress!.current / b.progress!.target;
        return rb - ra || a.progress!.target - a.progress!.current - (b.progress!.target - b.progress!.current);
      })[0] ?? null;
  const milestones = rewards.filter((r) => r.tier === "Season milestones" && r.progress);
  // Credit every photo this fan's page shows, once each, in the order they first appear.
  const photos = [...new Map(rewards.flatMap((r) => rewardPhoto(r.icon, teamId) ?? []).map((p) => [p.id, p])).values()];

  return (
    <Shell title="Rewards">
      <PageHeader
        eyebrow={`Rewards · ${club}`}
        title="Real football rewards"
        actions={
          <dl className="flex gap-8">
            <Stat label="Season points" value={<AnimatedNumber value={summary.seasonPoints} />} />
            <Stat label={summary.completed === 1 ? "Match completed" : "Matches completed"} value={fmt(summary.completed)} />
            <Stat label="Best streak" value={fmt(summary.bestStreak)} />
          </dl>
        }
      >
        Every untouched minute of play earns points. Points turn into {club} gear, tickets and fan shop discounts.
      </PageHeader>

      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      {error ? <ErrorNote>{error}</ErrorNote> : null}

      <Featured ready={ready} next={next} teamId={teamId} onClaim={claim} />

      {milestones.length > 0 ? <Ladder milestones={milestones} points={summary.seasonPoints} teamId={teamId} /> : null}

      <div className="flex flex-col gap-10 pt-4">
        {TIERS.map(({ tier, note }, ti) => {
          const list = rewards.filter((r) => r.tier === tier);
          if (list.length === 0) return null;
          const won = list.filter((r) => r.status !== "locked").length;
          return (
            <section key={tier} aria-labelledby={`tier-${ti}`} className="rise" style={stagger(ti + 4)}>
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <div className="min-w-0">
                  <h2 id={`tier-${ti}`} className="display text-3xl">
                    {tier}
                  </h2>
                  <p className="mt-1 text-sm text-mute">{note}</p>
                </div>
                <p className="eyebrow">
                  <span className="num text-sm text-chalk">{won}</span> of <span className="num text-sm text-chalk">{list.length}</span> earned
                </p>
              </div>
              <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {list.map((r) => (
                  <RewardCard key={r.id} r={r} teamId={teamId} onClaim={claim} featured={ready.some((x) => x.id === r.id)} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <DemoNote>
        Demo build: claiming creates a real code in the database, but no shop is connected yet. In the live product the club or
        sponsor fulfils the reward. Point thresholds are set low so a two-match demo can reach the shirt. The photos illustrate the
        kind of prize; they are not the exact items.
      </DemoNote>

      {photos.length > 0 ? <Credits photos={photos} /> : null}
    </Shell>
  );
}

/* --- Featured band ------------------------------------------------------------ */

function Featured({ ready, next, teamId, onClaim }: { ready: View[]; next: View | null; teamId: string; onClaim: (r: View) => void }) {
  if (ready.length === 0 && !next) return null;

  if (ready.length === 0 && next) {
    return (
      <section aria-label="Next reward" className="rise">
        <NextCard r={next} teamId={teamId} wide lead />
      </section>
    );
  }

  const one = ready.length === 1;
  return (
    <section aria-label="Ready to claim" className={`grid gap-6 ${one ? "lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]" : "md:grid-cols-2 lg:grid-cols-3"}`}>
      {ready.map((r, i) => (
        <div key={r.id} className="rise flex" style={stagger(i)}>
          <ReadyCard r={r} teamId={teamId} wide={one} onClaim={onClaim} />
        </div>
      ))}
      {next ? (
        <div className="rise flex" style={stagger(ready.length)}>
          <NextCard r={next} teamId={teamId} />
        </div>
      ) : null}
    </section>
  );
}

/** The prize photo, desaturated while locked, with a small pop when it is claimed on this screen. */
function PhotoStage({ r, teamId, className = "" }: { r: View; teamId: string; className?: string }) {
  return (
    <div className={`${r.fresh ? "pop" : ""} ${className}`}>
      <RewardPhoto icon={r.icon} teamId={teamId} locked={r.status === "locked"} className="aspect-[3/2] w-full" />
    </div>
  );
}

function ReadyCard({ r, teamId, wide, onClaim }: { r: View; teamId: string; wide: boolean; onClaim: (r: View) => void }) {
  const won = r.status === "claimed";
  return (
    <article
      className={`card flex w-full gap-6 p-6 transition-colors duration-300 ${won ? "border-gold/45!" : "border-brand-soft/35!"} ${
        wide ? "flex-col sm:flex-row sm:items-stretch" : "flex-col"
      }`}
    >
      <PhotoStage r={r} teamId={teamId} className={wide ? "w-full self-start sm:w-[48%] sm:shrink-0" : "w-full"} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-3">
          <Eyebrow>{r.tier}</Eyebrow>
          <StatusPill status={r.status} busy={r.busy} />
        </div>
        <h3 className="display mt-3 text-3xl">{r.title}</h3>
        <p className="mt-2 text-sm text-mute">{r.how}</p>
        <div className="mt-auto pt-6">
          <Action r={r} onClaim={onClaim} />
        </div>
      </div>
    </article>
  );
}

function NextCard({ r, teamId, wide = false, lead = false }: { r: View; teamId: string; wide?: boolean; lead?: boolean }) {
  const p = r.progress!;
  return (
    <article className={`card flex w-full gap-6 p-6 ${wide ? "flex-col sm:flex-row sm:items-stretch" : "flex-col"}`}>
      <PhotoStage r={r} teamId={teamId} className={wide ? "w-full self-start sm:w-[44%] sm:shrink-0" : "w-full"} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-3">
          <Eyebrow>Next up · {r.tier}</Eyebrow>
          <StatusPill status="locked" />
        </div>
        <h3 className={`display mt-3 ${lead ? "text-4xl" : "text-3xl"}`}>{r.title}</h3>
        <p className="mt-2 text-sm text-mute">{r.how}</p>
        <div className="mt-auto pt-6">
          <p className={`num font-bold leading-none ${lead ? "text-5xl text-brand-soft" : "text-4xl text-chalk"}`}>{toGo(r)}</p>
          <div className="mt-4">
            <Progress current={p.current} target={p.target} />
          </div>
          <p className="mt-2 text-xs text-mute">
            <span className="num text-sm text-chalk">{fmt(p.current)}</span> of <span className="num text-sm">{fmt(p.target)}</span> {p.unit}
          </p>
        </div>
      </div>
    </article>
  );
}

/* --- Season ladder ------------------------------------------------------------ */

function Ladder({ milestones, points, teamId }: { milestones: View[]; points: number; teamId: string }) {
  const max = Math.max(...milestones.map((m) => m.progress!.target));
  const pos = (v: number) => Math.max(0, Math.min(100, (v / max) * 100));
  const upcoming = milestones.find((m) => points < m.progress!.target) ?? null;
  const you = pos(points);
  const align = (x: number) => (x > 86 ? "right" : x < 12 ? "left" : "center");
  const place = (x: number): CSSProperties => {
    const a = align(x);
    return { left: `${x}%`, transform: a === "center" ? "translateX(-50%)" : a === "right" ? "translateX(-100%)" : undefined };
  };

  return (
    <Card className="rise overflow-hidden" as="section">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div>
          <Eyebrow>Season ladder</Eyebrow>
          <h2 className="display mt-2 text-3xl">Points to prizes</h2>
        </div>
        <p className="text-sm text-mute">
          {upcoming ? (
            <>
              <span className="num text-2xl font-bold text-chalk">{fmt(upcoming.progress!.target - points)}</span> points to the{" "}
              {upcoming.icon === "shirt" ? "shirt" : upcoming.icon === "ticket" ? "tickets" : "voucher"}
            </>
          ) : (
            "Every season milestone reached"
          )}
        </p>
      </div>

      <div className="relative mt-8 px-2">
        {/* Where the fan is now. */}
        <div className="relative h-12">
          <div className="absolute bottom-0 flex flex-col" style={place(you)}>
            <span className={`flex items-baseline gap-2 whitespace-nowrap ${align(you) === "right" ? "justify-end" : ""}`}>
              <span className="eyebrow text-brand-soft">You</span>
              <AnimatedNumber value={points} className="text-2xl font-bold leading-none text-chalk" />
            </span>
          </div>
        </div>
        <div className="relative mt-2 h-2 rounded-full bg-rise">
          <div
            className="absolute inset-y-0 left-0 w-full origin-left rounded-full bg-brand transition-transform duration-400 ease-snap"
            style={{ transform: `scaleX(${you / 100})` }}
          />
          <span
            className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-ink bg-brand"
            style={{ left: `${you}%` }}
            aria-hidden
          />
          {milestones.map((m) => {
            const reached = points >= m.progress!.target;
            const won = m.status === "claimed";
            const isNext = m === upcoming;
            return (
              <span
                key={m.id}
                aria-hidden
                className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${
                  won ? "border-gold bg-gold" : reached ? "border-white bg-white" : isNext ? "border-brand-soft bg-ink" : "border-edge bg-pitch"
                }`}
                style={{ left: `${pos(m.progress!.target)}%` }}
              />
            );
          })}
        </div>

        <ol className="relative mt-4 h-[212px]">
          {milestones.map((m) => {
            const x = pos(m.progress!.target);
            const reached = points >= m.progress!.target;
            const won = m.status === "claimed";
            const a = align(x);
            return (
              <li
                key={m.id}
                className={`absolute top-0 flex w-48 flex-col ${a === "right" ? "items-end text-right" : a === "left" ? "items-start" : "items-center text-center"}`}
                style={place(x)}
              >
                <span className={`h-3 w-px ${won ? "bg-gold" : reached ? "bg-brand-soft" : "bg-edge"}`} aria-hidden />
                <RewardPhoto icon={m.icon} teamId={teamId} locked={!reached} iconSize={48} className="mb-3 aspect-[3/2] w-36" />
                <span className={`num text-2xl font-bold leading-none ${won ? "text-gold" : "text-chalk"}`}>{fmt(m.progress!.target)}</span>
                <span className="mt-1 text-sm leading-snug text-chalk">{m.title}</span>
                <span className={`eyebrow mt-1 ${won ? "text-gold" : reached || m === upcoming ? "text-brand-soft" : ""}`}>
                  {won ? "Claimed" : reached ? "Ready" : m === upcoming ? "Next" : "Locked"}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </Card>
  );
}

/* --- Reward cards ------------------------------------------------------------- */

function RewardCard({ r, teamId, onClaim, featured }: { r: View; teamId: string; onClaim: (r: View) => void; featured: boolean }) {
  const tone = r.status === "unlocked" ? "border-brand-soft/35!" : r.status === "claimed" ? "border-gold/40!" : "";
  return (
    <li className={`card flex flex-col p-5 transition-colors duration-300 ${tone}`}>
      <div className="relative">
        <PhotoStage r={r} teamId={teamId} />
        <div className="absolute right-3 top-3">
          <StatusPill status={r.status} busy={r.busy} />
        </div>
      </div>
      <h3 className="display mt-5 text-2xl">{r.title}</h3>
      <p className="mt-1.5 text-sm text-mute">{r.how}</p>
      <div className="mt-auto pt-5">
        {r.status === "locked" ? (
          r.progress ? (
            <div>
              <Progress current={r.progress.current} target={r.progress.target} />
              <p className="mt-2 flex justify-between gap-3 text-xs text-mute">
                <span>
                  <span className="num text-sm text-chalk">{fmt(r.progress.current)}</span> of {fmt(r.progress.target)} {r.progress.unit}
                </span>
                <span>{toGo(r)}</span>
              </p>
            </div>
          ) : null
        ) : (
          <Action r={r} onClaim={onClaim} quiet={featured} />
        )}
      </div>
    </li>
  );
}

/** The bottom of a ready card: a Claim button that becomes the code in the same 56px slot. */
function Action({ r, onClaim, quiet = false }: { r: View; onClaim: (r: View) => void; quiet?: boolean }) {
  if (r.status === "unlocked") {
    return (
      <Button size="lg" kind={quiet ? "ghost" : "primary"} className="w-full" onClick={() => onClaim(r)}>
        Claim
        <span className="sr-only"> {r.title}</span>
      </Button>
    );
  }
  if (r.status === "claimed") return <CodeSlot code={r.code} busy={r.busy} title={r.title} />;
  return null;
}

function CodeSlot({ code, busy, title }: { code: string | null; busy: boolean; title: string }) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied("idle"), 1800);
  }

  return (
    <div className="flex h-14 items-center justify-between gap-3 rounded-inset border border-dashed border-gold/45 bg-gold/[0.06] pl-4 pr-1.5">
      <div className="min-w-0">
        <p className="eyebrow text-[10px] leading-none">{busy ? "Issuing code" : "Your code"}</p>
        {code ? (
          <p className="fade mt-1 truncate font-mono text-base font-semibold leading-none tracking-[0.12em] text-gold">{code}</p>
        ) : (
          <Skeleton className="mt-1 h-4 w-36" />
        )}
      </div>
      <Button kind="ghost" onClick={copy} disabled={!code} className="w-28 shrink-0 text-base">
        <span aria-live="polite">{copied === "copied" ? "Copied" : copied === "failed" ? "Select it" : "Copy"}</span>
        <span className="sr-only"> code for {title}</span>
      </Button>
    </div>
  );
}

function StatusPill({ status, busy = false }: { status: Status; busy?: boolean }) {
  const look: Record<Status, { label: string; cls: string; icon: ReactNode }> = {
    locked: {
      label: "Locked",
      cls: "border-edge bg-ink text-mute",
      icon: <path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v6.5h-9Z" />,
    },
    unlocked: {
      label: "Ready",
      cls: "border-brand bg-brand text-white",
      icon: <path d="M8 2v3M8 11v3M2 8h3M11 8h3" />,
    },
    claimed: {
      label: busy ? "Claiming" : "Claimed",
      cls: "border-gold bg-gold text-ink",
      icon: <path d="m3.5 8.5 3 3 6-7" />,
    },
  };
  const s = look[status];
  return (
    <span className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em] ${s.cls}`}>
      <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {s.icon}
      </svg>
      {s.label}
    </span>
  );
}

/* --- Photo credits ------------------------------------------------------------ */

const creditLink =
  "inline-flex min-h-10 items-center rounded-md underline decoration-edge underline-offset-4 transition duration-150 ease-snap hover:text-chalk hover:decoration-mute active:scale-[0.98]";

function Credits({ photos }: { photos: Photo[] }) {
  return (
    <section aria-labelledby="photo-credits" className="border-t border-line pt-6">
      <h2 id="photo-credits" className="eyebrow">
        Photo credits
      </h2>
      <ul className="mt-2 flex flex-col text-xs text-dim">
        {photos.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-1.5">
            <span className="text-mute">{p.title}</span>
            <span>by {p.author},</span>
            <a href={p.licenceUrl} target="_blank" rel="noreferrer license" className={creditLink}>
              {p.licence}
            </a>
            <span aria-hidden>·</span>
            <a href={p.page} target="_blank" rel="noreferrer" className={creditLink}>
              Wikimedia Commons
              <span className="sr-only"> page for {p.title} (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-dim">Photos are cropped to fit the frames on this page.</p>
    </section>
  );
}

/* --- Loading ------------------------------------------------------------------ */

function RewardsSkeleton() {
  return (
    <Shell title="Rewards">
      <div role="status" aria-label="Loading rewards" className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div>
            <Skeleton className="mb-2 h-3 w-40" />
            <Skeleton className="h-[57px] w-[min(560px,80vw)]" />
            <Skeleton className="mt-3 h-5 w-[min(520px,70vw)]" />
          </div>
          <div className="flex gap-10">
            {[0, 1, 2].map((i) => (
              <div key={i}>
                <Skeleton className="h-9 w-20" />
                <Skeleton className="mt-1.5 h-3 w-24" />
              </div>
            ))}
          </div>
        </div>
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[470px] rounded-card" />
          ))}
        </div>
        <Skeleton className="h-[400px] rounded-card" />
      </div>
    </Shell>
  );
}
