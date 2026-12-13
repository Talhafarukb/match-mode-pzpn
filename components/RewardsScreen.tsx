"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { rewardPhoto, type RewardPhoto as Photo } from "@/lib/reward-photos";
import { ATTENTION_NOTE } from "@/lib/engine";
import { LADDER_NOTE, seasonTier } from "@/lib/ladder";
import type { Reward, RewardTier } from "@/lib/rewards";
import type { FanSummary } from "@/lib/service";
import { team } from "@/lib/teams";
import { api, usePoll } from "./api";
import { AnimatedNumber } from "./motion";
import { RewardPhoto } from "./reward-photo";
import { Shell } from "./Shell";
import { Button, Card, DemoNote, ErrorNote, Eyebrow, LinkButton, PageHeader, Progress, Skeleton, fmt } from "./ui";

/** `contactEmail`: where rewards are sent. Null until the fan adds one at their first claim. */
type Data = { rewards: Reward[]; summary: FanSummary; contactEmail: string | null; host?: boolean };
type Status = Reward["status"];
/** A reward as the screen shows it: the API's state with any claim in flight applied on top. */
type View = Reward & { busy: boolean; fresh: boolean };

const TIERS: { tier: RewardTier; note: string }[] = [
  { tier: "Season ladder", note: `${LADDER_NOTE} Gold and Platinum also need one verified match.` },
  { tier: "Matchday reward", note: "Top 10% for focus: 5% off straight away, and your name on the big screen." },
  { tier: "Focus Challenge", note: "Both halves fully focused in three matches enters the signed-shirt draw." },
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
  // The reward waiting on an email address: the first claim asks where to send it.
  const [askEmail, setAskEmail] = useState<{ r: View; choice?: string } | null>(null);
  // Gold and Platinum: the reward waiting on the fan's choice.
  const [askChoice, setAskChoice] = useState<View | null>(null);
  // The reward catalog stays folded away until the fan taps the level graph.
  const [open, setOpen] = useState(false);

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

  function claim(r: View, choice?: string) {
    setError(null);
    if (r.choices?.length && !choice) {
      setAskChoice(r);
      return;
    }
    if (!q.data?.contactEmail) {
      setAskEmail({ r, choice });
      return;
    }
    void send(r, undefined, choice);
  }

  /** Returns an error message, or null when the claim went through. */
  async function send(r: View, email?: string, choice?: string): Promise<string | null> {
    const id = r.id;
    setError(null);
    setAnnounce(`Claiming ${r.title}`);
    setBusy((s) => new Set(s).add(id));
    setFresh((s) => new Set(s).add(id));
    try {
      const next = await api<Data>("/api/rewards", { rewardId: id, email, choice });
      const code = next.rewards.find((x) => x.id === id)?.code;
      if (code) {
        setCodes((c) => ({ ...c, [id]: code }));
        setAnnounce(`${r.title} claimed. Your code is ${code.split("").join(" ")}.`);
      }
      q.setData(next);
      return null;
    } catch (e) {
      setFresh((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
      const message = e instanceof Error ? e.message : "Could not claim this reward. Try again.";
      // With the email dialog open the message shows there instead.
      if (email === undefined) setError(message);
      setAnnounce("");
      return message;
    } finally {
      setBusy((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  }

  const milestones = rewards.filter((r) => r.tier === "Season ladder" && r.progress);
  const tier = seasonTier(summary.seasonPoints);
  const readyCount = rewards.filter((r) => r.status === "unlocked").length;
  // Credit every photo this fan's page shows, once each, in the order they first appear.
  const photos = [...new Map(rewards.flatMap((r) => rewardPhoto(r.icon, teamId) ?? []).map((p) => [p.id, p])).values()];

  return (
    <Shell title="Rewards">
      <PageHeader eyebrow={`Rewards · ${club}`} title="Your rewards" />

      <dl className="grid grid-cols-3 gap-3 sm:gap-4">
        {[
          { label: "Streak", value: <span className="num">{summary.streak}</span> },
          { label: "Season points", value: <AnimatedNumber value={summary.seasonPoints} /> },
          { label: "Level", value: <span className={tier.name ? "text-gold" : ""}>{tier.name ?? "–"}</span> },
        ].map((s) => (
          <div key={s.label} className="card flex flex-col-reverse justify-end p-4 sm:p-5">
            <dt className="eyebrow mt-1.5 leading-snug">{s.label}</dt>
            <dd className="text-[1.6rem] font-extrabold leading-none sm:text-4xl">{s.value}</dd>
          </div>
        ))}
      </dl>

      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      {error ? <ErrorNote>{error}</ErrorNote> : null}

      {askChoice ? (
        <ChoiceDialog
          reward={askChoice}
          onCancel={() => setAskChoice(null)}
          onChoose={(choice) => {
            const r = askChoice;
            setAskChoice(null);
            claim(r, choice);
          }}
        />
      ) : null}

      {askEmail ? (
        <EmailDialog
          reward={askEmail.r}
          onCancel={() => setAskEmail(null)}
          onSubmit={async (email) => {
            const problem = await send(askEmail.r, email, askEmail.choice);
            if (!problem) setAskEmail(null);
            return problem;
          }}
        />
      ) : null}

      <DemoShortcut
        boost={summary.demoBoost}
        onDone={(fresh, target) => {
          q.setData(fresh);
          setCodes({});
          if (!target) return;
          // Open the catalog and the "Choose your reward" dialog for the step just reached.
          setOpen(true);
          const step = fresh.rewards.find((r) => r.id === `ladder-${target}`);
          if (step && step.status === "unlocked" && step.choices?.length) setAskChoice({ ...step, busy: false, fresh: false });
        }}
      />

      {milestones.length > 0 ? (
        <LevelGraph milestones={milestones} points={summary.seasonPoints} open={open} onToggle={() => setOpen((o) => !o)} ready={readyCount} />
      ) : null}

      {open ? (
        <div id="reward-catalog" className="fade flex flex-col gap-10">
          {TIERS.map(({ tier: t, note }, ti) => {
            const list = rewards.filter((r) => r.tier === t);
            if (list.length === 0) return null;
            return (
              <section key={t} aria-labelledby={`tier-${ti}`} className="rise" style={stagger(ti)}>
                <div className="mb-4">
                  <h2 id={`tier-${ti}`} className="display text-3xl">
                    {t}
                  </h2>
                  <p className="mt-1 text-sm text-mute">{note}</p>
                </div>
                <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {list.map((r) => (
                    <RewardCard key={r.id} r={r} teamId={teamId} onClaim={claim} featured={false} />
                  ))}
                </ul>
              </section>
            );
          })}

          <OptionalExtras />

          <DemoNote>
            {ATTENTION_NOTE} Demo build: claiming creates a real code, but no shop is connected yet. The photos illustrate the kind of
            prize; they are not the exact items.
          </DemoNote>

          {photos.length > 0 ? <Credits photos={photos} /> : null}
        </div>
      ) : null}
    </Shell>
  );
}

/* --- Demo shortcut ---------------------------------------------------------------------- */

/**
 * For demos, on every fan's Rewards page: jump straight to Gold or Platinum (season points set to 16,000
 * or 28,000, one match marked as verified) to show the reward choice and the claimed state live, then
 * reset. Clearly labelled, and the points it adds are never shown as earned.
 */
function DemoShortcut({ boost, onDone }: { boost: number; onDone: (fresh: Data, target: number | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(body: { action: "jump" | "clear"; to?: number }) {
    setBusy(true);
    setError(null);
    try {
      await api("/api/demo", body);
      const fresh = await api<Data>("/api/rewards");
      onDone(fresh, body.action === "jump" ? body.to! : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not apply the demo shortcut.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Demo shortcut" className="rounded-card border-2 border-dashed border-gold/60 p-4 sm:p-5">
      <p className="eyebrow text-gold">Demo shortcut · not real points</p>
      <p className="mt-1 text-sm text-mute">
        {boost > 0
          ? `+${fmt(boost)} demo points are added to your season points, and one match counts as verified. Not earned in a match.`
          : "Jump straight to Gold or Platinum to show the reward choice and the claimed state."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button kind="ghost" disabled={busy} onClick={() => run({ action: "jump", to: 16_000 })}>
          Demo shortcut: jump to Gold (16,000)
        </Button>
        <Button kind="ghost" disabled={busy} onClick={() => run({ action: "jump", to: 28_000 })}>
          Demo shortcut: jump to Platinum (28,000)
        </Button>
        <Button kind="quiet" disabled={busy} onClick={() => run({ action: "clear" })}>
          Demo shortcut: reset my points
        </Button>
      </div>
      <p className="mt-2 text-xs text-dim">Reset takes you back to the points you earned in matches and clears your season-ladder claims, so the demo can run again.</p>
      {error ? <p className="mt-2 text-sm font-semibold text-flare">{error}</p> : null}
    </section>
  );
}

/* --- Optional extras (no subscription: the core stays free) ----------------------------- */

function OptionalExtras() {
  const extras = [
    { title: "Printed season album", body: "Your season in print: every match you watched, your best moments and your Wrapped." },
    { title: "Exclusive content", body: "Behind-the-scenes video and interviews from the club, for fans who want more." },
  ];
  return (
    <section aria-labelledby="extras" className="rise">
      <div className="mb-4">
        <h2 id="extras" className="display text-3xl">
          Optional extras
        </h2>
        <p className="mt-1 text-sm text-mute">Match Mode itself is free, and always will be. These are optional, one-off extras.</p>
      </div>
      <ul className="grid gap-4 md:grid-cols-2">
        {extras.map((x) => (
          <li key={x.title} className="card flex flex-col gap-2 border-dashed p-5">
            <p className="eyebrow text-gold">Optional extra · coming soon</p>
            <h3 className="display text-2xl">{x.title}</h3>
            <p className="text-sm text-mute">{x.body}</p>
            <p className="mt-auto pt-2 text-xs text-dim">Placeholder, subject to content rights.</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* --- Gold and Platinum: the fan picks one reward ---------------------------------------- */

function ChoiceDialog({ reward, onCancel, onChoose }: { reward: View; onCancel: () => void; onChoose: (choice: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="choice-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(100vw-2rem,30rem)] rounded-card border border-white/15 bg-pitch p-0 text-chalk shadow-pop backdrop:bg-[#2a0809]/75"
    >
      <div className="fade p-6 sm:p-8">
        <Eyebrow className="text-gold">{reward.name ?? reward.level} reward</Eyebrow>
        <h2 id="choice-title" className="display mt-3 text-4xl">
          Choose one
        </h2>
        <fieldset className="mt-5 flex flex-col gap-2">
          <legend className="sr-only">Your {reward.name ?? reward.level} reward</legend>
          {reward.choices!.map((c) => (
            <label
              key={c.id}
              className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-inset border px-4 font-bold transition duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-chalk ${
                pick === c.id ? "border-chalk bg-rise" : "border-white/12 bg-turf hover:border-white/35"
              }`}
            >
              <input type="radio" name="reward-choice" value={c.id} checked={pick === c.id} onChange={() => setPick(c.id)} className="sr-only" />
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${pick === c.id ? "border-chalk" : "border-white/40"}`} aria-hidden>
                {pick === c.id ? <span className="h-2 w-2 rounded-full bg-chalk" /> : null}
              </span>
              <span>
                {c.title}
                {c.note ? <span className="block text-xs text-gold">{c.note}</span> : null}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button kind="quiet" onClick={onCancel}>
            Not now
          </Button>
          <Button disabled={!pick} onClick={() => pick && onChoose(pick)}>
            Claim this one
          </Button>
        </div>
      </div>
    </dialog>
  );
}

/* --- Email, asked once at the first claim -------------------------------------- */

/**
 * A modal form: the only place Match Mode asks for an email address. Native <dialog> gives focus
 * containment, Escape to close and an inert page behind it.
 */
function EmailDialog({ reward, onCancel, onSubmit }: { reward: View; onCancel: () => void; onSubmit: (email: string) => Promise<string | null> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy(true);
    setError(null);
    const problem = await onSubmit(email.trim());
    if (problem) {
      setError(problem);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="email-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(100vw-2rem,30rem)] rounded-card border border-white/15 bg-pitch p-0 text-chalk shadow-pop backdrop:bg-[#2a0809]/75"
    >
      <form onSubmit={submit} noValidate className="fade p-6 sm:p-8">
        <Eyebrow>Claim · {reward.title}</Eyebrow>
        <h2 id="email-title" className="display mt-3 text-4xl">
          Where should we send it?
        </h2>
        <p className="mt-3 text-[0.9375rem] text-mute">
          Your reward code goes to this address. We ask once, only because you are claiming a reward, and never show it to other fans.
        </p>
        <label htmlFor="claim-email" className="mt-6 block text-sm font-bold">
          Email address
        </label>
        <input
          id="claim-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          aria-invalid={error ? true : undefined}
          className="mt-2 h-13 w-full rounded-inset border border-white/25 bg-turf px-4 text-[1.0625rem] font-semibold text-chalk placeholder:font-medium placeholder:text-dim hover:border-white/45 focus:border-chalk focus-visible:rounded-inset!"
        />
        {error ? (
          <div className="mt-4">
            <ErrorNote>{error}</ErrorNote>
          </div>
        ) : null}
        <div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button kind="quiet" onClick={onCancel} disabled={busy}>
            Not now
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Claiming…" : "Claim reward"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

/* --- Level graph: the season ladder at a glance. Tap it to open the reward catalog. ----------- */

/** The prize photo, desaturated while locked, with a small pop when it is claimed on this screen. */
function PhotoStage({ r, teamId, className = "" }: { r: View; teamId: string; className?: string }) {
  return (
    <div className={`${r.fresh ? "pop" : ""} ${className}`}>
      <RewardPhoto icon={r.icon} teamId={teamId} locked={r.status === "locked"} className="aspect-[3/2] w-full" />
    </div>
  );
}

function LevelGraph({
  milestones,
  points,
  open,
  onToggle,
  ready,
}: {
  milestones: View[];
  points: number;
  open: boolean;
  onToggle: () => void;
  ready: number;
}) {
  // Steps sit evenly spaced (the points between them grow with each level); the bar fills between them in proportion.
  const n = milestones.length;
  const targets = milestones.map((m) => m.progress!.target);
  const at = (i: number) => ((i + 0.5) / n) * 100;
  const pos = (v: number) => {
    if (v <= targets[0]) return at(0) * (v / targets[0]);
    for (let i = 1; i < n; i++) {
      if (v < targets[i]) return at(i - 1) + (at(i) - at(i - 1)) * ((v - targets[i - 1]) / (targets[i] - targets[i - 1]));
    }
    return at(n - 1);
  };
  const you = pos(points);
  const upcoming = milestones.find((m) => points < m.progress!.target) ?? null;

  return (
    <Card className="rise cursor-pointer transition-colors duration-150 hover:border-white/25" as="section">
      {/* The whole card opens the catalog with a tap; the button does the same for keyboards and screen readers. */}
      <div onClick={onToggle}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Eyebrow>Your level</Eyebrow>
            <p className="mt-1 text-sm text-mute">
              {upcoming ? (
                <>
                  <span className="num font-bold text-chalk">{fmt(upcoming.progress!.target - points)}</span> points to {upcoming.name}
                </>
              ) : (
                "Platinum: the whole ladder is yours"
              )}
            </p>
          </div>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="reward-catalog"
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
            className="inline-flex h-11 items-center gap-2 rounded-md border border-white/20 bg-slate px-4 text-xs font-extrabold uppercase tracking-[0.12em] text-chalk transition duration-150 hover:border-white/40"
          >
            {ready > 0 && !open ? (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[0.6875rem] text-ink">{ready}</span>
            ) : null}
            {open ? "Hide rewards" : "See rewards"}
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className={open ? "rotate-180" : ""}>
              <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        <div className="mt-6">
          <div className="relative">
            <div className="relative h-7">
              {/* Kept inside the card: anchored left near the start of the bar, right near the end. */}
              <span
                className="absolute bottom-0 flex items-baseline gap-2 whitespace-nowrap"
                style={{ left: `${you}%`, transform: you < 15 ? "none" : you > 85 ? "translateX(-100%)" : "translateX(-50%)" }}
              >
                <span className="eyebrow text-brand-soft">You</span>
                <AnimatedNumber value={points} className="text-xl font-bold leading-none text-chalk" />
              </span>
            </div>
            <div className="relative mt-2 h-2 rounded-full bg-rise">
              <div
                className="absolute inset-y-0 left-0 w-full origin-left rounded-full bg-brand transition-transform duration-400 ease-snap"
                style={{ transform: `scaleX(${you / 100})` }}
              />
              {milestones.map((m, i) => {
                const reached = points >= m.progress!.target;
                return (
                  <span
                    key={m.id}
                    aria-hidden
                    className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${
                      m.status === "claimed" ? "border-gold bg-gold" : reached ? "border-white bg-white" : m === upcoming ? "border-brand-soft bg-ink" : "border-edge bg-pitch"
                    }`}
                    style={{ left: `${at(i)}%` }}
                  />
                );
              })}
              <span className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-ink bg-brand" style={{ left: `${you}%` }} aria-hidden />
            </div>
            <ol className="mt-3 grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }} aria-label="Season ladder">
              {milestones.map((m) => {
                const reached = points >= m.progress!.target;
                return (
                  <li key={m.id} className="flex flex-col items-center text-center">
                    <span className={`display text-[0.8125rem] leading-none min-[400px]:text-base sm:text-xl ${reached ? "text-gold" : ""}`}>{m.name}</span>
                    <span className="num mt-1 text-[0.6875rem] text-mute sm:text-sm">{fmt(m.progress!.target)}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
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
      {r.name ? <p className="eyebrow mt-5 text-gold">{r.name}</p> : null}
      <h3 className={`display text-2xl ${r.name ? "mt-1" : "mt-5"}`}>{r.title}</h3>
      <p className="mt-1.5 text-sm text-mute">{r.how}</p>
      {r.choices ? (
        r.choice ? (
          <p className="mt-2 text-sm">
            You chose: <span className="font-bold">{r.choices.find((c) => c.id === r.choice)?.title}</span>
          </p>
        ) : (
          <div className="mt-3">
            <p className="eyebrow">Choose one</p>
            <ul className="mt-1.5 flex flex-col gap-1 text-sm">
              {r.choices.map((c) => (
                <li key={c.id}>
                  {c.title}
                  {c.note ? <span className="block text-xs font-bold text-gold">{c.note}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        )
      ) : null}
      {r.benefits ? (
        <div className="mt-3 border-t border-line pt-3">
          <p className="eyebrow">Tier benefits</p>
          <ul className="mt-1.5 flex flex-col gap-0.5 text-sm text-mute">
            {r.benefits.map((b) => (
              <li key={b}>· {b}</li>
            ))}
          </ul>
        </div>
      ) : null}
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
        <p className="eyebrow text-[0.625rem] leading-none">{busy ? "Issuing code" : "Your code"}</p>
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
    <span className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[0.6875rem] font-medium uppercase tracking-[0.12em] ${s.cls}`}>
      <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {s.icon}
      </svg>
      {s.label}
    </span>
  );
}

/* --- Photo credits ------------------------------------------------------------ */

const creditLink =
  "inline-flex min-h-11 items-center rounded-md underline decoration-edge underline-offset-4 transition duration-150 ease-snap hover:text-chalk hover:decoration-mute active:scale-[0.98]";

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
