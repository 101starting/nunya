"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import {
  StandardConnect,
  StandardDisconnect,
  StandardEvents,
  type StandardConnectFeature,
  type StandardDisconnectFeature,
  type StandardEventsFeature,
} from "@wallet-standard/features";
import {
  SolanaSignMessage,
  SolanaSignTransaction,
  type SolanaSignMessageFeature,
  type SolanaSignTransactionFeature,
} from "@solana/wallet-standard-features";
import { CHAIN } from "@/lib/config";
import { burnerAvailable, enableBurner, hasBurner } from "@/lib/wallet/burner";

/**
 * Minimal Wallet Standard integration. Every Solana wallet that implements the
 * standard (Phantom, Solflare, Backpack, ...) registers itself here. No
 * adapters, no fake connections: if no wallet is installed, we say so.
 */

export type WalletStatus = "idle" | "connecting" | "connected";

export interface DetectedWallet {
  name: string;
  icon: string;
  supportsChain: boolean;
  canSignMessage: boolean;
  canSignTransaction: boolean;
}

interface WalletContextValue {
  wallets: DetectedWallet[];
  status: WalletStatus;
  address: string | null;
  publicKey: Uint8Array | null;
  walletName: string | null;
  walletIcon: string | null;
  chainSupported: boolean;
  error: string | null;
  modalOpen: boolean;
  openModal: () => void;
  closeModal: () => void;
  connect: (name: string) => Promise<void>;
  disconnect: () => Promise<void>;
  signMessage: (message: Uint8Array) => Promise<Uint8Array>;
  signTransaction: (wireTransaction: Uint8Array) => Promise<Uint8Array>;
}

const WalletContext = createContext<WalletContextValue | null>(null);
const STORAGE_KEY = "nunya:last-wallet";

function isSolanaWallet(w: Wallet) {
  return w.chains.some((c) => c.startsWith("solana:")) && StandardConnect in w.features;
}

function describe(w: Wallet): DetectedWallet {
  return {
    name: w.name,
    icon: w.icon,
    supportsChain: w.chains.includes(CHAIN as `${string}:${string}`),
    canSignMessage: SolanaSignMessage in w.features,
    canSignTransaction: SolanaSignTransaction in w.features,
  };
}

export class WalletRejectedError extends Error {
  constructor() {
    super("Request declined in your wallet.");
    this.name = "WalletRejectedError";
  }
}

function normalizeWalletError(e: unknown): Error {
  const msg = e instanceof Error ? e.message : String(e);
  const code = (e as { code?: number })?.code;
  if (code === 4001 || /reject|declin|denied|cancel/i.test(msg)) return new WalletRejectedError();
  return e instanceof Error ? e : new Error(msg);
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [rawWallets, setRawWallets] = useState<readonly Wallet[]>([]);
  const [active, setActive] = useState<Wallet | null>(null);
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [status, setStatus] = useState<WalletStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const autoTried = useRef(false);

  // Bring back this tab's devnet burner, if one was created.
  useEffect(() => {
    if (burnerAvailable() && hasBurner()) enableBurner().catch(() => {});
  }, []);

  // Discover wallets (they can register late).
  useEffect(() => {
    const api = getWallets();
    const update = () => setRawWallets(api.get().filter(isSolanaWallet));
    update();
    const offR = api.on("register", update);
    const offU = api.on("unregister", update);
    return () => {
      offR();
      offU();
    };
  }, []);

  // Follow account changes / external disconnects.
  useEffect(() => {
    if (!active) return;
    const events = (active.features as Partial<StandardEventsFeature>)[StandardEvents];
    if (!events) return;
    return events.on("change", (props) => {
      if (!props.accounts) return;
      const next = props.accounts.find((a) => a.chains.some((c) => c.startsWith("solana:"))) ?? null;
      setAccount(next);
      if (!next) {
        setActive(null);
        setStatus("idle");
      }
    });
  }, [active]);

  const connectWallet = useCallback(async (w: Wallet, silent: boolean) => {
    const feature = (w.features as StandardConnectFeature)[StandardConnect];
    const { accounts } = await feature.connect(silent ? { silent: true } : undefined);
    const acct = accounts.find((a) => a.chains.some((c) => c.startsWith("solana:"))) ?? accounts[0];
    if (!acct) throw new Error("The wallet didn't share an account.");
    setActive(w);
    setAccount(acct);
    setStatus("connected");
    try {
      localStorage.setItem(STORAGE_KEY, w.name);
    } catch {}
  }, []);

  // Silent reconnect to the last wallet, if the wallet allows it.
  useEffect(() => {
    if (autoTried.current || rawWallets.length === 0) return;
    let last: string | null = null;
    try {
      last = localStorage.getItem(STORAGE_KEY);
    } catch {}
    const w = last ? rawWallets.find((x) => x.name === last) : undefined;
    if (!w) return;
    autoTried.current = true;
    connectWallet(w, true).catch(() => setStatus("idle"));
  }, [rawWallets, connectWallet]);

  const connect = useCallback(
    async (name: string) => {
      // Read the live registry, not this render's list: a wallet can register a moment before we're asked to connect it.
      const w = getWallets().get().filter(isSolanaWallet).find((x) => x.name === name);
      if (!w) throw new Error(`${name} isn't available.`);
      setError(null);
      setStatus("connecting");
      try {
        await connectWallet(w, false);
        setModalOpen(false);
      } catch (e) {
        setStatus("idle");
        const err = normalizeWalletError(e);
        setError(err.message);
        throw err;
      }
    },
    [rawWallets, connectWallet],
  );

  const disconnect = useCallback(async () => {
    const w = active;
    setActive(null);
    setAccount(null);
    setStatus("idle");
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
    const feature = w ? (w.features as Partial<StandardDisconnectFeature>)[StandardDisconnect] : undefined;
    try {
      await feature?.disconnect();
    } catch {}
  }, [active]);

  const signMessage = useCallback(
    async (message: Uint8Array) => {
      if (!active || !account) throw new Error("Connect a wallet first.");
      const feature = (active.features as Partial<SolanaSignMessageFeature>)[SolanaSignMessage];
      if (!feature) throw new Error(`${active.name} can't sign messages, which private wallets require.`);
      try {
        const [out] = await feature.signMessage({ account, message });
        return out.signature;
      } catch (e) {
        throw normalizeWalletError(e);
      }
    },
    [active, account],
  );

  const signTransaction = useCallback(
    async (wireTransaction: Uint8Array) => {
      if (!active || !account) throw new Error("Connect a wallet first.");
      const feature = (active.features as Partial<SolanaSignTransactionFeature>)[SolanaSignTransaction];
      if (!feature) throw new Error(`${active.name} can't sign transactions.`);
      try {
        const [out] = await feature.signTransaction({
          account,
          transaction: wireTransaction,
          chain: CHAIN,
        });
        return out.signedTransaction;
      } catch (e) {
        throw normalizeWalletError(e);
      }
    },
    [active, account],
  );

  const value = useMemo<WalletContextValue>(
    () => ({
      wallets: rawWallets.map(describe),
      status,
      address: account?.address ?? null,
      publicKey: account ? new Uint8Array(account.publicKey) : null,
      walletName: active?.name ?? null,
      walletIcon: active?.icon ?? null,
      chainSupported: active ? active.chains.includes(CHAIN as `${string}:${string}`) : true,
      error,
      modalOpen,
      openModal: () => {
        setError(null);
        setModalOpen(true);
      },
      closeModal: () => setModalOpen(false),
      connect,
      disconnect,
      signMessage,
      signTransaction,
    }),
    [rawWallets, status, account, active, error, modalOpen, connect, disconnect, signMessage, signTransaction],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside <WalletProvider>");
  return ctx;
}
