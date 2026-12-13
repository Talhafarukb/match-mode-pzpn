"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ATTENTION_NOTE, TAGLINE } from "@/lib/engine";
import type { PartnerStats } from "@/lib/partner";
import { PREF_KEYS, PREF_LABELS } from "@/lib/prefs-shared";
import { usePoll } from "./api";
import { Logo } from "./Shell";
import { Card, Eyebrow, Skeleton, VIEW_LABEL, fmt, type ViewModeName } from "./ui";

/*
  The partner dashboard (/partner). Anonymous and aggregated only: counts, rates and averages, never a name,
  an email or a single fan's record. The incentive test card is sample data and says so.
*/

const SPLIT_COLOURS: Record<ViewModeName, string> = { stadium: "bg-gold", home: "bg-chalk", phone: "bg-brand", driving: "bg-slate" };

// Illustrative only: participation by segment for two rewards. Replace with a real A/B test before deciding anything.
const SAMPLE_TEST = {
  a: "Signed shirt draw",
  b: "15% fan shop discount",
  rows: [
    { segment: "Stadium", a: 42, b: 31 },
    { segment: "Home", a: 27, b: 36 },
    { segment: "Phone", a: 19, b: 33 },
  ],
};

export default function PartnerScreen() {
  const q = usePoll<PartnerStats>("/api/partner", 5000);
  const s = q.data;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 bg-pitch/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-5 lg:h-20 lg:px-10">
          <Link href="/" aria-label="Match Mode home" className="rounded-md">
            <Logo />
          </Link>
          <Link href="/" className="inline-flex h-11 items-center rounded-md px-3 text-xs font-extrabold uppercase tracking-[0.12em] text-mute hover:bg-white/8 hover:text-chalk">
            Back to the app
          </Link>
        </div>
        <div aria-hidden className="flag-rule h-1" />
      </header>

      <main className="mx-auto flex w-full max-w-[1180px] flex-col gap-8 px-4 pb-20 pt-8 sm:px-5 lg:px-10 lg:pt-12">
        <header className="flex flex-col gap-4">
          <p className="eyebrow flex items-center gap-3">
            <span aria-hidden className="h-0.5 w-8 bg-brand-soft" />
            Partner dashboard · {s?.partner ?? "[Sportswear Partner]"}
          </p>
          <h1 className="display text-[3rem] uppercase leading-[0.9] sm:text-7xl">Focus Challenge</h1>
          <div aria-hidden className="flag-rule w-20" />
          <p className="max-w-2xl text-[1.0625rem] leading-relaxed text-mute">
            <span className="block font-bold text-chalk">{TAGLINE}</span>
            Anonymous, aggregated numbers only: no names, no emails, no individual records. Updated every few seconds.
          </p>
        </header>

        <Card className="rise border-gold/40!" as="section">
          <Eyebrow className="text-gold">Activation · presented by {s?.partner ?? "[Sportswear Partner]"}</Eyebrow>
          <h2 className="display mt-2 text-3xl">Stay focused for both halves in 3 matches</h2>
          <p className="mt-2 max-w-2xl text-mute">Fans who do enter a draw for signed shirts. Both halves means every minute of both halves in Match Mode.</p>
          {s ? (
            <dl className="mt-5 grid grid-cols-3 gap-4 border-t border-line pt-5">
              <Num label="Entered the draw" value={s.challenge.entered} />
              <Num label="Qualified" value={s.challenge.qualified} />
              <Num label="On the way" value={s.challenge.inProgress} />
            </dl>
          ) : (
            <Skeleton className="mt-5 h-16 w-full" />
          )}
        </Card>

        {s ? (
          <>
            <section aria-labelledby="reach" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <h2 id="reach" className="sr-only">
                Reach and engagement
              </h2>
              <Tile label="Fans joined" value={fmt(s.fansJoined)} />
              <Tile label="Participation rate" value={`${s.participationPct}%`} sub={`${fmt(s.participants)} played at least one match`} />
              <Tile label="Average focused minutes" value={fmt(s.avgFocusedMin)} sub="per finished match" />
              <Tile label="Verified matches" value={`${s.verifiedPct}%`} sub="stadium check-in or quiz" />
              <Tile label="Rewards unlocked" value={fmt(s.rewardsUnlocked)} />
              <Tile label="Rewards redeemed" value={fmt(s.rewardsRedeemed)} sub="codes issued" />
              <Tile
                label="Half-time responses"
                value={fmt(s.halfTime.responses)}
                sub={s.halfTime.eligible ? `${Math.round((s.halfTime.responses / s.halfTime.eligible) * 100)}% of eligible fans` : "no matches yet"}
              />
              <Tile label="Match sessions" value={fmt(s.sessions)} />
            </section>

            <Card className="rise" as="section">
              <Eyebrow>Where fans watch</Eyebrow>
              <h2 className="display mt-2 text-3xl">Stadium, home, phone, car</h2>
              <Split split={s.split} />
            </Card>

            <Card className="rise" as="section">
              <Eyebrow>Half-time activation · presented by {s.partner}</Eyebrow>
              <h2 className="display mt-2 text-3xl">Who scores next?</h2>
              <p className="mt-2 text-sm text-mute">Stadium and home answers together. Answering earns fans 10 points; nobody is asked for anything else.</p>
              <ol className="mt-5 flex flex-col gap-3">
                {s.halfTime.options.map((o) => {
                  const pct = s.halfTime.responses ? Math.round((o.votes / s.halfTime.responses) * 100) : 0;
                  return (
                    <li key={o.id}>
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="font-medium">{o.label}</span>
                        <span className="num text-lg">
                          {pct}% <span className="text-sm text-mute">· {o.votes}</span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-turf" aria-hidden>
                        <div className="h-full origin-left rounded-full bg-gold" style={{ transform: `scaleX(${pct / 100})` }} />
                      </div>
                    </li>
                  );
                })}
              </ol>
            </Card>
          </>
        ) : (
          <Skeleton className="h-96 w-full rounded-card" />
        )}

        {s ? (
          <Card className="rise" as="section">
            <Eyebrow>Accessibility</Eyebrow>
            <h2 className="display mt-2 text-3xl">Fans using each feature</h2>
            <p className="mt-2 text-sm text-mute">Anonymous counts of fans with each setting switched on.</p>
            <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-5">
              {PREF_KEYS.map((k) => (
                <div key={k}>
                  <dd className="num text-4xl font-bold leading-none">{fmt(s.accessibility[k])}</dd>
                  <dt className="eyebrow mt-1.5">{PREF_LABELS[k].title}</dt>
                </div>
              ))}
            </dl>
          </Card>
        ) : null}

        <Card className="rise border-dashed" as="section">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Eyebrow>Incentive test</Eyebrow>
              <h2 className="display mt-2 text-3xl">
                {SAMPLE_TEST.a} v {SAMPLE_TEST.b}
              </h2>
            </div>
            <span className="rounded-full border-2 border-flare px-3 py-1 text-xs font-extrabold uppercase tracking-[0.14em] text-flare">
              Sample data · illustrative
            </span>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-mute">
            Participation rate by segment for two rewards. These numbers are made up to show the comparison; they do not come from real
            fans. Run a real split test before choosing.
          </p>
          <table className="mt-5 w-full table-fixed border-collapse text-left">
            <caption className="sr-only">Sample participation rates by segment for two rewards</caption>
            <thead>
              <tr className="eyebrow">
                <th scope="col" className="pb-2 font-extrabold">
                  Segment
                </th>
                <th scope="col" className="pb-2 font-extrabold">
                  {SAMPLE_TEST.a}
                </th>
                <th scope="col" className="pb-2 font-extrabold">
                  {SAMPLE_TEST.b}
                </th>
              </tr>
            </thead>
            <tbody>
              {SAMPLE_TEST.rows.map((r) => (
                <tr key={r.segment} className="border-t border-line">
                  <th scope="row" className="py-3 font-bold">
                    {r.segment}
                  </th>
                  <Rate value={r.a} win={r.a > r.b} />
                  <Rate value={r.b} win={r.b > r.a} />
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-sm text-mute">In this sample the draw pulls best in the stadium, while the discount wins at home and on phones.</p>
        </Card>

        <p className="max-w-3xl border-t border-white/12 pt-6 text-xs leading-relaxed text-dim">{ATTENTION_NOTE}</p>
      </main>
    </div>
  );
}

function Num({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dd className="num text-4xl font-bold leading-none">{fmt(value)}</dd>
      <dt className="eyebrow mt-1.5">{label}</dt>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="card p-5">
      <p className="eyebrow">{label}</p>
      <p className="num mt-2 text-4xl font-bold leading-none">{value}</p>
      {sub ? <p className="mt-1.5 text-xs text-mute">{sub}</p> : null}
    </div>
  );
}

function Rate({ value, win }: { value: number; win: boolean }) {
  return (
    <td className="py-3 pr-4">
      <span className={`num text-xl font-bold ${win ? "text-gold" : ""}`}>{value}%</span>
      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-turf" aria-hidden>
        <span className={`block h-full origin-left rounded-full ${win ? "bg-gold" : "bg-white/30"}`} style={{ transform: `scaleX(${value / 100})` }} />
      </span>
    </td>
  );
}

function Split({ split }: { split: PartnerStats["split"] }) {
  const modes = Object.keys(split) as ViewModeName[];
  const total = modes.reduce((a, m) => a + split[m], 0);
  return (
    <div className="mt-5">
      <div className="flex h-4 overflow-hidden rounded-full bg-turf" role="img" aria-label={modes.map((m) => `${VIEW_LABEL[m]} ${split[m]}`).join(", ")}>
        {total
          ? modes.map((m) => (split[m] ? <span key={m} className={SPLIT_COLOURS[m]} style={{ width: `${(split[m] / total) * 100}%` }} /> : null))
          : null}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {modes.map((m) => (
          <li key={m} className="flex items-center gap-2.5">
            <span aria-hidden className={`h-3 w-3 shrink-0 rounded-full ${SPLIT_COLOURS[m]}`} />
            <span className="font-medium">{VIEW_LABEL[m]}</span>
            <span className="num ml-auto text-mute">
              {split[m]} · {total ? Math.round((split[m] / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
