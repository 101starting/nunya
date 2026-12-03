"use client";

import { useCallback, useState } from "react";
import { SendFlow, type LensState } from "./SendFlow";
import { FundFlow } from "./FundFlow";
import { ReceiveFlow } from "./ReceiveFlow";
import { PrivacyLens } from "./PrivacyLens";
import { AccessGate } from "./AccessGate";

/** Tool body + live "what the chain sees" lens, shared by the Send / Fund / Receive app pages. */
function ToolFrame({ children, lens }: { children: React.ReactNode; lens: LensState }) {
  return (
    <div className="surface grid overflow-hidden rounded-[28px] xl:grid-cols-[1.25fr_1fr]">
      <div className="p-5 sm:p-8">
        <AccessGate />
        <div className="mt-8">{children}</div>
      </div>
      <aside className="border-t border-line bg-ink/60 p-5 sm:p-8 xl:border-l xl:border-t-0" aria-label="Privacy lens">
        <PrivacyLens lens={lens} />
      </aside>
    </div>
  );
}

const INITIAL: LensState = { mode: "private", amount: "0", symbol: "SOL", recipient: "", sender: null };

function useLens() {
  const [lens, setLens] = useState<LensState>(INITIAL);
  return [lens, useCallback((l: LensState) => setLens(l), [])] as const;
}

export function SendTool() {
  const [lens, onLens] = useLens();
  return (
    <ToolFrame lens={lens}>
      <SendFlow onLens={onLens} />
    </ToolFrame>
  );
}

export function FundTool() {
  const [lens, onLens] = useLens();
  return (
    <ToolFrame lens={lens}>
      <FundFlow onLens={onLens} />
    </ToolFrame>
  );
}

export function ReceiveTool() {
  const [lens, onLens] = useLens();
  return (
    <ToolFrame lens={lens}>
      <ReceiveFlow onLens={onLens} />
    </ToolFrame>
  );
}
