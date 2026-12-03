// Real end-to-end test against Solana (devnet by default) + Helius Privacy.
// Mainnet: E2E_NETWORK=mainnet E2E_CONFIRM_MAINNET=yes — runs at 1/10 scale and
// withdraws every private balance back to the master key at the end.
//
// Mirrors what the browser app does: keys come from a wallet signature over the
// SDK's derivation message, every transaction is built by the SDK, signed by the
// owner key, broadcast, confirmed, then wallets re-sync from the indexer.
//
//   HELIUS_API_KEY=... node scripts/e2e-devnet.mjs
//
// Needs .e2e/master.json (devnet-only key) funded with ~1.5 devnet SOL.

import fs from "node:fs";
import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createKeyPairFromPrivateKeyBytes,
  getAddressEncoder,
  getAddressFromPublicKey,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  lamports,
  partiallySignTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  createTransactionMessage,
  signBytes,
} from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import * as spr from "@heliuslabs/spr";
import { SprClient, SignedTeePolicy } from "@heliuslabs/spr/client";
import { ed25519DerivationMessage } from "@heliuslabs/spr/keypair";
import { isWalletRegistered, initializePoseidon, fetchUserRecord } from "@heliuslabs/spr/wallet";

// ── setup ────────────────────────────────────────────────────────────────
function envKey() {
  if (process.env.HELIUS_API_KEY) return process.env.HELIUS_API_KEY;
  try {
    const line = fs.readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith("HELIUS_API_KEY="));
    return line?.slice("HELIUS_API_KEY=".length).replace(/^"|"$/g, "").trim();
  } catch {}
}
const KEY = envKey();
if (!KEY) {
  console.error("Set HELIUS_API_KEY (env or .env.local).");
  process.exit(1);
}
const NET = process.env.E2E_NETWORK === "mainnet" ? "mainnet" : "devnet";
if (NET === "mainnet" && process.env.E2E_CONFIRM_MAINNET !== "yes") {
  console.error("Mainnet spends real SOL. Re-run with E2E_CONFIRM_MAINNET=yes.");
  process.exit(1);
}
const HOST = `https://${NET}.helius-rpc.com`;
// Same job as the app's /api/helius proxy: add the key to every Helius request.
const keyedFetch = (input, init) => {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!raw.startsWith(HOST)) return fetch(input, init);
  const u = new URL(raw);
  u.searchParams.set("api-key", KEY);
  return typeof input === "string" || input instanceof URL ? fetch(u.href, init) : fetch(new Request(u.href, input), init);
};

await initializePoseidon();
const client = new SprClient({
  solanaRpcUrl: `${HOST}/`,
  indexerUrl: `${HOST}/v1/spr`,
  proverUrl: `${HOST}/v1/spr`,
  proverTee: SignedTeePolicy.forNetwork(NET),
  fetch: keyedFetch,
  commitment: "confirmed",
});
const rpc = client.solanaRpc;
const SOL = 1_000_000_000n;
const D = NET === "mainnet" ? 10n : 1n; // mainnet runs at a tenth of devnet amounts
const FUND = (3n * SOL) / 10n / D;
const DEPOSIT = (2n * SOL) / 10n / D;
const B_PAY = 2_000_000n / D;
const C_PAY = 3_000_000n / D;
const WITHDRAW = 5_000_000n / D;
const fmt = (l) => (Number(l) / 1e9).toFixed(9).replace(/0+$/, "").replace(/\.$/, "");
const results = [];
const t0 = Date.now();

async function step(name, fn) {
  const s = Date.now();
  try {
    const out = await fn();
    results.push({ name, ok: true, ms: Date.now() - s, out });
    console.log(`  PASS  ${name}${out ? `  ·  ${out}` : ""}  (${((Date.now() - s) / 1000).toFixed(1)}s)`);
    return out;
  } catch (e) {
    const msg = [e?.code, e?.causeCode, e?.message].filter(Boolean).join(" | ").slice(0, 300);
    results.push({ name, ok: false, ms: Date.now() - s, err: msg });
    console.log(`  FAIL  ${name}  ·  ${msg}`);
    return undefined;
  }
}

async function expectError(name, code, fn) {
  return step(name, async () => {
    try {
      await fn();
    } catch (e) {
      const all = [e?.code, e?.causeCode, ...(e?.causeCodes ?? []), e?.message].join(" ");
      if (all.includes(code)) return `rejected with ${code}`;
      throw new Error(`wrong error: ${all.slice(0, 200)}`);
    }
    throw new Error(`expected ${code}, but it succeeded`);
  });
}

async function wallet(seed) {
  const keyPair = await createKeyPairFromPrivateKeyBytes(seed);
  const address = await getAddressFromPublicKey(keyPair.publicKey);
  return { keyPair, address, seed };
}

async function submit(tx, w) {
  const signed = await partiallySignTransaction([w.keyPair], tx);
  const sig = getSignatureFromTransaction(signed);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" }).send();
  const slot = await client.confirmTransaction(sig);
  return { sig, slot };
}

async function pay(from, to, amount) {
  const { value: bh } = await rpc.getLatestBlockhash().send();
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(from.address, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
    (m) => appendTransactionMessageInstructions(to.map((t) => getTransferSolInstruction({ source: { address: from.address, keyPair: from.keyPair }, destination: t, amount: lamports(amount) })), m),
  );
  return submit(compileTransaction(msg), from);
}

/** Exactly the browser unlock: sign the derivation message, derive keys, verify. */
async function unlock(w) {
  const msg = ed25519DerivationMessage(new Uint8Array(getAddressEncoder().encode(w.address)));
  const sig = new Uint8Array(await signBytes(w.keyPair.privateKey, msg));
  const keys = spr.LocalKeys.fromDerivationSeed({ solanaPublicKey: w.address, derivationSeed: sig }, client.proofService);
  return { ...w, keys, wallet: new spr.Wallet({ identity: keys.address() }) };
}

const sync = (w, slot) => spr.syncWallet({ client, wallet: w.wallet, keys: w.keys, ...(slot ? { config: { requireSlot: slot } } : {}) });
const privSol = (w) => spr.getPrivateTokenBalances(w.wallet).find((b) => b.mint === spr.SOL_MINT)?.amount ?? 0n;

// ── run ──────────────────────────────────────────────────────────────────
const master = await wallet(Uint8Array.from(Buffer.from(JSON.parse(fs.readFileSync(NET === "mainnet" ? ".e2e/master-mainnet.json" : ".e2e/master.json", "utf8")).seed, "hex")));
const rand = () => crypto.getRandomValues(new Uint8Array(32));
const alice = await wallet(rand());
const bob = await wallet(rand());
const carol = await wallet(rand());
const dave = await wallet(rand()); // never registers

console.log(`\nNUNYA ${NET} E2E\n  master ${master.address}\n  alice  ${alice.address}\n  bob    ${bob.address}\n  carol  ${carol.address}\n  dave   ${dave.address} (unregistered)\n`);

const bal = await client.getBalance(master.address);
console.log(`  master balance ${fmt(bal)} SOL`);
if (bal < (12n * SOL) / 10n / D) {
  console.error(`  Master needs ≥ ${fmt((12n * SOL) / 10n / D)} ${NET} SOL. Fund ${master.address} and re-run.`);
  process.exit(2);
}

await step("public SOL to test wallets", async () => (await pay(master, [alice.address, bob.address, carol.address], FUND)).sig);

const unlocked = {};
for (const [name, w] of [["alice", alice], ["bob", bob], ["carol", carol]]) {
  await step(`${name} unlocks (wallet-signature key derivation)`, async () => {
    unlocked[name] = await unlock(w);
    return "keys derived and verified";
  });
}
if (!unlocked.alice || !unlocked.bob || !unlocked.carol) process.exit(1);
const { alice: a, bob: b, carol: c } = unlocked;

for (const [name, w] of [["alice", a], ["bob", b], ["carol", c]]) {
  await step(`${name} registers private wallet`, async () => {
    const tx = await spr.buildRegistrationTransaction({ client, owner: w.address, address: w.keys.address() });
    if (!tx) return "already registered";
    return (await submit(tx, w)).sig;
  });
}
await step("registry reports bob registered, dave not", async () => {
  const [rb, rd] = await Promise.all([isWalletRegistered({ rpc: client, owner: b.address }), isWalletRegistered({ rpc: client, owner: dave.address })]);
  if (!rb || rd) throw new Error(`bob=${rb} dave=${rd}`);
  return "ok";
});
await step("re-registering is a no-op", async () => {
  const tx = await spr.buildRegistrationTransaction({ client, owner: b.address, address: b.keys.address() });
  if (tx) throw new Error("expected undefined");
  return "no transaction built";
});

let slot;
await step(`alice funds ${fmt(DEPOSIT)} SOL (deposit)`, async () => {
  const tx = await spr.buildDepositTransaction({ client, feePayer: a.address, recipient: a.keys.address(), amount: DEPOSIT });
  const r = await submit(tx, a);
  slot = r.slot;
  return r.sig;
});
await step("alice private balance = deposit", async () => {
  await sync(a, slot);
  if (privSol(a) !== DEPOSIT) throw new Error(`got ${fmt(privSol(a))}`);
  return `${fmt(privSol(a))} SOL`;
});

const PAY = 10_000_000n / D + 123n; // odd amount, like a checkout order tag
await step(`alice → bob confidential ${fmt(PAY)}`, async () => {
  const tx = await spr.buildTransferTransaction({ client, wallet: a.wallet, keys: a.keys, feePayer: a.address, recipient: b.address, amount: PAY });
  const r = await submit(tx, a);
  slot = r.slot;
  return r.sig;
});
await sync(a, slot).catch(() => {});

await step(`alice payroll batch → bob ${fmt(B_PAY)}, carol ${fmt(C_PAY)}`, async () => {
  const tx = await spr.buildMultiTransferTransaction({
    client,
    wallet: a.wallet,
    keys: a.keys,
    feePayer: a.address,
    payments: [
      { recipient: b.address, amount: B_PAY },
      { recipient: c.address, amount: C_PAY },
    ],
  });
  const r = await submit(tx, a);
  slot = r.slot;
  return r.sig;
});
await sync(a, slot).catch(() => {});

await step(`alice withdraws ${fmt(WITHDRAW)} publicly to dave`, async () => {
  const before = await client.getBalance(dave.address);
  const tx = await spr.buildWithdrawalTransaction({ client, wallet: a.wallet, keys: a.keys, feePayer: a.address, recipient: dave.address, amount: WITHDRAW });
  const r = await submit(tx, a);
  slot = r.slot;
  const after = await client.getBalance(dave.address);
  if (after - before !== WITHDRAW) throw new Error(`dave public balance moved by ${after - before}`);
  return r.sig;
});

await step("alice private balance = deposit − sends − batch − withdrawal", async () => {
  await sync(a, slot);
  const want = DEPOSIT - PAY - B_PAY - C_PAY - WITHDRAW;
  if (privSol(a) !== want) throw new Error(`got ${fmt(privSol(a))}, want ${fmt(want)}`);
  return `${fmt(privSol(a))} SOL`;
});

await step("bob decrypts both inbound payments", async () => {
  await sync(b, slot);
  const rows = spr.getPrivateTransactions(b.wallet).filter((t) => t.direction === "inbound");
  const amounts = rows.map((r) => r.amount).sort();
  if (privSol(b) !== PAY + B_PAY) throw new Error(`balance ${fmt(privSol(b))}`);
  if (!amounts.includes(PAY) || !amounts.includes(B_PAY)) throw new Error(`rows ${amounts.join(",")}`);
  return `${fmt(privSol(b))} SOL · rows ${amounts.map(fmt).join(", ")}`;
});

await step("carol decrypts exactly her batch payment", async () => {
  await sync(c, slot);
  if (privSol(c) !== C_PAY) throw new Error(`got ${fmt(privSol(c))}`);
  return `${fmt(C_PAY)} SOL`;
});

await step("bob merges his two notes into one (incl. one-time setup)", async () => {
  const before = b.wallet.balance(spr.SOL_MINT);
  if (before.utxos.length < 2) throw new Error(`only ${before.utxos.length} note(s)`);
  const rec = await fetchUserRecord({ rpc: client, owner: b.address });
  if (rec.mergeEncryption !== spr.MergeEncryptionScheme.PoseidonCtrV1) {
    await submit(await spr.buildSetMergeEncryptionTransaction({ client, owner: b.address, scheme: spr.MergeEncryptionScheme.PoseidonCtrV1 }), b);
  }
  const r = await submit(await spr.buildMergeTransaction({ client, wallet: b.wallet, keys: b.keys, feePayer: b.address }), b);
  await sync(b, r.slot);
  const after = b.wallet.balance(spr.SOL_MINT);
  if (after.utxos.length !== 1 || after.amount !== before.amount) throw new Error(`notes ${after.utxos.length}, amount ${after.amount}`);
  return `${before.utxos.length} → 1 note, ${fmt(after.amount)} SOL unchanged`;
});

await step("checkout reconcile matches bob's exact inbound amount", async () => {
  const { reconcile } = await import("../lib/checkout.ts");
  const history = spr.getPrivateTransactions(b.wallet).map((t) => ({ signature: t.id.signature, slot: t.id.slot, kind: t.kind, direction: t.direction, mint: t.asset, amount: t.amount }));
  const order = { ref: "E2E", createdAt: Date.now(), mint: spr.SOL_MINT, symbol: "SOL", decimals: 9, base: "0.01", amount: PAY.toString(), afterSlot: "0" };
  const { orders } = reconcile([order], history);
  if (!orders[0].paid) throw new Error("order not matched");
  return `order paid by ${orders[0].paid.signature.slice(0, 10)}…`;
});

await expectError("transfer to unregistered dave is refused", "WALLET_RECIPIENT_NOT_REGISTERED", () =>
  spr.buildTransferTransaction({ client, wallet: a.wallet, keys: a.keys, feePayer: a.address, recipient: dave.address, amount: 1_000n }),
);
await expectError("overspending is refused before signing", "WALLET_INSUFFICIENT_BALANCE", () =>
  spr.buildTransferTransaction({ client, wallet: a.wallet, keys: a.keys, feePayer: a.address, recipient: b.address, amount: 5n * SOL }),
);
await expectError("a wrong derivation signature is refused", "", async () => {
  // Any error is acceptable here; it must not derive keys.
  spr.LocalKeys.fromDerivationSeed({ solanaPublicKey: a.address, derivationSeed: new Uint8Array(64).fill(7) }, client.proofService);
});

// Return everything so no funds are stranded (matters on mainnet).
for (const [name, w] of [["alice", a], ["bob", b], ["carol", c]]) {
  await step(`${name} withdraws remaining private balance to master`, async () => {
    await sync(w);
    const amt = privSol(w);
    if (amt === 0n) return "nothing left";
    const r = await submit(await spr.buildWithdrawalTransaction({ client, wallet: w.wallet, keys: w.keys, feePayer: w.address, recipient: master.address, amount: amt }), w);
    return `${fmt(amt)} SOL · ${r.sig.slice(0, 8)}`;
  });
}
await step("sweep public SOL back to master", async () => {
  const sigs = [];
  for (const w of [alice, bob, carol]) {
    const bal = await client.getBalance(w.address);
    if (bal > 10_000n) sigs.push((await pay(w, [master.address], bal - 5_000n)).sig.slice(0, 8));
  }
  return sigs.join(", ") || "nothing to sweep";
});
console.log(`  master balance now ${fmt(await client.getBalance(master.address))} SOL`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
fs.writeFileSync(".e2e/last-run.json", JSON.stringify({ at: new Date().toISOString(), results }, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2));
process.exit(failed.length ? 1 : 0);
