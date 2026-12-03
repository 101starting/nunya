// Phone-sized recordings of the real site for the launch film (touch indicator instead of a cursor).
//   landing → production (mainnet); app scenes → local devnet build with a burner wallet.
// Usage: node scripts/video/record-mobile.mjs [scene ...]   scenes: m-hero m-checkout m-overview m-pay
import fs from "node:fs";
import path from "node:path";
import { execFileSync, execFile } from "node:child_process";
import { chromium } from "playwright-core";

const LOCAL = process.env.BASE ?? "http://localhost:3100";
const PROD = process.env.PROD ?? "https://nunyabiz.fun";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ROOT = path.join(".video", "rec");
const ONLY = new Set(process.argv.slice(2));
const want = (s) => ONLY.size === 0 || ONLY.has(s);
const BOB = "9ty8Ao8mQsyZU5ebN3zyTeybp8PC2dX8645gVQRTBZhw";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const node = (...args) => execFileSync("node", args, { encoding: "utf8" }).trim();
const nodeAsync = (...args) => new Promise((res, rej) => execFile("node", args, { encoding: "utf8" }, (e, out) => (e ? rej(e) : res(out.trim()))));

const INIT = `(() => {
  const css = \`nextjs-portal{display:none!important} *{cursor:none!important}
  .__tap{position:fixed;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(236,239,232,.28);border:1.5px solid rgba(236,239,232,.55);pointer-events:none;z-index:2147483646;animation:__tap .5s cubic-bezier(.16,1,.3,1) forwards}
  @keyframes __tap{0%{transform:scale(.55);opacity:0}25%{transform:scale(1);opacity:1}100%{transform:scale(1.35);opacity:0}}\`;
  const st = document.createElement('style'); st.textContent = css;
  const mount = () => { if (!st.isConnected && (document.head || document.documentElement)) (document.head || document.documentElement).appendChild(st); };
  setInterval(mount, 250); document.addEventListener('DOMContentLoaded', mount); mount();
  addEventListener('mousedown', (e) => { const r = document.createElement('div'); r.className = '__tap'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; (document.body || document.documentElement).appendChild(r); setTimeout(() => r.remove(), 600); }, true);
  if (!/localhost|127\\.0\\.0\\.1/.test(location.host)) return;
  const tidy = () => {
    if (!document.body) return;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const n = w.currentNode, v = n.nodeValue || '';
      if (!/devnet/i.test(v)) continue;
      if (/^\\s*(Solana\\s+)?devnet\\s*$/i.test(v)) { const el = n.parentElement; if (el) el.style.visibility = 'hidden'; continue; }
      const nv = v.replace(/\\s*·\\s*devnet\\b/ig, '').replace(/\\bSolana devnet\\s*·\\s*/ig, '').replace(/\\bon\\s+devnet\\b/ig, '');
      if (nv !== v) n.nodeValue = nv;
    }
  };
  new MutationObserver(tidy).observe(document, { subtree: true, childList: true, characterData: true });
})();`;

const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: "dark", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
await ctx.addInitScript(INIT);
// BURNER=.video/burner-<addr>.json reuses a funded devnet burner from an earlier run
const RESTORE = process.env.BURNER ? JSON.parse(fs.readFileSync(process.env.BURNER, "utf8")) : null;
if (RESTORE) await ctx.addInitScript((d) => { for (const [k, v] of Object.entries(d)) if (sessionStorage.getItem(k) === null) sessionStorage.setItem(k, v); localStorage.setItem("nunya:last-wallet", "NUNYA Burner"); }, RESTORE);
const page = await ctx.newPage();
page.setDefaultTimeout(120_000);
const cdp = await ctx.newCDPSession(page);

const rec = {
  on: false,
  async start(name) {
    this.dir = path.join(ROOT, name);
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
    Object.assign(this, { name, frames: [], marks: {}, writes: [], t0: Date.now() / 1000, on: true });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, everyNthFrame: 1 });
    log("● rec", name);
  },
  mark(k) {
    this.marks[k] = +(Date.now() / 1000 - this.t0).toFixed(3);
    log("  mark", k, this.marks[k]);
  },
  async stop() {
    await cdp.send("Page.stopScreencast");
    this.on = false;
    await Promise.all(this.writes);
    this.mark("end");
    fs.writeFileSync(path.join(this.dir, "index.json"), JSON.stringify({ frames: this.frames, marks: this.marks }));
    log("■ stop", this.name, this.frames.length, "frames");
  },
};
cdp.on("Page.screencastFrame", (f) => {
  cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  if (!rec.on) return;
  const file = `f_${String(rec.frames.length).padStart(5, "0")}.jpg`;
  rec.frames.push({ t: +(f.metadata.timestamp - rec.t0).toFixed(4), f: file });
  rec.writes.push(fs.promises.writeFile(path.join(rec.dir, file), Buffer.from(f.data, "base64")));
});

async function tap(loc, fx = 0.5, fy = 0.5) {
  await loc.scrollIntoViewIfNeeded();
  await sleep(250);
  const b = await loc.boundingBox();
  await page.mouse.move(b.x + b.width * fx, b.y + b.height * fy);
  await page.mouse.down();
  await sleep(90);
  await page.mouse.up();
  await sleep(260);
}
async function typeInto(loc, text, delay = 80) {
  await tap(loc, 0.3);
  await page.keyboard.type(text, { delay });
}
async function scrollBy(dy, ms = 900) {
  await page.evaluate(({ dy, ms }) => new Promise((res) => {
    const s = scrollY, t0 = performance.now();
    const ease = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
    const f = (t) => { const p = Math.min(1, (t - t0) / ms); window.scrollTo({ top: s + dy * ease(p), behavior: "instant" }); p < 1 ? requestAnimationFrame(f) : res(); };
    requestAnimationFrame(f);
  }), { dy, ms });
}
const btn = (name, exact = true) => page.getByRole("button", { name, exact }).first();
const waitText = (re, timeout = 180_000) => page.waitForFunction(([src, fl]) => new RegExp(src, fl).test(document.body.innerText), [re.source, re.flags.includes("i") ? re.flags : re.flags + "i"], { timeout });
const navLink = (href) => page.locator(`nav[aria-label="App sections"] a[href="${href}"]`).first();
async function unlockIfNeeded() {
  const u = btn("Unlock");
  if (await u.isVisible().catch(() => false)) {
    await tap(u);
    await page.waitForFunction(() => !/Check wallet…|Unlock your private balance/i.test(document.body.innerText), null, { timeout: 120_000 });
  }
}

// ── hero (production) ────────────────────────────────────────────────────
if (want("m-hero")) {
  await page.goto("data:text/html,<body style='background:%23000;margin:0'></body>");
  await rec.start("m-hero");
  await sleep(300);
  rec.mark("nav");
  await page.goto(`${PROD}/`, { waitUntil: "commit" });
  await page.waitForSelector("#hero-title");
  rec.mark("dom");
  await sleep(6500);
  await rec.stop();
}

// ── seed a burner (not recorded) ─────────────────────────────────────────
let address;
if (["m-checkout", "m-overview", "m-pay"].some(want)) {
  await page.goto(`${LOCAL}/app/receive`);
  await sleep(4000);
  if (!RESTORE) {
    await btn("Connect wallet").click();
    await page.getByText("No wallet? Use a devnet burner").click();
  }
  await sleep(3000);
  address = await page.evaluate(() => [...document.querySelectorAll("main div")].map((d) => d.textContent?.trim() ?? "").find((t) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t)));
  log("burner", address);
  // keep the devnet burner's session so its SOL can be recovered if a run dies (.video is git-ignored)
  if (!RESTORE) fs.writeFileSync(path.join(".video", `burner-${address}.json`), JSON.stringify(await page.evaluate(() => Object.fromEntries(Object.entries(sessionStorage)))));
  // check the registry before spending anything (the faucet is closed; SOL is scarce)
  await btn("Unlock").click();
  await waitText(/Private wallet unlocked/i);
  await page.waitForFunction(() => /Not registered ·|Registered ·/.test(document.body.innerText), null, { timeout: 180_000 }).catch(async (e) => { await page.screenshot({ path: ".video/m-debug.png" }); throw e; });
  if (!RESTORE) log(node("scripts/e2e-fund.mjs", address, "0.032"));
  await sleep(4000);
  if (await btn("Register").isVisible().catch(() => false)) {
    await btn("Register").click();
    await waitText(/on the list/i);
    await btn("Done").click();
  }
  if (!process.env.SKIP_FUND) {
    await navLink("/app/fund").click();
    await sleep(1500);
    await page.locator("#fund-amount").fill(process.env.DEPOSIT ?? "0.026");
    await btn("Review").click();
    await sleep(900);
    await page.getByRole("button", { name: /Confirm/ }).click();
    await waitText(/Funded\./);
    log("funded");
  }
  // REFILL=<sol>: privately send that much to the master key so it can pay the checkout order
  if (process.env.REFILL) {
    await navLink("/app/send").click();
    await sleep(2000);
    await page.locator("#send-amount").fill(process.env.REFILL);
    await page.locator("#send-recipient").fill("6jtDRPpTqQE55mVovzVXzpFP8Rrqnv5p1fxadY2tpJrh");
    await waitText(/Private wallet found/);
    await btn("Review").click();
    await sleep(900);
    await page.getByRole("button", { name: "Confirm & sign" }).click();
    await waitText(/Sent\. Quietly\./);
    log("refilled master", process.env.REFILL);
    await page.getByRole("button", { name: /Send another/ }).click().catch(() => {});
  }

  await navLink("/app/send").click();
  await sleep(2000);
  await page.evaluate(() => window.scrollTo(0, 0));
}

// ── checkout at the counter ──────────────────────────────────────────────
if (want("m-checkout")) {
  await rec.start("m-checkout");
  await tap(navLink("/app/checkout"));
  await sleep(1400);
  rec.mark("form");
  await typeInto(page.locator("#store-name"), "Night Shift Coffee", 50);
  await typeInto(page.locator("#order-desc"), "2× oat flat white", 50);
  await typeInto(page.locator("#order-price"), "0.015", 110);
  await sleep(300);
  await tap(btn("Create order"));
  rec.mark("created");
  await sleep(900);
  const order = page.locator('section[aria-labelledby="orders-title"] li').first();
  await order.scrollIntoViewIfNeeded();
  await tap(order.getByRole("button", { name: "QR code" }));
  rec.mark("qr");
  await sleep(700);
  await page.evaluate(() => { const li = document.querySelector('section[aria-labelledby="orders-title"] li'); if (li) window.scrollTo({ top: li.getBoundingClientRect().top + scrollY - 70, behavior: "instant" }); });
  await sleep(1200);
  rec.mark("shown");
  const exact = await page.evaluate(() => document.querySelector('section[aria-labelledby="orders-title"] li')?.textContent?.match(/(\d+\.\d+)\s*SOL/)?.[1]);
  log("order amount", exact);
  log(await nodeAsync("scripts/video/seed-inbound.mjs", address, String(Math.round(Number(exact) * 1e9))));
  rec.mark("landed");
  for (let i = 0; i < 20; i++) {
    if (await order.getByText("Paid", { exact: true }).count()) break;
    if (i % 2 === 0) await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Check now/.test(b.textContent ?? ""))?.click());
    await sleep(3000);
  }
  rec.mark("paid");
  await sleep(3000);
  await rec.stop();
}

// ── ledger ───────────────────────────────────────────────────────────────
if (want("m-overview")) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(500);
  await rec.start("m-overview");
  await tap(navLink("/app"));
  await sleep(4000);
  rec.mark("loaded");
  await scrollBy(560, 1600);
  rec.mark("history");
  await sleep(2200);
  await rec.stop();
}

// ── pay a request (full navigation, so last) ─────────────────────────────
if (want("m-pay")) {
  const url = `${LOCAL}/pay#to=${BOB}&asset=SOL&amt=0.02&label=Studio+Nine&note=Logo+work%2C+round+two&net=devnet`;
  await rec.start("m-pay");
  await page.goto(url);
  rec.mark("loaded");
  await sleep(2600);
  await scrollBy(420, 1100);
  await unlockIfNeeded();
  const payBtn = page.getByRole("button", { name: /^Pay 0\.02 SOL/ });
  await payBtn.waitFor();
  await payBtn.scrollIntoViewIfNeeded();
  await sleep(900);
  rec.mark("ready");
  await tap(payBtn);
  rec.mark("paying");
  await waitText(/Paid\. Quietly\./);
  await sleep(300);
  await page.evaluate(() => { const h = [...document.querySelectorAll("p,h2,h3,div")].find((e) => /^Paid\. Quietly\.$/.test(e.textContent?.trim() ?? "")); if (h) window.scrollTo({ top: h.getBoundingClientRect().top + scrollY - 260, behavior: "instant" }); });
  rec.mark("paid");
  await sleep(3200);
  await rec.stop();
}

await browser.close();
log("done");
