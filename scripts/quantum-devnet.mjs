// Real end-to-end run of the Quantum Vault against the live WinterWallet program.
//   node scripts/quantum-devnet.mjs            (devnet, .e2e/master.json pays fees; ~0.00002 SOL net)
// Creates a fresh vault, funds it, withdraws, proves replays and forged spends fail, closes it.
import fs from "node:fs";
import { createKeyPairFromPrivateKeyBytes, createSolanaRpc, getAddressFromPublicKey, getTransactionDecoder, getTransactionEncoder, partiallySignTransaction } from "@solana/kit";
import { Vault, memoryStore } from "../lib/quantum/vault.ts";
import { sendVaultTx, vaultRpc } from "../lib/quantum/rpc.ts";
import { advanceIx, advanceParts, computeBudgetIx, planAdvance, withdrawInner } from "../lib/quantum/winterwallet.ts";
import { newMnemonic, toHex } from "../lib/quantum/winternitz.ts";

const RPC = process.env.RPC ?? "https://api.devnet.solana.com";
const rpc = createSolanaRpc(RPC);
const chain = vaultRpc(rpc);
// fee payer: .e2e/master.json, or a burner session file as PAYER_FILE (JSON with "nunya:burner-seed")
const seed = Uint8Array.from(Buffer.from(process.env.PAYER_FILE ? JSON.parse(fs.readFileSync(process.env.PAYER_FILE, "utf8"))["nunya:burner-seed"] : JSON.parse(fs.readFileSync(".e2e/master.json", "utf8")).seed, "hex"));
const keyPair = await createKeyPairFromPrivateKeyBytes(seed);
const payer = await getAddressFromPublicKey(keyPair.publicKey);
const signWire = async (wire) => new Uint8Array(getTransactionEncoder().encode(await partiallySignTransaction([keyPair], getTransactionDecoder().decode(wire))));
const bal = async (a) => (await rpc.getBalance(a, { commitment: "confirmed" }).send()).value;
const sol = (l) => (Number(l) / 1e9).toFixed(6);
const results = [];
const proof = { network: new URL(RPC).host.includes("devnet") ? "devnet" : "mainnet", program: "winter5vMwvf51xrSVPTxbAAD6qiSTmPeRTSizMCQCa", at: new Date().toISOString(), steps: [] };
const record = (label, r) => (proof.steps.push({ label, signature: r.signature, slot: String(r.slot) }), r);
async function step(name, fn) {
  const t = Date.now();
  try {
    const out = await fn();
    results.push([name, true]);
    console.log(`✓ ${name}${out ? "  " + out : ""}  (${Date.now() - t}ms)`);
  } catch (e) {
    results.push([name, false]);
    console.log(`✗ ${name}\n   ${e?.message ?? e}`);
    throw e;
  }
}
/** The network must refuse this, and for the stated on-chain reason (not because of a client-side error). */
const expectFail = async (name, reason, fn) => step(name, async () => {
  try {
    await fn();
  } catch (e) {
    if (e?.name !== "VaultTxError" || !reason.test(e.detail ?? "")) throw new Error("rejected for an unexpected reason: " + (e.detail ?? e.message));
    return `program said: ${e.detail.match(reason)[0]}`;
  }
  throw new Error("was accepted, but must be rejected");
});

const DEPOSIT = 1_500_000n, TAKE = 600_000n;
const big = (_, v) => (typeof v === "bigint" ? String(v) : v instanceof Uint8Array ? toHex(v) : v);
console.log(`payer ${payer}  balance ${sol(await bal(payer))} SOL  rpc ${new URL(RPC).host}`);
const start = await bal(payer);
// Keep the phrase (devnet only, in the git-ignored .e2e/) so a crashed run can be swept next time.
const LAST = ".e2e/quantum-last.json";
if (fs.existsSync(LAST)) {
  const old = await Vault.open(JSON.parse(fs.readFileSync(LAST, "utf8")).phrase, 0, memoryStore());
  const s = await old.read(chain);
  if (s.kind === "ready") {
    await sendVaultTx(rpc, payer, old.close(s, payer), signWire);
    console.log("swept a vault left open by an earlier run:", sol(s.lamports), "SOL");
  }
}
const phrase = newMnemonic();
fs.writeFileSync(LAST, JSON.stringify({ phrase }));
const store = memoryStore();
const vault = await Vault.open(phrase, 0, store);
console.log(`vault ${vault.address}  id ${toHex(vault.id).slice(0, 16)}…`);

let state;
await step("new vault is empty and unused", async () => {
  state = await vault.read(chain);
  if (state.kind !== "empty" || state.used) throw new Error(JSON.stringify(state));
});
await step("create + fund in one transaction", async () => {
  const r = record("create + fund vault", await sendVaultTx(rpc, payer, vault.create(payer, state, DEPOSIT), signWire));
  return r.signature.slice(0, 12) + "…";
});
await step("chain shows our key at step 1 and the deposit", async () => {
  state = await vault.read(chain);
  if (state.kind !== "ready" || state.child !== 1 || state.spendable !== DEPOSIT) throw new Error(JSON.stringify(state, big));
  return `${sol(state.lamports)} SOL held, ${sol(state.spendable)} spendable`;
});
await expectFail("a spend signed by the WRONG key is rejected", /missing required signature|MissingRequiredSignature/i, async () => {
  const thief = await Vault.open(newMnemonic(), 0, memoryStore());
  const plan = planAdvance([withdrawInner(vault.address, payer, TAKE)]);
  const newRoot = thief.keyring.rootAt(2);
  const sig = thief.keyring.sign(1, advanceParts(vault.id, state.root, newRoot, plan));
  await sendVaultTx(rpc, payer, [computeBudgetIx(), advanceIx(vault.address, sig, newRoot, plan)], signWire);
});
let firstSpend;
await step("deposit more (no vault signature needed)", async () => {
  record("deposit more SOL", await sendVaultTx(rpc, payer, vault.deposit(payer, state, 500_000n), signWire));
  state = await vault.read(chain);
  if (state.spendable !== DEPOSIT + 500_000n || state.child !== 1) throw new Error("deposit not reflected");
});
await step("withdraw with the one-time key", async () => {
  const before = await bal(payer);
  firstSpend = vault.withdraw(state, payer, TAKE);
  const r = record("withdraw SOL (one-time key #1)", await sendVaultTx(rpc, payer, firstSpend, signWire));
  const after = await bal(payer);
  if (after - before !== TAKE - 5000n) throw new Error(`payer moved by ${after - before}`);
  return r.signature.slice(0, 12) + "…";
});
await step("the vault advanced to step 2", async () => {
  state = await vault.read(chain);
  if (state.kind !== "ready" || state.child !== 2 || state.spendable !== DEPOSIT + 500_000n - TAKE) throw new Error("unexpected state");
  if (vault.pending(state)) throw new Error("stale pin");
});
await expectFail("replaying the used signature is rejected", /missing required signature|MissingRequiredSignature/i, async () => {
  await sendVaultTx(rpc, payer, firstSpend, signWire);
});
await step("close sweeps everything back", async () => {
  const before = await bal(payer);
  const held = state.lamports;
  record("close vault (one-time key #2)", await sendVaultTx(rpc, payer, vault.close(state, payer), signWire));
  const after = await bal(payer);
  if (after - before !== held - 5000n) throw new Error(`payer moved by ${after - before}, expected ${held - 5000n}`);
  return `${sol(held)} SOL returned`;
});
await step("closed vault is gone and can never be re-created", async () => {
  state = await vault.read(chain);
  if (state.kind !== "empty" || !state.used) throw new Error(JSON.stringify(state, (_, v) => (typeof v === "bigint" ? String(v) : v)));
  try {
    vault.create(payer, state, 0n);
  } catch {
    return "create refused";
  }
  throw new Error("create was allowed on a used address");
});
fs.writeFileSync(`.e2e/proof-sol-${proof.network}.json`, JSON.stringify(proof, null, 2));
const end = await bal(payer);
console.log(`\n${results.filter((r) => r[1]).length}/${results.length} passed · net cost ${sol(start - end)} SOL (fees) · rent refunded on close`);
