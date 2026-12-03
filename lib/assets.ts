import { NETWORK } from "./config";
import { SOL_MINT_ADDRESS } from "./privacy/engine";

export interface AssetInfo {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  /** SPL mints need a token account for deposits. */
  spl: boolean;
}

const USDC_MINT = NETWORK === "mainnet" ? "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" : "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

/** Assets the tools offer by default. Anything else that shows up in a private balance is still displayed. */
export const ASSETS: AssetInfo[] = [
  { mint: SOL_MINT_ADDRESS, symbol: "SOL", name: "Solana", decimals: 9, spl: false },
  { mint: USDC_MINT, symbol: "USDC", name: "USD Coin", decimals: 6, spl: true },
];

export function assetByMint(mint: string): AssetInfo | undefined {
  return ASSETS.find((a) => a.mint === mint);
}

export function assetBySymbolOrMint(key: string): AssetInfo | undefined {
  const k = key.trim();
  return ASSETS.find((a) => a.symbol.toLowerCase() === k.toLowerCase() || a.mint === k);
}

export const KNOWN_SYMBOLS: Record<string, string> = {
  "11111111111111111111111111111111": "SOL",
  So11111111111111111111111111111111111111112: "SOL",
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC",
  "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU": "USDC",
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT",
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: "JitoSOL",
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: "JUP",
};
