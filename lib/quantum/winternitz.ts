/**
 * Winternitz one-time signatures (hash-based, so not breakable by Shor's algorithm).
 *
 * A byte-for-byte port of Blueshift's `winterwallet-core` (Rust), the scheme the on-chain
 * WinterWallet program verifies. Proven against their published fixtures in tests/quantum.test.ts.
 *
 *   mnemonic ──PBKDF2──▶ seed ──HMAC-SHA512("Winternitz seed")──▶ master
 *   master / wallet' / parent' / child' / {0..N+1}'   → N message scalars + 2 checksum scalars
 *   public key  = each scalar hashed 255 times (SHA-256)
 *   root        = Merkle root of the 24 public scalars
 *   signature   = scalar i hashed `digest[i]` times (the verifier finishes the chain to 255)
 *
 * ONE-TIME: a position may sign exactly one message. Signing two different messages at the
 * same position leaks enough of the key to forge. Callers must go through vault.ts, which
 * only signs at the position the chain currently expects and pins the message per position.
 */
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { hmac } from "@noble/hashes/hmac.js";
import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

/** Message scalars. The program fixes this at 22 (176-bit message digest). */
export const N = 22;
export const TOTAL = N + 2;
export const SIGNATURE_LEN = TOTAL * 32; // 768

export interface Position {
  wallet: number;
  parent: number;
  child: number;
}

const HARDENED = 0x80000000;
const MAGIC = new TextEncoder().encode("Winternitz seed");

export const newMnemonic = () => generateMnemonic(wordlist, 256); // 24 words
export const isMnemonic = (m: string) => validateMnemonic(normalize(m), wordlist);
export const normalize = (m: string) => m.trim().toLowerCase().split(/\s+/).join(" ");

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** SHA-256 applied `iters` times. */
function chain(seed: Uint8Array, iters: number): Uint8Array {
  let cur = seed;
  for (let i = 0; i < iters; i++) cur = sha256(cur);
  return cur;
}

function deriveChild(key: Uint8Array, chainCode: Uint8Array, index: number): [Uint8Array, Uint8Array] {
  const idx = new Uint8Array(4);
  new DataView(idx.buffer).setUint32(0, (index | HARDENED) >>> 0, false);
  const i = hmac(sha512, chainCode, concat([new Uint8Array([0]), key, idx]));
  return [i.slice(0, 32), i.slice(32)];
}

const LEAF = new Uint8Array([0]);
const NODE = new Uint8Array([1]);

/** Merkle root over the 24 public scalars (leaf/node domain tags, odd nodes paired with themselves). */
export function merklize(pubScalars: Uint8Array[]): Uint8Array {
  let level: Uint8Array[] = pubScalars.map((s) => sha256(concat([LEAF, s])));
  while (level.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(sha256(concat([NODE, level[i], level[i + 1] ?? level[i]])));
    level = next;
  }
  return level[0];
}

/** The digest the scheme signs: SHA-256 over the concatenated parts, truncated to N bytes. */
export function digestOf(parts: Uint8Array[]): Uint8Array {
  return sha256(concat(parts)).slice(0, N);
}
/** Full SHA-256 of the same preimage (used to identify a signed message). */
export const fullDigest = (parts: Uint8Array[]) => sha256(concat(parts));

function checksumBytes(digest: Uint8Array): [number, number] {
  let sum = 0;
  for (let i = 0; i < N; i++) sum += 255 - digest[i];
  return [(sum >> 8) & 0xff, sum & 0xff];
}

/**
 * The secret material for one vault (one mnemonic + wallet index), held in memory.
 * Roots are public and cached; secrets are re-derived per use and wiped. Call wipe() when done.
 */
export class Keyring {
  readonly wallet: number;
  private k: Uint8Array;
  private c: Uint8Array;
  private roots = new Map<string, Uint8Array>();

  constructor(mnemonic: string, wallet = 0) {
    const m = normalize(mnemonic);
    if (!validateMnemonic(m, wordlist)) throw new Error("Invalid recovery phrase");
    const seed = mnemonicToSeedSync(m);
    const master = hmac(sha512, MAGIC, seed);
    const [k, c] = deriveChild(master.slice(0, 32), master.slice(32), wallet);
    seed.fill(0);
    master.fill(0);
    this.wallet = wallet;
    this.k = k;
    this.c = c;
  }

  /** Secret scalars at (parent, child): N message scalars, then 2 checksum scalars. */
  private secret(child: number, parent: number): Uint8Array[] {
    let [k, c] = deriveChild(this.k, this.c, parent);
    [k, c] = deriveChild(k, c, child);
    const out: Uint8Array[] = [];
    for (let i = 0; i < TOTAL; i++) out.push(deriveChild(k, c, i)[0]);
    k.fill(0);
    c.fill(0);
    return out;
  }

  /** The 32-byte root (public commitment) for a position. Safe to compute any number of times. */
  rootAt(child: number, parent = 0): Uint8Array {
    const key = parent + ":" + child;
    let r = this.roots.get(key);
    if (!r) {
      const sk = this.secret(child, parent);
      r = merklize(sk.map((x) => chain(x, 255)));
      sk.forEach((x) => x.fill(0));
      this.roots.set(key, r);
    }
    return r;
  }

  /**
   * Sign `parts` with the key at a position. ONE-TIME — see the file header.
   * Returns the 768-byte signature (22 message scalars, then 2 checksum scalars).
   */
  sign(child: number, parts: Uint8Array[], parent = 0): Uint8Array {
    const sk = this.secret(child, parent);
    const d = digestOf(parts);
    const [c0, c1] = checksumBytes(d);
    const sig = new Uint8Array(SIGNATURE_LEN);
    for (let i = 0; i < N; i++) sig.set(chain(sk[i], d[i]), i * 32);
    sig.set(chain(sk[N], c0), N * 32);
    sig.set(chain(sk[N + 1], c1), (N + 1) * 32);
    sk.forEach((x) => x.fill(0));
    return sig;
  }

  wipe() {
    this.k.fill(0);
    this.c.fill(0);
    this.roots.clear();
  }
}

export function rootAt(mnemonic: string, pos: Position): Uint8Array {
  const kr = new Keyring(mnemonic, pos.wallet);
  const r = kr.rootAt(pos.child, pos.parent);
  kr.wipe();
  return r;
}
export function signAt(mnemonic: string, pos: Position, parts: Uint8Array[]): Uint8Array {
  const kr = new Keyring(mnemonic, pos.wallet);
  const sig = kr.sign(pos.child, parts, pos.parent);
  kr.wipe();
  return sig;
}

/** Recover the root a signature commits to for `parts` — what the on-chain program does. */
export function recoverRoot(signature: Uint8Array, parts: Uint8Array[]): Uint8Array {
  if (signature.length !== SIGNATURE_LEN) throw new Error("Bad signature length");
  const d = digestOf(parts);
  const [c0, c1] = checksumBytes(d);
  const pk: Uint8Array[] = [];
  for (let i = 0; i < N; i++) pk.push(chain(signature.subarray(i * 32, i * 32 + 32), 255 - d[i]));
  pk.push(chain(signature.subarray(N * 32, N * 32 + 32), 255 - c0));
  pk.push(chain(signature.subarray((N + 1) * 32, (N + 2) * 32), 255 - c1));
  return merklize(pk);
}

export const verify = (signature: Uint8Array, parts: Uint8Array[], root: Uint8Array) => bytesEqual(recoverRoot(signature, parts), root);

export function bytesEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a[i] ^ b[i];
  return x === 0;
}
export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export const fromHex = (h: string) => Uint8Array.from(h.match(/.{2}/g) ?? [], (x) => parseInt(x, 16));
