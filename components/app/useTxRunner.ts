"use client";

import { useCallback, useRef, useState } from "react";
import type { TxResult, TxStage } from "@/lib/privacy/engine";
import { explainError } from "@/lib/privacy/engine";

export type RunState =
  | { kind: "idle" }
  | { kind: "running"; stage: TxStage }
  | { kind: "success"; result: TxResult }
  | { kind: "failure"; message: string; retryable: boolean; signature?: string };

/** One transaction at a time; guards against double submission. */
export function useTxRunner() {
  const [state, setState] = useState<RunState>({ kind: "idle" });
  const inFlight = useRef(false);

  const run = useCallback(async (fn: (onStage: (s: TxStage) => void) => Promise<TxResult | null>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    let reachedBroadcast = false;
    setState({ kind: "running", stage: "preparing" });
    try {
      const result = await fn((stage) => {
        if (stage === "broadcasting" || stage === "confirming") reachedBroadcast = true;
        setState({ kind: "running", stage });
      });
      if (result) setState({ kind: "success", result });
      else setState({ kind: "idle" });
    } catch (e) {
      // If we failed after broadcasting, the transaction may still land. Don't
      // offer a blind retry in that case; send the user to the explorer.
      setState({
        kind: "failure",
        message: reachedBroadcast
          ? `${explainError(e)} The transaction may still confirm — check the explorer before retrying.`
          : explainError(e),
        retryable: !reachedBroadcast,
      });
    } finally {
      inFlight.current = false;
    }
  }, []);

  const reset = useCallback(() => setState({ kind: "idle" }), []);

  return { state, run, reset };
}

export const STAGES: { id: TxStage; label: string; hint: string }[] = [
  { id: "preparing", label: "Preparing", hint: "Building the transaction" },
  { id: "proving", label: "Proving", hint: "Zero-knowledge proof from the attested prover" },
  { id: "awaiting-signature", label: "Awaiting signature", hint: "Approve in your wallet" },
  { id: "broadcasting", label: "Broadcasting", hint: "Sending to Solana" },
  { id: "confirming", label: "Confirming", hint: "Waiting for the cluster" },
  { id: "syncing", label: "Syncing", hint: "Decrypting your new private balance" },
];
