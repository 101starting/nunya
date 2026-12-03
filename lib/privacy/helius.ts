"use client";

/**
 * Helius Privacy (Solana Privacy Rings) implementation of PrivacyEngine.
 *
 * - Keys: derived in the browser from the wallet's signature over the SDK's
 *   exact derivation message (`ed25519DerivationMessage`). Held in memory
 *   only, wiped on disconnect. Nothing is written to storage.
 * - Network: every request goes through /api/helius/* so the API key stays
 *   on the server.
 * - Signing: the SDK returns unsigned v1 transactions; the connected wallet
 *   signs them; we broadcast and confirm. No step is simulated.
 */

import {
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  getAddressEncoder,
  address as toAddress,
  type Address,
  type Transaction,
} from "@solana/kit";
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import type { SprClient } from "@heliuslabs/spr/client";
import type { LocalKeys, Wallet as SprWallet } from "@heliuslabs/spr";
import type { AssetBalance, HistoryRow, PrivacyEngine, TxResult, TxStage, WalletBridge } from "./engine";
import { MAX_BATCH, SOL_MINT_ADDRESS } from "./engine";
import { KNOWN_SYMBOLS } from "../assets";

type Net = "devnet" | "mainnet";

export function proxyFetch(net: Net): typeof fetch {
  const origin = window.location.origin;
  const rpcHost = `https://${net}.helius-rpc.com`;
  const policyHost = "https://d3gbdb0egjwcw9.cloudfront.net/tee-policy/";
  const rewrite = (raw: string) => {
    if (raw.startsWith(`${rpcHost}/v1/spr`)) {
      const u = new URL(raw);
      return `${origin}/api/helius/spr${u.pathname.slice("/v1/spr".length)}${u.search}`;
    }
    if (raw === rpcHost || raw.startsWith(`${rpcHost}/`) || raw.startsWith(`${rpcHost}?`)) {
      return `${origin}/api/helius/rpc`;
    }
    if (raw.startsWith(policyHost)) {
      return `${origin}/api/helius/tee-policy/${raw.slice(policyHost.length)}`;
    }
    return raw;
  };
  return (input, init) => {
    if (typeof input === "string") return fetch(rewrite(input), init);
    if (input instanceof URL) return fetch(rewrite(input.href), init);
    const next = rewrite(input.url);
    return fetch(next === input.url ? input : new Request(next, input), init);
  };
}

/** Registry lookup that needs no wallet: used to show payers the privacy mode before they connect. */
export async function isRegisteredReadonly(net: Net, addr: string): Promise<boolean> {
  const [sprClient, sprWallet] = await Promise.all([import("@heliuslabs/spr/client"), import("@heliuslabs/spr/wallet")]);
  const host = `https://${net}.helius-rpc.com`;
  const client = new sprClient.SprClient({
    solanaRpcUrl: `${host}/`,
    indexerUrl: `${host}/v1/spr`,
    proverUrl: `${host}/v1/spr`,
    proverTee: sprClient.SignedTeePolicy.forNetwork(net),
    fetch: proxyFetch(net),
  });
  return sprWallet.isWalletRegistered({ rpc: client, owner: toAddress(addr) });
}

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export async function createHeliusEngine(net: Net, bridge: WalletBridge): Promise<PrivacyEngine> {
  const [spr, sprClient, sprKeypair, sprWallet] = await Promise.all([
    import("@heliuslabs/spr"),
    import("@heliuslabs/spr/client"),
    import("@heliuslabs/spr/keypair"),
    import("@heliuslabs/spr/wallet"),
  ]);
  await sprWallet.initializePoseidon();

  const host = `https://${net}.helius-rpc.com`;
  const client: SprClient = new sprClient.SprClient({
    solanaRpcUrl: `${host}/`,
    indexerUrl: `${host}/v1/spr`,
    proverUrl: `${host}/v1/spr`,
    proverTee: sprClient.SignedTeePolicy.forNetwork(net),
    fetch: proxyFetch(net),
    commitment: "confirmed",
  });

  const owner = toAddress(bridge.address) as Address;
  let keys: LocalKeys | null = null;
  let wallet: SprWallet | null = null;
  const metadata = new spr.AssetMetadataCache(client);
  const decimalsByMint = new Map<string, number>([[SOL_MINT_ADDRESS, 9]]);
  const blockTimes = new Map<string, number | null>();
  let balances: AssetBalance[] = [];
  let rows: HistoryRow[] = [];
  let busy = false;

  const symbolOf = (mint: string) => KNOWN_SYMBOLS[mint] ?? `${mint.slice(0, 4)}…${mint.slice(-4)}`;

  async function decimalsOf(mint: string) {
    const known = decimalsByMint.get(mint);
    if (known !== undefined) return known;
    const d = (await metadata.get(toAddress(mint))).decimals;
    decimalsByMint.set(mint, d);
    return d;
  }

  function requireReady() {
    if (!keys || !wallet) throw new Error("Unlock your private wallet first.");
    return { keys, wallet };
  }

  async function lock<T>(fn: () => Promise<T>): Promise<T> {
    if (busy) throw new Error("Another private transaction is in progress.");
    busy = true;
    try {
      return await fn();
    } finally {
      busy = false;
    }
  }

  async function ata(mint: string) {
    const [addr] = await findAssociatedTokenPda({ owner, mint: toAddress(mint), tokenProgram: TOKEN_PROGRAM_ADDRESS });
    return addr;
  }

  async function submit(tx: Transaction, onStage: (s: TxStage) => void): Promise<TxResult> {
    onStage("awaiting-signature");
    const wire = new Uint8Array(getTransactionEncoder().encode(tx));
    const signedWire = await bridge.signTransaction(wire);
    const signed = getTransactionDecoder().decode(signedWire) as Transaction;
    if (!signed.signatures[owner]) throw new Error("The wallet returned an unsigned transaction.");
    onStage("broadcasting");
    const signature = getSignatureFromTransaction(signed);
    await client.solanaRpc
      .sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" })
      .send();
    onStage("confirming");
    const slot = await client.confirmTransaction(signature);
    return { signature, slot };
  }

  async function sync(requireSlot?: bigint) {
    const { keys, wallet } = requireReady();
    await spr.syncWallet({ client, wallet, keys, ...(requireSlot !== undefined ? { config: { requireSlot } } : {}) });

    const out: AssetBalance[] = [];
    for (const b of spr.getPrivateTokenBalances(wallet)) {
      const decimals = await decimalsOf(b.mint).catch(() => 0);
      out.push({ mint: b.mint, symbol: symbolOf(b.mint), decimals, amount: b.amount, notes: wallet.balance(toAddress(b.mint)).utxos.length });
    }
    if (!out.some((b) => b.mint === SOL_MINT_ADDRESS)) out.unshift({ mint: SOL_MINT_ADDRESS, symbol: "SOL", decimals: 9, amount: 0n, notes: 0 });
    balances = out;

    const hist: HistoryRow[] = [];
    for (const t of spr.getPrivateTransactions(wallet)) {
      const decimals = await decimalsOf(t.asset).catch(() => 0);
      hist.push({
        id: `${t.id.signature}:${t.id.index}`,
        signature: t.id.signature,
        slot: t.id.slot,
        kind: t.kind,
        direction: t.direction,
        mint: t.asset,
        symbol: symbolOf(t.asset),
        decimals,
        amount: t.amount,
        ...(t.counterpartyViewingPublicKey ? { counterpartyKey: toHex(t.counterpartyViewingPublicKey.toBytes()) } : {}),
      });
    }
    hist.sort((a, b) => (a.slot === b.slot ? 0 : a.slot > b.slot ? -1 : 1));
    rows = hist;
  }

  /** Every builder that moves private funds re-syncs afterwards, so the next spend sees fresh UTXOs. */
  async function settle(res: TxResult, onStage: (s: TxStage) => void) {
    onStage("syncing");
    await sync(res.slot).catch(() => {});
    return res;
  }

  return {
    network: net,
    get unlocked() {
      return keys !== null;
    },

    async unlock() {
      if (keys) return;
      const pub = new Uint8Array(getAddressEncoder().encode(owner));
      const message = sprKeypair.ed25519DerivationMessage(pub as Parameters<typeof sprKeypair.ed25519DerivationMessage>[0]);
      const signature = await bridge.signMessage(message);
      // Verifies the signature against the exact derivation bytes, then derives
      // nullifier + viewing keys. Throws if the wallet signed anything else.
      keys = spr.LocalKeys.fromDerivationSeed({ solanaPublicKey: owner, derivationSeed: signature }, client.proofService);
      signature.fill(0);
      wallet = new spr.Wallet({ identity: keys.address() });
    },

    sync,
    privateBalances: () => balances,
    history: () => rows,
    decimalsOf,

    async publicSolBalance() {
      return client.getBalance(owner);
    },

    async publicTokenBalance(mint) {
      if (mint === SOL_MINT_ADDRESS) return client.getBalance(owner);
      try {
        const res = await client.solanaRpc.getTokenAccountBalance(await ata(mint)).send();
        return BigInt(res.value.amount);
      } catch {
        return 0n; // no token account yet
      }
    },

    async blockTime(slot) {
      const k = slot.toString();
      if (blockTimes.has(k)) return blockTimes.get(k)!;
      try {
        const t = await client.solanaRpc.getBlockTime(slot).send();
        const v = t === null ? null : Number(t);
        blockTimes.set(k, v);
        return v;
      } catch {
        return null;
      }
    },

    async isRegistered(addr: string) {
      return sprWallet.isWalletRegistered({ rpc: client, owner: toAddress(addr) });
    },

    register(onStage) {
      return lock(async () => {
        const { keys } = requireReady();
        onStage("preparing");
        const tx = await spr.buildRegistrationTransaction({ client, owner, address: keys.address() });
        if (!tx) return null;
        return submit(tx, onStage);
      });
    },

    deposit({ mint, amount }, onStage) {
      return lock(async () => {
        const { keys } = requireReady();
        onStage("preparing");
        const tx = await spr.buildDepositTransaction({
          client,
          feePayer: owner,
          recipient: keys.address(),
          amount,
          ...(mint === SOL_MINT_ADDRESS ? {} : { asset: toAddress(mint), splTokenAccount: await ata(mint) }),
        });
        return settle(await submit(tx, onStage), onStage);
      });
    },

    transfer({ recipient, mint, amount }, onStage) {
      return lock(async () => {
        const { keys, wallet } = requireReady();
        onStage("proving");
        const tx = await spr.buildTransferTransaction({
          client,
          wallet,
          keys,
          feePayer: owner,
          recipient: toAddress(recipient),
          amount,
          ...(mint === SOL_MINT_ADDRESS ? {} : { asset: toAddress(mint) }),
        });
        return settle(await submit(tx, onStage), onStage);
      });
    },

    multiTransfer({ mint, payments }, onStage) {
      return lock(async () => {
        const { keys, wallet } = requireReady();
        if (payments.length === 0 || payments.length > MAX_BATCH) throw new Error(`A batch holds 1–${MAX_BATCH} payments.`);
        onStage("proving");
        const tx = await spr.buildMultiTransferTransaction({
          client,
          wallet,
          keys,
          feePayer: owner,
          payments: payments.map((p) => ({ recipient: toAddress(p.recipient), amount: p.amount })),
          ...(mint === SOL_MINT_ADDRESS ? {} : { asset: toAddress(mint) }),
        });
        return settle(await submit(tx, onStage), onStage);
      });
    },

    withdraw({ recipient, mint, amount }, onStage) {
      return lock(async () => {
        const { keys, wallet } = requireReady();
        onStage("proving");
        const tx = await spr.buildWithdrawalTransaction({
          client,
          wallet,
          keys,
          feePayer: owner,
          recipient: toAddress(recipient),
          amount,
          ...(mint === SOL_MINT_ADDRESS ? {} : { asset: toAddress(mint) }),
        });
        return settle(await submit(tx, onStage), onStage);
      });
    },

    merge({ mint }, onStage) {
      return lock(async () => {
        const { keys, wallet } = requireReady();
        onStage("preparing");
        // Merging needs a one-time merge-encryption setting on the registry record.
        const record = await sprWallet.fetchUserRecord({ rpc: client, owner });
        if (!record) throw Object.assign(new Error("WALLET_USER_REGISTRY_RECORD_NOT_FOUND"), { code: "WALLET_USER_REGISTRY_RECORD_NOT_FOUND" });
        if (record.mergeEncryption !== spr.MergeEncryptionScheme.PoseidonCtrV1) {
          const setup = await spr.buildSetMergeEncryptionTransaction({ client, owner, scheme: spr.MergeEncryptionScheme.PoseidonCtrV1 });
          await submit(setup, onStage);
          onStage("preparing");
        }
        onStage("proving");
        const tx = await spr.buildMergeTransaction({
          client,
          wallet,
          keys,
          feePayer: owner,
          ...(mint === SOL_MINT_ADDRESS ? {} : { asset: toAddress(mint) }),
        });
        return settle(await submit(tx, onStage), onStage);
      });
    },

    destroy() {
      keys?.destroy();
      keys = null;
      wallet = null;
      balances = [];
      rows = [];
    },
  };
}
