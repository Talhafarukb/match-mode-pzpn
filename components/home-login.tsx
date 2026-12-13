"use client";

import { useState } from "react";
import { TAGLINE } from "@/lib/engine";
import { NICK_MAX, NICK_MIN, nicknameLength, nicknameProblem } from "@/lib/nickname";
import type { Fan } from "@/lib/service";
import { TEAMS, team } from "@/lib/teams";
import { api } from "./api";
import { Logo } from "./Shell";
import { Button, ErrorNote, Eyebrow, Shirt, TeamBadge } from "./ui";

/** Lech Poznań first: the demo is centred on Lech. The rest keep their order. */
const PICKER = [team("lech"), ...TEAMS.filter((t) => t.id !== "lech")];

const VALUE_PROPS: { title: string; body: string }[] = [
  { title: "Earn while you watch", body: "8 points for every focused minute, up to 12 with a streak. Nothing is ever taken away." },
  { title: "One table for the room", body: "Everyone here joins with a nickname and plays on the same ranking." },
  { title: "Real rewards", body: "Silver, Gold and Platinum unlock your team's shirt, tickets and experiences." },
];

const FIELD =
  "mt-2 h-13 w-full rounded-inset border border-white/25 bg-turf px-4 text-[1.0625rem] font-semibold text-chalk transition-colors duration-150 ease-snap placeholder:font-medium placeholder:text-dim hover:border-white/45 focus:border-chalk focus-visible:rounded-inset!";

type Existing = { name: string; teamId: string; teamName: string };
type LoginResult = { fan: Fan; created: boolean } | { needsProfile: true; nickname: string } | { existing: Existing };
type Step = { kind: "nickname" } | { kind: "confirm"; who: Existing } | { kind: "team"; nickname: string };

function stagger(i: number) {
  return { animationDelay: `${i * 50}ms` };
}

export function LoginScreen({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>({ kind: "nickname" });
  const [nickname, setNickname] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  return (
    // Phones: headline, then the form, then the three points. Desktop: headline and points left, form right.
    <div className="mx-auto grid min-h-dvh w-full max-w-[1280px] grid-cols-1 content-center gap-10 px-5 py-10 lg:grid-cols-12 lg:gap-x-16 lg:gap-y-12 lg:px-12 lg:py-16">
      <div className="flex flex-col justify-end lg:col-span-7 lg:row-start-1">
        <div className="rise">
          <Logo size="lg" />
        </div>
        <p className="eyebrow rise mt-14 flex items-center gap-3" style={stagger(1)}>
          <span aria-hidden className="h-0.5 w-8 bg-brand-soft" />
          {TAGLINE}
        </p>
        <h1 className="display rise mt-5 text-[3.6rem] leading-[0.88] sm:text-[5rem] lg:text-[5.6rem] xl:text-[6.6rem]" style={stagger(1)}>
          <span className="uppercase">Phone down.</span>
          <br />
          <span className="italic text-brand-soft">Eyes on the pitch.</span>
        </h1>
        <div aria-hidden className="flag-rule rise mt-8 w-24" style={stagger(2)} />
      </div>

      <div className="flex items-center lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-1">
        <div className="card rise w-full p-6 shadow-pop sm:p-8 lg:p-10" style={stagger(2)}>
          {step.kind === "nickname" ? (
            <NicknameStep
              nickname={nickname}
              setNickname={setNickname}
              notice={notice}
              onExisting={(who) => setStep({ kind: "confirm", who })}
              onNew={(n) => setStep({ kind: "team", nickname: n })}
              onDone={onDone}
            />
          ) : step.kind === "confirm" ? (
            <ConfirmStep
              who={step.who}
              onNotMe={() => {
                setNotice(`"${step.who.name}" is already taken. Pick a different nickname.`);
                setStep({ kind: "nickname" });
              }}
              onDone={onDone}
            />
          ) : (
            <TeamStep key={step.nickname} nickname={step.nickname} onBack={() => setStep({ kind: "nickname" })} onDone={onDone} />
          )}
        </div>
      </div>

      <ol className="grid max-w-2xl gap-8 sm:grid-cols-3 lg:col-span-7 lg:row-start-2 lg:self-start">
        {VALUE_PROPS.map((v, i) => (
          <li key={v.title} className="rise border-t border-white/20 pt-4" style={stagger(3 + i)}>
            <span aria-hidden className="display block text-4xl leading-none text-brand-soft">
              {String(i + 1).padStart(2, "0")}
            </span>
            <p className="mt-3 font-bold leading-snug">{v.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-mute">{v.body}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function NicknameStep({
  nickname,
  setNickname,
  notice,
  onExisting,
  onNew,
  onDone,
}: {
  nickname: string;
  setNickname: (v: string) => void;
  notice: string | null;
  onExisting: (who: Existing) => void;
  onNew: (nickname: string) => void;
  onDone: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const length = nicknameLength(nickname);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (length < NICK_MIN || length > NICK_MAX) {
      setError(`Enter a nickname of ${NICK_MIN} to ${NICK_MAX} characters.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<LoginResult>("/api/login", { nickname });
      if ("existing" in res) onExisting(res.existing);
      else if ("needsProfile" in res) onNew(res.nickname);
      else onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log you in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="fade">
      <Eyebrow>Join the room</Eyebrow>
      <h2 className="display mt-3 text-5xl">Your nickname</h2>
      <p className="mt-3 text-[0.9375rem] text-mute">New here or coming back, start with the same nickname.</p>

      {notice ? (
        <p className="mt-6 rounded-lg border border-white/15 bg-turf px-4 py-3 text-sm font-semibold" role="status">
          {notice}
        </p>
      ) : null}

      <div className="mt-8 flex items-baseline justify-between gap-4">
        <label htmlFor="nickname" className="text-sm font-bold">
          Nickname
        </label>
        <span className={`num text-xs ${length > NICK_MAX ? "text-flare" : "text-dim"}`} aria-hidden>
          {length}/{NICK_MAX}
        </span>
      </div>
      <input
        id="nickname"
        name="nickname"
        autoComplete="nickname"
        autoCapitalize="words"
        spellCheck={false}
        maxLength={NICK_MAX + 8}
        value={nickname}
        onChange={(e) => setNickname(e.target.value)}
        placeholder="How other fans will see you"
        aria-invalid={error ? true : undefined}
        aria-describedby="nickname-hint"
        className={FIELD}
      />
      <p id="nickname-hint" className="mt-2 text-xs text-dim">
        {NICK_MIN} to {NICK_MAX} characters. Shown on the ranking.
      </p>

      {error ? (
        <div className="mt-5">
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}

      <Button type="submit" size="lg" disabled={busy} className="mt-7 w-full">
        {busy ? "Checking…" : "Continue"}
      </Button>

      <p className="mt-5 text-xs leading-relaxed text-dim">
        No password and no email: this is a hackathon demo. We only ask for an email when you claim a reward.
      </p>
    </form>
  );
}

/** A known nickname: show whose it is, so nobody steps into another fan's season by accident. */
function ConfirmStep({ who, onNotMe, onDone }: { who: Existing; onNotMe: () => void; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api<LoginResult>("/api/login", { nickname: who.name, confirm: true });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log you in.");
      setBusy(false);
    }
  }

  return (
    <div className="fade">
      <Eyebrow>Welcome back</Eyebrow>
      <div className="mt-5 flex items-center gap-5 rounded-inset border border-white/12 bg-turf px-5 py-4">
        <span className="pop">
          <Shirt teamId={who.teamId} size={64} />
        </span>
        <div className="min-w-0">
          <p className="display truncate text-4xl">{who.name}</p>
          <p className="mt-1 truncate text-sm text-mute">{who.teamName}</p>
        </div>
      </div>
      <p className="mt-5 text-[0.9375rem] text-mute">Is this you? Your points, ranking and rewards are waiting.</p>

      {error ? (
        <div className="mt-5">
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}

      <Button size="lg" disabled={busy} onClick={confirm} className="mt-7 w-full">
        {busy ? "Logging in…" : `Continue as ${who.name}`}
      </Button>
      <Button kind="quiet" size="md" onClick={onNotMe} className="mt-2 w-full">
        That&apos;s not me
      </Button>
    </div>
  );
}

function TeamStep({ nickname, onBack, onDone }: { nickname: string; onBack: () => void; onDone: () => void }) {
  const [teamId, setTeamId] = useState("lech");
  const [error, setError] = useState<string | null>(() => nicknameProblem(nickname));
  const [busy, setBusy] = useState(false);
  const club = team(teamId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api<LoginResult>("/api/login", { nickname, teamId });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create your profile.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="fade">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <Eyebrow>First time here</Eyebrow>
        <button
          type="button"
          onClick={onBack}
          className="-mx-2 inline-flex h-11 items-center rounded-md px-2 text-sm font-bold text-brand-soft underline-offset-4 transition duration-150 ease-snap hover:text-chalk hover:underline active:scale-[0.98]"
        >
          Change nickname
        </button>
      </div>

      <div className="mt-3 flex items-center gap-5 rounded-inset border border-white/12 bg-turf px-5 py-4">
        <div className="grid h-16 w-16 shrink-0 place-items-center">
          <span key={teamId} className="pop">
            <Shirt teamId={teamId} size={64} />
          </span>
        </div>
        <div className="min-w-0">
          <Eyebrow>Your shirt</Eyebrow>
          <p className="display mt-1.5 truncate text-4xl">{nickname}</p>
          <p className="mt-1 truncate text-sm text-mute">{club.name}</p>
        </div>
      </div>

      <fieldset className="mt-7">
        <legend className="text-sm font-bold">
          Your team <span className="font-medium text-dim">· your rewards follow this choice</span>
        </legend>
        <div className="mt-3 grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
          {PICKER.map((t) => {
            const on = teamId === t.id;
            return (
              <label
                key={t.id}
                className={`flex min-h-12 cursor-pointer items-center gap-2.5 rounded-inset border px-2.5 text-[0.8438rem] font-bold leading-tight transition duration-150 ease-snap active:scale-[0.98] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-chalk ${
                  on ? "border-chalk bg-rise text-chalk" : "border-white/12 bg-turf text-mute hover:border-white/35 hover:text-chalk"
                }`}
              >
                <input type="radio" name="team" value={t.id} checked={on} onChange={() => setTeamId(t.id)} className="sr-only" />
                <TeamBadge teamId={t.id} size={28} />
                <span className="min-w-0 flex-1 truncate">{t.name}</span>
                {on ? (
                  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0" aria-hidden>
                    <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : null}
              </label>
            );
          })}
        </div>
      </fieldset>

      {error ? (
        <div className="mt-6">
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}

      <Button type="submit" size="lg" disabled={busy} className="mt-7 w-full">
        {busy ? "Creating…" : "Create my profile"}
      </Button>
    </form>
  );
}
