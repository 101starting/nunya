import { renderOg, OG_SIZE } from "@/lib/og";

export const alt = "NUNYA — Nunya business. Private transfers on Solana, powered by Helius Privacy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return renderOg();
}
