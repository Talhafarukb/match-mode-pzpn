"use client";

import { useEffect, useRef, useState } from "react";
import { SEASON_LABEL } from "./wrapped-zine";

/*
  The share card: one 1080×1920 image of the fan's season, drawn on a canvas in the zine's own fonts,
  so it can go straight into a story or a chat. Built from the same numbers as the slides.
*/

export type ShareData = {
  nickname: string;
  clubName: string;
  played: number;
  fanType: string;
  minutes: number;
  focusPct: number;
  pickups: number;
  rank: number | null;
  fans: number;
  points: number;
  moment: { minute: string; player: string } | null;
};

const W = 1080;
const H = 1920;
const C = { paper: "#f3ece0", red: "#7f1416", polish: "#dc143c", coal: "#1a1a1a", gold: "#d4a72c", white: "#ffffff" };

type Fonts = { display: string; type: string; hand: string };

/** The zine's font stacks, read from the CSS variables next/font sets, once they are loaded. */
async function loadFonts(from: Element): Promise<Fonts> {
  const cs = getComputedStyle(from);
  const f: Fonts = {
    display: cs.getPropertyValue("--font-wr-display").trim() || "Impact, sans-serif",
    type: cs.getPropertyValue("--font-wr-type").trim() || "'Courier New', monospace",
    hand: cs.getPropertyValue("--font-wr-hand").trim() || "cursive",
  };
  await Promise.all([
    document.fonts.load(`400 100px ${f.display}`, "TWÓJ SEZON ŁŻ"),
    document.fonts.load(`700 40px ${f.type}`, "ABC 123 ŁŻ"),
    document.fonts.load(`700 60px ${f.hand}`, "abc"),
  ]).catch(() => undefined);
  return f;
}

/** A seeded random, so the same fan always gets the same grain and torn edge. */
function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

function hash(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** The largest size (down to `min`) at which `text` fits in `max` px. */
function fitSize(ctx: CanvasRenderingContext2D, text: string, font: (px: number) => string, max: number, start: number, min: number): number {
  let px = start;
  for (; px > min; px -= 2) {
    ctx.font = font(px);
    if (ctx.measureText(text).width <= max) break;
  }
  ctx.font = font(px);
  return px;
}

function drawRings(ctx: CanvasRenderingContext2D, cx: number, cy: number, rMax: number, step: number) {
  for (let r = rMax, i = 0; r > 0; r -= step, i++) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 ? C.paper : C.coal;
    ctx.fill();
  }
}

/** Text around a circle, clockwise from the top. */
function drawRim(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, r: number) {
  const chars = [...text];
  const step = (Math.PI * 2) / chars.length;
  chars.forEach((ch, i) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(i * step);
    ctx.fillText(ch, 0, -r);
    ctx.restore();
  });
}

function drawBall(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.lineWidth = 7;
  ctx.strokeStyle = C.coal;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = C.white;
  ctx.fill();
  ctx.stroke();
  const pent = (rr: number) =>
    Array.from({ length: 5 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr] as const;
    });
  const inner = pent(r * 0.36);
  ctx.beginPath();
  inner.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = C.coal;
  ctx.fill();
  const outer = pent(r * 0.96);
  ctx.lineWidth = 5;
  inner.forEach(([x, y], i) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(outer[i][0], outer[i][1]);
    ctx.stroke();
  });
  ctx.restore();
}

/** Draws the whole card and returns it as a PNG. */
export async function renderShareCard(data: ShareData, fontsFrom: Element): Promise<Blob> {
  const f = await loadFonts(fontsFrom);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const rnd = seeded(hash(data.nickname));
  const BAND = 830;

  // Paper.
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, W, H);

  // The red masthead with a torn bottom edge, op-art centre circle bleeding off the right.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  for (let x = W; x >= 0; x -= 24) ctx.lineTo(x, BAND + (rnd() - 0.5) * 26);
  ctx.closePath();
  ctx.fillStyle = C.red;
  ctx.fill();
  ctx.clip();
  drawRings(ctx, W + 150, BAND - 40, 470, 34);
  ctx.restore();

  // Masthead type.
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = C.white;
  ctx.font = `700 34px ${f.type}`;
  ctx.letterSpacing = "4px";
  ctx.fillText("MATCH MODE · WRAPPED", 80, 118);
  ctx.letterSpacing = "0px";

  // Both title lines fit left of the stamp.
  fitSize(ctx, "TWÓJ SEZON", (px) => `400 ${px}px ${f.display}`, 740, 148, 60);
  ctx.lineWidth = 4;
  ctx.strokeStyle = C.paper;
  ctx.strokeText("TWÓJ SEZON", 74, 330);
  fitSize(ctx, "YOUR SEASON", (px) => `400 ${px}px ${f.display}`, 760, 128, 56);
  ctx.fillStyle = C.coal;
  ctx.fillText("YOUR SEASON", 84, 458);
  ctx.fillStyle = C.white;
  ctx.fillText("YOUR SEASON", 76, 450);

  // The nickname on a strip of paper, taped down at a tilt.
  ctx.save();
  ctx.translate(70, 520);
  ctx.rotate((-3 * Math.PI) / 180);
  const nickPx = fitSize(ctx, data.nickname.toUpperCase(), (px) => `400 ${px}px ${f.display}`, 820, 112, 44);
  const nickW = ctx.measureText(data.nickname.toUpperCase()).width;
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, nickW + 80, nickPx + 70);
  ctx.fillStyle = C.coal;
  ctx.fillText(data.nickname.toUpperCase(), 40, nickPx + 18);
  ctx.fillStyle = "rgba(243,236,224,0.75)";
  ctx.rotate((14 * Math.PI) / 180);
  ctx.fillRect(-30, -24, 150, 40);
  ctx.restore();

  ctx.fillStyle = C.white;
  const clubLine = `${data.clubName} · ${data.played === 1 ? "1 finished match" : `${data.played} finished matches`}`;
  fitSize(ctx, clubLine, (px) => `700 ${px}px ${f.type}`, 600, 38, 24);
  ctx.fillText(clubLine, 80, 760);

  // The season stamp, in gold on the red.
  ctx.save();
  ctx.translate(925, 150);
  ctx.rotate((-14 * Math.PI) / 180);
  ctx.scale(0.82, 0.82);
  ctx.strokeStyle = C.gold;
  ctx.fillStyle = C.gold;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(0, 0, 130, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 76, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = `400 25px ${f.display}`;
  ctx.textAlign = "center";
  drawRim(ctx, `${SEASON_LABEL} ★ MATCH MODE ★ `, 0, 0, 92);
  ctx.font = `400 44px ${f.display}`;
  ctx.fillText(SEASON_LABEL.split(" ")[1], 0, 8);
  ctx.font = `700 24px ${f.type}`;
  ctx.fillText("KIBIC", 0, 44);
  ctx.restore();
  ctx.textAlign = "left";

  // Fan type, stamped in red.
  ctx.fillStyle = C.coal;
  ctx.font = `700 34px ${f.type}`;
  ctx.fillText("TYP KIBICA / FAN TYPE", 80, 950);
  ctx.save();
  ctx.translate(540, 1050);
  ctx.rotate((-4 * Math.PI) / 180);
  const typePx = fitSize(ctx, data.fanType.toUpperCase(), (px) => `400 ${px}px ${f.display}`, 820, 92, 40);
  const typeW = ctx.measureText(data.fanType.toUpperCase()).width;
  ctx.strokeStyle = C.polish;
  ctx.lineWidth = 10;
  ctx.strokeRect(-typeW / 2 - 40, -typePx / 2 - 34, typeW + 80, typePx + 68);
  ctx.lineWidth = 3;
  ctx.strokeRect(-typeW / 2 - 26, -typePx / 2 - 20, typeW + 52, typePx + 40);
  ctx.fillStyle = C.polish;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(data.fanType.toUpperCase(), 0, 4);
  ctx.restore();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  // The three numbers, one per ruled row.
  const rows: { big: string; label: string; sub: string; circle?: boolean }[] = [
    { big: String(data.minutes), label: "MINUTES", sub: `eyes on the pitch · ${data.focusPct}%` },
    { big: String(data.pickups), label: data.pickups === 1 ? "PICK-UP" : "PICK-UPS", sub: "phone in hand" },
    data.rank !== null
      ? { big: `#${data.rank}`, label: "RANK", sub: `of ${data.fans} real ${data.fans === 1 ? "fan" : "fans"}`, circle: true }
      : { big: data.points.toLocaleString("en"), label: "POINTS", sub: "this season" },
  ];
  rows.forEach((r, i) => {
    const top = 1190 + i * 175;
    ctx.strokeStyle = "rgba(26,26,26,0.35)";
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.moveTo(80, top - 22);
    ctx.lineTo(W - 80, top - 22);
    ctx.stroke();
    ctx.setLineDash([]);
    const px = fitSize(ctx, r.big, (p) => `400 ${p}px ${f.display}`, 420, 136, 60);
    ctx.fillStyle = C.coal;
    ctx.fillText(r.big, 80, top + px * 0.78);
    if (r.circle) {
      const w = ctx.measureText(r.big).width;
      ctx.strokeStyle = C.polish;
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.ellipse(80 + w / 2, top + px * 0.4, w / 2 + 44, px * 0.62, -0.08, 0.3, Math.PI * 2.15);
      ctx.stroke();
    }
    ctx.fillStyle = C.red;
    ctx.font = `400 46px ${f.display}`;
    ctx.fillText(r.label, 560, top + 54);
    ctx.fillStyle = C.coal;
    ctx.font = `700 34px ${f.type}`;
    ctx.fillText(r.sub, 560, top + 104);
  });

  // The moment, in the margin in pen.
  if (data.moment) {
    ctx.fillStyle = C.red;
    ctx.font = `700 64px ${f.hand}`;
    const line = `${data.moment.minute} ${data.moment.player}`;
    fitSize(ctx, `fave moment: ${line}`, (p) => `700 ${p}px ${f.hand}`, 760, 64, 36);
    ctx.fillText(`fave moment: ${line}`, 80, 1752);
  }
  drawBall(ctx, 940, 1720, 72);

  // Scarf along the foot of the card.
  const bars = [C.red, C.white, C.polish, C.white, C.red, C.white, C.polish, C.white, C.red];
  const bw = (W - 120) / bars.length;
  bars.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(60 + i * bw, 1810, bw + 1, 70);
  });
  ctx.strokeStyle = C.coal;
  ctx.lineWidth = 4;
  ctx.strokeRect(60, 1810, W - 120, 70);
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(20, 1818 + i * 8);
    ctx.lineTo(58, 1818 + i * 8);
    ctx.moveTo(W - 58, 1818 + i * 8);
    ctx.lineTo(W - 20, 1818 + i * 8);
    ctx.stroke();
  }

  // Grain over everything, like ink on cheap paper.
  for (let i = 0; i < 60000; i++) {
    ctx.fillStyle = `rgba(26,22,18,${0.04 + rnd() * 0.09})`;
    const s = rnd() < 0.85 ? 1.4 : 2.6;
    ctx.fillRect(rnd() * W, rnd() * H, s, s);
  }

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not draw the card."))), "image/png"));
}

export function shareCardAlt(d: ShareData): string {
  const rank = d.rank !== null ? ` Ranked #${d.rank} of ${d.fans}.` : ` ${d.points} points.`;
  const moment = d.moment ? ` Favourite moment: ${d.moment.minute} ${d.moment.player}.` : "";
  return `Season summary card for ${d.nickname}, ${d.clubName}: ${d.fanType}. ${d.minutes} minutes with eyes on the pitch (${d.focusPct}%), ${d.pickups} phone ${
    d.pickups === 1 ? "pick-up" : "pick-ups"
  }.${rank}${moment}`;
}

/**
 * The card's preview plus Share and Download. Share uses the device's own share sheet where it can take
 * an image; anywhere else the card downloads.
 */
export function useShareCard(data: ShareData) {
  const ref = useRef<HTMLDivElement>(null);
  const [card, setCard] = useState<{ url: string; blob: Blob } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(data);

  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    const el = ref.current;
    if (!el) return;
    renderShareCard(JSON.parse(key) as ShareData, el)
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setCard({ url, blob });
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Could not draw the card."));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key]);

  const fileName = `match-mode-wrapped-${data.nickname.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}.png`;

  function download() {
    if (!card) return;
    const a = document.createElement("a");
    a.href = card.url;
    a.download = fileName;
    a.click();
  }

  async function share() {
    if (!card) return;
    const file = new File([card.blob], fileName, { type: "image/png" });
    const payload = { files: [file], title: "My Match Mode season", text: `${data.nickname}: ${data.fanType}. Phone down, eyes on the pitch.` };
    if (typeof navigator.canShare === "function" && navigator.canShare(payload)) {
      try {
        await navigator.share(payload);
      } catch (e) {
        if ((e as DOMException)?.name !== "AbortError") download();
      }
    } else download();
  }

  return { ref, card, error, share, download };
}
