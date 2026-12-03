"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useWallet } from "./WalletProvider";
import { NETWORK } from "@/lib/config";
import type { AssetBalance, HistoryRow, Payment, PrivacyEngine, TxResult, TxStage } from "@/lib/privacy/engine";
import { SOL_MINT_ADDRESS, explainError } from "@/lib/privacy/engine";
import { assetByMint } from "@/lib/assets";

export type EngineStatus = "disconnected" | "unconfigured" | "loading" | "locked" | "unlocking" | "ready" | "error";

type Stage = (s: TxStage) => void;

interface PrivacyContextValue {
  heliusConfigured: boolean | null;
  status: EngineStatus;
  error: string | null;
  registered: boolean | null;
  publicSol: bigint | null;
  balances: AssetBalance[];
  history: HistoryRow[];
  syncing: boolean;
  lastSyncedAt: number | null;
  unlock: () => Promise<void>;
  refresh: () => Promise<void>;
  checkRecipient: (address: string) => Promise<boolean | null>;
  publicBalance: (mint: string) => Promise<bigint | null>;
  decimalsOf: (mint: string) => Promise<number | null>;
  blockTime: (slot: bigint) => Promise<number | null>;
  register: (onStage: Stage) => Promise<TxResult | null>;
  deposit: (p: { mint: string; amount: bigint }, onStage: Stage) => Promise<TxResult>;
  transfer: (p: { recipient: string; mint: string; amount: bigint }, onStage: Stage) => Promise<TxResult>;
  multiTransfer: (p: { mint: string; payments: Payment[] }, onStage: Stage) => Promise<TxResult>;
  withdraw: (p: { recipient: string; mint: string; amount: bigint }, onStage: Stage) => Promise<TxResult>;
  merge: (p: { mint: string }, onStage: Stage) => Promise<TxResult>;
}

const PrivacyContext = createContext<PrivacyContextValue | null>(null);

const PUBLIC_RPC = NETWORK === "mainnet" ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com";

async function publicRpc<T>(method: string, params: unknown[]): Promise<T | null> {
  try {
    const r = await fetch(PUBLIC_RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const j = await r.json();
    return (j?.result ?? null) as T | null;
  } catch {
    return null;
  }
}

/** Read-only fallbacks used when the Helius connection isn't configured. Real chain data, never invented. */
async function publicBalanceFallback(address: string, mint: string): Promise<bigint | null> {
  if (mint === SOL_MINT_ADDRESS) {
    const r = await publicRpc<{ value: number }>("getBalance", [address, { commitment: "confirmed" }]);
    return r ? BigInt(r.value) : null;
  }
  const r = await publicRpc<{ value: { account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } } }[] }>(
    "getTokenAccountsByOwner",
    [address, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }],
  );
  if (!r) return null;
  return r.value.reduce((s, a) => s + BigInt(a.account.data.parsed.info.tokenAmount.amount), 0n);
}

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const wallet = useWallet();
  const [heliusConfigured, setConfigured] = useState<boolean | null>(null);
  const [status, setStatus] = useState<EngineStatus>("disconnected");
  const [error, setError] = useState<string | null>(null);
  const [registered, setRegistered] = useState<boolean | null>(null);
  const [publicSol, setPublicSol] = useState<bigint | null>(null);
  const [balances, setBalances] = useState<AssetBalance[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const engineRef = useRef<PrivacyEngine | null>(null);
  const bridgeRef = useRef(wallet);
  bridgeRef.current = wallet;

  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then((j) => setConfigured(Boolean(j.heliusConfigured)))
      .catch(() => setConfigured(false));
  }, []);

  const pull = useCallback((engine: PrivacyEngine) => {
    setBalances([...engine.privateBalances()]);
    setHistory([...engine.history()]);
  }, []);

  // (Re)create the engine whenever the connected address changes.
  useEffect(() => {
    engineRef.current?.destroy();
    engineRef.current = null;
    setRegistered(null);
    setBalances([]);
    setHistory([]);
    setPublicSol(null);
    setLastSyncedAt(null);
    setError(null);
    const address = wallet.address;
    const publicKey = wallet.publicKey;
    if (!address || !publicKey) {
      setStatus("disconnected");
      return;
    }
    if (heliusConfigured === null) return;
    if (!heliusConfigured) {
      setStatus("unconfigured");
      publicBalanceFallback(address, SOL_MINT_ADDRESS).then(setPublicSol);
      return;
    }
    let cancelled = false;
    setStatus("loading");
    (async () => {
      try {
        const { createHeliusEngine } = await import("@/lib/privacy/helius");
        const engine = await createHeliusEngine(NETWORK, {
          address,
          publicKey,
          signMessage: (m) => bridgeRef.current.signMessage(m),
          signTransaction: (t) => bridgeRef.current.signTransaction(t),
        });
        if (cancelled) return engine.destroy();
        engineRef.current = engine;
        setStatus("locked");
        engine.publicSolBalance().then((b) => !cancelled && setPublicSol(b)).catch(() => {});
        engine.isRegistered(address).then((r) => !cancelled && setRegistered(r)).catch(() => {});
      } catch (e) {
        if (!cancelled) {
          setStatus("error");
          setError(explainError(e));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet.address, heliusConfigured]);

  useEffect(() => () => engineRef.current?.destroy(), []);

  const refresh = useCallback(async () => {
    const engine = engineRef.current;
    const addr = bridgeRef.current.address;
    if (!engine) {
      if (addr) setPublicSol(await publicBalanceFallback(addr, SOL_MINT_ADDRESS));
      return;
    }
    setSyncing(true);
    try {
      const [pub] = await Promise.all([
        engine.publicSolBalance(),
        engine.unlocked ? engine.sync() : Promise.resolve(),
        addr ? engine.isRegistered(addr).then(setRegistered) : Promise.resolve(),
      ]);
      setPublicSol(pub);
      pull(engine);
      if (engine.unlocked) setLastSyncedAt(Date.now());
      setError(null);
    } catch (e) {
      setError(explainError(e));
    } finally {
      setSyncing(false);
    }
  }, [pull]);

  const unlock = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    setStatus("unlocking");
    setError(null);
    try {
      await engine.unlock();
      setStatus("ready");
      await refresh();
    } catch (e) {
      setStatus("locked");
      setError(explainError(e));
      throw e;
    }
  }, [refresh]);

  // Quietly pick up inbound transfers while the tab is visible.
  useEffect(() => {
    if (status !== "ready") return;
    const tick = () => document.visibilityState === "visible" && !syncing && refresh();
    const id = window.setInterval(tick, 45_000);
    const onFocus = () => tick();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [status, syncing, refresh]);

  const withEngine = useCallback(
    <T,>(fn: (e: PrivacyEngine) => Promise<T>) => {
      const engine = engineRef.current;
      if (!engine) return Promise.reject(new Error("Private wallet isn't available."));
      return fn(engine).finally(() => {
        pull(engine);
        setLastSyncedAt(Date.now());
        engine.publicSolBalance().then(setPublicSol).catch(() => {});
      });
    },
    [pull],
  );

  const value = useMemo<PrivacyContextValue>(
    () => ({
      heliusConfigured,
      status,
      error,
      registered,
      publicSol,
      balances,
      history,
      syncing,
      lastSyncedAt,
      unlock,
      refresh,
      checkRecipient: async (address) => {
        const engine = engineRef.current;
        try {
          if (engine) return await engine.isRegistered(address);
          if (!heliusConfigured) return null;
          const { isRegisteredReadonly } = await import("@/lib/privacy/helius");
          return await isRegisteredReadonly(NETWORK, address);
        } catch {
          return null;
        }
      },
      publicBalance: async (mint) => {
        const engine = engineRef.current;
        const addr = bridgeRef.current.address;
        if (engine) return engine.publicTokenBalance(mint).catch(() => null);
        return addr ? publicBalanceFallback(addr, mint) : null;
      },
      decimalsOf: async (mint) => {
        const known = assetByMint(mint)?.decimals;
        if (known !== undefined) return known;
        const engine = engineRef.current;
        return engine ? engine.decimalsOf(mint).catch(() => null) : null;
      },
      blockTime: async (slot) => engineRef.current?.blockTime(slot) ?? null,
      register: (onStage) =>
        withEngine(async (e) => {
          const r = await e.register(onStage);
          setRegistered(true);
          return r;
        }),
      deposit: (p, onStage) => withEngine((e) => e.deposit(p, onStage)),
      transfer: (p, onStage) => withEngine((e) => e.transfer(p, onStage)),
      multiTransfer: (p, onStage) => withEngine((e) => e.multiTransfer(p, onStage)),
      withdraw: (p, onStage) => withEngine((e) => e.withdraw(p, onStage)),
      merge: (p, onStage) => withEngine((e) => e.merge(p, onStage)),
    }),
    [heliusConfigured, status, error, registered, publicSol, balances, history, syncing, lastSyncedAt, unlock, refresh, withEngine],
  );

  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
}

export function usePrivacy() {
  const ctx = useContext(PrivacyContext);
  if (!ctx) throw new Error("usePrivacy must be used inside <PrivacyProvider>");
  return ctx;
}
