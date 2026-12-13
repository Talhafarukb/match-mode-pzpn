import Image from "next/image";

/**
 * The page's background graphics, after the brand sheet: a chain of overlapping rounded squares that
 * steps down the right-hand side, and a set of wide concentric arcs low on the left. Red on red, thin
 * strokes, oversized and fixed behind the content. Purely decorative: hidden from screen readers.
 */

// Two square lattices, the second offset by half a step: each square's corners overlap its four diagonal
// neighbours, which is what turns the grid into a chain.
const STEP = 76; // distance between squares of one lattice
const SIZE = 56; // square side
const R = 15; // corner radius
const COLS = 20; // in half steps: 2 × 20 positions across
const ROWS = 15;

/** Small deterministic noise so the cluster's edge is ragged but identical on server and client. */
function noise(c: number, r: number): number {
  const x = Math.sin(c * 127.1 + r * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Square positions (in half steps): a band that drifts right as it goes down, with a stepped, ragged edge. */
function cells(): [number, number][] {
  const out: [number, number][] = [];
  const cols = COLS * 2;
  const rows = ROWS * 2;
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    const left = cols * (0.34 + 0.4 * t);
    const right = cols * (0.82 + 0.4 * t);
    for (let c = 0; c < cols; c++) {
      if ((c + r) % 2) continue; // the two interleaved lattices
      const n = noise(c, r);
      const edge = n * 5 - 2.5;
      if (c >= left + edge && c <= right + edge && n > 0.06) out.push([(c * STEP) / 2, (r * STEP) / 2]);
    }
  }
  return out;
}

const CELLS = cells();
const W = COLS * STEP + SIZE;
const H = ROWS * STEP + SIZE;

export function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {/* The chain: anchored to the top right, cropped rather than squeezed on narrow screens. */}
      <svg
        className="absolute right-0 top-0 h-[140vh] min-h-[760px] w-auto max-w-none translate-x-[22%] sm:translate-x-[8%] lg:translate-x-0"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMaxYMin meet"
      >
        <g fill="none" strokeWidth="3">
          {/* A darker offset copy reads as the shadow in the reference, without any blur. */}
          <g stroke="#5a0e10" transform="translate(2 3)">
            {CELLS.map(([x, y]) => (
              <rect key={`s${x}-${y}`} x={x} y={y} width={SIZE} height={SIZE} rx={R} />
            ))}
          </g>
          <g stroke="#6c1214">
            {CELLS.map(([x, y]) => (
              <rect key={`${x}-${y}`} x={x} y={y} width={SIZE} height={SIZE} rx={R} />
            ))}
          </g>
        </g>
      </svg>

      {/* Wide arcs, low on the left: the curved layer. */}
      <svg className="absolute -bottom-[30vh] -left-[30vh] h-[90vh] w-[90vh]" viewBox="0 0 800 800">
        <g fill="none" stroke="#741315" strokeWidth="2">
          {[180, 260, 340, 420, 500, 580, 660].map((r) => (
            <circle key={r} cx="400" cy="400" r={r} />
          ))}
        </g>
      </svg>
    </div>
  );
}

/** The supplied artwork's own size: a portrait crest on a white field. */
const CREST = { src: "/brand/pzpn-logo.png", width: 389, height: 587 };

/**
 * The official PZPN logo, exactly as supplied: never recoloured, cropped or redrawn. Its red would vanish
 * on the red page, so it sits on a white rounded tile, which also matches the artwork's own white field.
 * `height` is the tile's height in px; the tile keeps the crest's portrait proportions.
 */
export function PzpnLogo({ height = 48, className = "" }: { height?: number; className?: string }) {
  const pad = Math.round(height * 0.1);
  const imgH = height - pad * 2;
  const imgW = Math.round((imgH * CREST.width) / CREST.height);
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded-[0.55rem] bg-white ${className}`}
      style={{ width: imgW + pad * 2, height, padding: pad }}
    >
      <Image src={CREST.src} alt="PZPN" width={imgW} height={imgH} loading="eager" className="h-full w-auto" />
    </span>
  );
}
