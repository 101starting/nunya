// NUNYA icon, seamless loop for a profile picture → MP4 + GIF.
//   node scripts/video/icon-loop.mjs
// The eyelid (lid + lashes) is the centre of the frame; the lime star is the accessory.
// Loop: the full mark rests, folds away, the lid draws itself back in, lashes pop, the star spins in,
// then the glint (a quarter turn of a four-point star), so the last frame matches the first exactly.
// Everything stays inside the inscribed circle, so a round avatar crop never cuts the mark.

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { Resvg } from "@resvg/resvg-js";

const SIZE = 1080;
const FPS = 50; // GIF timing is in 1/100 s, so 50 fps (2 cs) and 25 fps (4 cs) are exact
const LOOP = 5; // seconds
const BONE = "#ECEFE8";
const LIME = "#C6FF4A";
const WORK = path.join(".video", "icon-loop");
fs.mkdirSync(WORK, { recursive: true });

const clamp = (x) => Math.min(1, Math.max(0, x));
const prog = (t, start, dur) => clamp((t - start) / dur);
const outExpo = (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p));
const outCubic = (p) => 1 - (1 - p) ** 3;
const inCubic = (p) => p ** 3;
const outBack = (p, k = 2.2) => 1 + (k + 1) * (p - 1) ** 3 + k * (p - 1) ** 2;
const inOutSine = (p) => -(Math.cos(Math.PI * p) - 1) / 2;
const bump = (p) => Math.sin(Math.PI * clamp(p)); // 0 → 1 → 0

// 32-unit mark geometry (same as components/ui/Logo.tsx)
const LID = "M3.5 15.5 Q14.5 26 25.5 15.5";
const LID_LEN = (() => {
  let L = 0, px = 3.5, py = 15.5;
  for (let i = 1; i <= 400; i++) {
    const u = i / 400, x = (1 - u) ** 2 * 3.5 + 2 * (1 - u) * u * 14.5 + u * u * 25.5, y = (1 - u) ** 2 * 15.5 + 2 * (1 - u) * u * 26 + u * u * 15.5;
    L += Math.hypot(x - px, y - py); px = x; py = y;
  }
  return L;
})();
const LASHES = [
  [8, 19.4, 6.3, 23.2],
  [14.5, 21, 14.5, 25.2],
  [21, 19.4, 22.7, 23.2],
];
const SPARK = "M26 3.5 L27.2 7.3 L31 8.5 L27.2 9.7 L26 13.5 L24.8 9.7 L21 8.5 L24.8 7.3 Z";
const SPARK_C = [26, 8.5];

// Centre on the eyelid's ink box: lid x 3.5–25.5 (+ round caps), lid top 15.5 to lash tips 25.2.
const LID_BOX = { x0: 3.5 - 1.1, x1: 25.5 + 1.1, y0: 15.5 - 1.1, y1: 25.2 + 0.9 };
const LID_C = [(LID_BOX.x0 + LID_BOX.x1) / 2, (LID_BOX.y0 + LID_BOX.y1) / 2];
// Scale so the star, at its largest, stays well inside the avatar circle.
const S = 21;
const reach = Math.hypot(SPARK_C[0] - LID_C[0], SPARK_C[1] - LID_C[1]) + 5 * 1.25;
if (reach * S > SIZE / 2 - 40) throw new Error("star would leave the avatar circle");
const OX = SIZE / 2 - LID_C[0] * S;
// The lid's curve carries the visual weight and sits high in its box; drop the mark so it reads centred.
const OPTICAL_DROP = 1.6;
const OY = SIZE / 2 - (LID_C[1] - OPTICAL_DROP) * S;

function frame(t) {
  // 0.00–1.20  rest · 1.20–1.75  fold away · 2.00–2.85  lid draws in · 2.55–3.2  lashes · 3.0–3.6  star spins in
  // 3.95–4.90  glint (quarter turn + swell) · rest to 5.00 (= frame 0)
  const out = prog(t, 1.2, 0.55);
  const lidIn = outCubic(prog(t, 2.0, 0.85));
  // dash offset: + draws from the left end, − erases from the left end
  const lidOffset = t < 2 ? -LID_LEN * inCubic(out) : LID_LEN * (1 - lidIn);
  const lidOn = t < 2 ? out < 1 : lidIn > 0;

  const lashOut = 1 - outCubic(prog(t, 1.2, 0.3));
  const lashK = (i) => (t < 2 ? lashOut : Math.max(0, outBack(prog(t, 2.55 + i * 0.09, 0.4), 1.6)));

  const starOut = inCubic(prog(t, 1.2, 0.4));
  const starIn = prog(t, 3.0, 0.6);
  const g = outExpo(prog(t, 3.95, 0.95));
  const swell = Math.sin(Math.PI * prog(t, 3.95, 0.95) ** 0.6) * 0.24;
  let scale, rot;
  if (t < 2) { scale = 1 - starOut; rot = starOut * 140; }
  else { scale = (starIn > 0 ? outBack(starIn) : 0) + swell; rot = (1 - outCubic(starIn)) * -140 + 90 * g; }
  const rest = 0.16;
  const glow = t < 2
    ? rest * (1 - starOut)
    : rest * clamp(starIn * 1.5) + 0.42 * bump(prog(t, 3.0, 1.1)) + 0.3 * bump(prog(t, 3.9, 1.0));

  const lashes = LASHES.map(([x1, y1, x2, y2], i) => {
    const k = lashK(i);
    if (k <= 0.001) return "";
    return `<line x1="${x1}" y1="${y1}" x2="${(x1 + (x2 - x1) * k).toFixed(3)}" y2="${(y1 + (y2 - y1) * k).toFixed(3)}" stroke="${BONE}" stroke-width="1.8" stroke-linecap="round"/>`;
  }).join("");
  const lid = lidOn ? `<path d="${LID}" stroke="${BONE}" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="${LID_LEN.toFixed(3)} ${(LID_LEN * 2).toFixed(3)}" stroke-dashoffset="${lidOffset.toFixed(3)}"/>` : "";
  const star = scale > 0.001 ? `<g transform="translate(${SPARK_C[0]} ${SPARK_C[1]}) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(4)}) translate(${-SPARK_C[0]} ${-SPARK_C[1]})"><path d="${SPARK}" fill="${LIME}"/></g>` : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <defs><radialGradient id="g"><stop offset="0" stop-color="${LIME}" stop-opacity="1"/><stop offset="1" stop-color="${LIME}" stop-opacity="0"/></radialGradient></defs>
  <rect width="${SIZE}" height="${SIZE}" fill="#000"/>
  <g transform="translate(${OX.toFixed(2)} ${OY.toFixed(2)}) scale(${S})" fill="none">
    ${glow > 0.002 ? `<circle cx="${SPARK_C[0]}" cy="${SPARK_C[1]}" r="9.5" fill="url(#g)" opacity="${glow.toFixed(3)}"/>` : ""}
    ${lid}
    ${lashes}
    ${star}
  </g>
</svg>`;
}

// ── render frames once, encode MP4 + GIF from them ─────────────────────
const N = FPS * LOOP;
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const png = new Resvg(frame(i / FPS), { fitTo: { mode: "original" } }).render().asPng();
  fs.writeFileSync(path.join(WORK, `f_${String(i).padStart(4, "0")}.png`), png);
}
// seam check: the frame after the last one must equal the first
fs.writeFileSync(path.join(WORK, "seam_end.png"), new Resvg(frame(LOOP), { fitTo: { mode: "original" } }).render().asPng());

const run = (args) => new Promise((res, rej) => spawn("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" }).on("close", (c) => (c === 0 ? res() : rej(new Error("ffmpeg " + c)))));
const input = ["-framerate", String(FPS), "-i", path.join(WORK, "f_%04d.png")];
const mp4 = path.join("brand", `nunya-pfp-loop-${SIZE}.mp4`);
await run([...input, "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4]);
// A longer MP4 (the loop ×3) for places that don't loop video
await run(["-stream_loop", "2", "-i", mp4, "-c", "copy", path.join("brand", `nunya-pfp-loop-${SIZE}-x3.mp4`)]);
for (const [w, fps] of [[512, 25], [1000, 25]]) {
  const gif = path.join("brand", `nunya-pfp-loop-${w}.gif`);
  await run([...input, "-vf", `fps=${fps},scale=${w}:${w}:flags=lanczos,split[a][b];[a]palettegen=max_colors=64:stats_mode=full[p];[b][p]paletteuse=dither=sierra2_4a`, "-loop", "0", gif]);
}
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
