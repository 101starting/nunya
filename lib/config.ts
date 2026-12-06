export type Network = "devnet" | "mainnet";

const raw = process.env.NEXT_PUBLIC_SOLANA_NETWORK;
/** Mainnet unless NEXT_PUBLIC_SOLANA_NETWORK is explicitly "devnet" (local testing). */
export const NETWORK: Network = raw === "devnet" ? "devnet" : "mainnet";

/** Wallet-standard chain id for the active network. */
export const CHAIN = NETWORK === "mainnet" ? "solana:mainnet" : "solana:devnet";

export const NETWORK_LABEL = NETWORK === "mainnet" ? "Mainnet" : "Devnet";

export const EXPLORER_CLUSTER = NETWORK === "mainnet" ? "" : "?cluster=devnet";

export function explorerTx(signature: string) {
  return `https://explorer.solana.com/tx/${signature}${EXPLORER_CLUSTER}`;
}
export function explorerAddress(address: string) {
  return `https://explorer.solana.com/address/${address}${EXPLORER_CLUSTER}`;
}

/** Public program ids, identical on mainnet and devnet (helius.dev/docs/privacy/addresses). */
export const PROGRAMS = {
  privacy: "ring1GaLCuJnkUMVkX2JeZLTTX17wKsV4fZmPVzXANW",
  registry: "regy3WAeRXMYuMYxr5iK3Bf9Arr3PcxGxyzAddbiqDQ",
  tree: "777pvSGe5LaBd9nCczvE2FXEauiwtfGJ5XRpjKyniGor",
} as const;

/**
 * Token contract address and X profile, shown in the nav.
 * Fill these in (or set NEXT_PUBLIC_CONTRACT_ADDRESS / NEXT_PUBLIC_X_URL in Vercel) and redeploy.
 * While empty, the pill reads "CA · soon" and the X icon is inactive.
 */
export const SOCIAL = {
  contractAddress: (process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || "cRhPAWhAnn698kriX4x65Z1Ca9hEZ1FfoJfdR9npump").trim(),
  x: (process.env.NEXT_PUBLIC_X_URL || "https://x.com/nun0business").trim(),
} as const;

export const LINKS = {
  repo: "https://github.com/101starting/nunya",
  heliusPrivacy: "https://www.helius.dev/privacy",
  docs: "https://www.helius.dev/docs/privacy",
  concepts: "https://www.helius.dev/docs/privacy/concepts/overview",
  security: "https://www.helius.dev/docs/privacy/security",
  addresses: "https://www.helius.dev/docs/privacy/addresses",
  walletGuide: "https://www.helius.dev/docs/privacy/integration/wallet",
  sdk: "https://www.npmjs.com/package/@heliuslabs/spr",
  devnetSol: "https://www.helius.dev/docs/rpc/devnet-sol",
  explorer: `https://explorer.solana.com/${EXPLORER_CLUSTER}`,
} as const;
