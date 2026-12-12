"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { BoardRow, Fan, MatchCard } from "@/lib/service";
import { team } from "@/lib/teams";
import { usePoll } from "./api";
import { BoardTable, PROJECTOR_ROWS, Podium, ProjectorBoard, VenueBattle, useRankMoves, type Moves } from "./board-ui";
import { Shell } from "./Shell";
import { Button, ErrorNote, LinkButton, PageHeader, Segmented, Skeleton, fmt } from "./ui";

type Venues = { stadium: { fans: number; average: number }; home: { fans: number; average: number } };
type Board = { rows: BoardRow[]; venues: Venues; matches?: number };
type Filter = "all" | "stadium" | "home" | "club";

/** Long enough for any real room; the fan's own row is pinned below if it ranks lower. */
const TABLE_LIMIT = 50;
/** Phases in which points are still moving. */
const LIVE = new Set<MatchCard["phase"]>(["pre", "play", "break"]);
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

function count(n: number, one: string, many: string) {
  return `${WORDS[n] ?? fmt(n)} ${n === 1 ? one : many}`;
}

function matchLabel(m: MatchCard) {
  return `${team(m.homeId).short} v ${team(m.awayId).short}`;
}

function matchTitle(m: MatchCard) {
  return `${team(m.homeId).name} v ${team(m.awayId).name}`;
}

export default function LeaderboardScreen() {
  const [scope, setScope] = useState("season");
  const [filter, setFilter] = useState<Filter>("all");
  const [projector, setProjector] = useState(false);
  const matches = usePoll<{ matches: MatchCard[] }>("/api/matches", 3000);
  const me = usePoll<{ fan: Fan | null }>("/api/me", 0);
  const fans = usePoll<{ fans: unknown[] }>("/api/fans", 5000);

  const fan = me.data?.fan ?? null;
  const list = matches.data?.matches;
  const started = (list ?? []).filter((m) => m.phase !== "idle");
  // A match that was reset falls back to the season table instead of showing an error.
  const active = scope === "season" || !list || started.some((m) => m.id === scope) ? scope : "season";
  const activeFilter: Filter = filter === "club" && !fan ? "all" : filter;
  const nothingYet = list !== undefined && started.length === 0;
  const scopeMatch = started.find((m) => m.id === active);
  const liveMatch = started.find((m) => LIVE.has(m.phase));
  const live = scopeMatch ? LIVE.has(scopeMatch.phase) : !!liveMatch;
  const loggedIn = fans.data?.fans.length ?? null;

  const scopes = [
    { value: "season", label: "Season" },
    ...started.map((m) => ({
      value: m.id,
      label: (
        <span className="flex items-center gap-2">
          {matchLabel(m)}
          <span className="num text-dim">{m.date.slice(0, 4)}</span>
          {LIVE.has(m.phase) ? <LiveTag small /> : null}
        </span>
      ),
    })),
  ];
  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: "Everyone" },
    { value: "stadium", label: "Stadium" },
    { value: "home", label: "Home" },
    ...(fan ? [{ value: "club" as const, label: "My club" }] : []),
  ];

  const title = scopeMatch ? matchTitle(scopeMatch) : "Season";
  const subtitle = scopeMatch ? `${scopeMatch.competition}${scopeMatch.phase === "full_time" ? ", full time" : ""}` : "Every match so far, added up";

  return (
    <Shell title="Ranking">
      <PageHeader
        eyebrow={
          live ? (
            <span className="flex items-center gap-2">
              <LiveTag />
              <span>{scopeMatch ? "Points are moving" : `${matchLabel(liveMatch!)} is being played`}</span>
            </span>
          ) : (
            "Ranking"
          )
        }
        title="One table for every fan"
        actions={
          nothingYet ? null : (
            <Button kind="ghost" onClick={() => setProjector(true)}>
              <ProjectorIcon />
              Projector
            </Button>
          )
        }
      >
        Fans in the stadium and fans on the sofa earn points the same way, so they share one ranking.
      </PageHeader>

      {nothingYet ? (
        <EmptyState loggedIn={loggedIn} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented label="Ranking scope" options={scopes} value={active} onChange={setScope} />
            <Segmented label="Show fans" options={filters} value={activeFilter} onChange={setFilter} />
          </div>
          {/* Keyed by scope so a switch shows a skeleton instead of the previous table's numbers. */}
          <Standings
            key={active}
            scope={active}
            filter={activeFilter}
            fan={fan}
            title={title}
            subtitle={subtitle}
            live={live}
            loggedIn={loggedIn}
            projector={projector}
            onCloseProjector={() => setProjector(false)}
            onSeason={() => setScope("season")}
          />
        </>
      )}

      <p className="max-w-2xl text-xs leading-relaxed text-dim">
        Every fan on this ranking is a real person who logged in with their email. Matches are real Polish Cup finals replayed on a fast clock.
      </p>
    </Shell>
  );
}

function Standings({
  scope,
  filter,
  fan,
  title,
  subtitle,
  live,
  loggedIn,
  projector,
  onCloseProjector,
  onSeason,
}: {
  scope: string;
  filter: Filter;
  fan: Fan | null;
  title: string;
  subtitle: string;
  live: boolean;
  loggedIn: number | null;
  projector: boolean;
  onCloseProjector: () => void;
  onSeason: () => void;
}) {
  // A live match polls every second so points count up and rows glide while people watch.
  const board = usePoll<Board>(`/api/leaderboard?scope=${scope}`, live ? 1000 : 2000);

  const all = board.data?.rows ?? [];
  const filtered = all.filter((r) => (filter === "all" ? true : filter === "club" ? r.teamId === fan?.teamId : r.venue === filter));
  // Re-rank inside the filter so "Stadium" or "My club" reads 1, 2, 3.
  const ranked = filtered.map((r, i) => ({ ...r, rank: i + 1 }));
  const moves = useRankMoves(ranked, board.receivedAt, filter);
  const allMoves = useRankMoves(all, board.receivedAt, "all");

  const projectorLayer = projector ? (
    <ProjectorView
      title={title}
      subtitle={subtitle}
      live={live}
      board={board.data}
      rows={all}
      moves={allMoves}
      loggedIn={loggedIn}
      onExit={onCloseProjector}
    />
  ) : null;

  if (!board.data) {
    if (board.error)
      return (
        <div className="flex flex-col items-start gap-3">
          <ErrorNote>{board.error}</ErrorNote>
          {scope !== "season" ? (
            <Button kind="ghost" size="sm" onClick={onSeason}>
              Show the season table
            </Button>
          ) : null}
        </div>
      );
    return (
      <>
        <StandingsSkeleton />
        {projectorLayer}
      </>
    );
  }

  const pinnedMine = ranked.find((r) => r.isMe);
  const shown = ranked.slice(0, TABLE_LIMIT);
  const pinned = pinnedMine && pinnedMine.rank > TABLE_LIMIT ? pinnedMine : undefined;
  const group =
    filter === "stadium" ? "stadium fans" : filter === "home" ? "fans at home" : filter === "club" && fan ? `${team(fan.teamId).name} fans` : "fans";
  const few = ranked.length > 0 && ranked.length < 3;

  return (
    <>
      <section className="card rise p-6 lg:p-8" aria-labelledby="venue-heading">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="venue-heading" className="eyebrow">
            Stands v sofas
          </h2>
          <p className="eyebrow flex items-center gap-2">
            {live ? <LiveTag small /> : null}
            <span className="text-chalk">{title}</span>
            <span className="text-dim">· average points per fan</span>
          </p>
        </div>
        <VenueBattle venues={board.data.venues} size="hero" />
      </section>

      {all.length === 0 ? (
        <NobodyYet live={live && scope !== "season"} season={scope === "season"} loggedIn={loggedIn} />
      ) : ranked.length === 0 ? (
        <section className="card flex flex-col items-center gap-2 px-6 py-14 text-center">
          <p className="display text-2xl">No {group} yet</p>
          <p className="max-w-sm text-sm text-mute">Nobody in this group has started Match Mode for this table. Try another filter.</p>
        </section>
      ) : (
        <>
          {few ? null : <Podium rows={ranked.slice(0, 3)} moves={moves} />}

          <section className="card overflow-clip" aria-labelledby="table-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-6 pb-3 pt-6">
              <div className="min-w-0">
                <h2 id="table-heading" className="display text-2xl">
                  {few ? `${count(ranked.length, "fan", "fans")} so far` : "Full table"}
                </h2>
                {few ? <p className="mt-1.5 text-sm text-mute">The table fills up as people log in and start Match Mode.</p> : null}
              </div>
              <p className="text-sm text-mute">
                <span className="num text-chalk">{fmt(ranked.length)}</span> {ranked.length === 1 ? group.replace(/s$/, "") : group} in this table
                {loggedIn !== null ? (
                  <>
                    {" · "}
                    <span className="num text-chalk">{fmt(loggedIn)}</span> logged in
                  </>
                ) : null}
              </p>
            </div>
            <BoardTable
              key={filter}
              rows={shown}
              pinned={pinned}
              moves={moves}
              caption={`${title} ranking for ${group}`}
            />
          </section>
        </>
      )}

      {projectorLayer}
    </>
  );
}

/* --- Projector ------------------------------------------------------------------ */

function ProjectorView({
  title,
  subtitle,
  live,
  board,
  rows,
  moves,
  loggedIn,
  onExit,
}: {
  title: string;
  subtitle: string;
  live: boolean;
  board: Board | null;
  rows: BoardRow[];
  moves: Moves;
  loggedIn: number | null;
  onExit: () => void;
}) {
  const exitRef = useRef<HTMLButtonElement>(null);
  const exit = useRef(onExit);
  useEffect(() => {
    exit.current = onExit;
  });

  // Runs once per opening: Escape leaves, the page behind stops scrolling, focus goes to Exit and back.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") exit.current();
    };
    window.addEventListener("keydown", onKey);
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    const opener = document.activeElement as HTMLElement | null;
    exitRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      root.style.overflow = before;
      opener?.focus?.();
    };
  }, []);

  const more = rows.length - PROJECTOR_ROWS;

  return (
    <div role="dialog" aria-modal="true" aria-label={`${title} ranking, projector view`} className="fade fixed inset-0 z-50 flex flex-col bg-ink px-[4vw] py-[4vh]">
      <header className="flex items-end justify-between gap-8 border-b border-line pb-[2.5vh]">
        <div className="min-w-0">
          <p className="eyebrow flex items-center gap-3 text-sm">
            {live ? <LiveTag /> : null}
            {subtitle}
          </p>
          <h1 className="display mt-2 truncate text-[clamp(2.5rem,7vh,4.5rem)]">{title}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-6">
          <p className="text-right">
            <span className="num block text-4xl font-bold leading-none">{fmt(rows.length)}</span>
            <span className="eyebrow">{rows.length === 1 ? "Fan on the board" : "Fans on the board"}</span>
          </p>
          <button
            ref={exitRef}
            type="button"
            onClick={onExit}
            className="inline-flex h-11 select-none items-center gap-2.5 rounded-xl border border-line bg-turf px-5 font-display text-lg font-semibold uppercase tracking-wide text-chalk transition duration-150 ease-snap hover:border-white/20 hover:bg-rise active:scale-[0.98]"
          >
            Exit
            <kbd className="rounded border border-line px-1.5 font-mono text-[11px] font-medium normal-case text-mute">Esc</kbd>
          </button>
        </div>
      </header>

      {board ? (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(320px,30vw)] gap-[3vw] pt-[2.5vh]">
          <div className="flex min-h-0 flex-col">
            {rows.length ? (
              <ProjectorBoard rows={rows} moves={moves} />
            ) : (
              <div className="grid h-full place-items-center text-center">
                <div>
                  <p className="display text-6xl">The table is empty</p>
                  <p className="mt-4 text-2xl text-mute">Log in on your laptop and start Match Mode to appear here.</p>
                </div>
              </div>
            )}
            {more > 0 ? <p className="pt-2 text-lg text-mute">and {fmt(more)} more on the full table</p> : null}
          </div>
          <aside className="flex min-h-0 flex-col gap-[3vh]">
            <section className="rounded-card border border-line bg-pitch p-6" aria-label="Stands v sofas">
              <p className="eyebrow mb-5 text-sm">Stands v sofas · points per fan</p>
              <VenueBattle venues={board.venues} size="projector" />
            </section>
            {rows.length > 0 && rows.length < 3 ? (
              <p className="px-2 text-xl leading-snug text-mute">
                {count(rows.length, "fan", "fans")} so far. The table fills up as people log in.
              </p>
            ) : null}
            {loggedIn !== null ? (
              <p className="mt-auto px-2 text-lg text-mute">
                <span className="num text-chalk">{fmt(loggedIn)}</span> {loggedIn === 1 ? "fan has" : "fans have"} logged in. Every row is a real person.
              </p>
            ) : null}
          </aside>
        </div>
      ) : (
        <div className="grid flex-1 place-items-center">
          <p className="eyebrow text-base">Loading the ranking</p>
        </div>
      )}
    </div>
  );
}

/* --- Small pieces --------------------------------------------------------------- */

function LiveTag({ small = false }: { small?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand font-mono font-medium uppercase tracking-[0.12em] text-white ${
        small ? "h-[18px] px-1.5 text-[9px]" : "h-6 px-2.5 text-[11px]"
      }`}
    >
      <span className="breathe h-1.5 w-1.5 rounded-full bg-white" aria-hidden />
      Live
    </span>
  );
}

function ProjectorIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" aria-hidden>
      <path d="M3 5h18v11H3ZM8 20h8M12 16v4" />
    </svg>
  );
}

function StandsVSofas() {
  return (
    <div className="flex items-center gap-6" aria-hidden>
      {/* Stand: stepped tiers. */}
      <svg viewBox="0 0 48 48" width="56" height="56" fill="none" stroke="var(--color-gold)" strokeWidth="2" strokeLinejoin="round">
        <path d="M6 40h36M10 40V30h28v10M14 30V22h20v8M18 22v-6h12v6" />
      </svg>
      <span className="display text-3xl text-dim">v</span>
      {/* Sofa. */}
      <svg viewBox="0 0 48 48" width="56" height="56" fill="none" stroke="var(--color-brand-soft)" strokeWidth="2" strokeLinejoin="round">
        <path d="M10 26v-8a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v8M6 26a3 3 0 0 1 6 0v4h24v-4a3 3 0 0 1 6 0v10H6ZM10 36v4M38 36v4" />
      </svg>
    </div>
  );
}

function EmptyCard({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="card rise flex flex-col items-center px-6 py-16 text-center lg:py-20" aria-labelledby="empty-heading">
      <StandsVSofas />
      <h2 id="empty-heading" className="display mt-8 text-4xl">
        {title}
      </h2>
      <div className="mt-3 max-w-md text-mute">{children}</div>
      {action}
    </section>
  );
}

function LoggedInLine({ loggedIn }: { loggedIn: number | null }) {
  if (!loggedIn) return null;
  return (
    <p className="mt-3 text-sm">
      <span className="num text-chalk">{fmt(loggedIn)}</span> {loggedIn === 1 ? "fan has" : "fans have"} logged in so far.
    </p>
  );
}

/** No match has kicked off yet. */
function EmptyState({ loggedIn }: { loggedIn: number | null }) {
  return (
    <EmptyCard
      title="The table opens at kick-off"
      action={
        <LinkButton href="/" className="mt-8">
          Choose a match
        </LinkButton>
      }
    >
      <p>Once a match starts, every fan in Match Mode lands here, in the stadium or at home, and the stands and the sofas go head to head.</p>
      <LoggedInLine loggedIn={loggedIn} />
    </EmptyCard>
  );
}

/** A match (or the season) exists, but nobody has played it. */
function NobodyYet({ live, season, loggedIn }: { live: boolean; season: boolean; loggedIn: number | null }) {
  return (
    <EmptyCard
      title={live ? "Waiting for the first fan" : season ? "The season table is empty" : "Nobody played this one"}
      action={
        <LinkButton href="/" className="mt-8">
          {live ? "Join the match" : "Choose a match"}
        </LinkButton>
      }
    >
      <p>
        {live
          ? "The match is on. Start Match Mode on your laptop and you appear here, with every point counting up as you play."
          : season
            ? "No fan has finished a match this season yet. Play one and the season table starts here."
            : "No fan started Match Mode for this match. Pick another match or the season table."}
      </p>
      <LoggedInLine loggedIn={loggedIn} />
    </EmptyCard>
  );
}

function StandingsSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading the ranking">
      <Skeleton className="h-[318px] rounded-card" />
      <div className="grid grid-cols-3 items-end gap-4 lg:gap-6">
        <Skeleton className="h-[260px] rounded-card" />
        <Skeleton className="h-[300px] rounded-card" />
        <Skeleton className="h-[236px] rounded-card" />
      </div>
      <div className="card flex flex-col gap-3 p-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-11" />
        ))}
      </div>
    </div>
  );
}
