/**
 * Client for Blueshift's WinterWallet program — a Solana account whose spending is authorised by a
 * Winternitz one-time signature instead of an Ed25519 key.
 *
 *   program  winter5vMwvf51xrSVPTxbAAD6qiSTmPeRTSizMCQCa   (mainnet + devnet)
 *   source   github.com/blueshift-gg/winterwallet          (MIT; not formally audited)
 *
 * The vault account stores { id, root, bump }. `root` commits to the next one-time key. Every spend
 * ("Advance") carries a signature under the current root and installs the next root, so a key is used once.
 * Encodings here mirror the reference TypeScript SDK and are checked against its fixtures.
 */
import {
  AccountRole,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getAddressDecoder,
  getAddressEncoder,
  getProgramDerivedAddress,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  address as toAddress,
  type Address,
  type Instruction,
} from "@solana/kit";
import { SIGNATURE_LEN } from "./winternitz.ts";

export const WINTERWALLET_PROGRAM = toAddress("winter5vMwvf51xrSVPTxbAAD6qiSTmPeRTSizMCQCa");
export const SYSTEM_PROGRAM = toAddress("11111111111111111111111111111111");
export const COMPUTE_BUDGET_PROGRAM = toAddress("ComputeBudget111111111111111111111111111111");
export const TOKEN_PROGRAM = toAddress("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const ATA_PROGRAM = toAddress("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

const enc = new TextEncoder();
export const INITIALIZE_TAG = enc.encode("WINTERWALLET_INITIALIZE");
export const ADVANCE_TAG = enc.encode("WINTERWALLET_ADVANCE");
const SEED = enc.encode("winterwallet");

export const WALLET_ACCOUNT_LEN = 65;
/** Signature recovery is ~6,000 SHA-256 calls; the reference SDK budgets 800k compute units. */
export const COMPUTE_UNITS = 800_000;
export const TX_SIZE_LIMIT = 1232;

const DISC = { initialize: 0, advance: 1, withdraw: 2, close: 3 } as const;
const addr = getAddressEncoder();

export async function vaultAddress(walletId: Uint8Array): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({ programAddress: WINTERWALLET_PROGRAM, seeds: [SEED, walletId] });
  return pda;
}

export interface VaultAccount {
  id: Uint8Array;
  root: Uint8Array;
  bump: number;
}
export function decodeVault(data: Uint8Array): VaultAccount {
  if (data.length !== WALLET_ACCOUNT_LEN) throw new Error(`Not a vault account (${data.length} bytes)`);
  return { id: data.slice(0, 32), root: data.slice(32, 64), bump: data[64] };
}

function u64le(v: bigint) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, v, true);
  return b;
}
function cat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// ── top-level instructions ───────────────────────────────────────────────

/** Create the vault. The signature (over INITIALIZE_TAG, at position 0) proves the id; `nextRoot` is position 1. */
export function initializeIx(payer: Address, vault: Address, signature: Uint8Array, nextRoot: Uint8Array): Instruction {
  if (signature.length !== SIGNATURE_LEN || nextRoot.length !== 32) throw new Error("Bad initialize arguments");
  return {
    programAddress: WINTERWALLET_PROGRAM,
    accounts: [
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: vault, role: AccountRole.WRITABLE },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
    ],
    data: cat(new Uint8Array([DISC.initialize]), signature, nextRoot),
  };
}

/** Plain SOL transfer into the vault. Deposits need no vault signature: anyone can add funds. */
export function depositIx(from: Address, vault: Address, lamports: bigint): Instruction {
  const data = new Uint8Array(12);
  new DataView(data.buffer).setUint32(0, 2, true);
  data.set(u64le(lamports), 4);
  return {
    programAddress: SYSTEM_PROGRAM,
    accounts: [
      { address: from, role: AccountRole.WRITABLE_SIGNER },
      { address: vault, role: AccountRole.WRITABLE },
    ],
    data,
  };
}

export function computeBudgetIx(units = COMPUTE_UNITS): Instruction {
  const data = new Uint8Array(5);
  data[0] = 2;
  new DataView(data.buffer).setUint32(1, units, true);
  return { programAddress: COMPUTE_BUDGET_PROGRAM, accounts: [], data };
}

// ── inner instructions (run by the vault itself inside an Advance) ────────

export interface Inner {
  program: Address;
  accounts: { address: Address; writable: boolean }[];
  data: Uint8Array;
}
export const withdrawInner = (vault: Address, receiver: Address, lamports: bigint): Inner => ({
  program: WINTERWALLET_PROGRAM,
  accounts: [
    { address: vault, writable: true },
    { address: receiver, writable: true },
  ],
  data: cat(new Uint8Array([DISC.withdraw]), u64le(lamports)),
});
export const closeInner = (vault: Address, receiver: Address): Inner => ({
  program: WINTERWALLET_PROGRAM,
  accounts: [
    { address: vault, writable: true },
    { address: receiver, writable: true },
  ],
  data: new Uint8Array([DISC.close]),
});

export interface AdvancePlan {
  /** Encoded inner instructions: [count u8] then per instruction [accounts u8][data len u16 LE][data]. */
  payload: Uint8Array;
  /** Accounts after the vault, in the exact order the signature commits to. */
  passthrough: { address: Address; writable: boolean }[];
}
export function planAdvance(inner: Inner[]): AdvancePlan {
  if (inner.length === 0 || inner.length > 255) throw new Error("Advance needs 1–255 inner instructions");
  const passthrough: AdvancePlan["passthrough"] = [];
  const chunks: Uint8Array[] = [new Uint8Array([inner.length])];
  for (const ix of inner) {
    if (ix.accounts.length > 16) throw new Error("Too many accounts in an inner instruction");
    passthrough.push({ address: ix.program, writable: false });
    for (const a of ix.accounts) passthrough.push({ address: a.address, writable: a.writable });
    const head = new Uint8Array(3);
    head[0] = ix.accounts.length;
    new DataView(head.buffer).setUint16(1, ix.data.length, true);
    chunks.push(head, ix.data);
  }
  return { payload: cat(...chunks), passthrough };
}

/** What the vault's one-time signature commits to: this vault, this step, the next key, these accounts, this payload. */
export function advanceParts(id: Uint8Array, currentRoot: Uint8Array, newRoot: Uint8Array, plan: AdvancePlan): Uint8Array[] {
  return [ADVANCE_TAG, id, currentRoot, newRoot, ...plan.passthrough.map((a) => new Uint8Array(addr.encode(a.address))), plan.payload];
}

export function advanceIx(vault: Address, signature: Uint8Array, newRoot: Uint8Array, plan: AdvancePlan): Instruction {
  if (signature.length !== SIGNATURE_LEN || newRoot.length !== 32) throw new Error("Bad advance arguments");
  return {
    programAddress: WINTERWALLET_PROGRAM,
    accounts: [
      { address: vault, role: AccountRole.WRITABLE },
      ...plan.passthrough.map((a) => ({ address: a.address, role: a.writable ? AccountRole.WRITABLE : AccountRole.READONLY })),
    ],
    data: cat(new Uint8Array([DISC.advance]), signature, newRoot, plan.payload),
  };
}

/** Compile an unsigned legacy transaction (the fee payer signs it with their normal wallet). */
export function compile(payer: Address, instructions: Instruction[], blockhash: { blockhash: string; lastValidBlockHeight: bigint }) {
  return compileTransaction(
    pipe(
      createTransactionMessage({ version: "legacy" }),
      (m) => setTransactionMessageFeePayer(payer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash as Parameters<typeof setTransactionMessageLifetimeUsingBlockhash>[0], m),
      (m) => appendTransactionMessageInstructions(instructions, m),
    ),
  );
}

export const addressFromBytes = (b: Uint8Array) => getAddressDecoder().decode(b);

// ── SPL tokens (USDC and friends) ────────────────────────────────────────
// The vault holds tokens in the associated token account (ATA) owned by its PDA. Deposits are plain token
// transfers into it; withdrawals are Advance-wrapped transfers the vault signs for with its one-time key.

/** The associated token account of `owner` for `mint` (classic SPL Token program). Works for PDA owners too. */
export async function ataOf(owner: Address, mint: Address): Promise<Address> {
  const [a] = await getProgramDerivedAddress({ programAddress: ATA_PROGRAM, seeds: [addr.encode(owner), addr.encode(TOKEN_PROGRAM), addr.encode(mint)] });
  return a;
}

/** Create `owner`'s ATA for `mint` if it doesn't exist yet (no-op otherwise). `payer` funds its rent. */
export function createAtaIdempotentIx(payer: Address, ata: Address, owner: Address, mint: Address): Instruction {
  return {
    programAddress: ATA_PROGRAM,
    accounts: [
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: ata, role: AccountRole.WRITABLE },
      { address: owner, role: AccountRole.READONLY },
      { address: mint, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
      { address: TOKEN_PROGRAM, role: AccountRole.READONLY },
    ],
    data: new Uint8Array([1]),
  };
}

/** A token transfer signed by a normal wallet (deposits into the vault). */
export function tokenTransferIx(source: Address, destination: Address, authority: Address, amount: bigint): Instruction {
  return {
    programAddress: TOKEN_PROGRAM,
    accounts: [
      { address: source, role: AccountRole.WRITABLE },
      { address: destination, role: AccountRole.WRITABLE },
      { address: authority, role: AccountRole.READONLY_SIGNER },
    ],
    data: cat(new Uint8Array([3]), u64le(amount)),
  };
}

/** A token transfer out of the vault, run by the vault inside an Advance (the program signs as the PDA). */
export const tokenTransferInner = (vaultAta: Address, destination: Address, vault: Address, amount: bigint): Inner => ({
  program: TOKEN_PROGRAM,
  accounts: [
    { address: vaultAta, writable: true },
    { address: destination, writable: true },
    { address: vault, writable: false },
  ],
  data: cat(new Uint8Array([3]), u64le(amount)),
});

/** Close an empty vault token account, returning its rent to `destination`. Runs inside an Advance. */
export const closeTokenAccountInner = (vaultAta: Address, destination: Address, vault: Address): Inner => ({
  program: TOKEN_PROGRAM,
  accounts: [
    { address: vaultAta, writable: true },
    { address: destination, writable: true },
    { address: vault, writable: false },
  ],
  data: new Uint8Array([9]),
});

/** Amount held by an SPL token account (u64 at byte 64). */
export function decodeTokenAmount(data: Uint8Array): bigint {
  if (data.length < 72) throw new Error("Not a token account");
  return new DataView(data.buffer, data.byteOffset + 64, 8).getBigUint64(0, true);
}
