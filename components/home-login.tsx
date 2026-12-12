"use client";

import { useState } from "react";
import type { Fan } from "@/lib/service";
import { TEAMS, team } from "@/lib/teams";
import { api } from "./api";
import { Logo } from "./Shell";
import { Button, ErrorNote, Eyebrow, Shirt, TeamBadge } from "./ui";

/** Lech Poznań first: the demo is centred on Lech. The rest keep their order. */
const PICKER = [team("lech"), ...TEAMS.filter((t) => t.id !== "lech")];

const VALUE_PROPS: { title: string; body: string; d: string }[] = [
  {
    title: "Earn while you watch",
    body: "Every untouched minute of play is worth 10 points. A clean half adds 100 more.",
    d: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3 2",
  },
  {
    title: "One table for the room",
    body: "Everyone here logs in with their email and plays on the same ranking.",
    d: "M5 20V10h4v10Zm5 0V4h4v16Zm5 0v-7h4v7Z",
  },
  {
    title: "Real rewards",
    body: "Points unlock your team's shirt, match balls and tickets.",
    d: "M4 9h16v3H4Zm1 3h14v8H5Zm7-3v11M12 9S10 4 7.5 5.5 9 9 12 9Zm0 0s2-5 4.5-3.5S15 9 12 9Z",
  },
];

const FIELD =
  "mt-2 h-12 w-full rounded-inset border border-edge bg-ink px-4 text-base transition-colors duration-150 ease-snap placeholder:text-dim hover:border-white/20 focus:border-brand-soft focus-visible:rounded-inset!";

type LoginResult = { fan: Fan; created: boolean } | { needsProfile: true; email: string };

function stagger(i: number) {
  return { animationDelay: `${i * 50}ms` };
}

export function LoginScreen({ onDone }: { onDone: () => void }) {
  // `profileFor` is the new email that still needs a name and a team (step 2); null means step 1.
  const [profileFor, setProfileFor] = useState<string | null>(null);
  const [email, setEmail] = useState("");

  return (
    <div className="mx-auto grid min-h-dvh w-full max-w-[1240px] grid-cols-1 content-center gap-12 px-5 py-12 lg:grid-cols-12 lg:gap-16 lg:px-12">
      <div className="flex flex-col justify-center lg:col-span-7">
        <div className="rise">
          <Logo />
        </div>
        <h1 className="display rise mt-12 text-6xl leading-[0.88] lg:text-[4.5rem] xl:text-[5.5rem]" style={stagger(1)}>
          Phone down.
          <br />
          <span className="text-brand-soft">Eyes on the pitch.</span>
        </h1>
        <p className="rise mt-6 max-w-lg text-lg leading-relaxed text-mute" style={stagger(2)}>
          Start Match Mode at kick-off, leave your phone alone, and every minute you watch counts towards your season.
        </p>

        <ul className="mt-12 grid max-w-2xl gap-8 sm:grid-cols-3">
          {VALUE_PROPS.map((v, i) => (
            <li key={v.title} className="rise border-t border-line pt-4" style={stagger(3 + i)}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" className="text-brand-soft" aria-hidden>
                <path d={v.d} />
              </svg>
              <p className="mt-3 font-medium leading-snug">{v.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-mute">{v.body}</p>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex items-center lg:col-span-5">
        <div className="card rise w-full p-6 lg:p-8" style={stagger(2)}>
          {profileFor ? (
            <ProfileStep key={profileFor} email={profileFor} onBack={() => setProfileFor(null)} onDone={onDone} />
          ) : (
            <EmailStep email={email} setEmail={setEmail} onNew={setProfileFor} onDone={onDone} />
          )}
        </div>
      </div>
    </div>
  );
}

function EmailStep({
  email,
  setEmail,
  onNew,
  onDone,
}: {
  email: string;
  setEmail: (v: string) => void;
  onNew: (email: string) => void;
  onDone: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!email.trim()) {
      setError("Enter your email address.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<LoginResult>("/api/login", { email });
      if ("needsProfile" in res) {
        onNew(res.email);
        return;
      }
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log you in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="fade">
      <Eyebrow>Log in</Eyebrow>
      <h2 className="display mt-2 text-4xl">Your email</h2>
      <p className="mt-2 text-sm text-mute">New here or coming back, start with the same address.</p>

      <label htmlFor="email" className="mt-8 block text-sm font-medium">
        Email address
      </label>
      <input
        id="email"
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
        aria-describedby="email-note"
        className={FIELD}
      />

      {error ? (
        <div className="mt-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}

      <Button type="submit" size="lg" disabled={busy} className="mt-6 w-full">
        {busy ? "Checking…" : "Continue"}
      </Button>

      <p id="email-note" className="mt-4 text-xs leading-relaxed text-dim">
        No password: this is a hackathon demo. Your email is only used to recognise you when you come back.
      </p>
    </form>
  );
}

function ProfileStep({ email, onBack, onDone }: { email: string; onBack: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [teamId, setTeamId] = useState("lech");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const club = team(teamId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (name.trim().length < 2) {
      setError("Enter a name with at least 2 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api<LoginResult>("/api/login", { email, name, teamId });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create your profile.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="fade">
      <Eyebrow>First time here</Eyebrow>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 truncate text-sm text-mute" title={email}>
          {email}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="-mx-2 inline-flex h-10 items-center rounded-md px-2 text-sm font-medium text-brand-soft transition duration-150 ease-snap hover:bg-turf hover:text-chalk active:scale-[0.98]"
        >
          Use a different email
        </button>
      </div>

      <div className="mt-4 flex items-center gap-5 rounded-inset border border-line bg-turf px-4 py-3">
        <div className="grid h-16 w-16 shrink-0 place-items-center">
          <span key={teamId} className="pop">
            <Shirt teamId={teamId} size={64} />
          </span>
        </div>
        <div className="min-w-0">
          <Eyebrow>Your shirt</Eyebrow>
          <p className="display mt-1.5 truncate text-3xl">{name.trim() || "Your name"}</p>
          <p className="mt-1 truncate text-sm text-mute">{club.name}</p>
        </div>
      </div>

      <div className="mt-6">
        <label htmlFor="name" className="text-sm font-medium">
          Your name
        </label>
        <input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={24}
          autoComplete="nickname"
          autoFocus
          placeholder="How other fans will see you"
          aria-describedby="name-hint"
          className={FIELD}
        />
        <p id="name-hint" className="mt-1.5 text-xs text-dim">
          2 to 24 characters. Shown on the ranking.
        </p>
      </div>

      <fieldset className="mt-6">
        <legend className="text-sm font-medium">
          Your team <span className="font-normal text-dim">· your rewards follow this choice</span>
        </legend>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {PICKER.map((t) => {
            const on = teamId === t.id;
            return (
              <label
                key={t.id}
                className={`flex h-11 cursor-pointer items-center gap-2.5 rounded-inset border px-2.5 text-[13px] font-medium leading-tight transition duration-150 ease-snap active:scale-[0.98] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-soft ${
                  on ? "border-brand-soft bg-rise text-chalk" : "border-line bg-ink text-mute hover:border-white/20 hover:bg-rise hover:text-chalk"
                }`}
              >
                <input type="radio" name="team" value={t.id} checked={on} onChange={() => setTeamId(t.id)} className="sr-only" />
                <TeamBadge teamId={t.id} size={28} />
                <span className="min-w-0 flex-1 truncate">{t.name}</span>
                {on ? (
                  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-brand-soft" aria-hidden>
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

      <Button type="submit" size="lg" disabled={busy} className="mt-6 w-full">
        {busy ? "Creating…" : "Create my profile"}
      </Button>
    </form>
  );
}
