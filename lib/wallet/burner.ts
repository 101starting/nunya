"use client";

/**
 * Devnet burner wallet.
 *
 * A real Wallet Standard wallet backed by a throwaway Ed25519 key, so anyone
 * (and our end-to-end tests) can use NUNYA on devnet without installing a
 * wallet. It signs exactly like an extension would: messages with the raw
 * key, transactions over their message bytes.
 *
 * Devnet only. The seed lives in sessionStorage for this tab and is gone when
 * the tab closes. Never send real funds to it.
 */

import {
  createKeyPairFromPrivateKeyBytes,
  getAddressFromPublicKey,
  getAddressEncoder,
  getTransactionDecoder,
  getTransactionEncoder,
  partiallySignTransaction,
  signBytes,
  type Transaction,
} from "@solana/kit";
import { NETWORK } from "@/lib/config";

export const BURNER_NAME = "NUNYA Burner";
const STORAGE = "nunya:burner-seed";
const ICON =
  "data:image/svg+xml;base64," +
  (typeof btoa === "function"
    ? btoa(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0b0d0c"/><path d="M8 17 Q16 25 24 17" fill="none" stroke="#C6FF4A" stroke-width="2.2" stroke-linecap="round"/><circle cx="16" cy="10" r="2.4" fill="#ff6b5a"/></svg>`,
      )
    : "");

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (h: string) => new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));

export const burnerAvailable = () => NETWORK === "devnet" && typeof window !== "undefined" && typeof crypto?.subtle !== "undefined";

export function hasBurner() {
  try {
    return Boolean(sessionStorage.getItem(STORAGE));
  } catch {
    return false;
  }
}

export function forgetBurner() {
  try {
    sessionStorage.removeItem(STORAGE);
  } catch {}
}

let registered = false;

/** Creates (or restores) the burner and registers it with the Wallet Standard. Returns its address. */
export async function enableBurner(): Promise<string> {
  if (!burnerAvailable()) throw new Error("The burner wallet is devnet-only.");
  let hex = sessionStorage.getItem(STORAGE);
  if (!hex) {
    hex = toHex(crypto.getRandomValues(new Uint8Array(32)));
    sessionStorage.setItem(STORAGE, hex);
  }
  const keyPair = await createKeyPairFromPrivateKeyBytes(fromHex(hex));
  const address = await getAddressFromPublicKey(keyPair.publicKey);
  if (registered) return address;

  const publicKey = new Uint8Array(getAddressEncoder().encode(address));
  const account = {
    address,
    publicKey,
    chains: ["solana:devnet"] as const,
    features: ["solana:signMessage", "solana:signTransaction"] as const,
  };
  const listeners = new Set<(p: { accounts?: readonly unknown[] }) => void>();

  const wallet = {
    version: "1.0.0" as const,
    name: BURNER_NAME,
    icon: ICON as `data:image/svg+xml;base64,${string}`,
    chains: ["solana:devnet"] as const,
    get accounts() {
      return [account];
    },
    features: {
      "standard:connect": { version: "1.0.0", connect: async () => ({ accounts: [account] }) },
      "standard:disconnect": { version: "1.0.0", disconnect: async () => {} },
      "standard:events": {
        version: "1.0.0",
        on: (_e: "change", l: (p: { accounts?: readonly unknown[] }) => void) => {
          listeners.add(l);
          return () => listeners.delete(l);
        },
      },
      "solana:signMessage": {
        version: "1.0.0",
        signMessage: async (...inputs: { message: Uint8Array }[]) =>
          Promise.all(inputs.map(async ({ message }) => ({ signedMessage: message, signature: new Uint8Array(await signBytes(keyPair.privateKey, message)) }))),
      },
      "solana:signTransaction": {
        version: "1.0.0",
        supportedTransactionVersions: ["legacy", 0] as const,
        signTransaction: async (...inputs: { transaction: Uint8Array }[]) =>
          Promise.all(
            inputs.map(async ({ transaction }) => {
              const tx = getTransactionDecoder().decode(transaction) as Transaction;
              const signed = await partiallySignTransaction([keyPair], tx);
              return { signedTransaction: new Uint8Array(getTransactionEncoder().encode(signed)) };
            }),
          ),
      },
    },
  };

  window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: ({ register }: { register: (w: unknown) => void }) => register(wallet) }));
  registered = true;
  return address;
}

export const FAUCETS = { solana: "https://faucet.solana.com", helius: "https://www.helius.dev/docs/rpc/devnet-sol" } as const;

export class FaucetUnavailableError extends Error {
  constructor() {
    super("Airdrops are rate-limited or switched off right now. Use the web faucet instead.");
    this.name = "FaucetUnavailableError";
  }
}

/**
 * Asks for devnet SOL: first through our Helius proxy, then Solana's public
 * RPC (which currently answers 410 Gone). Failures are reported, never hidden.
 */
export async function requestDevnetAirdrop(address: string, sol = 1): Promise<string> {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "requestAirdrop", params: [address, sol * 1_000_000_000] });
  for (const url of ["/api/helius/rpc", "https://api.devnet.solana.com"]) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body });
      if (!r.ok) continue;
      const j = await r.json();
      if (typeof j.result === "string") return j.result;
    } catch {}
  }
  throw new FaucetUnavailableError();
}
