// NUNYA promo → MP4 (1920×1080, 60fps).
//   1. node scripts/video/record.mjs      (records the real site into .video/rec)
//   2. node scripts/video/promo.mjs [--keys] [--from s --to s]
// Same engine as the logo reveal: every frame is an SVG (outlined Geist type,
// the wink mark, and the recorded site frames), rasterised by resvg, piped to ffmpeg.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { Resvg } from "@resvg/resvg-js";
import opentype from "opentype.js";

const W = 1920, H = 1080, FPS = 60;
const BONE = "#ECEFE8", LIME = "#C6FF4A", FOG = "#A3A8A0", SMOKE = "#6B706A";
const REC = path.join(".video", "rec");
const WORK = path.join(".video", "promo");
fs.mkdirSync(WORK, { recursive: true });
const argv = process.argv.slice(2);
const flag = (k) => { const i = argv.indexOf(k); return i >= 0 ? Number(argv[i + 1]) : undefined; };
const KEYS_ONLY = argv.includes("--keys");

// ── easing ───────────────────────────────────────────────────────────────
const clamp = (x) => Math.min(1, Math.max(0, x));
const prog = (t, start, dur) => clamp((t - start) / dur);
const outCubic = (p) => 1 - (1 - p) ** 3;
const outExpo = (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p));
const inOutQuart = (p) => (p < 0.5 ? 8 * p ** 4 : 1 - (-2 * p + 2) ** 4 / 2);
const inOutCubic = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
const inQuart = (p) => p ** 4;
const outBack = (p, s = 2.2) => 1 + (s + 1) * (p - 1) ** 3 + s * (p - 1) ** 2;
const lerp = (a, b, p) => a + (b - a) * p;
const f2 = (n) => n.toFixed(2);

// ── fonts → outlined glyphs ──────────────────────────────────────────────
async function gfont(family, weight, file) {
  const cache = path.join(".video", file);
  if (!fs.existsSync(cache)) {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}`)).text();
    const url = css.match(/src: url\((.+?)\) format\('truetype'\)/)?.[1];
    if (!url) throw new Error(`Couldn't locate ${family} TTF`);
    fs.writeFileSync(cache, Buffer.from(await (await fetch(url)).arrayBuffer()));
  }
  const buf = fs.readFileSync(cache);
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}
const GEIST = await gfont("Geist", 600, "geist-600.ttf");
const MONO = await gfont("Geist+Mono", 500, "geist-mono-500.ttf");
/** Path data from opentype commands (its own toPathData can emit NaN at some sizes). */
const pd = (p) => p.commands.map((c) => c.type === "Z" ? "Z" : c.type + [c.x1, c.y1, c.x, c.y].filter((v) => v !== undefined).map((v) => v.toFixed(2)).join(" ")).join("");
const fontId = new Map([[GEIST, "g"], [MONO, "m"]]);
const capOf = (font, F) => ((font.tables.os2?.sCapHeight ?? 0.7 * font.unitsPerEm) * F) / font.unitsPerEm;

/** Lay out a string as positioned glyph outlines. tracking is in em. */
const glyphCache = new Map();
function shape(font, str, F, tracking = 0) {
  const scale = F / font.unitsPerEm;
  const out = [];
  let x = 0, prev = null;
  for (const ch of str) {
    const g = font.charToGlyph(ch);
    if (prev) x += font.getKerningValue(prev, g) * scale;
    const key = `${fontId.get(font)}|${ch}|${F}`;
    if (!glyphCache.has(key)) glyphCache.set(key, pd(g.getPath(0, 0, F)));
    out.push({ ch, d: glyphCache.get(key), x });
    x += g.advanceWidth * scale + tracking * F;
    prev = g;
  }
  return { glyphs: out, width: x - tracking * F };
}
const staticText = (font, str, F, x, y, fill, tracking = 0) =>
  shape(font, str, F, tracking).glyphs.filter((g) => g.d).map((g) => `<path transform="translate(${f2(x + g.x)} ${f2(y)})" d="${g.d}" fill="${fill}"/>`).join("");

// ── the mark ─────────────────────────────────────────────────────────────
const LID = { p0: [3.5, 15.5], c: [14.5, 26], p1: [25.5, 15.5] };
const LID_LEN = (() => {
  let L = 0, prev = LID.p0;
  for (let i = 1; i <= 200; i++) {
    const t = i / 200;
    const p = [0, 1].map((k) => (1 - t) ** 2 * LID.p0[k] + 2 * (1 - t) * t * LID.c[k] + t * t * LID.p1[k]);
    L += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    prev = p;
  }
  return L;
})();
const LASHES = [[8, 19.4, 6.3, 23.2], [14.5, 21, 14.5, 25.2], [21, 19.4, 22.7, 23.2]];
const SPARK = "M26 3.5 L27.2 7.3 L31 8.5 L27.2 9.7 L26 13.5 L24.8 9.7 L21 8.5 L24.8 7.3 Z";
/** A lime 4-point spark centred on (x, y), `size` px tall, animated from time `at`. */
function spark(t, at, x, y, size, glowAmt = 0.4) {
  const p = prog(t, at, 0.6);
  if (p <= 0) return "";
  const twinkle = Math.sin(Math.PI * prog(t, at + 1.4, 0.55)) * 0.16;
  const sc = (outBack(p) + twinkle) * (size / 10);
  const rot = (1 - outCubic(p)) * -140;
  const glow = Math.max(0, Math.sin(Math.PI * prog(t, at, 1.3))) * glowAmt;
  return `<g transform="translate(${f2(x)} ${f2(y)})">
    ${glow > 0 ? `<circle r="${f2(size * 1.1)}" fill="url(#glow)" opacity="${glow.toFixed(3)}"/>` : ""}
    <g transform="rotate(${f2(rot)}) scale(${sc.toFixed(4)}) translate(-26 -8.5)"><path d="${SPARK}" fill="${LIME}"/></g></g>`;
}

// ── recorded clips ───────────────────────────────────────────────────────
const clips = new Map();
function clip(name) {
  if (!clips.has(name)) {
    const dir = path.join(REC, name);
    const idx = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
    clips.set(name, { dir, ...idx });
  }
  return clips.get(name);
}
function markT(c, v) {
  if (typeof v === "number") return v;
  const m = v.match(/^([A-Za-z]+)([+-][\d.]+)?$/);
  if (!(m[1] in c.marks)) throw new Error(`no mark ${m[1]} in ${c.dir}`);
  return c.marks[m[1]] + Number(m[2] ?? 0);
}
function frameAt(c, srcT) {
  const fr = c.frames;
  let lo = 0, hi = fr.length - 1;
  if (srcT <= fr[0].t) return path.join(c.dir, fr[0].f);
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (fr[mid].t <= srcT) lo = mid; else hi = mid - 1;
  }
  return path.join(c.dir, fr[lo].f);
}
const uriCache = new Map();
function uri(file) {
  if (!uriCache.has(file)) {
    if (uriCache.size > 24) uriCache.delete(uriCache.keys().next().value);
    uriCache.set(file, "data:image/jpeg;base64," + fs.readFileSync(file).toString("base64"));
  }
  return uriCache.get(file);
}
/**
 * A cut of one clip: segments [from, to, speed] in source time (marks allowed).
 * Joins between segments dissolve over XF seconds.
 */
const XF = 0.22;
function cut(name, segs) {
  const c = clip(name);
  let acc = 0;
  const parts = segs.map(([a, b, speed = 1]) => {
    const s = markT(c, a), e = markT(c, b);
    const d = (e - s) / speed;
    const part = { s, e, speed, at: acc, d };
    acc += d;
    return part;
  });
  return {
    dur: acc,
    loc(src) {
      const p = parts.find((q) => src >= q.s && src <= q.e) ?? (src < parts[0].s ? parts[0] : parts[parts.length - 1]);
      return p.at + (Math.min(Math.max(src, p.s), p.e) - p.s) / p.speed;
    },
    at(t) {
      t = Math.max(0, Math.min(acc - 1e-6, t));
      let i = parts.findIndex((p) => t < p.at + p.d);
      if (i < 0) i = parts.length - 1;
      const p = parts[i];
      const src = p.s + (t - p.at) * p.speed;
      const base = frameAt(c, src);
      // dissolve from the previous segment's tail
      if (i > 0 && t - p.at < XF) {
        const q = parts[i - 1];
        return { a: frameAt(c, q.e), b: base, mix: inOutCubic((t - p.at) / XF) };
      }
      return { a: base };
    },
  };
}

// ── layers ───────────────────────────────────────────────────────────────
/** Kinetic type card in the reveal's style: glyphs rise through a mask, lines leave upward. */
function typeCard({ at, lines, F = 118, hold = 1.6, accentSpark = true, y0 }) {
  const cap = capOf(GEIST, F);
  const LH = F * 1.02;
  const shaped = lines.map((segs) => {
    let x = 0;
    const glyphs = [];
    let accentEnd = null;
    for (const [text, color] of segs) {
      const s = shape(GEIST, text, F, -0.045);
      for (const g of s.glyphs) glyphs.push({ ...g, x: x + g.x, color });
      x += s.width + (text.endsWith(" ") ? 0 : 0);
      if (color === LIME) accentEnd = x;
    }
    return { glyphs, width: x, accentEnd };
  });
  const blockH = cap + LH * (lines.length - 1);
  const top = y0 ?? (H - blockH) / 2;
  const out = at + hold;
  const end = out + 0.75;
  let n = 0;
  return {
    start: at, end,
    svg(t) {
      let s = "";
      shaped.forEach((ln, li) => {
        const baseline = top + cap + li * LH;
        const x0 = (W - ln.width) / 2;
        const exit = inOutQuart(prog(t, out + li * 0.06, 0.6));
        const id = `tc${n++}`;
        s += `<clipPath id="${id}"><rect x="0" y="${f2(baseline - F * 0.98)}" width="${W}" height="${f2(F * 1.26)}"/></clipPath><g clip-path="url(#${id})">`;
        ln.glyphs.forEach((g, gi) => {
          if (!g.d) return;
          const p = outExpo(prog(t, at + li * 0.13 + gi * 0.017, 0.8));
          if (p <= 0) return;
          const dy = (1 - p) * F * 1.05 - exit * F * 1.15;
          s += `<path transform="translate(${f2(x0 + g.x)} ${f2(baseline + dy)})" d="${g.d}" fill="${g.color}" opacity="${(0.2 + 0.8 * p).toFixed(3)}"/>`;
        });
        s += `</g>`;
        if (accentSpark && ln.accentEnd != null && exit < 1) {
          s += `<g opacity="${(1 - exit).toFixed(3)}">${spark(t, at + li * 0.13 + ln.glyphs.length * 0.017 + 0.1, x0 + ln.accentEnd + F * 0.2, baseline - cap * 0.86, F * 0.34)}</g>`;
        }
      });
      return s;
    },
  };
}

// Browser window geometry (window units; the recordings are 1920×1200 = 1440×900 CSS @ 4/3)
const WIN = { w: 1600, chrome: 44, x0: 160, y0: 96 };
WIN.ch = WIN.w / 1.6;
const URL_TEXT = "nunyabiz.fun";
const URL_PATHS = (() => {
  const s = shape(MONO, URL_TEXT, 14, 0.01);
  const pill = 300;
  const x = WIN.w / 2 - s.width / 2 + 8;
  return { pill, svg: staticText(MONO, URL_TEXT, 14, x, 27, FOG, 0.01), lockX: x - 18 };
})();
function chromeBar() {
  const { pill } = URL_PATHS;
  return `<rect width="${WIN.w}" height="${WIN.chrome}" fill="#0E0F0E"/>
  <circle cx="24" cy="22" r="6" fill="#2B2D2A"/><circle cx="44" cy="22" r="6" fill="#2B2D2A"/><circle cx="64" cy="22" r="6" fill="#2B2D2A"/>
  <rect x="${WIN.w / 2 - pill / 2}" y="9" width="${pill}" height="26" rx="13" fill="#171917"/>
  <g transform="translate(${f2(URL_PATHS.lockX)} 15)" fill="none" stroke="${SMOKE}" stroke-width="1.4"><rect x="0" y="5" width="10" height="8" rx="1.6" fill="${SMOKE}" stroke="none"/><path d="M2.3 5.2 V3.6 a2.7 2.7 0 0 1 5.4 0 V5.2"/></g>
  ${URL_PATHS.svg}
  <rect y="${WIN.chrome - 1}" width="${WIN.w}" height="1" fill="#1D1F1D"/>`;
}
const camAt = (cam, t) => {
  if (!cam?.length) return { z: 1, fx: 0.5, fy: 0.4 };
  if (t <= cam[0].t) return cam[0];
  for (let i = 1; i < cam.length; i++) {
    if (t <= cam[i].t) {
      const a = cam[i - 1], b = cam[i];
      const p = inOutCubic((t - a.t) / (b.t - a.t));
      return { z: lerp(a.z, b.z, p), fx: lerp(a.fx, b.fx, p), fy: lerp(a.fy, b.fy, p) };
    }
  }
  return cam[cam.length - 1];
};
/**
 * A recorded shot. `full` puts the site edge to edge; otherwise it sits in a browser window.
 * cam: [{t, z, fx, fy}] — zoom z on the point (fx, fy) of the page, in fractions.
 */
function shot({ at, seq, cam, full = false, enter = "rise", exit = "fade", exitDur = 0.55, tail = 0 }) {
  const dur = seq.dur + tail;
  const end = at + dur;
  let n = 0;
  return {
    start: at, end,
    svg(t) {
      const lt = t - at;
      const fr = seq.at(lt);
      const c = camAt(cam, lt);
      const pin = enter === "rise" ? outExpo(prog(lt, 0, 1.15)) : enter === "fade" ? outCubic(prog(lt, 0, 0.5)) : 1;
      const pout = exit === "none" ? 0 : inOutQuart(prog(lt, dur - exitDur, exitDur));
      const id = `w${n++}`;
      const img = (href, op = 1) => `<image href="${uri(href)}" x="0" y="${full ? 0 : WIN.chrome}" width="${full ? W : WIN.w}" height="${full ? W / 1.6 : WIN.ch}" preserveAspectRatio="none"${op < 1 ? ` opacity="${op.toFixed(3)}"` : ""}/>`;
      const imgs = img(fr.a) + (fr.b ? img(fr.b, fr.mix) : "");
      if (full) {
        const px = c.fx * W, py = c.fy * (W / 1.6);
        const op = (enter === "fade" ? pin : 1) * (1 - pout);
        return `<g opacity="${op.toFixed(3)}" transform="translate(${W / 2} ${H / 2}) scale(${c.z.toFixed(4)}) translate(${f2(-px)} ${f2(-py)})">${imgs}</g>`;
      }
      const k = clamp((c.z - 1) / 0.18);
      const fit = (f, half, min0) => { let lo = Math.max(0, half - min0), hi = 1 - half; if (lo > hi) lo = hi = (lo + hi) / 2; return lerp(f, Math.min(hi, Math.max(lo, f)), k); };
      const fx = fit(c.fx, W / 2 / (c.z * WIN.w), 0), fy = fit(c.fy, H / 2 / (c.z * WIN.ch), WIN.chrome / WIN.ch);
      const px = WIN.x0 + fx * WIN.w, py = WIN.y0 + WIN.chrome + fy * WIN.ch;
      const rise = enter === "rise" ? (1 - pin) * 760 : 0;
      const sIn = enter === "rise" ? lerp(0.9, 1, pin) : 1;
      const lift = -pout * 90;
      const op = (enter === "fade" ? pin : clamp(pin * 3)) * (1 - pout);
      const z = c.z * sIn * lerp(1, 0.96, pout);
      return `<g opacity="${op.toFixed(3)}" transform="translate(${W / 2} ${f2(H / 2 + rise + lift)}) scale(${z.toFixed(4)}) translate(${f2(-px)} ${f2(-py)})">
        <ellipse cx="${WIN.x0 + WIN.w / 2}" cy="${WIN.y0 + 40}" rx="${WIN.w * 0.55}" ry="160" fill="url(#halo)" opacity=".55"/>
        <g transform="translate(${WIN.x0} ${WIN.y0})">
          <clipPath id="${id}"><rect width="${WIN.w}" height="${WIN.chrome + WIN.ch}" rx="18"/></clipPath>
          <g clip-path="url(#${id})">${chromeBar()}${imgs}</g>
          <rect x=".5" y=".5" width="${WIN.w - 1}" height="${WIN.chrome + WIN.ch - 1}" rx="18" fill="none" stroke="#FFFFFF" stroke-opacity=".10"/>
        </g></g>`;
    },
  };
}

/** The logo reveal (same timeline as the standalone reveal), lockup centred, plus the URL. */
function endLockup({ at, M = 190, F = 168 }) {
  const LS = F * 0.125;
  const letters = [];
  let x = 0;
  const sc = F / GEIST.unitsPerEm;
  for (const ch of "NUNYA") {
    const g = GEIST.charToGlyph(ch);
    letters.push({ d: pd(g.getPath(0, 0, F)), x });
    x += g.advanceWidth * sc + LS;
  }
  const textW = x - LS;
  const cap = capOf(GEIST, F);
  const GAP = M * 0.28;
  const lockLeft = (W - (M + GAP + textW)) / 2;
  const cy = H / 2 - 30;
  const markStartX = W / 2 - M / 2 - M * 0.03;
  const textX = lockLeft + M + GAP;
  const baseline = cy + cap / 2 + M * 0.035;
  const s = M / 32;
  const url = shape(MONO, URL_TEXT, 30, 0.02);
  return {
    start: at, end: Infinity,
    svg(T) {
      const t = T - at;
      const lid = outCubic(prog(t, 0.1, 0.8));
      const slide = inOutQuart(prog(t, 1.5, 0.8));
      const markX = lerp(markStartX, lockLeft, slide);
      const sp = prog(t, 1.1, 0.6);
      const twinkle = Math.sin(Math.PI * prog(t, 3.6, 0.55)) * 0.16;
      const sparkScale = (sp > 0 ? outBack(sp) : 0) + twinkle;
      const sparkRot = (1 - outCubic(sp)) * -140;
      const glow = sp > 0 ? Math.max(0, Math.sin(Math.PI * prog(t, 1.1, 1.3))) * 0.42 : 0;
      const lashes = LASHES.map(([x1, y1, x2, y2], i) => {
        const p = outBack(prog(t, 0.65 + i * 0.09, 0.4), 1.6);
        return p <= 0 ? "" : `<line x1="${x1}" y1="${y1}" x2="${lerp(x1, x2, p).toFixed(3)}" y2="${lerp(y1, y2, p).toFixed(3)}" stroke="${BONE}" stroke-width="1.8" stroke-linecap="round"/>`;
      }).join("");
      const word = letters.map((l, i) => {
        const p = outExpo(prog(t, 2.1 + i * 0.07, 0.75));
        return p <= 0 ? "" : `<g transform="translate(${f2(textX + l.x)} ${f2(baseline + (1 - p) * cap * 1.15)})" opacity="${(0.15 + 0.85 * p).toFixed(3)}"><path d="${l.d}" fill="${BONE}"/></g>`;
      }).join("");
      const up = outExpo(prog(t, 2.9, 0.9));
      const urlY = baseline + 150 + (1 - up) * 24;
      const urlSvg = up > 0 ? `<g opacity="${(up * 0.9).toFixed(3)}">${url.glyphs.filter((g) => g.d).map((g) => `<path transform="translate(${f2((W - url.width) / 2 + g.x)} ${f2(urlY)})" d="${g.d}" fill="${FOG}"/>`).join("")}</g>` : "";
      return `<g transform="translate(${f2(markX)} ${f2(cy - M / 2)}) scale(${s})" fill="none">
        ${glow > 0 ? `<circle cx="26" cy="8.5" r="11" fill="url(#glow)" opacity="${glow.toFixed(3)}"/>` : ""}
        <path d="M3.5 15.5 Q14.5 26 25.5 15.5" stroke="${BONE}" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="${LID_LEN.toFixed(3)}" stroke-dashoffset="${(LID_LEN * (1 - lid)).toFixed(3)}" opacity="${lid > 0 ? 1 : 0}"/>
        ${lashes}
        ${sparkScale > 0.001 ? `<g transform="translate(26 8.5) rotate(${sparkRot.toFixed(2)}) scale(${sparkScale.toFixed(4)}) translate(-26 -8.5)"><path d="${SPARK}" fill="${LIME}"/></g>` : ""}
      </g>
      <clipPath id="lk"><rect x="0" y="${f2(baseline - cap * 1.2)}" width="${W}" height="${f2(cap * 1.2 + F * 0.12)}"/></clipPath>
      <g clip-path="url(#lk)">${word}</g>${urlSvg}`;
    },
  };
}

// ── storyboard ───────────────────────────────────────────────────────────
const L = [];
let T = 0;
const add = (layer) => (L.push(layer), layer);
const A = (text) => [text, BONE];
const Z = (text) => [text, LIME];
const K = (t, z, fx, fy) => ({ t, z, fx, fy });

// Cold open
add(typeCard({ at: 0.35, lines: [[A("Every transaction")], [A("tells a story.")]], hold: 1.5 }));
add(typeCard({ at: 2.7, lines: [[A("Not everyone needs")], [A("to read "), Z("yours.")]], hold: 1.85 }));
T = 5.3;

// The real landing page, edge to edge: hero intro → hover → the memory section → tools.
{
  const seq = cut("landing", [["dom-0.2", "dom+3.2", 1], ["cursor+1.0", "scroll-0.5", 1.5], ["scroll-0.5", "memoryEnd", 2.2], ["tools-1.6", "tools+0.6", 1.2]]);
  const m = (k) => seq.loc(clip("landing").marks[k]);
  const s = add(shot({
    at: T, seq, full: true, enter: "cut", exit: "fade", exitDur: 0.45,
    cam: [K(0, 1, 0.5, 0.45), K(m("dom") + 3.3, 1.05, 0.44, 0.43), K(m("scroll"), 1.05, 0.44, 0.43), K(m("scroll") + 1.2, 1, 0.5, 0.45), K(seq.dur, 1.04, 0.42, 0.45)],
  }));
  T = s.end - 0.05;
}

// Send (confidential transfer, proof, confirmation)
add(typeCard({ at: T, lines: [[A("Amounts?")], [Z("Encrypted.")]], hold: 0.95 }));
T += 1.55;
{
  const seq = cut("send", [["form-0.2", "found+0.4", 2.4], ["found+0.4", "review+0.3", 1.6], ["review+0.3", "signing+1.0", 1.4], ["sent-0.3", "end-1.3", 1]]);
  const m = (k, o = 0) => seq.loc(clip("send").marks[k] + o);
  const s = add(shot({ at: T, seq, cam: [K(0, 1, 0.5, 0.4), K(1.0, 1.42, 0.3, 0.62), K(m("found", 0.2), 1.42, 0.3, 0.66), K(m("found", 1.6), 1.3, 0.62, 0.6), K(m("review", 0.6), 1.32, 0.58, 0.55), K(m("signing", 0.4), 1.25, 0.45, 0.62), K(m("sent"), 1.25, 0.45, 0.6), K(seq.dur, 1.38, 0.43, 0.56)] }));
  T = s.end - 0.1;
}

// Pay-me links → the payer's side
add(typeCard({ at: T, lines: [[A("Get paid")], [A("with a "), Z("link.")]], hold: 0.95 }));
T += 1.55;
{
  const seq2 = cut("pay", [["loaded+0.1", "ready+0.2", 3], ["ready+0.2", "paying+0.6", 1.2], ["paid-0.4", "paid+1.6", 1]]);
  const m = (k, o = 0) => seq2.loc(clip("pay").marks[k] + o);
  const s2 = add(shot({ at: T, seq: seq2, cam: [K(0, 1, 0.5, 0.4), K(0.9, 1.25, 0.42, 0.36), K(m("ready"), 1.3, 0.55, 0.4), K(m("paying", 0.6), 1.3, 0.6, 0.42), K(seq2.dur, 1.42, 0.7, 0.5)] }));
  T = s2.end - 0.1;
}

// Payroll
add(typeCard({ at: T, lines: [[A("Paste a list.")], [A("Pay the "), Z("team.")]], hold: 0.95 }));
T += 1.55;
{
  const seq = cut("payroll", [["form-0.2", "checked+0.9", 1.8], ["review-0.7", "running+0.7", 1.3], ["done-1.0", "done+1.6", 1]]);
  const m = (k, o = 0) => seq.loc(clip("payroll").marks[k] + o);
  const s = add(shot({ at: T, seq, cam: [K(0, 1, 0.5, 0.4), K(0.9, 1.32, 0.4, 0.66), K(m("checked", 1.0), 1.32, 0.42, 0.7), K(m("review", -0.5), 1.3, 0.35, 0.55), K(m("running", 0.6), 1.3, 0.35, 0.58), K(m("done"), 1.3, 0.38, 0.62), K(seq.dur, 1.38, 0.33, 0.68)] }));
  T = s.end - 0.1;
}

// Checkout → the ledger
add(typeCard({ at: T, lines: [[A("Take payments")], [A("at the "), Z("counter.")]], hold: 0.95 }));
T += 1.55;
{
  const seq = cut("checkout", [["form-0.2", "created+1.3", 2.4], ["paid-0.8", "paid+1.8", 1]]);
  const m = (k, o = 0) => seq.loc(clip("checkout").marks[k] + o);
  const s = add(shot({ at: T, seq, exit: "fade", exitDur: 0.4, cam: [K(0, 1, 0.5, 0.4), K(0.9, 1.38, 0.24, 0.5), K(m("created", -0.6), 1.38, 0.24, 0.5), K(m("created", 0.9), 1.4, 0.58, 0.32), K(seq.dur, 1.48, 0.55, 0.32)] }));
  T = s.end - 0.25;
  const seq2 = cut("overview", [[1.2, "loaded+0.8", 1.6]]);
  const s2 = add(shot({ at: T, seq: seq2, enter: "fade", cam: [K(0, 1.3, 0.52, 0.42), K(seq2.dur, 1.22, 0.52, 0.5)] }));
  T = s2.end - 0.1;
}

// Close
add(typeCard({ at: T, lines: [[A("Your transactions don’t")], [A("need an "), Z("audience.")]], F: 104, hold: 1.65 }));
T += 2.4;
add(endLockup({ at: T }));
const DURATION = T + 5.3;

// ── render ───────────────────────────────────────────────────────────────
function frame(t) {
  const fadeOut = 1 - outCubic(prog(t, DURATION - 0.7, 0.65));
  const body = L.filter((l) => t >= l.start && t < l.end).map((l) => l.svg(t)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="glow"><stop offset="0" stop-color="${LIME}" stop-opacity="1"/><stop offset="1" stop-color="${LIME}" stop-opacity="0"/></radialGradient>
    <radialGradient id="halo"><stop offset="0" stop-color="${LIME}" stop-opacity=".22"/><stop offset="1" stop-color="${LIME}" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="#000"/>
  <g opacity="${fadeOut.toFixed(3)}">${body}</g>
</svg>`;
}
const render = (t) => new Resvg(frame(t), { fitTo: { mode: "original" }, imageRendering: 0 }).render();

console.log(`timeline ${DURATION.toFixed(2)}s`);
if (argv.includes("--layers")) { for (const l of L) console.log(l.start.toFixed(2), "→", Number.isFinite(l.end) ? l.end.toFixed(2) : "end", l.label ?? ""); process.exit(0); }
if (KEYS_ONLY) {
  const ts = argv.filter((a) => /^\d+(\.\d+)?$/.test(a)).map(Number);
  for (const t of ts.length ? ts : [1, 3.5, 6, 9, 13, 18, 22, 27, 32, 37, 42, 47, DURATION - 2]) {
    fs.writeFileSync(path.join(WORK, `key_${t.toFixed(2)}.png`), render(t).asPng());
    console.log("key", t);
  }
  process.exit(0);
}
const from = flag("--from") ?? 0, to = flag("--to") ?? DURATION;
const out = from === 0 && to === DURATION ? path.join("brand", "nunya-promo-1920x1080.mp4") : path.join(WORK, `part_${from}-${to}.mp4`);
const ff = spawn("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-framerate", String(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
const t0 = Date.now();
const N = Math.round((to - from) * FPS);
for (let i = 0; i < N; i++) {
  const img = render(from + i / FPS);
  if (!ff.stdin.write(Buffer.from(img.pixels))) await new Promise((r) => ff.stdin.once("drain", r));
  if (i % 300 === 0) console.log(`frame ${i}/${N}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
ff.stdin.end();
await new Promise((res, rej) => ff.on("close", (code) => (code === 0 ? res() : rej(new Error("ffmpeg exited " + code)))));
console.log(`${out}  (${N} frames, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
