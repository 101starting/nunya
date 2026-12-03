/**
 * The UI talks to this interface only. The Helius implementation lives in
 * ./helius.ts and is loaded on demand, so the SDK (and its WASM hasher) never
 * blocks the landing page.
 */

export type TxStage =
  | "preparing"
  | "proving"
  | "awaiting-signature"
  | "broadcasting"
  | "confirming"
  | "syncing";

export interface TxResult {
  signature: string;
  slot: bigint;
}

export interface AssetBalance {
  mint: string;
  symbol: string;
  decimals: number;
  amount: bigint;
  /** How many encrypted notes (UTXOs) hold this balance. Many small notes make big sends fail until merged. */
  notes: number;
}

/** Notes combined by one merge transaction (SDK MERGE_INPUT_COUNT). */
export const MERGE_BATCH = 24;

export interface WalletBridge {
  address: string;
  publicKey: Uint8Array;
  signMessage: (message: Uint8Array) => Promise<Uint8Array>;
  signTransaction: (wire: Uint8Array) => Promise<Uint8Array>;
}

export type HistoryKind = "deposit" | "privateTransfer" | "ringEntry" | "publicWithdrawal" | "split" | "merge";
export type HistoryDirection = "inbound" | "outbound" | "selfTransfer";

/** One decrypted row of private history. Exists only after the transaction landed and was indexed. */
export interface HistoryRow {
  id: string;
  signature: string;
  slot: bigint;
  kind: HistoryKind;
  direction: HistoryDirection;
  mint: string;
  symbol: string;
  decimals: number;
  amount: bigint;
  /** Hex of the counterparty's X25519 viewing key, when the protocol exposes it to us. */
  counterpartyKey?: string;
}

export interface Payment {
  recipient: string;
  amount: bigint;
}

/** Max outputs in one confidential multi-transfer (SDK limit). */
export const MAX_BATCH = 15;

export interface PrivacyEngine {
  readonly network: "devnet" | "mainnet";
  /** Ask the wallet to sign the derivation message and derive shielded keys in memory. */
  unlock(): Promise<void>;
  readonly unlocked: boolean;
  /** Pull encrypted state from the indexer and decrypt locally. */
  sync(requireSlot?: bigint): Promise<void>;
  privateBalances(): AssetBalance[];
  history(): HistoryRow[];
  publicSolBalance(): Promise<bigint>;
  /** Public SPL balance in base units (0 when the token account doesn't exist). */
  publicTokenBalance(mint: string): Promise<bigint>;
  decimalsOf(mint: string): Promise<number>;
  blockTime(slot: bigint): Promise<number | null>;
  isRegistered(owner: string): Promise<boolean>;
  register(onStage: (s: TxStage) => void): Promise<TxResult | null>;
  deposit(p: { mint: string; amount: bigint }, onStage: (s: TxStage) => void): Promise<TxResult>;
  transfer(p: { recipient: string; mint: string; amount: bigint }, onStage: (s: TxStage) => void): Promise<TxResult>;
  multiTransfer(p: { mint: string; payments: Payment[] }, onStage: (s: TxStage) => void): Promise<TxResult>;
  withdraw(p: { recipient: string; mint: string; amount: bigint }, onStage: (s: TxStage) => void): Promise<TxResult>;
  /** Combine up to MERGE_BATCH of the smallest notes of an asset into one. The balance doesn't change. */
  merge(p: { mint: string }, onStage: (s: TxStage) => void): Promise<TxResult>;
  destroy(): void;
}

/** How the Privacy Rings SDK identifies native SOL (its `SOL_MINT`) — not the wrapped-SOL mint. */
export const SOL_MINT_ADDRESS = "11111111111111111111111111111111";
/** Legacy id we used before matching the SDK; still mapped for old saved data. */
export const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";

/** Map SDK / wallet / RPC failures to one honest sentence. */
export function explainError(e: unknown): string {
  const code = (e as { code?: unknown })?.code;
  const causeCode = (e as { causeCode?: unknown })?.causeCode;
  const name = (e as { name?: string })?.name;
  const msg = e instanceof Error ? e.message : String(e);
  if (name === "WalletRejectedError") return "You declined in your wallet. Nothing was sent.";
  // Quantum vault errors are already written for people.
  if (name === "VaultError" || name === "VaultTxError" || name === "OneTimeKeyError") return msg;
  const c = String(code ?? "") + " " + String(causeCode ?? "");
  const table: [RegExp, string][] = [
    [/WALLET_INSUFFICIENT_BALANCE/, "Not enough private balance for that amount."],
    [/WALLET_RECIPIENT_NOT_REGISTERED/, "That address has no private wallet. Use “Withdraw to public” instead."],
    [/WALLET_TOO_MANY_INPUTS/, "Your private balance is split across too many small notes for one transaction. Use Merge on the Overview, then retry."],
    [/WALLET_NOTHING_TO_MERGE/, "Nothing to merge — this balance is already in one note."],
    [/WALLET_USER_REGISTRY_RECORD_NOT_FOUND/, "Register your private wallet (on Receive) before merging."],
    [/WALLET_MERGE_ENCRYPTION_SCHEME_UNSUPPORTED/, "Merging needs a one-time setup on your private wallet. Try Merge again to approve it."],
    [/WALLET_INVALID_ADDRESS/, "That isn't a valid Solana address."],
    [/WALLET_INVALID_AMOUNT/, "That amount isn't valid."],
    [/WALLET_USER_RECORD_KEYS_MISMATCH|WALLET_REGISTERED_KEYPAIR_MISMATCH/, "This address is registered with different private keys. Was it registered from another app or wallet?"],
    [/WALLET_UNRESOLVED_ASSET/, "That asset isn't registered with Solana Privacy Rings."],
    [/WALLET_SYNC/, "Couldn't sync your private balance from the indexer. Try again in a moment."],
    [/CLIENT_PROVER|PROVER|TEE|ATTEST/i, "The prover didn't respond or failed attestation. Nothing was sent; it's safe to retry."],
    [/CLIENT_RPC/, "The Solana RPC rejected or timed out on the request."],
    [/KEYPAIR|DERIVATION|SIGNATURE/i, "Your wallet signed a different message than the derivation spec requires. This wallet isn't supported for private keys yet."],
  ];
  if (/\b401\b|unauthori[sz]ed/i.test(msg + " " + JSON.stringify((e as { details?: unknown })?.details ?? ""))) return "Helius rejected this deployment's API key.";
  for (const [re, text] of table) if (re.test(c)) return text;
  if (/HELIUS_NOT_CONFIGURED|503/.test(msg)) return "Private transactions are disabled: this deployment has no Helius API key.";
  if (/insufficient|0x1\b|lamports/i.test(msg)) return "Not enough SOL to cover this transaction and its fee.";
  if (/blockhash/i.test(msg)) return "The transaction expired before it landed. Safe to retry.";
  if (/version|v1|unsupported transaction/i.test(msg)) return "Your wallet couldn't parse this transaction format (Solana v1 transactions are required).";
  return msg.length > 180 ? msg.slice(0, 180) + "…" : msg || "Something went wrong.";
}
