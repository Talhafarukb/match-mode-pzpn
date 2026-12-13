"use client";

import { useSyncExternalStore } from "react";
import { team } from "@/lib/teams";
import { usePoll } from "./api";
import { Eyebrow, Skeleton, TeamBadge, fmt } from "./ui";

type FanRow = { id: string; name: string; teamId: string; isMe: boolean };

const noSubscribe = () => () => {};

/**
 * The address other people should open. On the presenter's own laptop the page is usually on
 * localhost, which nobody else can reach, so ask the server for its network address instead.
 */
function useShareAddress(): string {
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(origin);
  const lan = usePoll<{ target: string }>(local ? "/api/qr?path=/" : null, 0);
  if (local && lan.data?.target) return lan.data.target.replace(/\/$/, "");
  return origin;
}

export function WhosHere() {
  const poll = usePoll<{ fans: FanRow[] }>("/api/fans", 5000);
  const address = useShareAddress();
  const fans = poll.data?.fans ?? null;
  const alone = fans !== null && fans.filter((f) => !f.isMe).length === 0;

  return (
    <section aria-labelledby="whos-here" className="card rise p-6" style={{ animationDelay: "100ms" }}>
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="breathe h-2 w-2 rounded-full bg-brand-soft" aria-hidden />
            <h2 id="whos-here" className="eyebrow">
              Who&apos;s here
            </h2>
          </div>
          <div className="mt-3 flex h-9 items-baseline gap-2" aria-live="polite">
            {fans ? (
              <>
                <span className="num text-4xl font-bold leading-none">{fmt(fans.length)}</span>
                <span className="text-mute">{fans.length === 1 ? "fan in" : "fans in"}</span>
              </>
            ) : (
              <Skeleton className="h-9 w-28" />
            )}
          </div>
        </div>

        <div className="min-w-0 text-left sm:text-right">
          <Eyebrow>Others join at</Eyebrow>
          {address ? (
            <p className="mt-2 select-all truncate font-mono text-lg text-brand-soft">{address.replace(/^https?:\/\//, "")}</p>
          ) : (
            <Skeleton className="mt-2 h-7 w-56" />
          )}
        </div>
      </div>

      <ul className="mt-6 grid grid-cols-2 gap-2 border-t border-line pt-6 md:grid-cols-3 xl:grid-cols-4" aria-label="Fans who have logged in">
        {fans
          ? fans.map((f) => (
              // Stable keys: a fan rises in once when they first appear, never again on a poll.
              <li
                key={f.id}
                className={`rise flex h-14 min-w-0 items-center gap-3 rounded-inset border px-3 ${f.isMe ? "border-brand-soft/50 bg-turf" : "border-line"}`}
              >
                <TeamBadge teamId={f.teamId} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium leading-tight">{f.name}</span>
                  <span className="block truncate text-xs leading-tight text-dim">{team(f.teamId).name}</span>
                </span>
                {f.isMe ? <span className="shrink-0 font-mono text-[0.625rem] font-medium uppercase tracking-[0.14em] text-brand-soft">You</span> : null}
              </li>
            ))
          : [0, 1, 2, 3].map((i) => (
              <li key={i}>
                <Skeleton className="h-14 rounded-inset" />
              </li>
            ))}
      </ul>

      {alone ? (
        <p className="mt-4 text-base text-mute">
          You are the first one in. Share this address with the room. Everyone who logs in shows up here and on the ranking.
        </p>
      ) : null}
    </section>
  );
}
