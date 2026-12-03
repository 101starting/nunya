/** Chain plumbing for the Quantum Vault: read accounts, send a transaction, wait for it to confirm. */
import {
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  type Address,
  type Instruction,
  type Rpc,
  type SolanaRpcApi,
  type Transaction,
} from "@solana/kit";
import type { VaultRpc } from "./vault.ts";
import { TX_SIZE_LIMIT, compile } from "./winterwallet.ts";

export type KitRpc = Rpc<SolanaRpcApi>;
export type VaultTxStage = "preparing" | "awaiting-signature" | "broadcasting" | "confirming";

export function vaultRpc(rpc: KitRpc): VaultRpc {
  return {
    async getAccount(address) {
      const { value } = await rpc.getAccountInfo(address, { encoding: "base64", commitment: "confirmed" }).send();
      if (!value) return null;
      const bin = atob(value.data[0]);
      return { owner: value.owner, lamports: BigInt(value.lamports), data: Uint8Array.from(bin, (c) => c.charCodeAt(0)) };
    },
    async rentExempt(bytes) {
      return BigInt(await rpc.getMinimumBalanceForRentExemption(BigInt(bytes), { commitment: "confirmed" }).send());
    },
    async hasHistory(address) {
      const sigs = await rpc.getSignaturesForAddress(address, { limit: 1, commitment: "confirmed" }).send();
      return sigs.length > 0;
    },
  };
}

export class VaultTxError extends Error {
  readonly signature?: string;
  /** True when we can't tell whether the transaction landed (it was broadcast, then we lost track). */
  readonly uncertain: boolean;
  /** Raw network/program detail, for logs and tests. Not shown to users. */
  readonly detail?: string;
  constructor(message: string, opts: { signature?: string; uncertain?: boolean; detail?: string } = {}) {
    super(message);
    this.name = "VaultTxError";
    this.signature = opts.signature;
    this.uncertain = opts.uncertain ?? false;
    this.detail = opts.detail;
  }
}

/**
 * Build, have the fee payer sign, broadcast and confirm.
 * `signWire` gets the unsigned wire transaction and returns it signed (the connected wallet does this).
 */
export async function sendVaultTx(
  rpc: KitRpc,
  payer: Address,
  instructions: Instruction[],
  signWire: (wire: Uint8Array) => Promise<Uint8Array>,
  onStage: (s: VaultTxStage) => void = () => {},
): Promise<{ signature: string; slot: bigint }> {
  onStage("preparing");
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const tx = compile(payer, instructions, blockhash);
  const wire = new Uint8Array(getTransactionEncoder().encode(tx));
  if (wire.length > TX_SIZE_LIMIT) throw new VaultTxError(`Transaction too large (${wire.length} bytes).`);

  onStage("awaiting-signature");
  const signed = getTransactionDecoder().decode(await signWire(wire)) as Transaction;
  if (!signed.signatures[payer]) throw new VaultTxError("The wallet returned an unsigned transaction.");
  const signature = getSignatureFromTransaction(signed);

  onStage("broadcasting");
  try {
    await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" }).send();
  } catch (e) {
    const detail = rawDetail(e);
    throw new VaultTxError(explain(detail), { detail });
  }

  onStage("confirming");
  for (;;) {
    await new Promise((r) => setTimeout(r, 1200));
    let status;
    try {
      status = (await rpc.getSignatureStatuses([signature]).send()).value[0];
    } catch {
      continue; // transient RPC error: keep waiting until the blockhash expires
    }
    if (status?.err) throw new VaultTxError("The network rejected the transaction.", { signature });
    if (status && (status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized")) return { signature, slot: BigInt(status.slot) };
    const height = await rpc.getBlockHeight({ commitment: "confirmed" }).send().catch(() => null);
    if (height !== null && height > blockhash.lastValidBlockHeight) {
      // Expired. One last look so we never report "failed" for something that landed.
      const last = (await rpc.getSignatureStatuses([signature], { searchTransactionHistory: true }).send().catch(() => null))?.value[0];
      if (last && !last.err && last.confirmationStatus) return { signature, slot: BigInt(last.slot) };
      throw new VaultTxError("The transaction expired before it confirmed. Nothing moved. Try again.", { signature });
    }
  }
}

function rawDetail(e: unknown): string {
  const safe = (v: unknown) => {
    try {
      return JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x)) ?? "";
    } catch {
      return "";
    }
  };
  if (!(e instanceof Error)) return String(e);
  const cause = (e as { cause?: unknown }).cause;
  return [e.message, safe((e as { context?: unknown }).context), cause instanceof Error ? rawDetail(cause) : safe(cause)].filter(Boolean).join(" | ");
}

function explain(text: string): string {
  if (/insufficient (funds|lamports)|Attempt to debit/i.test(text)) return "Not enough SOL in your wallet for this and the network fee.";
  if (/MissingRequiredSignature|missing required signature|custom program error|InvalidSeeds|invalid seeds/i.test(text)) return "The vault program rejected this — the vault's key has moved on. Refresh and try again.";
  if (/blockhash not found|block height exceeded/i.test(text)) return "The network was busy and the transaction expired. Nothing moved. Try again.";
  return "The network refused the transaction. Nothing moved.";
}
