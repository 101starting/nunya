// NUNYA logo reveal → MP4.
//   node scripts/video/logo-reveal.mjs [square|wide|vertical|icon]   (icon = the mark alone, square, 5s)
// Draws every frame as SVG (wink mark + NUNYA outlined from Geist 600),
// rasterises with resvg, encodes with ffmpeg. Output lands in brand/.

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { Resvg } from "@resvg/resvg-js";
import opentype from "opentype.js";

const FORMATS = {
  square: { W: 1080, H: 1080, M: 160, F: 142 },
  wide: { W: 1920, H: 1080, M: 290, F: 262 },
  vertical: { W: 1080, H: 1920, M: 160, F: 142 },
  icon: { W: 1080, H: 1080, M: 600, F: 142, icon: true },
};
const fmtName = process.argv[2] ?? "square";
const { W, H, M, F, icon: ICON = false } = FORMATS[fmtName] ?? FORMATS.square;
const FPS = 60;
const DURATION = ICON ? 5 : 7;
const BONE = "#ECEFE8";
const LIME = "#C6FF4A";
const WORK = path.join(".video", fmtName);
fs.mkdirSync(WORK, { recursive: true });

// ── easing ───────────────────────────────────────────────────────────────
const clamp = (x) => Math.min(1, Math.max(0, x));
const prog = (t, start, dur) => clamp((t - start) / dur);
const outCubic = (p) => 1 - (1 - p) ** 3;
const outExpo = (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p));
const inOutQuart = (p) => (p < 0.5 ? 8 * p ** 4 : 1 - (-2 * p + 2) ** 4 / 2);
const outBack = (p, s = 2.2) => 1 + (s + 1) * (p - 1) ** 3 + s * (p - 1) ** 2;
const lerp = (a, b, p) => a + (b - a) * p;

// ── font → outlined wordmark ─────────────────────────────────────────────
async function geist600() {
  const cache = path.join(".video", "geist-600.ttf");
  if (!fs.existsSync(cache)) {
    const css = await (await fetch("https://fonts.googleapis.com/css2?family=Geist:wght@600")).text();
    const url = css.match(/src: url\((.+?)\) format\('truetype'\)/)?.[1];
    if (!url) throw new Error("Couldn't locate Geist TTF");
    fs.writeFileSync(cache, Buffer.from(await (await fetch(url)).arrayBuffer()));
  }
  const buf = fs.readFileSync(cache);
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

const font = await geist600();
const LETTER_SPACING = F * 0.125;
const scale = F / font.unitsPerEm;
const capH = (font.tables.os2?.sCapHeight ?? 0.7 * font.unitsPerEm) * scale;
const letters = [];
{
  let x = 0;
  for (const ch of "NUNYA") {
    const g = font.charToGlyph(ch);
    letters.push({ d: g.getPath(0, 0, F).toPathData(2), x }); // outline at origin; placed by translate
    x += g.advanceWidth * scale + LETTER_SPACING;
  }
  var textW = x - LETTER_SPACING;
}

// ── layout ───────────────────────────────────────────────────────────────
const GAP = M * 0.28;
const total = M + GAP + textW;
const lockLeft = (W - total) / 2;
const cy = H / 2;
const markFinalX = lockLeft;
const markStartX = W / 2 - M / 2 - M * 0.03; // optical centre of the mark alone
// icon mode: the mark's ink spans y≈3.5–25.2 of 32, so lift it to sit optically centred
const markY = ICON ? cy - M / 2 + M * 0.04 : cy - M / 2;
const textX = lockLeft + M + GAP;
const baseline = cy + capH / 2 + M * 0.035; // caps centred on the mark
const s = M / 32;

// The eyelid: quadratic from (3.5,15.5) via (14.5,26) to (25.5,15.5), 32-unit space.
const LID = { p0: [3.5, 15.5], c: [14.5, 26], p1: [25.5, 15.5] };
const lidLen = (() => {
  let L = 0;
  let prev = LID.p0;
  for (let i = 1; i <= 200; i++) {
    const t = i / 200;
    const x = (1 - t) ** 2 * LID.p0[0] + 2 * (1 - t) * t * LID.c[0] + t * t * LID.p1[0];
    const y = (1 - t) ** 2 * LID.p0[1] + 2 * (1 - t) * t * LID.c[1] + t * t * LID.p1[1];
    L += Math.hypot(x - prev[0], y - prev[1]);
    prev = [x, y];
  }
  return L;
})();
const LASHES = [
  [8, 19.4, 6.3, 23.2],
  [14.5, 21, 14.5, 25.2],
  [21, 19.4, 22.7, 23.2],
];
const SPARK = "M26 3.5 L27.2 7.3 L31 8.5 L27.2 9.7 L26 13.5 L24.8 9.7 L21 8.5 L24.8 7.3 Z";

// ── one frame ────────────────────────────────────────────────────────────
function frame(t) {
  const lid = outCubic(prog(t, 0.45, 0.85));
  const slide = ICON ? 0 : inOutQuart(prog(t, 1.95, 0.8));
  const markX = lerp(markStartX, markFinalX, slide);
  const sparkP = prog(t, 1.5, 0.6);
  const twinkle = Math.sin(Math.PI * prog(t, ICON ? 3.55 : 4.3, 0.55)) * 0.16;
  // icon mode: the site's hover glint (a quarter turn and a swell, then back)
  const glintP = ICON ? Math.sin(Math.PI * outExpo(prog(t, 2.45, 0.9))) : 0;
  const sparkScale = (sparkP > 0 ? outBack(sparkP) : 0) + twinkle + glintP * 0.25;
  const sparkRot = (1 - outCubic(sparkP)) * -140 + (ICON ? outExpo(prog(t, 2.45, 0.9)) * 90 : 0);
  const glow = sparkP > 0 ? Math.max(0, Math.sin(Math.PI * prog(t, 1.5, 1.3))) * 0.42 : 0;
  const fade = 1 - outCubic(prog(t, ICON ? 4.35 : 6.25, 0.6));

  const lashes = LASHES.map(([x1, y1, x2, y2], i) => {
    const p = outBack(prog(t, 1.05 + i * 0.09, 0.4), 1.6);
    if (p <= 0) return "";
    return `<line x1="${x1}" y1="${y1}" x2="${lerp(x1, x2, p).toFixed(3)}" y2="${lerp(y1, y2, p).toFixed(3)}" stroke="${BONE}" stroke-width="1.8" stroke-linecap="round"/>`;
  }).join("");

  const word = ICON ? "" : letters
    .map((l, i) => {
      const p = outExpo(prog(t, 2.55 + i * 0.07, 0.75));
      if (p <= 0) return "";
      const dy = (1 - p) * capH * 1.15;
      return `<g transform="translate(${(textX + l.x).toFixed(2)} ${(baseline + dy).toFixed(2)})" opacity="${(0.15 + 0.85 * p).toFixed(3)}"><path d="${l.d}" fill="${BONE}"/></g>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="g"><stop offset="0" stop-color="${LIME}" stop-opacity="1"/><stop offset="1" stop-color="${LIME}" stop-opacity="0"/></radialGradient>
    <clipPath id="type"><rect x="0" y="${baseline - capH * 1.2}" width="${W}" height="${capH * 1.2 + F * 0.12}"/></clipPath>
  </defs>
  <rect width="${W}" height="${H}" fill="#000"/>
  <g opacity="${fade.toFixed(3)}">
    <g transform="translate(${markX.toFixed(2)} ${markY.toFixed(2)}) scale(${s})" fill="none">
      ${glow > 0 ? `<circle cx="26" cy="8.5" r="11" fill="url(#g)" opacity="${glow.toFixed(3)}"/>` : ""}
      <path d="M3.5 15.5 Q14.5 26 25.5 15.5" stroke="${BONE}" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="${lidLen.toFixed(3)}" stroke-dashoffset="${(lidLen * (1 - lid)).toFixed(3)}" opacity="${lid > 0 ? 1 : 0}"/>
      ${lashes}
      ${sparkScale > 0.001 ? `<g transform="translate(26 8.5) rotate(${sparkRot.toFixed(2)}) scale(${sparkScale.toFixed(4)}) translate(-26 -8.5)"><path d="${SPARK}" fill="${LIME}"/></g>` : ""}
    </g>
    <g clip-path="url(#type)">${word}</g>
  </g>
</svg>`;
}

// ── render: raw RGBA frames piped straight into ffmpeg ────────────────
const N = FPS * DURATION;
const t0 = Date.now();
const out = path.join("brand", ICON ? `nunya-icon-${W}x${H}.mp4` : `nunya-logo-reveal-${W}x${H}.mp4`);
const ff = spawn("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-framerate", String(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
const KEYS = new Set((ICON ? [0.8, 1.3, 1.8, 2.7, 3.2, 3.8] : [0.9, 1.4, 1.9, 2.4, 2.9, 3.4, 4.6]).map((sec) => Math.round(sec * FPS)));
for (let i = 0; i < N; i++) {
  const img = new Resvg(frame(i / FPS), { fitTo: { mode: "original" } }).render();
  if (KEYS.has(i)) fs.writeFileSync(path.join(WORK, `key_${(i / FPS).toFixed(1)}s.png`), img.asPng());
  if (!ff.stdin.write(Buffer.from(img.pixels))) await new Promise((r) => ff.stdin.once("drain", r));
}
ff.stdin.end();
await new Promise((res, rej) => ff.on("close", (code) => (code === 0 ? res() : rej(new Error("ffmpeg exited " + code)))));
console.log(`${out}  (${N} frames @ ${FPS}fps, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
