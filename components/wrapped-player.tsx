"use client";

import { createContext, useCallback, useContext, useEffect, useState, type AnimationEvent, type FocusEvent, type ReactNode } from "react";
import { useReducedMotion } from "./motion";

/*
  The Wrapped story player. It is the page: a fixed-size stage (or the whole window in full screen)
  that shows one flat colour slide at a time. A new slide's colour field wipes in over the last one
  (transform only), then its type arrives in a short stagger.
*/

/** How long a slide stays up before the player moves on by itself. */
export const AUTO_MS = 5600;

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

// Keyframes the foundation CSS does not have. Only transform and opacity animate, plus the dial's
// stroke-dashoffset. All of it is off under prefers-reduced-motion.
export const WRAPPED_CSS = `
@keyframes wr-wipe-next { from { transform: translateX(100%); } to { transform: none; } }
@keyframes wr-wipe-prev { from { transform: translateX(-100%); } to { transform: none; } }
@keyframes wr-in { from { opacity: 0; transform: translateY(28px); } to { opacity: 1; transform: none; } }
@keyframes wr-x { from { transform: scaleX(0); } to { transform: none; } }
@keyframes wr-y { from { transform: scaleY(0); } to { transform: none; } }
@keyframes wr-pop { from { opacity: 0; transform: scale(0.4); } to { opacity: 1; transform: none; } }
@keyframes wr-dash { from { stroke-dashoffset: var(--wr-len); } to { stroke-dashoffset: 0; } }
@keyframes wr-fill { from { transform: scaleX(0); } to { transform: scaleX(1); } }
.wr-wipe-next { animation: wr-wipe-next 560ms ${EASE} both; }
.wr-wipe-prev { animation: wr-wipe-prev 560ms ${EASE} both; }
.wr-in { animation: wr-in 520ms ${EASE} both; }
.wr-x { transform-origin: left center; animation: wr-x 600ms ${EASE} both; }
.wr-y { transform-origin: center bottom; animation: wr-y 420ms ${EASE} both; }
.wr-pop { animation: wr-pop 360ms ${EASE} both; }
.wr-dash { animation: wr-dash 600ms ${EASE} both; }
@media (prefers-reduced-motion: reduce) {
  .wr-wipe-next, .wr-wipe-prev, .wr-in, .wr-x, .wr-y, .wr-pop, .wr-dash { animation: none; }
}
`;

export type Field = "ink" | "brand" | "chalk";

export type Slide = {
  key: string;
  /** Read out when the slide arrives, and the progress segment's name. */
  label: string;
  /** One colour, or two side by side (left, right) split at `split`. */
  field: Field | [Field, Field];
  split?: string;
  /** Colour of the player's own controls on this slide: light on dark fields, ink on chalk. */
  chrome: "light" | "dark";
  content: ReactNode;
};

const FIELD: Record<Field, string> = { ink: "bg-ink", brand: "bg-brand", chalk: "bg-chalk" };

function Fields({ slide }: { slide: Slide }) {
  if (!Array.isArray(slide.field)) return <div aria-hidden className={`absolute inset-0 ${FIELD[slide.field]}`} />;
  const split = slide.split ?? "50%";
  return (
    <>
      <div aria-hidden className={`absolute inset-y-0 left-0 ${FIELD[slide.field[0]]}`} style={{ width: split }} />
      <div aria-hidden className={`absolute inset-y-0 right-0 ${FIELD[slide.field[1]]}`} style={{ left: split }} />
    </>
  );
}

type SlideCtx = {
  /** This slide is the one on screen (not the one being covered). */
  active: boolean;
  /** A clip is open on this slide. Auto-advance waits while it is. */
  clipOpen: boolean;
  setClipOpen: (open: boolean) => void;
  /** Back to the first slide. */
  restart: () => void;
};

const Ctx = createContext<SlideCtx>({ active: false, clipOpen: false, setClipOpen: () => undefined, restart: () => undefined });

/** For slide content: whether it is on screen, the clip state, and a way back to the start. */
export function useSlide(): SlideCtx {
  return useContext(Ctx);
}

type Nav = { index: number; prev: number | null; dir: 1 | -1 };

export function StoryPlayer({ slides, label }: { slides: Slide[]; label: string }) {
  const reduced = useReducedMotion();
  const [nav, setNav] = useState<Nav>({ index: 0, prev: null, dir: 1 });
  const [hovered, setHovered] = useState(false);
  const [focusedIn, setFocusedIn] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [full, setFull] = useState(false);
  const [clipOpen, setClipOpen] = useState(false);

  const count = slides.length;
  const last = count - 1;
  const current = Math.min(nav.index, last);
  const slide = slides[current];
  const prev = !reduced && nav.prev !== null && nav.prev !== current && nav.prev <= last ? nav.prev : null;
  const auto = !reduced;
  const running = auto && !hovered && !focusedIn && !userPaused && !clipOpen && current < last;
  const light = slide.chrome === "light";

  const go = useCallback(
    (i: number) => {
      setClipOpen(false);
      setNav((n) => {
        const to = Math.max(0, Math.min(last, i));
        if (to === Math.min(n.index, last)) return n;
        return { index: to, prev: Math.min(n.index, last), dir: to > n.index ? 1 : -1 };
      });
    },
    [last],
  );
  const step = useCallback(
    (d: number) => {
      setClipOpen(false);
      setNav((n) => {
        const from = Math.min(n.index, last);
        const to = Math.max(0, Math.min(last, from + d));
        if (to === from) return n;
        return { index: to, prev: from, dir: d > 0 ? 1 : -1 };
      });
    },
    [last],
  );

  // Arrow keys move the story from anywhere on the page, except while typing or using another control's arrows.
  // Escape leaves full screen.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setFull(false);
        return;
      }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.getAttribute("role") === "radio")) return;
      e.preventDefault();
      step(e.key === "ArrowRight" ? 1 : -1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  // In full screen the page behind does not scroll.
  useEffect(() => {
    if (!full) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, [full]);

  function onFocus(e: FocusEvent<HTMLElement>) {
    // Keyboard focus pauses the story; a mouse click on a control does not.
    if (e.target.matches(":focus-visible")) setFocusedIn(true);
  }
  function onBlur(e: FocusEvent<HTMLElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusedIn(false);
  }
  function onFillEnd(e: AnimationEvent) {
    if (e.animationName === "wr-fill") step(1);
  }

  const track = light ? "bg-white/30 group-hover:bg-white/50" : "bg-ink/20 group-hover:bg-ink/35";
  const fill = light ? "bg-white" : "bg-ink";
  const wipe = nav.prev === null ? "" : nav.dir === 1 ? "wr-wipe-next" : "wr-wipe-prev";

  return (
    // The outer box holds the space in the page, so going full screen does not shift anything.
    <div className="relative h-[max(560px,calc(100dvh-172px))] w-full">
      <style href="wrapped-player" precedence="default">
        {WRAPPED_CSS}
      </style>
      <section
        aria-roledescription="carousel"
        aria-label={label}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={onFocus}
        onBlur={onBlur}
        className={`select-none overflow-hidden bg-ink ${full ? "fixed inset-0 z-50" : "absolute inset-0 rounded-card"}`}
        style={{ containerType: "size" }}
      >
        {/* The slide being covered stays underneath until the new field has wiped over it. */}
        {(prev !== null ? [prev, current] : [current]).map((i) => {
          const s = slides[i];
          const on = i === current;
          return (
            <div
              key={s.key}
              inert={!on}
              aria-hidden={!on}
              role={on ? "group" : undefined}
              aria-roledescription={on ? "slide" : undefined}
              aria-label={on ? `${current + 1} of ${count}` : undefined}
              className={`absolute inset-0 overflow-hidden ${on ? `z-[2] ${wipe}` : "z-[1]"}`}
              onAnimationEnd={(e) => {
                // Once the new field has covered the old slide, the old one goes.
                if (on && e.target === e.currentTarget) setNav((n) => (n.prev === null ? n : { ...n, prev: null }));
              }}
            >
              <Fields slide={s} />
              {/* Click the left or right edge of the slide to go back or on. The buttons do the same for keyboards. */}
              {on ? (
                <div aria-hidden className="absolute inset-0 grid grid-cols-2">
                  <div onClick={() => step(-1)} className={current > 0 ? "cursor-pointer" : ""} />
                  <div onClick={() => step(1)} className={current < last ? "cursor-pointer" : ""} />
                </div>
              ) : null}
              <Ctx.Provider value={{ active: on, clipOpen: on && clipOpen, setClipOpen, restart: () => go(0) }}>
                <div className="pointer-events-none absolute inset-0 px-[4.4cqw] pb-[92px] pt-[72px]">{s.content}</div>
              </Ctx.Provider>
            </div>
          );
        })}

        {/* Progress: one segment per slide, each a jump button; the current one fills while the story plays. */}
        <div className="absolute inset-x-0 top-0 z-10 flex gap-1.5 px-[calc(4.4cqw-4px)] pt-3">
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              onClick={() => go(i)}
              aria-label={`Slide ${i + 1}: ${s.label}`}
              aria-current={i === current ? "step" : undefined}
              className="group flex h-10 flex-1 items-center px-0.5 active:scale-[0.98]"
            >
              <span className={`relative block h-[3px] w-full overflow-hidden transition-colors duration-150 ${track}`}>
                {i < current || (i === current && (!auto || current === last)) ? (
                  <span className={`absolute inset-0 ${fill}`} />
                ) : i === current ? (
                  <span
                    key={`${current}-${s.key}`}
                    onAnimationEnd={onFillEnd}
                    className={`absolute inset-0 origin-left ${fill}`}
                    style={{ animation: `wr-fill ${AUTO_MS}ms linear forwards`, animationPlayState: running ? "running" : "paused" }}
                  />
                ) : null}
              </span>
            </button>
          ))}
        </div>

        <div className="absolute bottom-0 right-0 z-10 flex items-center gap-2 pb-6 pr-[4.4cqw]">
          <p className={`num mr-3 text-lg font-semibold tracking-[0.08em] ${light ? "text-white" : "text-ink"}`} aria-hidden>
            {String(current + 1).padStart(2, "0")}
            <span className={light ? "text-white/70" : "text-ink/55"}> / {String(count).padStart(2, "0")}</span>
          </p>
          {auto ? (
            <ControlButton light={light} label={userPaused ? "Play the story" : "Pause the story"} onClick={() => setUserPaused((p) => !p)}>
              {userPaused ? <PlayIcon /> : <PauseIcon />}
            </ControlButton>
          ) : null}
          <ControlButton light={light} label="Previous slide" onClick={() => step(-1)} disabled={current === 0}>
            <ChevronIcon dir="left" />
          </ControlButton>
          <ControlButton light={light} label="Next slide" onClick={() => step(1)} disabled={current === last}>
            <ChevronIcon dir="right" />
          </ControlButton>
          <ControlButton light={light} label={full ? "Exit full screen" : "Full screen"} onClick={() => setFull((f) => !f)}>
            <FullIcon out={full} />
          </ControlButton>
        </div>

        <p className="sr-only" aria-live="polite" aria-atomic="true">
          Slide {current + 1} of {count}: {slide.label}
        </p>
      </section>
    </div>
  );
}

function ControlButton({
  label,
  onClick,
  disabled,
  light,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  light: boolean;
  children: ReactNode;
}) {
  const look = light
    ? "border-white/45 text-white hover:border-white hover:bg-white/15 focus-visible:outline-white"
    : "border-ink/30 text-ink hover:border-ink hover:bg-ink/8 focus-visible:outline-ink";
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`grid h-11 w-11 place-items-center rounded-full border transition duration-150 ease-snap active:scale-[0.98] disabled:pointer-events-none disabled:opacity-35 ${look}`}
    >
      {children}
    </button>
  );
}

// --- Icons ---------------------------------------------------------------------

export function PlayIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      <path d="M7 4.5v15l13-7.5Z" fill="currentColor" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
      <rect x="6" y="5" width="4" height="14" fill="currentColor" />
      <rect x="14" y="5" width="4" height="14" fill="currentColor" />
    </svg>
  );
}

function ChevronIcon({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden>
      <path d={dir === "left" ? "m14.5 6-6 6 6 6" : "m9.5 6 6 6-6 6"} />
    </svg>
  );
}

function FullIcon({ out }: { out: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden>
      <path d={out ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} />
    </svg>
  );
}
