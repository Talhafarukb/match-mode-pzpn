"use client";

import { Archivo_Black, Caveat, Courier_Prime } from "next/font/google";
import { useEffect, type CSSProperties, type ReactNode } from "react";
import { team } from "@/lib/teams";

/*
  The Wrapped look: a 90s matchday programme / fanzine. Grainy paper and deep red pages, chunky stamped
  headlines, typewriter stats, scribbled notes, and football drawn as op-art.

  Colour rules (contrast checked): on paper, text is coal (14.8:1) or burgundy (8.9:1); Polish red only
  for large type and marks (4.25:1); gold never as text. On burgundy, text is white (10.4:1) or gold (4.65:1).
  Every drawing here is decorative and hidden from screen readers; the facts are always in text too.
*/

// --- Type --------------------------------------------------------------------------
// Loaded only where Wrapped is shown. All three cover Polish letters (latin-ext).

const display = Archivo_Black({ variable: "--font-wr-display", subsets: ["latin", "latin-ext"], weight: "400" });
const typewriter = Courier_Prime({ variable: "--font-wr-type", subsets: ["latin", "latin-ext"], weight: ["400", "700"] });
const hand = Caveat({ variable: "--font-wr-hand", subsets: ["latin", "latin-ext"], weight: "700" });

/** Put on the Wrapped root so its children can use the zine fonts. */
export const ZINE_FONTS = `${display.variable} ${typewriter.variable} ${hand.variable}`;

/** The season the stamp shows. */
export const SEASON_LABEL = "SEZON 2026/27";

// Fine paper grain: a small tile of sparse dark specks, drawn once on a canvas (same seed every time) and
// multiplied over the page colour. Until it is drawn there is simply no grain.
let grainUrl: string | null = null;
function grainTile(): string {
  if (grainUrl) return grainUrl;
  const size = 240;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d")!;
  let s = 20262027;
  const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 2200; i++) {
    x.fillStyle = `rgba(30, 20, 14, ${0.1 + r() * 0.28})`;
    const d = r() < 0.82 ? 1 : 2;
    x.fillRect(Math.floor(r() * size), Math.floor(r() * size), d, d);
  }
  // A few short fibres, like cheap programme paper.
  x.strokeStyle = "rgba(30, 20, 14, 0.12)";
  for (let i = 0; i < 26; i++) {
    const px = r() * size;
    const py = r() * size;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + (r() - 0.5) * 14, py + (r() - 0.5) * 6);
    x.stroke();
  }
  return (grainUrl = c.toDataURL("image/png"));
}

/**
 * Classes for the zine. Motion is limited to a paper slide-in, a stamp drop and a pen stroke drawing
 * itself; each element's resting tilt is set as a plain style too, so with reduced motion everything
 * simply appears in place.
 */
export const ZINE_CSS = `
.z-display { font-family: var(--font-wr-display), Impact, "Arial Black", sans-serif; text-transform: uppercase; line-height: 0.86; letter-spacing: -0.012em; }
.z-type { font-family: var(--font-wr-type), "Courier New", monospace; }
.z-hand { font-family: var(--font-wr-hand), "Segoe Print", cursive; font-weight: 700; line-height: 1; }
/* Stamped: a hard offset second impression, like a misregistered print. */
.z-stamp { text-shadow: 0.055em 0.055em 0 var(--z-shadow, #dc143c); }
/* Outline only, for the giant decorative words. The same words are always also set solid. */
.z-outline { color: transparent; -webkit-text-stroke: max(1.5px, 0.03em) var(--z-stroke, #1a1a1a); }
/* Grain sits over a positioned element: give it "relative" or "absolute" yourself. */
.z-grain { isolation: isolate; }
.z-grain::after { content: ""; position: absolute; inset: 0; z-index: 30; pointer-events: none; background-image: var(--z-grain, none); background-size: 240px 240px; mix-blend-mode: multiply; }
.z-halftone { background-image: radial-gradient(currentColor 30%, transparent 33%); background-size: 7px 7px; }
.z-tilt { transform: rotate(var(--z-rot, 0deg)); }
.z-tape { background: rgb(243 236 224 / 0.72); box-shadow: 0 1px 0 rgb(0 0 0 / 0.08); }

@keyframes z-paper-in { from { opacity: 0; transform: translateY(26px) rotate(calc(var(--z-rot, 0deg) - 5deg)); } to { opacity: 1; transform: rotate(var(--z-rot, 0deg)); } }
@keyframes z-stamp-drop { 0% { opacity: 0; transform: scale(1.9) rotate(var(--z-rot, 0deg)); } 55% { opacity: 1; transform: scale(0.94) rotate(var(--z-rot, 0deg)); } 100% { opacity: 1; transform: scale(1) rotate(var(--z-rot, 0deg)); } }
@keyframes z-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
.z-paper-in { animation: z-paper-in 620ms cubic-bezier(0.22, 1, 0.36, 1) both; }
.z-stamp-drop { animation: z-stamp-drop 520ms cubic-bezier(0.3, 1.4, 0.5, 1) both; }
.z-draw { stroke-dasharray: 1; animation: z-draw 700ms cubic-bezier(0.6, 0, 0.3, 1) both; }
@media (prefers-reduced-motion: reduce) {
  .z-paper-in, .z-stamp-drop, .z-draw { animation: none; }
}
`;

// --- Small helpers ------------------------------------------------------------------

/** Deterministic wobble, so server and client draw the same torn edge. */
function noise(i: number, seed: number): number {
  const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** A clip-path with torn top and bottom edges (and straight sides), like a page ripped from a programme. */
export function tornEdges(seed = 1, depth = 2.2, teeth = 34): string {
  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i <= teeth; i++) {
    const x = (i / teeth) * 100;
    top.push(`${x.toFixed(2)}% ${(noise(i, seed) * depth).toFixed(2)}%`);
    bottom.push(`${(100 - x).toFixed(2)}% ${(100 - noise(i, seed + 7) * depth).toFixed(2)}%`);
  }
  return `polygon(${[...top, ...bottom].join(", ")})`;
}

/** Entrance for a slide element: a paper card sliding in and settling at its tilt. */
export function Paper({
  children,
  rot = 0,
  step = 0,
  className = "",
  style,
}: {
  children: ReactNode;
  rot?: number;
  step?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      className={`z-tilt z-paper-in ${className}`}
      style={{ ["--z-rot" as string]: `${rot}deg`, animationDelay: `${160 + step * 110}ms`, ...style }}
    >
      {children}
    </div>
  );
}

/** A strip of masking tape holding a card to the page. */
export function Tape({ className = "", rot = -8 }: { className?: string; rot?: number }) {
  return <span aria-hidden className={`z-tape absolute block h-[22px] w-[86px] ${className}`} style={{ transform: `rotate(${rot}deg)` }} />;
}

// --- Stamps and scribbles -------------------------------------------------------------

/** The round rubber stamp: "SEZON 2026/27" around the rim, roughened like real ink. */
export function SeasonStamp({
  size = 140,
  rot = -14,
  step = 0,
  color = "#dc143c",
  fill,
  className = "",
}: {
  size?: number;
  rot?: number;
  step?: number;
  color?: string;
  /** A solid disc behind the ink, for when the stamp sits on a busy pattern. */
  fill?: string;
  className?: string;
}) {
  const id = `stamp-${size}-${Math.abs(rot)}`;
  const rim = `${SEASON_LABEL} ★ MATCH MODE ★ `;
  return (
    // A div with no display class of its own, so callers can show and hide it per breakpoint.
    <div
      aria-hidden
      className={`z-tilt z-stamp-drop ${className}`}
      style={{ width: size, height: size, ["--z-rot" as string]: `${rot}deg`, animationDelay: `${520 + step * 110}ms` }}
    >
      <svg viewBox="0 0 200 200" width="100%" height="100%">
        <defs>
          <filter id={`${id}-ink`}>
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="t" />
            <feDisplacementMap in="SourceGraphic" in2="t" scale="3.5" />
          </filter>
          <path id={`${id}-rim`} d="M100 100 m-74 0 a74 74 0 1 1 148 0 a74 74 0 1 1 -148 0" />
        </defs>
        {fill ? <circle cx="100" cy="100" r="99" fill={fill} /> : null}
        <g filter={`url(#${id}-ink)`} fill="none" stroke={color}>
          <circle cx="100" cy="100" r="94" strokeWidth="6" />
          <circle cx="100" cy="100" r="56" strokeWidth="3" />
          <text fill={color} stroke="none" style={{ font: "400 19px var(--font-wr-display), Impact, sans-serif", letterSpacing: "1.5px" }}>
            <textPath href={`#${id}-rim`} startOffset="0">
              {rim}
            </textPath>
          </text>
          <text x="100" y="94" textAnchor="middle" fill={color} stroke="none" style={{ font: "400 30px var(--font-wr-display), Impact, sans-serif" }}>
            {SEASON_LABEL.split(" ")[1]}
          </text>
          <text x="100" y="122" textAnchor="middle" fill={color} stroke="none" style={{ font: "700 15px var(--font-wr-type), monospace", letterSpacing: "3px" }}>
            KIBIC
          </text>
        </g>
      </svg>
    </div>
  );
}

/** A loose pen loop around whatever it is placed over (position the parent `relative`). */
export function ScribbleCircle({ color = "#dc143c", step = 0, className = "inset-[-14%_-10%]" }: { color?: string; step?: number; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 200 100" preserveAspectRatio="none" className={`pointer-events-none absolute ${className}`}>
      <path
        d="M112 8 C 60 2, 10 18, 8 50 C 6 82, 64 96, 118 92 C 170 88, 196 70, 192 44 C 188 16, 136 4, 84 12 C 64 15, 52 20, 44 26"
        fill="none"
        stroke={color}
        strokeWidth="3.2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
        className="z-draw"
        style={{ animationDelay: `${700 + step * 110}ms` }}
      />
    </svg>
  );
}

/** A curly hand-drawn arrow. Points right by default; flip with `className="-scale-x-100"`. */
export function ScribbleArrow({ color = "#dc143c", step = 0, className = "" }: { color?: string; step?: number; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 120 70" className={`pointer-events-none ${className}`} fill="none" stroke={color} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 58 C 22 20, 52 62, 62 36 C 70 14, 88 16, 110 22" pathLength={1} className="z-draw" style={{ animationDelay: `${760 + step * 110}ms` }} />
      <path d="M96 10 L 111 22 L 95 33" pathLength={1} className="z-draw" style={{ animationDelay: `${1180 + step * 110}ms` }} />
    </svg>
  );
}

/** A note in the margin, in the fan's handwriting. */
export function Note({ children, className = "", rot = -4, step = 0 }: { children: ReactNode; className?: string; rot?: number; step?: number }) {
  return (
    <Paper rot={rot} step={step} className={`z-hand ${className}`}>
      {children}
    </Paper>
  );
}

// --- Football, drawn ------------------------------------------------------------------

/**
 * The op-art pitch: concentric black-and-white rings for the centre circle across a striped halfway
 * line, or nested stripes for a penalty box and its arc.
 */
export function OpArtPitch({ kind = "centre", className = "" }: { kind?: "centre" | "box"; className?: string }) {
  const ink = "#1a1a1a";
  const paper = "#f3ece0";
  if (kind === "box") {
    const rects = Array.from({ length: 9 }, (_, i) => i);
    return (
      <svg aria-hidden viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" className={className}>
        <rect width="400" height="260" fill={paper} />
        {rects.map((i) => (
          <rect key={i} x={30 + i * 14} y={-20} width={340 - i * 28} height={200 - i * 14} fill={i % 2 ? paper : ink} />
        ))}
        {Array.from({ length: 6 }, (_, i) => (
          <path key={`a${i}`} d={`M ${140 - i * 12} 180 A ${60 + i * 12} ${60 + i * 12} 0 0 0 ${260 + i * 12} 180`} fill="none" stroke={i % 2 ? paper : ink} strokeWidth="7" />
        ))}
        <circle cx="200" cy="120" r="7" fill={paper} />
      </svg>
    );
  }
  const rings = Array.from({ length: 12 }, (_, i) => 12 - i);
  return (
    <svg aria-hidden viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" className={className}>
      <rect width="400" height="400" fill={paper} />
      {Array.from({ length: 10 }, (_, i) => (
        <rect key={`h${i}`} x="0" y={186 - i * 0} width="400" height="28" fill={i % 2 ? paper : ink} transform={`translate(0 ${(i - 4.5) * 28})`} opacity={i === 4 || i === 5 ? 1 : 0} />
      ))}
      <rect x="0" y="193" width="400" height="14" fill={ink} />
      {rings.map((r) => (
        <circle key={r} cx="200" cy="200" r={r * 15} fill={r % 2 ? ink : paper} />
      ))}
      <circle cx="200" cy="200" r="9" fill={paper} />
    </svg>
  );
}

/** A football in pen: a wobbly outline drawn twice, a filled centre panel and its seams. */
export function HandBall({ size = 96, className = "", rot = 0 }: { size?: number; className?: string; rot?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 120 120" width={size} height={size} className={className} style={{ transform: `rotate(${rot}deg)` }}>
      <g fill="none" stroke="#1a1a1a" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M61 7 C 92 6, 114 30, 113 61 C 112 92, 88 114, 58 113 C 28 112, 6 89, 7 59 C 8 29, 32 8, 61 7 Z" fill="#ffffff" />
        <path d="M58 11 C 86 9, 110 33, 109 62 C 108 90, 84 110, 57 109" strokeWidth="1.6" opacity="0.6" />
        <path d="M60 40 L 80 54 L 73 77 L 47 77 L 40 54 Z" fill="#1a1a1a" />
        <path d="M60 40 L 61 16 M 80 54 L 103 46 M 73 77 L 86 98 M 47 77 L 34 98 M 40 54 L 17 46" />
        <path d="M44 14 L 61 16 L 76 13 M 103 46 L 108 66 M 86 98 L 66 107 L 50 104 M 34 98 L 17 84 M 17 46 L 21 28" strokeWidth="2.4" />
      </g>
    </svg>
  );
}

/** A knitted bar scarf in the club's red and white, with a fringe at each end. */
export function Scarf({ className = "", rot = -6 }: { className?: string; rot?: number }) {
  const bars = ["#7f1416", "#ffffff", "#dc143c", "#ffffff", "#7f1416", "#ffffff", "#dc143c", "#ffffff", "#7f1416"];
  return (
    <svg aria-hidden viewBox="0 0 360 60" preserveAspectRatio="none" className={className} style={{ transform: `rotate(${rot}deg)` }}>
      {Array.from({ length: 9 }, (_, i) => (
        <line key={`fl${i}`} x1="2" y1={8 + i * 5.5} x2="20" y2={8 + i * 5.5} stroke="#1a1a1a" strokeWidth="2" strokeLinecap="round" />
      ))}
      {Array.from({ length: 9 }, (_, i) => (
        <line key={`fr${i}`} x1="340" y1={8 + i * 5.5} x2="358" y2={8 + i * 5.5} stroke="#1a1a1a" strokeWidth="2" strokeLinecap="round" />
      ))}
      {bars.map((c, i) => (
        <rect key={i} x={20 + i * 35.6} y="4" width="35.6" height="52" fill={c} />
      ))}
      <rect x="20" y="4" width="320" height="52" fill="none" stroke="#1a1a1a" strokeWidth="2.5" />
      <g stroke="#1a1a1a" strokeOpacity="0.18" strokeWidth="1.2">
        {Array.from({ length: 30 }, (_, i) => (
          <path key={`k${i}`} d={`M${26 + i * 10.6} 8 l3 4 l3 -4 M${26 + i * 10.6} 30 l3 4 l3 -4`} fill="none" />
        ))}
      </g>
    </svg>
  );
}

/** A phone in pen with a scribbled red cross through it. */
export function CrossedPhone({ className = "", step = 0 }: { className?: string; step?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 120 170" className={className} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g stroke="#1a1a1a" strokeWidth="4">
        <path d="M30 8 C 22 8, 17 13, 17 21 L 18 150 C 18 158, 24 163, 32 163 L 88 162 C 96 162, 101 157, 101 149 L 100 20 C 100 12, 95 7, 87 7 Z" fill="#ffffff" />
        <path d="M27 30 L 91 29 L 92 134 L 28 135 Z" fill="#1a1a1a" fillOpacity="0.08" strokeWidth="2.5" />
        <path d="M48 18 L 70 18" />
        <circle cx="59" cy="149" r="5" />
      </g>
      <g stroke="#dc143c" strokeWidth="7">
        <path d="M6 22 C 40 60, 76 104, 114 150" pathLength={1} className="z-draw" style={{ animationDelay: `${520 + step * 110}ms` }} />
        <path d="M112 18 C 84 56, 40 110, 8 152" pathLength={1} className="z-draw" style={{ animationDelay: `${820 + step * 110}ms` }} />
      </g>
    </svg>
  );
}

/** Our streak mascot: a cheerful ball in a red-and-white scarf, waving a flag with the streak on it. */
export function Mascot({ streak, className = "" }: { streak: number; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 170 190" className={className}>
      {/* flag */}
      <path d="M128 20 L 132 112" stroke="#1a1a1a" strokeWidth="4" strokeLinecap="round" />
      <path d="M130 22 C 150 16, 160 30, 168 24 L 166 66 C 158 72, 148 58, 131 64 Z" fill="#ffffff" stroke="#1a1a1a" strokeWidth="3" strokeLinejoin="round" />
      <path d="M131 43 C 148 38, 157 52, 167 46 L 166 66 C 158 72, 148 58, 131 64 Z" fill="#dc143c" />
      <text x="149" y="49" textAnchor="middle" fill="#1a1a1a" style={{ font: "400 20px var(--font-wr-display), Impact, sans-serif" }}>
        {streak}
      </text>
      {/* legs */}
      <path d="M60 150 C 56 166, 50 172, 40 176 M 92 150 C 96 166, 102 172, 112 176" stroke="#1a1a1a" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M30 176 L 48 177 M 104 177 L 122 176" stroke="#1a1a1a" strokeWidth="7" strokeLinecap="round" />
      {/* arm to the flag, and the other one waving */}
      <path d="M118 96 C 124 90, 128 84, 130 78" stroke="#1a1a1a" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M30 96 C 18 88, 14 74, 18 60" stroke="#1a1a1a" strokeWidth="5" strokeLinecap="round" fill="none" />
      {/* body: the ball */}
      <circle cx="76" cy="98" r="54" fill="#ffffff" stroke="#1a1a1a" strokeWidth="4" />
      <path d="M76 66 L 94 79 L 87 100 L 65 100 L 58 79 Z" fill="#1a1a1a" />
      <path d="M76 66 L 76 46 M 94 79 L 116 73 M 58 79 L 36 73" stroke="#1a1a1a" strokeWidth="2.5" />
      {/* face */}
      <circle cx="62" cy="114" r="5" fill="#1a1a1a" />
      <circle cx="90" cy="114" r="5" fill="#1a1a1a" />
      <path d="M62 128 C 70 138, 84 138, 92 128" stroke="#1a1a1a" strokeWidth="4" strokeLinecap="round" fill="none" />
      {/* scarf */}
      <path d="M30 138 C 56 150, 98 150, 124 136 L 128 148 C 100 164, 54 164, 26 150 Z" fill="#dc143c" stroke="#1a1a1a" strokeWidth="3" strokeLinejoin="round" />
      <path d="M52 147 L 50 159 M 76 151 L 76 163 M 100 147 L 102 159" stroke="#ffffff" strokeWidth="6" />
      <path d="M108 144 L 118 176 L 130 172 L 122 140 Z" fill="#dc143c" stroke="#1a1a1a" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}

/** The fan's club crest stand-in: a shield in the club's colours with its short name. */
export function CrestPlaceholder({ teamId, size = 92, className = "" }: { teamId: string; size?: number; className?: string }) {
  const t = team(teamId);
  return (
    <div role="img" aria-label={`${t.name} crest placeholder`} title="Club crest placeholder" className={className} style={{ width: size, height: size * 1.16 }}>
      <svg viewBox="0 0 100 116" width="100%" height="100%" aria-hidden>
        <path d="M50 4 L 94 16 L 92 62 C 90 88, 72 104, 50 112 C 28 104, 10 88, 8 62 L 6 16 Z" fill={t.shirt} stroke="#1a1a1a" strokeWidth="4" strokeLinejoin="round" />
        <path d="M50 14 L 84 23 L 82 62 C 80 82, 67 95, 50 101 C 33 95, 20 82, 18 62 L 16 23 Z" fill="none" stroke={t.trim} strokeWidth="3" strokeDasharray="5 4" />
        <text x="50" y="66" textAnchor="middle" fill={t.ink} style={{ font: "400 24px var(--font-wr-display), Impact, sans-serif" }}>
          {t.short}
        </text>
      </svg>
    </div>
  );
}

/**
 * A gold match ticket with a burgundy stub: a perforated tear line with a bite out of the top and bottom
 * edge. The hard shadow sits on a wrapper, because the bites are cut with a mask.
 */
export function Ticket({ children, stub, className = "" }: { children: ReactNode; stub: ReactNode; className?: string }) {
  const tear = "calc(100% - var(--z-stub))";
  const bite = `radial-gradient(circle at ${tear} 0, transparent 13px, #000 14px) top / 100% 51% no-repeat, radial-gradient(circle at ${tear} 100%, transparent 13px, #000 14px) bottom / 100% 51% no-repeat`;
  return (
    <div className={className} style={{ filter: "drop-shadow(6px 7px 0 #1a1a1a)" }}>
      <div
        className="grid bg-oldgold text-coal"
        style={{ ["--z-stub" as string]: "clamp(66px, 22%, 150px)", gridTemplateColumns: "minmax(0,1fr) var(--z-stub)", WebkitMask: bite, mask: bite }}
      >
        <div className="min-w-0 border-r-[3px] border-dashed border-coal/55 p-[clamp(14px,3cqmin,30px)]">{children}</div>
        <div className="flex min-w-0 flex-col items-center justify-center gap-2 bg-ink px-2 py-4 text-center text-white">{stub}</div>
      </div>
    </div>
  );
}

/** Shared SVG filters (rough rubber-stamp ink) and the paper grain tile. Render once per player. */
export function ZineDefs() {
  useEffect(() => {
    document.documentElement.style.setProperty("--z-grain", `url(${grainTile()})`);
  }, []);
  return (
    <svg aria-hidden width="0" height="0" className="absolute">
      <filter id="z-rough">
        <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="7" result="t" />
        <feDisplacementMap in="SourceGraphic" in2="t" scale="4" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}

/** A rectangular rubber stamp: double border, rough ink, dropped on at a tilt. */
export function StampBox({ children, rot = -5, step = 0, className = "" }: { children: ReactNode; rot?: number; step?: number; className?: string }) {
  return (
    <div
      className={`z-tilt z-stamp-drop inline-block border-[0.09em] border-current p-[0.07em] ${className}`}
      style={{ ["--z-rot" as string]: `${rot}deg`, animationDelay: `${380 + step * 110}ms`, filter: "url(#z-rough)" }}
    >
      <div className="border-[0.035em] border-current px-[0.32em] pb-[0.16em] pt-[0.24em]">{children}</div>
    </div>
  );
}
