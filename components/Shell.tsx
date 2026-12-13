"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { Fan, FanSummary } from "@/lib/service";
import { team } from "@/lib/teams";
import { api, usePoll } from "./api";
import { PzpnLogo } from "./backdrop";
import { AnimatedNumber } from "./motion";
import { Shirt, Skeleton, fmt } from "./ui";

const NAV = [
  { href: "/", label: "Matches", d: "M4 11 12 4l8 7v9h-5v-6H9v6H4Z" },
  { href: "/leaderboard", label: "Ranking", d: "M5 20V10h4v10Zm5 0V4h4v16Zm5 0v-7h4v7Z" },
  { href: "/rewards", label: "Rewards", d: "M4 9h16v3H4Zm1 3h14v8H5Zm7-3v11M12 9S10 4 7.5 5.5 9 9 12 9Zm0 0s2-5 4.5-3.5S15 9 12 9Z" },
  { href: "/wrapped", label: "Wrapped", d: "m12 3 2.3 5.6 6 .5-4.6 3.9 1.4 5.9L12 15.8l-5.1 3.1 1.4-5.9L3.7 9.1l6-.5Z" },
];

/** The PZPN crest next to the Match Mode wordmark. */
export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <span className="flex items-center gap-3">
      <PzpnLogo height={size === "lg" ? 68 : 48} />
      {/* On the narrowest phones (under 360px) the header has room for the crest only. */}
      <span className={`logo-word flex-col ${size === "lg" ? "flex" : "hidden min-[360px]:flex"}`}>
        <span className={`display leading-none ${size === "lg" ? "text-[2rem]" : "text-[1.55rem]"}`}>Match Mode</span>
        <span className="mt-1 text-[0.625rem] font-extrabold uppercase leading-none tracking-[0.24em] text-mute">Phone down</span>
      </span>
    </span>
  );
}

type Me = { fan: Fan | null; summary: FanSummary | null };

function isActive(href: string, path: string) {
  return href === "/" ? path === "/" || path.startsWith("/match") : path.startsWith(href);
}

function NavIcon({ d, className = "" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" className={className} aria-hidden>
      <path d={d} />
    </svg>
  );
}

/**
 * App frame: a sticky top bar with the logo, the main navigation and the fan's season at a glance.
 * Below the `lg` breakpoint the navigation moves to a tab bar along the bottom of the screen.
 */
export function Shell({ children }: { children: ReactNode; title?: string }) {
  const path = usePathname();
  const me = usePoll<Me>("/api/me", 5000);
  const fan = me.data?.fan ?? null;
  const summary = me.data?.summary ?? null;

  async function logOut() {
    await api("/api/logout", {}).catch(() => undefined);
    // A full page load on purpose: it drops every screen's cached data for the fan who just left.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/");
  }

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-chalk px-4 py-3 font-bold text-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 bg-pitch/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center gap-4 px-4 sm:px-5 lg:h-20 lg:gap-10 lg:px-10">
          <Link href="/" aria-label="Match Mode home" className="shrink-0 rounded-md">
            <Logo />
          </Link>

          <nav aria-label="Main" className="hidden h-full items-stretch gap-1 lg:flex">
            {NAV.map((n) => {
              const active = isActive(n.href, path);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex min-w-11 items-center px-4 text-[0.7813rem] font-extrabold uppercase tracking-[0.16em] transition-colors duration-150 ${
                    active ? "text-chalk" : "text-mute hover:text-chalk"
                  }`}
                >
                  {n.label}
                  <span
                    aria-hidden
                    className={`absolute inset-x-4 bottom-0 h-[3px] origin-left bg-brand transition-transform duration-200 ease-snap ${active ? "scale-x-100" : "scale-x-0"}`}
                  />
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-4">
            {fan && summary ? (
              <>
                <Link href="/profile" className="hidden items-center gap-3 rounded-md xl:flex" aria-label={`Your profile, ${fan.name}`}>
                  <Shirt teamId={fan.teamId} size={34} />
                  <div className="min-w-0 max-w-40">
                    <p className="truncate font-bold leading-tight">{fan.name}</p>
                    <p className="truncate text-xs text-mute">{team(fan.teamId).name}</p>
                  </div>
                </Link>
                <Link
                  href="/profile"
                  aria-label={`Profile: ${fmt(summary.seasonPoints)} season points${summary.seasonRank ? `, rank ${summary.seasonRank}` : ""}`}
                  className={`rounded-lg ${path.startsWith("/profile") ? "ring-2 ring-chalk" : ""}`}
                >
                <dl aria-hidden className="flex items-center gap-4 rounded-lg bg-turf px-3 py-1.5 transition-colors duration-150 hover:bg-rise sm:gap-5 sm:px-4">
                  <div className="text-right">
                    <dd>
                      <AnimatedNumber value={summary.seasonPoints} className="text-lg font-extrabold leading-none sm:text-xl" />
                    </dd>
                    <dt className="text-[0.625rem] font-extrabold uppercase tracking-[0.14em] text-mute">Points</dt>
                  </div>
                  {/* On the narrowest phones the rank lives on the Ranking tab only, so the bar fits. */}
                  <div className="hidden h-7 w-px bg-white/15 min-[420px]:block" aria-hidden />
                  <div className="hidden text-right min-[420px]:block">
                    <dd className="num text-lg leading-none sm:text-xl">{summary.seasonRank ? `#${summary.seasonRank}` : "–"}</dd>
                    <dt className="text-[0.625rem] font-extrabold uppercase tracking-[0.14em] text-mute">Rank</dt>
                  </div>
                </dl>
                </Link>
                <button
                  type="button"
                  onClick={logOut}
                  aria-label={`Log out ${fan.name}`}
                  className="grid h-11 min-w-11 shrink-0 place-items-center rounded-md px-2 text-xs font-extrabold uppercase tracking-[0.12em] text-mute transition duration-150 hover:bg-white/8 hover:text-chalk active:scale-[0.97] sm:px-3"
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden className="sm:hidden">
                    <path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="hidden sm:inline">Log out</span>
                </button>
              </>
            ) : me.data ? (
              <Link href="/" className="inline-flex h-11 items-center rounded-md bg-chalk px-4 text-xs font-extrabold uppercase tracking-[0.12em] text-ink">
                Log in
              </Link>
            ) : (
              <Skeleton className="h-11 w-40" />
            )}
          </div>
        </div>
        <div aria-hidden className="flag-rule h-1" />
      </header>

      <main id="main" className="mx-auto flex w-full max-w-[1180px] flex-col gap-8 px-4 pb-32 pt-8 sm:px-5 lg:gap-10 lg:px-10 lg:pb-20 lg:pt-12">
        {children}
        {/* The ranking page carries this note itself, right under the table. */}
        {path.startsWith("/leaderboard") ? null : (
          <footer className="mt-6 border-t border-white/12 pt-6">
            <p className="max-w-2xl text-xs leading-relaxed text-dim">
              Hackathon demo. Matches are real games replayed on a fast clock. Everyone on the ranking is a real fan who joined with a nickname.{" "}
              <Link href="/partner" className="font-bold text-mute underline underline-offset-2 hover:text-chalk">
                Partner view
              </Link>
            </p>
          </footer>
        )}
      </main>

      {/* Phones and tablets: the main navigation as a tab bar, every target at least 44px. */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-white/12 bg-pitch pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="mx-auto grid max-w-xl grid-cols-4">
          {NAV.map((n) => {
            const active = isActive(n.href, path);
            return (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[0.6875rem] font-extrabold uppercase tracking-[0.12em] transition-colors duration-150 ${
                    active ? "text-chalk" : "text-mute hover:text-chalk"
                  }`}
                >
                  <span aria-hidden className={`absolute inset-x-6 top-0 h-[3px] bg-brand ${active ? "" : "opacity-0"}`} />
                  <NavIcon d={n.d} />
                  {n.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

/** Full-page placeholder while the first data loads. */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center" role="status">
      <span className="flex flex-col items-center gap-4">
        <span className="relative grid h-12 w-12 place-items-center" aria-hidden>
          <span className="breathe absolute inset-0 rounded-[30%] border-2 border-white/60" />
          <span className="h-2 w-2 rounded-full bg-chalk" />
        </span>
        <span className="eyebrow">{label}</span>
      </span>
    </div>
  );
}
