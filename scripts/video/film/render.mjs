// Renders the NUNYA launch film frame by frame in headless Edge (GPU) and encodes it.
//   node scripts/video/film/render.mjs <land|square|vertical> [--keys t …] [--from s --to s]
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const FORMATS = { land: [1920, 1080], square: [1080, 1080], vertical: [1080, 1920], cover: [3000, 1000] };
const argv = process.argv.slice(2);
const fmt = FORMATS[argv[0]] ? argv[0] : "land";
const [W, H] = FORMATS[fmt];
const FPS = 60;
const num = (k) => { const i = argv.indexOf(k); return i >= 0 ? Number(argv[i + 1]) : undefined; };
const keysAt = argv.includes("--keys") ? argv.slice(argv.indexOf("--keys") + 1).filter((a) => /^[\d.]+$/.test(a)).map(Number) : null;
const OUT = path.join(".video", "film", fmt);
fs.mkdirSync(OUT, { recursive: true });

const ROOTS = { film: "scripts/video/film", three: "node_modules/three", rec: ".video/rec", fonts: ".video" };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".jpg": "image/jpeg", ".ttf": "font/ttf", ".png": "image/png" };
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--disable-gpu-vsync", "--disable-frame-rate-limit"] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await ctx.route("http://film.local/**", async (route) => {
  const u = new URL(route.request().url());
  const [, root, ...rest] = decodeURIComponent(u.pathname).split("/");
  const file = ROOTS[root] ? path.join(ROOTS[root], ...rest) : null;
  if (!file || !fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
  return route.fulfill({ status: 200, body: fs.readFileSync(file), headers: { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "max-age=3600" } });
});
const page = await ctx.newPage();
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log("[page]", m.type(), m.text().slice(0, 300)); });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto(`http://film.local/film/film.html?w=${W}&h=${H}`);
await page.waitForFunction(() => window.filmReady === true, null, { timeout: 120_000 });
const DURATION = await page.evaluate(() => window.DURATION);
const cdp = await ctx.newCDPSession(page);
const grab = async () => Buffer.from((await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 95, optimizeForSpeed: true })).data, "base64");

if (keysAt) {
  for (const t of keysAt) {
    await page.evaluate((t) => window.renderFrame(t), t);
    fs.writeFileSync(path.join(OUT, `key_${t.toFixed(2)}.jpg`), await grab());
  }
  console.log("keys", keysAt.join(" "));
} else {
  const from = num("--from") ?? 0, to = num("--to") ?? DURATION;
  const out = path.join(OUT, from === 0 && to === DURATION ? "picture.mp4" : `part_${from}-${to}.mp4`);
  const ff = spawn("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "15", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
  const N = Math.round((to - from) * FPS), t0 = Date.now();
  for (let i = 0; i < N; i++) {
    await page.evaluate((t) => window.renderFrame(t), from + i / FPS);
    if (!ff.stdin.write(await grab())) await new Promise((r) => ff.stdin.once("drain", r));
    if (i % 300 === 0) console.log(`${fmt} frame ${i}/${N}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end();
  await new Promise((res, rej) => ff.on("close", (c) => (c === 0 ? res() : rej(new Error("ffmpeg " + c)))));
  console.log(out, ((Date.now() - t0) / 1000).toFixed(0) + "s");
}
await browser.close();
