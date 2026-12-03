import { describe, expect, it, vi } from "vitest";

// Deriving one-time keys is thousands of hashes per position; give it room on a busy machine.
vi.setConfig({ testTimeout: 60_000 });
import fs from "node:fs";
import path from "node:path";
import { N, SIGNATURE_LEN, digestOf, fromHex, fullDigest, isMnemonic, merklize, newMnemonic, recoverRoot, rootAt, signAt, toHex, verify } from "../lib/quantum/winternitz.ts";

// Blueshift's published fixtures (github.com/blueshift-gg/winterwallet, fixtures/). These mnemonics are
// well-known BIP-39 test vectors: never fund the wallets they derive.
const fx = (f: string) => JSON.parse(fs.readFileSync(path.join("tests", "fixtures", "winterwallet", f), "utf8"));
const SESSIONS: [string, string][] = [
  ["signing-session.json", "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"],
  ["signing-session-alt1.json", "zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong"],
];
const INIT = [new TextEncoder().encode("WINTERWALLET_INITIALIZE")];

describe("winternitz port matches the reference implementation", () => {
  for (const [file, mnemonic] of SESSIONS) {
    const s = fx(file);
    it(`${file}: wallet id is the root at position 0`, () => {
      expect(toHex(rootAt(mnemonic, { wallet: 0, parent: 0, child: 0 }))).toBe(s.wallet_id);
    });
    it(`${file}: every session's roots match the derived positions`, () => {
      for (const ses of s.sessions) {
        expect(toHex(rootAt(mnemonic, { wallet: 0, parent: 0, child: ses.position }))).toBe(ses.current_root);
        expect(toHex(rootAt(mnemonic, { wallet: 0, parent: 0, child: ses.position + 1 }))).toBe(ses.new_root);
      }
    });
    it(`${file}: the initialize signature is byte-identical`, () => {
      const ses = s.sessions[0];
      expect(toHex(fullDigest(INIT))).toBe(ses.digest);
      const sig = signAt(mnemonic, { wallet: 0, parent: 0, child: 0 }, INIT);
      expect(sig.length).toBe(SIGNATURE_LEN);
      expect(toHex(sig)).toBe(ses.signature);
      expect(toHex(recoverRoot(sig, INIT))).toBe(s.wallet_id);
    });
    it(`${file}: reference signatures recover the right root from their digest`, () => {
      // Sessions 1+ sign an Advance preimage; the fixture gives the full SHA-256, of which the scheme uses N bytes.
      for (const ses of s.sessions.slice(1)) {
        const sig = fromHex(ses.signature);
        const d = fromHex(ses.digest).slice(0, N);
        // recoverRoot hashes parts itself, so re-implement the chain completion against the stored digest
        let sum = 0;
        for (let i = 0; i < N; i++) sum += 255 - d[i];
        const steps = [...d].map((b) => 255 - b).concat([255 - ((sum >> 8) & 0xff), 255 - (sum & 0xff)]);
        const pk = steps.map((n, i) => {
          let cur: Uint8Array = sig.slice(i * 32, i * 32 + 32);
          for (let k = 0; k < n; k++) cur = sha(cur);
          return cur;
        });
        expect(toHex(merklize(pk))).toBe(ses.current_root);
      }
    });
  }
});

import { sha256 } from "@noble/hashes/sha2.js";
const sha = (b: Uint8Array) => sha256(b);

describe("winternitz properties", () => {
  const m = newMnemonic();
  const pos = { wallet: 0, parent: 0, child: 7 };
  const msg = [new TextEncoder().encode("pay "), new Uint8Array([1, 2, 3])];

  it("generates valid 24-word phrases and rejects junk", () => {
    expect(m.split(" ")).toHaveLength(24);
    expect(isMnemonic(m)).toBe(true);
    expect(isMnemonic("  " + m.toUpperCase() + " ")).toBe(true);
    expect(isMnemonic("not a real phrase at all")).toBe(false);
  });
  it("sign → verify round-trips", () => {
    const sig = signAt(m, pos, msg);
    expect(verify(sig, msg, rootAt(m, pos))).toBe(true);
  });
  it("rejects a different message, a tampered signature, and the wrong position", () => {
    const sig = signAt(m, pos, msg);
    const root = rootAt(m, pos);
    expect(verify(sig, [new TextEncoder().encode("pay x")], root)).toBe(false);
    const bad = sig.slice();
    bad[100] ^= 1;
    expect(verify(bad, msg, root)).toBe(false);
    expect(verify(sig, msg, rootAt(m, { ...pos, child: 8 }))).toBe(false);
  });
  it("different wallets and positions give unrelated roots", () => {
    const a = toHex(rootAt(m, { wallet: 0, parent: 0, child: 0 }));
    expect(toHex(rootAt(m, { wallet: 1, parent: 0, child: 0 }))).not.toBe(a);
    expect(toHex(rootAt(m, { wallet: 0, parent: 0, child: 1 }))).not.toBe(a);
    expect(toHex(rootAt(newMnemonic(), { wallet: 0, parent: 0, child: 0 }))).not.toBe(a);
  });
  it("digest is the first N bytes of SHA-256 over the concatenation", () => {
    expect(toHex(digestOf(msg))).toBe(toHex(fullDigest(msg)).slice(0, N * 2));
  });
});

// ── program client: encodings match the reference SDK's fixtures ──────────
import { AccountRole, address, type Address, type Instruction } from "@solana/kit";
import { advanceIx, advanceParts, closeInner, compile, initializeIx, planAdvance, vaultAddress, withdrawInner, WINTERWALLET_PROGRAM, SYSTEM_PROGRAM, TX_SIZE_LIMIT } from "../lib/quantum/winterwallet.ts";
import { getTransactionEncoder } from "@solana/kit";
import { MAX_SCAN, OneTimeKeyError, Vault, VaultError, memoryStore, type VaultRpc } from "../lib/quantum/vault.ts";
import { Keyring } from "../lib/quantum/winternitz.ts";

const ZERO_SIG = new Uint8Array(SIGNATURE_LEN);
const metas = (ix: Instruction) => (ix.accounts ?? []).map((a) => ({ is_signer: a.role === AccountRole.WRITABLE_SIGNER || a.role === AccountRole.READONLY_SIGNER, is_writable: a.role === AccountRole.WRITABLE || a.role === AccountRole.WRITABLE_SIGNER, pubkey: a.address }));

describe("winterwallet encodings match the reference SDK", () => {
  it("derives the vault address", async () => {
    const f = fx("initialize.json");
    expect(await vaultAddress(fromHex(f.wallet_id))).toBe(f.wallet_pda);
    const s = fx("signing-session.json");
    expect(await vaultAddress(fromHex(s.wallet_id))).toBe(s.wallet_pda);
  });
  it("initialize instruction", () => {
    const f = fx("initialize.json");
    const ix = initializeIx(address(f.payer), address(f.wallet_pda), ZERO_SIG, fromHex(f.next_root));
    expect(ix.data!.length).toBe(f.instruction_data_len);
    expect(toHex(sha256(ix.data as Uint8Array))).toBe(f.instruction_data_sha256);
    expect(metas(ix)).toEqual(f.instruction_accounts);
  });
  for (const [file, inner] of [
    ["advance-withdraw.json", (f: any) => withdrawInner(address(f.wallet_pda), address(f.receiver), BigInt(f.lamports))],
    ["advance-close.json", (f: any) => closeInner(address(f.wallet_pda), address(f.receiver))],
  ] as const) {
    it(`${file}: payload, signed digest, instruction`, () => {
      const f = fx(file);
      const plan = planAdvance([inner(f)]);
      expect(toHex(plan.payload)).toBe(f.payload);
      expect(plan.passthrough.map((a) => ({ is_signer: false, is_writable: a.writable, pubkey: a.address }))).toEqual(f.passthrough_accounts);
      const parts = advanceParts(fromHex(f.wallet_id), fromHex(f.current_root), fromHex(f.new_root), plan);
      expect(toHex(fullDigest(parts))).toBe(f.advance_digest);
      const ix = advanceIx(address(f.wallet_pda), ZERO_SIG, fromHex(f.new_root), plan);
      expect(ix.data!.length).toBe(f.advance_instruction_data_len);
      expect(toHex(sha256(ix.data as Uint8Array))).toBe(f.advance_instruction_data_sha256);
      expect(metas(ix)).toEqual(f.advance_instruction_accounts);
    });
  }
});

// ── vault safety rules ───────────────────────────────────────────────────
const PAYER = address("cGfHiC6Kgg3FpFZvgwGcswsCRtp4aBP2fzuXRQPizuN");
const RECEIVER = address("CktRuQ2mttgRGkXJtyksdKHjUdc2C4TgDzyB98oEzy8");
const OTHER = address("GewoiTtgmMFV5vERJqe64UJXUW2ygmxtAxZ8mhpju1dH");
const VAULT_RENT = 496_975n; // whatever the network says; the vault must not assume a value
const BH = { blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 1n };
const txSize = (ixs: Instruction[]) => getTransactionEncoder().encode(compile(PAYER, ixs, BH)).length + 0;

/** A tiny fake chain that executes exactly what the program would for our instructions. */
function fakeChain() {
  const accounts = new Map<string, { owner: string; lamports: bigint; data: Uint8Array }>();
  const history = new Set<string>();
  const rpc: VaultRpc = {
    getAccount: async (a) => accounts.get(a) ?? null,
    hasHistory: async (a) => history.has(a),
    rentExempt: async () => VAULT_RENT,
  };
  return {
    rpc, accounts, history,
    /** Install a vault as if Initialize had run with this root. */
    init(addr: Address, id: Uint8Array, root: Uint8Array, lamports = VAULT_RENT) {
      const data = new Uint8Array(65);
      data.set(id, 0); data.set(root, 32); data[64] = 255;
      accounts.set(addr, { owner: WINTERWALLET_PROGRAM, lamports, data });
      history.add(addr);
    },
    setRoot(addr: Address, root: Uint8Array) { accounts.get(addr)!.data.set(root, 32); },
    close(addr: Address) { accounts.delete(addr); },
  };
}

describe("quantum vault safety", () => {
  const phrase = newMnemonic();

  it("a new vault: create + fund fits in one transaction and uses position 0 → 1", async () => {
    const chain = fakeChain();
    const v = await Vault.open(phrase, 0, memoryStore());
    const state = await v.read(chain.rpc);
    expect(state).toEqual({ kind: "empty", lamports: 0n, used: false });
    const ixs = v.create(PAYER, state, 50_000_000n);
    expect(ixs).toHaveLength(3);
    expect(txSize(ixs)).toBeLessThanOrEqual(TX_SIZE_LIMIT);
    // the create signature proves the id and installs root 1
    const data = ixs[1].data as Uint8Array;
    expect(toHex(recoverRoot(data.slice(1, 1 + SIGNATURE_LEN), INIT))).toBe(toHex(v.id));
    expect(toHex(data.slice(1 + SIGNATURE_LEN))).toBe(toHex(new Keyring(phrase, 0).rootAt(1)));
  });

  it("finds the current position from the chain, not from local state", async () => {
    const chain = fakeChain();
    const v = await Vault.open(phrase, 0, memoryStore()); // fresh store: no hint
    chain.init(v.address, v.id, v.keyring.rootAt(9), VAULT_RENT + 5n);
    const state = await v.read(chain.rpc);
    expect(state).toMatchObject({ kind: "ready", child: 9, spendable: 5n });
  });

  it("withdraw signs under the current root, commits to the receiver and amount, and fits", async () => {
    const chain = fakeChain();
    const v = await Vault.open(phrase, 0, memoryStore());
    chain.init(v.address, v.id, v.keyring.rootAt(1), VAULT_RENT + 1_000_000n);
    const state = await v.read(chain.rpc);
    const ixs = v.withdraw(state, RECEIVER, 400_000n);
    expect(txSize(ixs)).toBeLessThanOrEqual(TX_SIZE_LIMIT);
    const data = ixs[1].data as Uint8Array;
    const sig = data.slice(1, 1 + SIGNATURE_LEN);
    const newRoot = data.slice(1 + SIGNATURE_LEN, 1 + SIGNATURE_LEN + 32);
    expect(toHex(newRoot)).toBe(toHex(v.keyring.rootAt(2)));
    const plan = planAdvance([withdrawInner(v.address, RECEIVER, 400_000n)]);
    expect(verify(sig, advanceParts(v.id, v.keyring.rootAt(1), newRoot, plan), v.keyring.rootAt(1))).toBe(true);
    // the same signature does NOT authorise a different receiver or amount
    expect(verify(sig, advanceParts(v.id, v.keyring.rootAt(1), newRoot, planAdvance([withdrawInner(v.address, OTHER, 400_000n)])), v.keyring.rootAt(1))).toBe(false);
    expect(verify(sig, advanceParts(v.id, v.keyring.rootAt(1), newRoot, planAdvance([withdrawInner(v.address, RECEIVER, 400_001n)])), v.keyring.rootAt(1))).toBe(false);
  });

  it("one-time key: the same spend can be re-sent, a different one at the same step is refused", async () => {
    const chain = fakeChain();
    const v = await Vault.open(phrase, 0, memoryStore());
    chain.init(v.address, v.id, v.keyring.rootAt(1), VAULT_RENT + 1_000_000n);
    const state = await v.read(chain.rpc);
    const first = v.withdraw(state, RECEIVER, 400_000n);
    const again = v.withdraw(state, RECEIVER, 400_000n);
    expect(toHex(again[1].data as Uint8Array)).toBe(toHex(first[1].data as Uint8Array));
    expect(v.pending(state)).toEqual({ kind: "withdraw", receiver: RECEIVER, lamports: "400000" });
    expect(() => v.withdraw(state, RECEIVER, 300_000n)).toThrow(OneTimeKeyError);
    expect(() => v.withdraw(state, OTHER, 400_000n)).toThrow(OneTimeKeyError);
    expect(() => v.close(state, RECEIVER)).toThrow(OneTimeKeyError);
    // once the chain advances, the next step is free again
    chain.setRoot(v.address, v.keyring.rootAt(2));
    const next = await v.read(chain.rpc);
    expect(next).toMatchObject({ kind: "ready", child: 2 });
    expect(v.pending(next)).toBeNull();
    expect(() => v.withdraw(next, OTHER, 300_000n)).not.toThrow();
  });

  it("refuses to sign when the pin can't be stored", async () => {
    const chain = fakeChain();
    const dead = { get: () => null, set: () => {}, remove: () => {} };
    const v = await Vault.open(phrase, 0, dead);
    chain.init(v.address, v.id, v.keyring.rootAt(1), VAULT_RENT + 1_000_000n);
    expect(() => v.withdraw({ kind: "ready", child: 1, root: v.keyring.rootAt(1), lamports: VAULT_RENT + 1_000_000n, spendable: 1_000_000n, reserve: VAULT_RENT }, RECEIVER, 1n)).toThrow(VaultError);
  });

  it("never re-creates a closed vault, and never treats a hijacked vault as ours", async () => {
    const chain = fakeChain();
    const v = await Vault.open(phrase, 0, memoryStore());
    chain.init(v.address, v.id, v.keyring.rootAt(1));
    chain.close(v.address); // history remains
    const closed = await v.read(chain.rpc);
    expect(closed).toMatchObject({ kind: "empty", used: true });
    expect(() => v.create(PAYER, closed, 0n)).toThrow(/used and closed/);
    // someone replays the public create-signature with their own root
    chain.init(v.address, v.id, new Uint8Array(32).fill(7), VAULT_RENT);
    const hijacked = await v.read(chain.rpc);
    expect(hijacked.kind).toBe("foreign");
    expect(() => v.deposit(PAYER, hijacked, 1n)).toThrow(VaultError);
    expect(() => v.withdraw(hijacked, RECEIVER, 1n)).toThrow(VaultError);
    // the next wallet index is an unrelated, clean vault
    const v2 = await Vault.open(phrase, 1, memoryStore());
    expect(v2.address).not.toBe(v.address);
    expect(await v2.read(chain.rpc)).toEqual({ kind: "empty", lamports: 0n, used: false });
  });

  it("withdraw respects the reserve; close sweeps everything and fits", async () => {
    const chain = fakeChain();
    const v = await Vault.open(phrase, 0, memoryStore());
    chain.init(v.address, v.id, v.keyring.rootAt(1), VAULT_RENT + 10n);
    const state = await v.read(chain.rpc);
    expect(() => v.withdraw(state, RECEIVER, 11n)).toThrow(/reserve/);
    expect(() => v.withdraw(state, RECEIVER, 0n)).toThrow(VaultError);
    expect(() => v.close(state, v.address)).toThrow(VaultError);
    const ixs = v.close(state, RECEIVER);
    expect(txSize(ixs)).toBeLessThanOrEqual(TX_SIZE_LIMIT);
    expect(v.pending(state)).toMatchObject({ kind: "close", receiver: RECEIVER });
  });

  it("scan depth is bounded", () => expect(MAX_SCAN).toBeGreaterThanOrEqual(256));
  it("system program constant", () => expect(SYSTEM_PROGRAM).toBe("11111111111111111111111111111111"));
});

describe("reopening a vault", () => {
  it("a new session with a remembered position, a stale one, or none at all finds the same key", async () => {
    const phrase = newMnemonic();
    const chain = fakeChain();
    const store = memoryStore();
    const first = await Vault.open(phrase, 0, store);
    chain.init(first.address, first.id, first.keyring.rootAt(2), VAULT_RENT + 9n);
    expect(await first.read(chain.rpc)).toMatchObject({ kind: "ready", child: 2 }); // remembers 2
    first.wipe();
    // same browser later: the remembered position is right
    expect(await (await Vault.open(phrase, 0, store)).read(chain.rpc)).toMatchObject({ kind: "ready", child: 2, spendable: 9n });
    // the vault moved on from another device: the remembered position is stale
    chain.setRoot(first.address, new Keyring(phrase, 0).rootAt(5));
    expect(await (await Vault.open(phrase, 0, store)).read(chain.rpc)).toMatchObject({ kind: "ready", child: 5 });
    // a different browser: nothing remembered
    expect(await (await Vault.open(phrase, 0, memoryStore())).read(chain.rpc)).toMatchObject({ kind: "ready", child: 5 });
    // sloppy typing of the same phrase opens the same vault
    expect((await Vault.open("  " + phrase.toUpperCase().replace(/ /g, "   ") + "\n", 0, memoryStore())).address).toBe(first.address);
  });
});

// ── tokens ───────────────────────────────────────────────────────────────
import { ataOf, closeTokenAccountInner, decodeTokenAmount, tokenTransferInner } from "../lib/quantum/winterwallet.ts";
import type { TokenHolding } from "../lib/quantum/vault.ts";

describe("vault tokens", () => {
  it("token transfer matches the reference SDK fixture (payload, digest, instruction)", async () => {
    const f = fx("advance-token-transfer.json");
    // (this fixture hard-codes its source account; the signing-session fixture derives the vault's one)
    const ss = fx("signing-session.json");
    expect(await ataOf(address(ss.wallet_pda), address(ss.mint))).toBe(ss.source_ata);
    expect(await ataOf(address(ss.receiver), address(ss.mint))).toBe(ss.destination_ata);
    expect(await ataOf(address(f.recipient_owner), address(f.mint))).toBe(f.destination_ata);
    const plan = planAdvance([tokenTransferInner(address(f.source_ata), address(f.destination_ata), address(f.wallet_pda), BigInt(f.amount))]);
    expect(toHex(plan.payload)).toBe(f.payload);
    expect(plan.passthrough.map((a) => ({ is_signer: false, is_writable: a.writable, pubkey: a.address }))).toEqual(f.passthrough_accounts);
    const parts = advanceParts(fromHex(f.wallet_id), fromHex(f.current_root), fromHex(f.new_root), plan);
    expect(toHex(fullDigest(parts))).toBe(f.advance_digest);
    const ix = advanceIx(address(f.wallet_pda), ZERO_SIG, fromHex(f.new_root), plan);
    expect(ix.data!.length).toBe(f.advance_instruction_data_len);
    expect(toHex(sha256(ix.data as Uint8Array))).toBe(f.advance_instruction_data_sha256);
    expect(metas(ix)).toEqual(f.advance_instruction_accounts);
  });

  it("reads a token account's amount", () => {
    const data = new Uint8Array(165);
    new DataView(data.buffer).setBigUint64(64, 123456789n, true);
    expect(decodeTokenAmount(data)).toBe(123456789n);
  });

  const MINT = address("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
  async function readyVault() {
    const chain = fakeChain();
    const v = await Vault.open(newMnemonic(), 0, memoryStore());
    chain.init(v.address, v.id, v.keyring.rootAt(1), VAULT_RENT + 1_000n);
    return { chain, v, state: await v.read(chain.rpc) };
  }
  const holding = async (v: Vault, amount: bigint, exists = true): Promise<TokenHolding> => ({ mint: MINT, ata: await ataOf(v.address, MINT), exists, amount });

  it("deposit creates the vault's token account and transfers in; fits", async () => {
    const { v, state } = await readyVault();
    const ixs = await v.depositToken(PAYER, state, MINT, 5_000_000n);
    expect(ixs).toHaveLength(2);
    expect(ixs[0].accounts![2].address).toBe(v.address); // ATA owner is the vault PDA
    expect(txSize(ixs)).toBeLessThanOrEqual(TX_SIZE_LIMIT);
  });

  it("withdraw is signed by the one-time key, commits to destination + amount, and fits", async () => {
    const { v, state } = await readyVault();
    const h = await holding(v, 9_000_000n);
    const ixs = await v.withdrawToken(state, h, RECEIVER, 4_000_000n);
    expect(txSize(ixs)).toBeLessThanOrEqual(TX_SIZE_LIMIT);
    const data = ixs[1].data as Uint8Array;
    const sig = data.slice(1, 1 + SIGNATURE_LEN), newRoot = data.slice(1 + SIGNATURE_LEN, 1 + SIGNATURE_LEN + 32);
    const dest = await ataOf(RECEIVER, MINT);
    const ok = advanceParts(v.id, v.keyring.rootAt(1), newRoot, planAdvance([tokenTransferInner(h.ata, dest, v.address, 4_000_000n)]));
    expect(verify(sig, ok, v.keyring.rootAt(1))).toBe(true);
    const other = advanceParts(v.id, v.keyring.rootAt(1), newRoot, planAdvance([tokenTransferInner(h.ata, await ataOf(OTHER, MINT), v.address, 4_000_000n)]));
    expect(verify(sig, other, v.keyring.rootAt(1))).toBe(false);
    expect(v.pending(state)).toMatchObject({ kind: "withdraw-token", mint: MINT, lamports: "4000000" });
    await expect(v.withdrawToken(state, h, RECEIVER, 3_000_000n)).rejects.toThrow(OneTimeKeyError);
    await expect(v.withdrawToken(state, h, RECEIVER, 9_000_001n)).rejects.toThrow(VaultError);
  });

  it("close refuses while tokens remain, and closes empty token accounts in the same step", async () => {
    const { v, state } = await readyVault();
    expect(() => v.close(state, RECEIVER, [{ mint: MINT, ata: address(OTHER), exists: true, amount: 1n }])).toThrow(/tokens first/);
    const empty = await holding(v, 0n);
    const ixs = v.close(state, RECEIVER, [empty, await holding(v, 0n, false)]);
    expect(txSize(ixs)).toBeLessThanOrEqual(TX_SIZE_LIMIT);
    const data = ixs[1].data as Uint8Array;
    const sig = data.slice(1, 1 + SIGNATURE_LEN), newRoot = data.slice(1 + SIGNATURE_LEN, 1 + SIGNATURE_LEN + 32);
    const plan = planAdvance([closeTokenAccountInner(empty.ata, RECEIVER, v.address), closeInner(v.address, RECEIVER)]);
    expect(verify(sig, advanceParts(v.id, v.keyring.rootAt(1), newRoot, plan), v.keyring.rootAt(1))).toBe(true);
  });
});
