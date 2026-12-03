/**
 * Quantum Vault — safe operations on top of the WinterWallet program.
 *
 * Rules this file enforces, because a one-time key forgives nothing:
 *  1. Only ever sign at the position the CHAIN says is current (found by matching the on-chain root
 *     against roots derived from the phrase). Local state is a hint, never the authority.
 *  2. Pin the message per position. If a spend was signed but didn't land, the same spend may be
 *     re-sent (same signature); a different message at that position is refused.
 *  3. Never create a vault at an address that has history. A closed vault's first keys are spent
 *     and its create-signature is public, so the next vault uses the next wallet index.
 *  4. Never deposit unless the on-chain root is one of ours. Creating and funding happen in one
 *     transaction, so a front-run create makes the whole transaction fail before any SOL moves.
 */
import type { Address, Instruction } from "@solana/kit";
import { Keyring, bytesEqual, fullDigest, toHex } from "./winternitz.ts";
import {
  COMPUTE_UNITS,
  INITIALIZE_TAG,
  SYSTEM_PROGRAM,
  TOKEN_PROGRAM,
  WALLET_ACCOUNT_LEN,
  ataOf,
  closeTokenAccountInner,
  createAtaIdempotentIx,
  decodeTokenAmount,
  tokenTransferIx,
  tokenTransferInner,
  WINTERWALLET_PROGRAM,
  advanceIx,
  advanceParts,
  closeInner,
  computeBudgetIx,
  decodeVault,
  depositIx,
  initializeIx,
  planAdvance,
  vaultAddress,
  withdrawInner,
  type Inner,
} from "./winterwallet.ts";

/** Minimal chain access, so this file is testable without a network. */
export interface VaultRpc {
  getAccount(address: Address): Promise<{ owner: string; lamports: bigint; data: Uint8Array } | null>;
  /** True if any transaction has ever touched this address. */
  hasHistory(address: Address): Promise<boolean>;
  /** Rent-exempt minimum for an account of `bytes` (it differs by network and can change). */
  rentExempt(bytes: number): Promise<bigint>;
}
/** Where pinned messages live (localStorage in the browser). */
export interface PinStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export type VaultState =
  /** No vault account yet. `used` = the address has history (a closed vault): never create here again. */
  | { kind: "empty"; lamports: bigint; used: boolean }
  /** A vault exists at our address but its key isn't ours (someone else initialised it). Never deposit. */
  | { kind: "foreign"; lamports: bigint }
  /** `reserve` is the rent the account must keep until it's closed; `spendable` is everything above it. */
  | { kind: "ready"; child: number; root: Uint8Array; lamports: bigint; spendable: bigint; reserve: bigint };

export interface PinnedOp {
  kind: "withdraw" | "close" | "withdraw-token";
  receiver: string;
  /** lamports for SOL, base units for tokens */
  lamports: string;
  mint?: string;
}

/** A token the vault can hold, and how much of it is there. */
export interface TokenHolding {
  mint: Address;
  /** the vault's associated token account for this mint */
  ata: Address;
  /** false until the first deposit creates the account */
  exists: boolean;
  amount: bigint;
}

export class OneTimeKeyError extends Error {
  readonly pinned: PinnedOp;
  constructor(pinned: PinnedOp) {
    super("This vault already signed a different spend at this step. Send that one first.");
    this.name = "OneTimeKeyError";
    this.pinned = pinned;
  }
}
export class VaultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VaultError";
  }
}

export const MAX_SCAN = 512;
const pinKey = (id: Uint8Array, child: number) => `nunya:qv:pin:${toHex(id)}:${child}`;
const hintKey = (id: Uint8Array) => `nunya:qv:pos:${toHex(id)}`;

export class Vault {
  readonly keyring: Keyring;
  readonly id: Uint8Array;
  readonly address: Address;
  private store: PinStore;

  private constructor(keyring: Keyring, id: Uint8Array, address: Address, store: PinStore) {
    this.keyring = keyring;
    this.id = id;
    this.address = address;
    this.store = store;
  }

  static async open(mnemonic: string, wallet: number, store: PinStore): Promise<Vault> {
    const keyring = new Keyring(mnemonic, wallet);
    const id = keyring.rootAt(0);
    return new Vault(keyring, id, await vaultAddress(id), store);
  }

  wipe() {
    this.keyring.wipe();
  }

  /** Read the chain and work out which one-time key is current. */
  async read(rpc: VaultRpc): Promise<VaultState> {
    const acct = await rpc.getAccount(this.address);
    if (!acct || acct.owner !== WINTERWALLET_PROGRAM) {
      if (acct && acct.owner !== SYSTEM_PROGRAM) throw new VaultError("The vault address is owned by an unexpected program.");
      return { kind: "empty", lamports: acct?.lamports ?? 0n, used: await rpc.hasHistory(this.address) };
    }
    const v = decodeVault(acct.data);
    if (!bytesEqual(v.id, this.id)) return { kind: "foreign", lamports: acct.lamports };
    const hint = Number(this.store.get(hintKey(this.id)) ?? "1");
    const order = [hint, ...Array.from({ length: MAX_SCAN }, (_, i) => i + 1).filter((i) => i !== hint)];
    for (const child of order) {
      if (child < 1 || child > MAX_SCAN) continue;
      if (bytesEqual(this.keyring.rootAt(child), v.root)) {
        this.store.set(hintKey(this.id), String(child));
        const reserve = await rpc.rentExempt(WALLET_ACCOUNT_LEN);
        const spendable = acct.lamports > reserve ? acct.lamports - reserve : 0n;
        return { kind: "ready", child, root: v.root, lamports: acct.lamports, spendable, reserve };
      }
    }
    return { kind: "foreign", lamports: acct.lamports };
  }

  /** The vault's token accounts for `mints`, read from the chain. */
  async tokens(rpc: VaultRpc, mints: Address[]): Promise<TokenHolding[]> {
    return Promise.all(
      mints.map(async (mint) => {
        const ata = await ataOf(this.address, mint);
        const acct = await rpc.getAccount(ata);
        if (!acct) return { mint, ata, exists: false, amount: 0n };
        if (acct.owner !== TOKEN_PROGRAM) throw new VaultError("The vault's token account is owned by an unexpected program.");
        return { mint, ata, exists: true, amount: decodeTokenAmount(acct.data) };
      }),
    );
  }

  /** Deposit tokens from `payer`'s own token account. Creates the vault's token account on first use. */
  async depositToken(payer: Address, state: VaultState, mint: Address, amount: bigint): Promise<Instruction[]> {
    if (state.kind !== "ready") throw new VaultError("Create the vault before depositing.");
    if (amount <= 0n) throw new VaultError("Enter more than zero.");
    const vaultAta = await ataOf(this.address, mint);
    return [createAtaIdempotentIx(payer, vaultAta, this.address, mint), tokenTransferIx(await ataOf(payer, mint), vaultAta, payer, amount)];
  }

  /**
   * Withdraw tokens to `receiver` (a wallet address). Their token account must exist first:
   * send `prepareReceiver` in its own transaction when it doesn't (it won't fit beside the vault signature).
   */
  async withdrawToken(state: VaultState, holding: TokenHolding, receiver: Address, amount: bigint): Promise<Instruction[]> {
    if (state.kind !== "ready") throw new VaultError("No vault to withdraw from.");
    if (amount <= 0n) throw new VaultError("Enter more than zero.");
    if (amount > holding.amount) throw new VaultError("More than the vault holds.");
    const dest = await ataOf(receiver, holding.mint);
    return this.spend(state, [tokenTransferInner(holding.ata, dest, this.address, amount)], { kind: "withdraw-token", receiver, lamports: amount.toString(), mint: holding.mint });
  }

  /** Create `receiver`'s token account for `mint` (idempotent), paid by `payer`. */
  async prepareReceiver(payer: Address, receiver: Address, mint: Address): Promise<Instruction[]> {
    return [createAtaIdempotentIx(payer, await ataOf(receiver, mint), receiver, mint)];
  }

  /** A spend that was signed at the current step but hasn't landed yet, if any. */
  pending(state: VaultState): PinnedOp | null {
    if (state.kind !== "ready") return null;
    const raw = this.store.get(pinKey(this.id, state.child));
    return raw ? (JSON.parse(raw).op as PinnedOp) : null;
  }

  /** Create the vault and (optionally) fund it, atomically. */
  create(payer: Address, state: VaultState, deposit: bigint): Instruction[] {
    if (state.kind !== "empty") throw new VaultError("This vault already exists.");
    if (state.used) throw new VaultError("This vault address was used and closed. Its first keys are spent — create a new vault instead.");
    if (deposit < 0n) throw new VaultError("Deposit can't be negative.");
    // Position 0 signs a fixed message, so re-signing it is always the same signature.
    const sig = this.keyring.sign(0, [INITIALIZE_TAG]);
    const ixs = [computeBudgetIx(COMPUTE_UNITS), initializeIx(payer, this.address, sig, this.keyring.rootAt(1))];
    if (deposit > 0n) ixs.push(depositIx(payer, this.address, deposit));
    return ixs;
  }

  /** Add SOL. Needs no vault signature, but we only allow it when the vault's key is provably ours. */
  deposit(payer: Address, state: VaultState, lamports: bigint): Instruction[] {
    if (state.kind !== "ready") throw new VaultError("Create the vault before depositing.");
    if (lamports <= 0n) throw new VaultError("Enter more than zero.");
    return [depositIx(payer, this.address, lamports)];
  }

  withdraw(state: VaultState, receiver: Address, lamports: bigint): Instruction[] {
    if (state.kind !== "ready") throw new VaultError("No vault to withdraw from.");
    if (lamports <= 0n) throw new VaultError("Enter more than zero.");
    if (lamports > state.spendable) throw new VaultError("More than the vault can release (a small reserve stays until you close it).");
    return this.spend(state, [withdrawInner(this.address, receiver, lamports)], { kind: "withdraw", receiver, lamports: lamports.toString() });
  }

  /** Sweep everything (including the reserve) to `receiver` and remove the vault. */
  /**
   * Sweep everything (including the reserve) to `receiver` and remove the vault. Token accounts must be empty;
   * they are closed in the same step and their rent goes to `receiver` too.
   */
  close(state: VaultState, receiver: Address, holdings: TokenHolding[] = []): Instruction[] {
    if (state.kind !== "ready") throw new VaultError("No vault to close.");
    if (receiver === this.address) throw new VaultError("The vault can't be its own receiver.");
    if (holdings.some((h) => h.amount > 0n)) throw new VaultError("Withdraw the vault's tokens first, then close it.");
    const inner = [...holdings.filter((h) => h.exists).map((h) => closeTokenAccountInner(h.ata, receiver, this.address)), closeInner(this.address, receiver)];
    return this.spend(state, inner, { kind: "close", receiver, lamports: state.lamports.toString() });
  }

  private spend(state: Extract<VaultState, { kind: "ready" }>, inner: Inner[], op: PinnedOp): Instruction[] {
    const plan = planAdvance(inner);
    const newRoot = this.keyring.rootAt(state.child + 1);
    const parts = advanceParts(this.id, state.root, newRoot, plan);
    const digest = toHex(fullDigest(parts));
    const key = pinKey(this.id, state.child);
    const prev = this.store.get(key);
    if (prev) {
      const p = JSON.parse(prev) as { digest: string; op: PinnedOp };
      if (p.digest !== digest) throw new OneTimeKeyError(p.op);
    } else {
      // Pin BEFORE the secret is touched: if we crash after signing, the pin is already there.
      this.store.set(key, JSON.stringify({ digest, op }));
      if (this.store.get(key) === null) throw new VaultError("Can't record this spend safely (storage is unavailable), so it wasn't signed.");
    }
    const sig = this.keyring.sign(state.child, parts);
    return [computeBudgetIx(COMPUTE_UNITS), advanceIx(this.address, sig, newRoot, plan)];
  }
}

/** In-memory pin store (tests, scripts). */
export function memoryStore(): PinStore {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
}
