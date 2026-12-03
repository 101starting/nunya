// Records the real NUNYA site for the promo: scripted sessions in headless Edge
// (GPU), captured frame by frame over CDP with a visible cursor.
//   landing → the live production site (mainnet)
//   app scenes → a local devnet build with a burner wallet and real transactions
// Usage: node scripts/video/record.mjs [scene ...]     (default: all)
// Output: .video/rec/<scene>/{f_00000.jpg…, index.json}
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
const REGISTERED = [
  "9ty8Ao8mQsyZU5ebN3zyTeybp8PC2dX8645gVQRTBZhw",
  "Gsy1AkZ1gyTdSQvHkxNA6bSZaZAagvuZzGwFtpL99o8M",
  "DZia5WLRrprkP3Br4WnkVDzKZUUUYS7nC52dhEJRSUxq",
  "3tZ1178qWPWaDWfnqDM8ZG5sGjoBWanuQdsHMLSecaPn",
  "7a374TbWG1jEC95B6mHxSYk6ePnztaWoNTYmexJJFLak",
];
const BOB = REGISTERED[0];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const node = (...args) => execFileSync("node", args, { encoding: "utf8" }).trim();
const nodeAsync = (...args) => new Promise((res, rej) => execFile("node", args, { encoding: "utf8" }, (e, out) => (e ? rej(e) : res(out.trim()))));

// ── in-page: cursor + (on devnet) network-label tidy ──────────────────────
const INIT = `(() => {
  const css = \`nextjs-portal{display:none!important} *{cursor:none!important}
  #__cur{position:fixed;left:0;top:0;pointer-events:none;z-index:2147483647;opacity:0;transition:opacity .25s;will-change:transform}
  #__cur svg{display:block;transition:transform .12s;transform-origin:5px 3px;filter:drop-shadow(0 3px 8px rgba(0,0,0,.55))}
  .__rip{position:fixed;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:2px solid #C6FF4A;pointer-events:none;z-index:2147483646;animation:__rip .6s cubic-bezier(.16,1,.3,1) forwards}
  @keyframes __rip{from{transform:scale(.25);opacity:.95}to{transform:scale(1.3);opacity:0}}\`;
  const c = document.createElement('div'); c.id = '__cur';
  c.innerHTML = '<svg width="28" height="28" viewBox="0 0 28 28"><path d="M5 3 L5 22 L10 17.4 L13.3 24.6 L16.6 23.1 L13.4 16.1 L20.2 15.9 Z" fill="#fff" stroke="#0a0a0a" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  const st = document.createElement('style'); st.textContent = css;
  const mount = () => { const host = document.body || document.documentElement; if (!host) return; if (!st.isConnected) (document.head || host).appendChild(st); if (!c.isConnected) host.appendChild(c); };
  setInterval(mount, 250); document.addEventListener('DOMContentLoaded', mount); mount();
  addEventListener('mousemove', (e) => { c.style.opacity = '1'; c.style.transform = 'translate(' + (e.clientX - 5) + 'px,' + (e.clientY - 3) + 'px)'; }, true);
  addEventListener('mousedown', (e) => { c.firstChild.style.transform = 'scale(.84)'; const r = document.createElement('div'); r.className = '__rip'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; (document.body || document.documentElement).appendChild(r); setTimeout(() => r.remove(), 650); }, true);
  addEventListener('mouseup', () => { c.firstChild.style.transform = ''; }, true);
  if (!/localhost|127\\.0\\.0\\.1/.test(location.host)) return;
  // Local recordings run on devnet; the product UI is identical on mainnet, so drop the network labels.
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

// ── browser ──────────────────────────────────────────────────────────────
const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 4 / 3, colorScheme: "dark" });
await ctx.addInitScript(INIT);
const page = await ctx.newPage();
page.setDefaultTimeout(120_000);
const cdp = await ctx.newCDPSession(page);

// ── recorder ─────────────────────────────────────────────────────────────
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
    fs.writeFileSync(path.join(this.dir, "index.json"), JSON.stringify({ frames: this.frames, marks: this.marks }, null, 0));
    log("■ stop", this.name, this.frames.length, "frames");
  },
};
cdp.on("Page.screencastFrame", (f) => {
  cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  if (!rec.on) return;
  const i = rec.frames.length;
  const file = `f_${String(i).padStart(5, "0")}.jpg`;
  rec.frames.push({ t: +(f.metadata.timestamp - rec.t0).toFixed(4), f: file });
  rec.writes.push(fs.promises.writeFile(path.join(rec.dir, file), Buffer.from(f.data, "base64")));
});

// ── human-ish input ──────────────────────────────────────────────────────
let mx = 1500, my = 980, bowSign = 1;
const inOut = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
async function glide(x, y, ms) {
  const sx = mx, sy = my, dx = x - sx, dy = y - sy, dist = Math.hypot(dx, dy) || 1;
  ms ??= Math.min(1100, 380 + dist * 0.55);
  const bow = Math.min(70, dist * 0.1) * (bowSign = -bowSign);
  const nx = -dy / dist, ny = dx / dist;
  const t0 = Date.now();
  for (;;) {
    const p = Math.min(1, (Date.now() - t0) / ms), e = inOut(p), b = Math.sin(Math.PI * e) * bow;
    await page.mouse.move(sx + dx * e + nx * b, sy + dy * e + ny * b);
    if (p >= 1) break;
    await sleep(6);
  }
  mx = x; my = y;
}
async function hover(loc, fx = 0.5, fy = 0.5, ms) {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  await glide(b.x + b.width * fx, b.y + b.height * fy, ms);
}
async function click(loc, fx, fy) {
  await hover(loc, fx, fy);
  await sleep(140);
  await page.mouse.down();
  await sleep(80);
  await page.mouse.up();
  await sleep(220);
}
async function typeInto(loc, text, delay = 70) {
  await click(loc, 0.3);
  await page.keyboard.type(text, { delay });
}
async function scrollTo(y, ms) {
  await page.evaluate(({ y, ms }) => new Promise((res) => {
    const s = scrollY, t0 = performance.now();
    const ease = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
    const f = (t) => { const p = Math.min(1, (t - t0) / ms); window.scrollTo({ top: s + (y - s) * ease(p), behavior: "instant" }); p < 1 ? requestAnimationFrame(f) : res(); };
    requestAnimationFrame(f);
  }), { y, ms });
}
const main = () => page.locator("main");
const btn = (name, exact = true) => page.getByRole("button", { name, exact }).first();
const waitText = (re, timeout = 180_000) => page.waitForFunction(([src, fl]) => new RegExp(src, fl).test(document.body.innerText), [re.source, re.flags + (re.flags.includes("i") ? "" : "i")], { timeout });
const railLink = (href) => page.locator(`aside a[href="${href}"]`).first();
async function unlockIfNeeded() {
  const u = btn("Unlock");
  if (await u.isVisible().catch(() => false)) {
    await click(u);
    await page.waitForFunction(() => !/Check wallet…|Unlock your private balance/.test(document.querySelector("main")?.innerText ?? ""), null, { timeout: 120_000 });
  }
}

// ── 1. landing (production) ──────────────────────────────────────────────
if (want("landing")) {
  await page.goto("data:text/html,<body style='background:%23000;margin:0'></body>");
  await rec.start("landing");
  await sleep(400);
  rec.mark("nav");
  await page.goto(`${PROD}/`, { waitUntil: "commit" });
  await page.waitForSelector("#hero-title");
  rec.mark("dom");
  await sleep(5200);
  rec.mark("cursor");
  await page.mouse.move(mx, my);
  await hover(page.getByRole("link", { name: "Make it private" }).first(), 0.5, 0.55, 1300);
  await sleep(1400);
  await glide(1120, 700, 900);
  rec.mark("scroll");
  const memory = await page.evaluate(() => { const m = document.getElementById("memory"); return { top: m.offsetTop, h: m.offsetHeight }; });
  await scrollTo(memory.top, 2200);
  rec.mark("memory");
  await scrollTo(memory.top + Math.max(0, memory.h - 900), 6500);
  rec.mark("memoryEnd");
  await sleep(800);
  const how = await page.evaluate(() => document.getElementById("how").offsetTop);
  await scrollTo(how - 40, 2000);
  rec.mark("how");
  await sleep(2600);
  const tools = await page.evaluate(() => document.getElementById("tools").offsetTop);
  await scrollTo(tools - 40, 2000);
  rec.mark("tools");
  await sleep(1200);
  await hover(page.locator("#tools a").nth(1), 0.5, 0.5, 900);
  await sleep(1500);
  await rec.stop();
}

// ── 2. seed a local devnet burner (not recorded) ─────────────────────────
const APP_SCENES = ["send", "request", "payroll", "checkout", "overview", "pay"];
if (APP_SCENES.some(want)) {
  await page.goto(`${LOCAL}/app/receive`);
  await sleep(4000);
  await btn("Connect wallet").click();
  await page.getByText("No wallet? Use a devnet burner").click();
  await sleep(3000);
  const address = await page.evaluate(() => [...document.querySelectorAll("main div")].map((d) => d.textContent?.trim() ?? "").find((t) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t)));
  log("burner", address);
  log(node("scripts/e2e-fund.mjs", address, "1.3"));
  await btn("Unlock").click();
  await waitText(/Private wallet unlocked/i);
  await btn("Register").click();
  await waitText(/on the list/i);
  await btn("Done").click();
  await railLink("/app/fund").click();
  await sleep(1500);
  await page.locator("#fund-amount").fill("0.9");
  await btn("Review").click();
  await sleep(900);
  await page.getByRole("button", { name: /Confirm/ }).click();
  await waitText(/Funded\./);
  log("funded private balance");
  log(node("scripts/video/seed-inbound.mjs", address, "250000000"));
  globalThis.__addr = address;
  await railLink("/app/send").click();
  await sleep(2500);
}

// ── 3. send ──────────────────────────────────────────────────────────────
if (want("send")) {
  await railLink("/app").click();
  await sleep(2500);
  await rec.start("send");
  await page.mouse.move(mx, my);
  await sleep(300);
  await click(railLink("/app/send"));
  await sleep(1300);
  rec.mark("form");
  await typeInto(page.locator("#send-amount"), "0.12", 110);
  await sleep(350);
  await typeInto(page.locator("#send-recipient"), BOB, 16);
  await waitText(/Private wallet found/);
  rec.mark("found");
  await sleep(1600);
  await click(btn("Review"));
  rec.mark("review");
  await sleep(1700);
  await click(btn("Confirm & sign"));
  rec.mark("signing");
  await waitText(/Sent\. Quietly\./);
  rec.mark("sent");
  await sleep(3000);
  await rec.stop();
}

// ── 4. pay-me link builder ───────────────────────────────────────────────
if (want("request")) {
  await rec.start("request");
  await page.mouse.move(mx, my);
  await click(railLink("/app/request"));
  await sleep(1200);
  rec.mark("form");
  await typeInto(page.locator("#req-amount"), "0.25", 120);
  await sleep(250);
  await typeInto(page.locator("#req-label"), "Studio Nine", 65);
  await sleep(250);
  await typeInto(page.locator("#req-note"), "Logo work, round two", 45);
  rec.mark("typed");
  await sleep(1500);
  await glide(mx + 260, my + 120, 900);
  await sleep(2200);
  await rec.stop();
}

// ── 5. payroll ───────────────────────────────────────────────────────────
if (want("payroll")) {
  await rec.start("payroll");
  await page.mouse.move(mx, my);
  await click(railLink("/app/payroll"));
  await sleep(1200);
  rec.mark("form");
  await click(page.locator("#payroll-input"), 0.4, 0.3);
  await sleep(300);
  const csv = ["Ana", "Ben", "Cleo", "Dev", "Eli"].map((n, i) => `${n}, ${REGISTERED[i]}, ${(0.012 + i * 0.004).toFixed(3)}`).join("\n");
  await page.locator("#payroll-input").fill(csv); // pasted
  rec.mark("pasted");
  await page.waitForFunction(() => !/checking/i.test(document.querySelector("main")?.innerText ?? ""), null, { timeout: 60_000 }).catch(() => {});
  await sleep(2500);
  rec.mark("checked");
  await click(btn("Review payroll"));
  await sleep(1600);
  rec.mark("review");
  await click(page.getByRole("button", { name: /Confirm & start/ }));
  rec.mark("running");
  await page.waitForFunction(() => /(\d+)\/\1 transactions/.test(document.querySelector("main")?.innerText ?? ""), null, { timeout: 240_000 });
  rec.mark("done");
  await sleep(3000);
  await rec.stop();
}

// ── 6. checkout ──────────────────────────────────────────────────────────
if (want("checkout")) {
  await rec.start("checkout");
  await page.mouse.move(mx, my);
  await click(railLink("/app/checkout"));
  await sleep(1200);
  rec.mark("form");
  await typeInto(page.locator("#store-name"), "Night Shift Coffee", 55);
  await sleep(200);
  await typeInto(page.locator("#order-desc"), "2× oat flat white", 55);
  await sleep(200);
  await typeInto(page.locator("#order-price"), "0.045", 120);
  await sleep(400);
  await click(btn("Create order"));
  rec.mark("created");
  await sleep(1800);
  const exact = await page.evaluate(() => document.querySelector('section[aria-labelledby="orders-title"] li')?.textContent?.match(/(\d+\.\d+)\s*SOL/)?.[1]);
  log("order amount", exact);
  const paying = nodeAsync("scripts/video/seed-inbound.mjs", globalThis.__addr, String(Math.round(Number(exact) * 1e9)));
  await hover(page.locator('section[aria-labelledby="orders-title"] li').first(), 0.7, 0.4, 900);
  log(await paying);
  rec.mark("landed");
  for (let i = 0; i < 20; i++) {
    if (await page.locator('section[aria-labelledby="orders-title"] li').first().getByText("Paid").count()) break;
    if (i % 2 === 0) await click(btn("Check now", false));
    await sleep(3000);
  }
  rec.mark("paid");
  await sleep(3200);
  await rec.stop();
}

// ── 7. overview ──────────────────────────────────────────────────────────
if (want("overview")) {
  await rec.start("overview");
  await page.mouse.move(mx, my);
  await click(railLink("/app"));
  await sleep(4500);
  rec.mark("loaded");
  const row = page.locator('section[aria-labelledby="activity-title"] li').first();
  if (await row.count()) await hover(row, 0.6, 0.5, 1000);
  await sleep(2500);
  await rec.stop();
}

// ── 8. pay page (full navigation, so last) ───────────────────────────────
if (want("pay")) {
  const url = `${LOCAL}/pay#to=${BOB}&asset=SOL&amt=0.25&label=Studio+Nine&note=Logo+work%2C+round+two&net=devnet`;
  await rec.start("pay");
  await page.goto(url);
  await page.mouse.move(mx, my);
  rec.mark("loaded");
  await sleep(2500);
  await unlockIfNeeded();
  const payBtn = page.getByRole("button", { name: /^Pay 0\.25 SOL/ });
  await payBtn.waitFor();
  await sleep(1200);
  rec.mark("ready");
  await click(payBtn);
  rec.mark("paying");
  await waitText(/Paid\. Quietly\./);
  rec.mark("paid");
  await sleep(3000);
  await rec.stop();
}

// ── 9. quantum vault ─────────────────────────────────────────────────────
//   Dev server must run with NEXT_PUBLIC_VAULT_RPC=https://api.devnet.solana.com.
//   Funded from a devnet key: VAULT_BANK=<json with "nunya:burner-seed"> or the .e2e master. Everything is returned at the end.
if (ONLY.has("vault")) {
  const kit = await import("@solana/kit");
  const { sendVaultTx } = await import("../../lib/quantum/rpc.ts");
  const { depositIx } = await import("../../lib/quantum/winterwallet.ts");
  const rpc = kit.createSolanaRpc("https://api.devnet.solana.com");
  const keyFrom = async (hex) => kit.createKeyPairFromPrivateKeyBytes(Uint8Array.from(Buffer.from(hex, "hex")));
  const signer = (kp) => async (w) => new Uint8Array(kit.getTransactionEncoder().encode(await kit.partiallySignTransaction([kp], kit.getTransactionDecoder().decode(w))));
  const bankKp = await keyFrom(process.env.VAULT_BANK ? JSON.parse(fs.readFileSync(process.env.VAULT_BANK, "utf8"))["nunya:burner-seed"] : JSON.parse(fs.readFileSync(".e2e/master.json", "utf8")).seed);
  const bank = await kit.getAddressFromPublicKey(bankKp.publicKey);

  await page.goto(`${LOCAL}/app/receive`);
  await sleep(4000);
  await btn("Connect wallet").click();
  await page.getByText("No wallet? Use a devnet burner").click();
  await sleep(3000);
  const burner = kit.address(await page.evaluate(() => [...document.querySelectorAll("main div")].map((d) => d.textContent?.trim() ?? "").find((t) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t))));
  const burnerSeed = await page.evaluate(() => sessionStorage.getItem("nunya:burner-seed"));
  fs.writeFileSync(path.join(".video", "vault-burner.json"), JSON.stringify({ "nunya:burner-seed": burnerSeed })); // devnet throwaway, git-ignored
  log("burner", burner);
  await sendVaultTx(rpc, bank, [depositIx(bank, burner, 3_600_000n)], signer(bankKp));
  await railLink("/app/vault").click();
  await waitText(/Create a vault phrase/);
  await sleep(2500);

  await rec.start("vault");
  await page.mouse.move(mx, my);
  await sleep(500);
  await click(btn("Create a vault phrase"));
  await waitText(/Write these 24 words down/);
  rec.mark("phrase");
  await sleep(2400);
  const phrase = (await page.locator('ol[aria-label="Vault phrase"] li span:nth-child(2)').allTextContents()).join(" ");
  fs.writeFileSync(".e2e/quantum-last.json", JSON.stringify({ phrase })); // lets a crashed run be swept
  await click(page.getByRole("checkbox"));
  await click(btn("Continue"));
  await waitText(/not created yet/);
  rec.mark("empty");
  await typeInto(page.locator("#qv-amount"), "0.001", 120);
  await sleep(500);
  await click(btn("Review"));
  await waitText(/Create this vault?/);
  rec.mark("review");
  await sleep(1300);
  await click(btn("Confirm & sign"));
  rec.mark("creating");
  await waitText(/Vault created./);
  rec.mark("created");
  await sleep(2400);
  await click(btn("Done"));
  await waitText(/one-time key #1 is next/);
  rec.mark("ready");
  await sleep(2000);
  await click(page.getByRole("tab", { name: "withdraw" }));
  await typeInto(page.locator("#qv-amount"), "0.0004", 110);
  await sleep(500);
  await click(btn("Review"));
  await waitText(/Withdraw from the vault?/);
  rec.mark("wreview");
  await sleep(1300);
  await click(btn("Confirm & sign"));
  rec.mark("withdrawing");
  await waitText(/Withdrawn./);
  rec.mark("withdrawn");
  await sleep(2600);
  await click(btn("Done"));
  await waitText(/one-time key #2 is next/);
  rec.mark("keytwo");
  await sleep(2400);
  await rec.stop();

  // not recorded: close the vault to the bank, then return the burner's remainder
  await page.getByRole("tab", { name: "close" }).click();
  await page.locator("#qv-to").fill(bank);
  await btn("Review").click();
  await waitText(/Close the vault?/);
  await btn("Confirm & sign").click();
  await waitText(/Vault closed./);
  const left = BigInt((await rpc.getBalance(burner, { commitment: "confirmed" }).send()).value);
  if (left > 5000n) await sendVaultTx(rpc, burner, [depositIx(burner, bank, left - 5000n)], signer(await keyFrom(burnerSeed)));
  log("vault closed; bank now", String((await rpc.getBalance(bank, { commitment: "confirmed" }).send()).value));
}

await browser.close();
log("done");
