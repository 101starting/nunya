import { renderOg, OG_SIZE } from "@/lib/og";

// Generic on purpose: request details live in the URL fragment and never reach the server.
export const alt = "You've been sent a payment request on NUNYA. Pay it privately on Solana.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return renderOg();
}
