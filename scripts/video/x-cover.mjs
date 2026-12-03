// X (Twitter) header covers, 3000×1000 (2× of 1500×500) + 1500×500.
//   node scripts/video/film/render.mjs cover --keys 10.6 1.7   (backgrounds from the film stage)
//   node scripts/video/x-cover.mjs
import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import opentype from "opentype.js";

const W = 3000, H = 1000;
const BONE = "#ECEFE8", LIME = "#C6FF4A", FOG = "#A3A8A0";
const load = (f) => { const b = fs.readFileSync(path.join(".video", f)); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const GEIST = load("geist-600.ttf"), BRIC = load("bricolage-700.ttf"), MONO = load("geist-mono-500.ttf");
const pd = (p) => p.commands.map((c) => (c.type === "Z" ? "Z" : c.type + [c.x1, c.y1, c.x, c.y].filter((v) => v !== undefined).map((v) => v.toFixed(2)).join(" "))).join("");
/** Outline a run of text; returns { d, width } with the baseline at y = 0. */
function text(font, str, F, tracking = 0) {
  const sc = F / font.unitsPerEm;
  let x = 0, prev = null, d = "";
  for (const ch of str) {
    const g = font.charToGlyph(ch);
    if (prev) x += font.getKerningValue(prev, g) * sc;
    const p = g.getPath(x, 0, F);
    d += pd(p);
    x += g.advanceWidth * sc + tracking * F;
    prev = g;
  }
  return { d, width: x - tracking * F };
}
const cap = (font, F) => ((font.tables.os2?.sCapHeight ?? 0.7 * font.unitsPerEm) * F) / font.unitsPerEm;

const MARK = (x, y, M) => `<g transform="translate(${x} ${y}) scale(${M / 32})" fill="none">
  <circle cx="26" cy="8.5" r="9" fill="url(#g)" opacity=".35"/>
  <path d="M3.5 15.5 Q14.5 26 25.5 15.5" stroke="${BONE}" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M8 19.4 L6.3 23.2 M14.5 21 L14.5 25.2 M21 19.4 L22.7 23.2" stroke="${BONE}" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M26 3.5 L27.2 7.3 L31 8.5 L27.2 9.7 L26 13.5 L24.8 9.7 L21 8.5 L24.8 7.3 Z" fill="${LIME}"/></g>`;

/** Lockup (mark + NUNYA), tagline, URL. align: "center" | "left" at x. */
function lockup({ x, cy, M = 190, F = 168, align = "center", url = true, tagScale = 1 }) {
  const word = text(GEIST, "NUNYA", F, 0.125);
  const gap = M * 0.28, w = M + gap + word.width;
  const left = align === "center" ? x - w / 2 : x;
  const c = cap(GEIST, F);
  const base = cy + c / 2 + M * 0.035;
  const TF = 64 * tagScale;
  const t1 = text(GEIST, "None of their ", TF, -0.045), t2 = text(BRIC, "business.", TF, -0.055);
  const tw = t1.width + t2.width;
  const tl = align === "center" ? x - tw / 2 : left + 4;
  const ty = base + 150 * tagScale;
  const u = text(MONO, "nunyabiz.fun", 30, 0.04);
  const ul = align === "center" ? x - u.width / 2 : left + 6;
  return `${MARK(left, cy - M / 2, M)}
    <path transform="translate(${left + M + gap} ${base})" d="${word.d}" fill="${BONE}"/>
    <path transform="translate(${tl} ${ty})" d="${t1.d}" fill="${BONE}"/>
    <path transform="translate(${tl + t1.width} ${ty})" d="${t2.d}" fill="${LIME}"/>
    ${url ? `<path transform="translate(${ul} ${ty + 92})" d="${u.d}" fill="${FOG}"/>` : ""}`;
}
const img = (file) => "data:image/jpeg;base64," + fs.readFileSync(file).toString("base64");
const defs = `<defs><radialGradient id="g"><stop offset="0" stop-color="${LIME}"/><stop offset="1" stop-color="${LIME}" stop-opacity="0"/></radialGradient>
  <linearGradient id="fadeL" x1="0" x2="1"><stop offset="0" stop-color="#000"/><stop offset=".3" stop-color="#000" stop-opacity=".96"/><stop offset=".45" stop-color="#000" stop-opacity=".7"/><stop offset=".58" stop-color="#000" stop-opacity=".25"/><stop offset=".7" stop-color="#000" stop-opacity="0"/></linearGradient>
  <radialGradient id="dim" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#000" stop-opacity=".82"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient></defs>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}<rect width="${W}" height="${H}" fill="#000"/>${body}</svg>`;

const OUT = "brand";
const COVERS = {
  // the artifact on the right, the lockup on the left (clear of the avatar, which sits bottom-left)
  orb: svg(`<image href="${img(".video/film/cover/key_10.60.jpg")}" x="880" y="-40" width="3240" height="1080" preserveAspectRatio="none" opacity=".92"/>
    <rect width="${W}" height="${H}" fill="url(#fadeL)"/>
    ${lockup({ x: 560, cy: 390, align: "left", url: false })}`),
  // the public ledger behind, dimmed; the lockup centred
  ledger: svg(`<image href="${img(".video/film/cover/key_1.70.jpg")}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" opacity=".75"/>
    <rect width="${W}" height="${H}" fill="url(#dim)"/>
    ${lockup({ x: W / 2, cy: 410, url: false })}`),
  // plain black, like the social card
  black: svg(lockup({ x: W / 2, cy: 380 })),
};
for (const [name, s] of Object.entries(COVERS)) {
  const r = new Resvg(s, { fitTo: { mode: "original" } }).render();
  fs.writeFileSync(path.join(OUT, `nunya-x-cover-${name}-3000x1000.png`), r.asPng());
  const r2 = new Resvg(s, { fitTo: { mode: "width", value: 1500 } }).render();
  fs.writeFileSync(path.join(OUT, `nunya-x-cover-${name}-1500x500.png`), r2.asPng());
  console.log("cover", name);
}
