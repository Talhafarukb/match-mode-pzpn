"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { Fan, FanSummary } from "@/lib/service";
import { team } from "@/lib/teams";
import { api, usePoll } from "./api";
import { AnimatedNumber } from "./motion";
import { Shirt, Skeleton } from "./ui";

const NAV = [
  { href: "/", label: "Matches", d: "M4 11 12 4l8 7v9h-5v-6H9v6H4Z" },
  { href: "/leaderboard", label: "Ranking", d: "M5 20V10h4v10Zm5 0V4h4v16Zm5 0v-7h4v7Z" },
  { href: "/rewards", label: "Rewards", d: "M4 9h16v3H4Zm1 3h14v8H5Zm7-3v11M12 9S10 4 7.5 5.5 9 9 12 9Zm0 0s2-5 4.5-3.5S15 9 12 9Z" },
  { href: "/wrapped", label: "Wrapped", d: "m12 3 2.3 5.6 6 .5-4.6 3.9 1.4 5.9L12 15.8l-5.1 3.1 1.4-5.9L3.7 9.1l6-.5Z" },
];

export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  const dot = size === "lg" ? "h-9 w-9" : "h-7 w-7";
  const core = size === "lg" ? "h-3.5 w-3.5" : "h-2.5 w-2.5";
  return (
    <span className="flex items-center gap-2.5">
      <span className={`grid ${dot} place-items-center rounded-full bg-brand`} aria-hidden>
        <span className={`${core} rounded-full bg-ink`} />
      </span>
      <span className={`display tracking-wide ${size === "lg" ? "text-3xl" : "text-xl"}`}>Match Mode</span>
    </span>
  );
}

type Me = { fan: Fan | null; summary: FanSummary | null };

/**
 * App frame: a fixed rail on the left with navigation and the fan's season at a glance,
 * and a wide content column. Below the `lg` breakpoint the rail becomes a top bar.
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

  const links = NAV.map((n) => {
    const active = n.href === "/" ? path === "/" || path.startsWith("/match") : path.startsWith(n.href);
    return (
      <Link
        key={n.href}
        href={n.href}
        aria-current={active ? "page" : undefined}
        className={`group flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition duration-150 ease-snap active:scale-[0.98] ${
          active ? "bg-turf text-chalk shadow-[inset_0_0_0_1px_rgb(255_255_255/0.07)]" : "text-mute hover:bg-pitch hover:text-chalk"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
          className={active ? "text-brand-soft" : ""}
          aria-hidden
        >
          <path d={n.d} />
        </svg>
        {n.label}
      </Link>
    );
  });

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <aside className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-line bg-ink/85 px-5 py-3 backdrop-blur lg:h-dvh lg:flex-col lg:items-stretch lg:justify-start lg:border-b-0 lg:border-r lg:px-4 lg:py-6">
        <Link href="/" aria-label="Match Mode home" className="rounded-lg lg:px-3">
          <Logo />
        </Link>
        <nav aria-label="Main" className="flex gap-1 lg:mt-8 lg:flex-col">
          {links}
        </nav>

        <div className="hidden lg:mt-auto lg:block">
          {fan && summary ? (
            <div className="card p-4">
              <div className="flex items-center gap-3">
                <Shirt teamId={fan.teamId} size={40} />
                <div className="min-w-0">
                  <p className="truncate font-medium leading-tight">{fan.name}</p>
                  <p className="truncate text-xs text-mute">{team(fan.teamId).name}</p>
                </div>
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div>
                  <AnimatedNumber value={summary.seasonPoints} className="text-3xl font-bold leading-none text-brand-soft" />
                  <p className="eyebrow mt-1">Season points</p>
                </div>
                <div className="text-right">
                  <p className="num text-3xl font-bold leading-none">{summary.seasonRank ? `#${summary.seasonRank}` : "–"}</p>
                  <p className="eyebrow mt-1">Rank</p>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
                <p className="min-w-0 truncate text-xs text-dim" title={fan.email}>
                  {fan.email}
                </p>
                <button
                  type="button"
                  onClick={logOut}
                  className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-mute transition duration-150 hover:bg-turf hover:text-chalk active:scale-[0.97]"
                >
                  Log out
                </button>
              </div>
            </div>
          ) : me.data ? (
            <p className="px-3 text-xs leading-relaxed text-dim">Log in with your email to start earning.</p>
          ) : (
            <Skeleton className="h-[132px] rounded-[1.25rem]" />
          )}
          <p className="mt-4 px-3 text-[11px] leading-relaxed text-dim">Hackathon demo. Matches are real games replayed on a fast clock. Everyone on the ranking is a real fan who logged in.</p>
        </div>
      </aside>

      <main className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-5 pb-16 pt-6 lg:px-10 lg:pt-10">{children}</main>
    </div>
  );
}

/** Full-page placeholder while the first data loads. */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center" role="status">
      <span className="flex flex-col items-center gap-4">
        <span className="relative grid h-12 w-12 place-items-center" aria-hidden>
          <span className="breathe absolute inset-0 rounded-full border border-brand/60" />
          <span className="h-2 w-2 rounded-full bg-brand" />
        </span>
        <span className="eyebrow">{label}</span>
      </span>
    </div>
  );
}
