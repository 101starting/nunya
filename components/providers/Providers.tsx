"use client";

import { MotionConfig } from "motion/react";
import { WalletProvider } from "./WalletProvider";
import { PrivacyProvider } from "./PrivacyProvider";
import { WalletModal } from "@/components/wallet/WalletModal";
import { AmbientProvider } from "@/components/audio/Ambient";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <AmbientProvider>
        <WalletProvider>
          <PrivacyProvider>
            {children}
            <WalletModal />
          </PrivacyProvider>
        </WalletProvider>
      </AmbientProvider>
    </MotionConfig>
  );
}
