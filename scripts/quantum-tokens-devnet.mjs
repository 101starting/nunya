// Real end-to-end run of Quantum Vault token support on devnet, against the live WinterWallet program.
//   node scripts/quantum-tokens-devnet.mjs
// Uses a throwaway SPL test token (same Token program as USDC). Pays fees from .e2e/master.json, or a burner
// session file given as PAYER_FILE (JSON with "nunya:burner-seed"). Everything but the test mint's rent is returned.
// Writes the transaction signatures to .e2e/proof-tokens-devnet.json.
import fs from "node:fs";
import {
  AccountRole,
  createKeyPairFromPrivateKeyBytes,
  createSolanaRpc,
  generateKeyPair,
  getAddressEncoder,
  getAddressFromPublicKey,
  getTransactionDecoder,
  getTransactionEncoder,
  partiallySignTransaction,
} from "@solana/kit";
import { Vault, memoryStore } from "../lib/quantum/vault.ts";
import { sendVaultTx, vaultRpc } from "../lib/quantum/rpc.ts";
import { SYSTEM_PROGRAM, TOKEN_PROGRAM, advanceIx, advanceParts, ataOf, computeBudgetIx, createAtaIdempotentIx, decodeTokenAmount, planAdvance, tokenTransferInner } from "../lib/quantum/winterwallet.ts";
import { newMnemonic } from "../lib/quantum/winternitz.ts";

const RPC = process.env.RPC ?? "https://api.devnet.solana.com";
const rpc = createSolanaRpc(RPC);
const chain = vaultRpc(rpc);
const seedHex = process.env.PAYER_FILE ? JSON.parse(fs.readFileSync(process.env.PAYER_FILE, "utf8"))["nunya:burner-seed"] : JSON.parse(fs.readFileSync(".e2e/master.json", "utf8")).seed;
const payerKp = await createKeyPairFromPrivateKeyBytes(Uint8Array.from(Buffer.from(seedHex, "hex")));
const payer = await getAddressFromPublicKey(payerKp.publicKey);
const signWith = (...kps) => async (wire) => new Uint8Array(getTransactionEncoder().encode(await partiallySignTransaction(kps, getTransactionDecoder().decode(wire))));
const sign = signWith(payerKp);
const enc = getAddressEncoder();
const u64 = (v) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, v, true); return b; };
const cat = (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
const sol = (l) => (Number(l) / 1e9).toFixed(6);
const bal = async (a) => BigInt((await rpc.getBalance(a, { commitment: "confirmed" }).send()).value);
const tokenBal = async (ata) => { const a = await chain.getAccount(ata); return a ? decodeTokenAmount(a.data) : null; };
const proof = { network: "devnet", program: "winter5vMwvf51xrSVPTxbAAD6qiSTmPeRTSizMCQCa", at: new Date().toISOString(), steps: [] };
const results = [];
async function step(name, fn) {
  try {
    const out = await fn();
    results.push(true);
    console.log(`✓ ${name}${out ? "  " + out : ""}`);
  } catch (e) {
    results.push(false);
    console.log(`✗ ${name}\n   ${e?.message ?? e}${e?.detail ? "\n   " + e.detail.slice(0, 300) : ""}`);
    throw e;
  }
}
const send = async (label, ixs, signer = sign) => {
  const r = await sendVaultTx(rpc, payer, ixs, signer);
  proof.steps.push({ label, signature: r.signature, slot: String(r.slot) });
  return r;
};
const expectRejected = (name, fn) => step(name, async () => {
  try {
    await fn();
  } catch (e) {
    if (e?.name !== "VaultTxError" || !/missing required signature/i.test(e.detail ?? "")) throw new Error("rejected for an unexpected reason: " + (e.detail ?? e.message));
    return "program said: missing required signature";
  }
  throw new Error("was accepted, but must be rejected");
});

console.log(`payer ${payer}  ${sol(await bal(payer))} SOL  (${new URL(RPC).host})`);
const start = await bal(payer);

// ── a throwaway test token (6 decimals), minted to the payer ─────────────
const mintKp = await generateKeyPair();
const mint = await getAddressFromPublicKey(mintKp.publicKey);
const payerAta = await ataOf(payer, mint);
await step("create a test token and mint 1.000000 to the payer", async () => {
  const rent = BigInt(await rpc.getMinimumBalanceForRentExemption(82n).send());
  const createMint = { programAddress: SYSTEM_PROGRAM, accounts: [{ address: payer, role: AccountRole.WRITABLE_SIGNER }, { address: mint, role: AccountRole.WRITABLE_SIGNER }], data: cat(new Uint8Array([0, 0, 0, 0]), u64(rent), u64(82n), new Uint8Array(enc.encode(TOKEN_PROGRAM))) };
  const initMint = { programAddress: TOKEN_PROGRAM, accounts: [{ address: mint, role: AccountRole.WRITABLE }], data: cat(new Uint8Array([20, 6]), new Uint8Array(enc.encode(payer)), new Uint8Array([0])) };
  const mintTo = { programAddress: TOKEN_PROGRAM, accounts: [{ address: mint, role: AccountRole.WRITABLE }, { address: payerAta, role: AccountRole.WRITABLE }, { address: payer, role: AccountRole.READONLY_SIGNER }], data: cat(new Uint8Array([7]), u64(1_000_000n)) };
  await send("create test token + mint to payer", [createMint, initMint, createAtaIdempotentIx(payer, payerAta, payer, mint), mintTo], signWith(payerKp, mintKp));
  return `mint ${mint}`;
});

// ── the vault ─────────────────────────────────────────────────────────────
const phrase = newMnemonic();
fs.writeFileSync(".e2e/quantum-last.json", JSON.stringify({ phrase }));
const vault = await Vault.open(phrase, 0, memoryStore());
let state;
await step("create an empty vault", async () => {
  state = await vault.read(chain);
  await send("create vault", vault.create(payer, state, 0n));
  state = await vault.read(chain);
  if (state.kind !== "ready" || state.child !== 1) throw new Error("vault not ready at key #1");
  return `vault ${vault.address}`;
});
let holding;
await step("deposit 0.600000 tokens (creates the vault's token account)", async () => {
  await send("deposit tokens", await vault.depositToken(payer, state, mint, 600_000n));
  [holding] = await vault.tokens(chain, [mint]);
  if (!holding.exists || holding.amount !== 600_000n) throw new Error(`vault holds ${holding.amount}`);
  return `vault token account ${holding.ata}`;
});
await expectRejected("a token withdrawal signed by the WRONG key is rejected", async () => {
  const thief = await Vault.open(newMnemonic(), 0, memoryStore());
  const plan = planAdvance([tokenTransferInner(holding.ata, payerAta, vault.address, 600_000n)]);
  const newRoot = thief.keyring.rootAt(2);
  const sig = thief.keyring.sign(1, advanceParts(vault.id, state.root, newRoot, plan));
  await sendVaultTx(rpc, payer, [computeBudgetIx(), advanceIx(vault.address, sig, newRoot, plan)], sign);
});
let firstSpend;
await step("withdraw 0.250000 tokens with the one-time key", async () => {
  const before = await tokenBal(payerAta);
  firstSpend = await vault.withdrawToken(state, holding, payer, 250_000n);
  await send("withdraw tokens (one-time key #1)", firstSpend);
  const after = await tokenBal(payerAta);
  if (after - before !== 250_000n) throw new Error(`payer received ${after - before}`);
  state = await vault.read(chain);
  [holding] = await vault.tokens(chain, [mint]);
  if (state.child !== 2 || holding.amount !== 350_000n) throw new Error("vault did not advance");
  return "vault moved to key #2";
});
await expectRejected("replaying the used signature is rejected", async () => {
  await sendVaultTx(rpc, payer, firstSpend, sign);
});
await step("closing is refused while tokens remain (client-side guard)", async () => {
  try {
    vault.close(state, payer, [holding]);
  } catch (e) {
    return e.message;
  }
  throw new Error("close was allowed with tokens in the vault");
});
await step("withdraw the remaining 0.350000 tokens with key #2", async () => {
  await send("withdraw tokens (one-time key #2)", await vault.withdrawToken(state, holding, payer, 350_000n));
  state = await vault.read(chain);
  [holding] = await vault.tokens(chain, [mint]);
  if (state.child !== 3 || holding.amount !== 0n) throw new Error("unexpected state");
  return "vault moved to key #3";
});
await step("close: the empty token account and the vault are swept back", async () => {
  const before = await bal(payer);
  const vaultLamports = state.lamports;
  await send("close vault + token account (one-time key #3)", vault.close(state, payer, [holding]));
  const gone = !(await chain.getAccount(vault.address)) && !(await chain.getAccount(holding.ata));
  if (!gone) throw new Error("accounts still exist");
  return `${sol(await bal(payer) - before)} SOL returned (vault ${sol(vaultLamports)} + token account rent − fee)`;
});
await step("clean up the payer's test tokens", async () => {
  const left = await tokenBal(payerAta);
  const burn = { programAddress: TOKEN_PROGRAM, accounts: [{ address: payerAta, role: AccountRole.WRITABLE }, { address: mint, role: AccountRole.WRITABLE }, { address: payer, role: AccountRole.READONLY_SIGNER }], data: cat(new Uint8Array([8]), u64(left)) };
  const close = { programAddress: TOKEN_PROGRAM, accounts: [{ address: payerAta, role: AccountRole.WRITABLE }, { address: payer, role: AccountRole.WRITABLE }, { address: payer, role: AccountRole.READONLY_SIGNER }], data: new Uint8Array([9]) };
  await sendVaultTx(rpc, payer, [burn, close], sign);
});

fs.writeFileSync(".e2e/proof-tokens-devnet.json", JSON.stringify(proof, null, 2));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed · net cost ${sol(start - await bal(payer))} SOL (fees + the test mint's rent)`);
