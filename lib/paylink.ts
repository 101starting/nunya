import { NETWORK, type Network } from "./config";
import { ASSETS, assetBySymbolOrMint, type AssetInfo } from "./assets";
import { isSolanaAddress, parseUnits } from "./format";

/**
 * Pay-me links.
 *
 * Everything lives in the URL fragment (after `#`). Browsers never send the
 * fragment to a server, so request details don't land in our logs or Vercel's.
 * Anyone holding the link can read it, so it is shared like an invoice.
 */

export interface PayRequest {
  to: string;
  asset: AssetInfo;
  /** Decimal string in display units, or undefined when the payer chooses. */
  amount?: string;
  label?: string;
  note?: string;
  /** Merchant order reference (checkout). */
  ref?: string;
  network: Network;
}

export const LIMITS = { label: 60, note: 140, ref: 32 } as const;

export function buildPayUrl(origin: string, r: Omit<PayRequest, "network"> & { network?: Network }) {
  const q = new URLSearchParams();
  q.set("to", r.to);
  q.set("asset", r.asset.symbol);
  if (r.amount) q.set("amt", r.amount);
  if (r.label) q.set("label", r.label.slice(0, LIMITS.label));
  if (r.note) q.set("note", r.note.slice(0, LIMITS.note));
  if (r.ref) q.set("ref", r.ref.slice(0, LIMITS.ref));
  q.set("net", r.network ?? NETWORK);
  return `${origin}/pay#${q.toString()}`;
}

export type ParseResult = { ok: true; request: PayRequest } | { ok: false; reason: string };

export function parsePayHash(hash: string): ParseResult {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw) return { ok: false, reason: "This link has no payment details." };
  const q = new URLSearchParams(raw);

  const to = (q.get("to") ?? "").trim();
  if (!isSolanaAddress(to)) return { ok: false, reason: "The recipient address in this link isn't a valid Solana address." };

  const asset = assetBySymbolOrMint(q.get("asset") ?? "SOL");
  if (!asset) return { ok: false, reason: `This link asks for an asset NUNYA doesn't support (${ASSETS.map((a) => a.symbol).join(", ")} only).` };

  const net = q.get("net") === "mainnet" ? "mainnet" : "devnet";
  if (net !== NETWORK) {
    return { ok: false, reason: `This link is for Solana ${net === "mainnet" ? "Mainnet" : "Devnet"}, but this site runs ${NETWORK === "mainnet" ? "Mainnet" : "Devnet"}.` };
  }

  const amt = q.get("amt")?.trim();
  if (amt) {
    const v = parseUnits(amt, asset.decimals);
    if (v === null || v <= 0n) return { ok: false, reason: "The amount in this link isn't valid." };
  }

  const clean = (s: string | null, max: number) => {
    const t = s?.replace(/[\u0000-\u001f\u007f]/g, "").trim();
    return t ? t.slice(0, max) : undefined;
  };
  const ref = clean(q.get("ref"), LIMITS.ref);
  if (ref && !/^[A-Za-z0-9_-]+$/.test(ref)) return { ok: false, reason: "This link's order reference is malformed." };

  return {
    ok: true,
    request: {
      to,
      asset,
      network: net,
      ...(amt ? { amount: amt } : {}),
      ...(clean(q.get("label"), LIMITS.label) ? { label: clean(q.get("label"), LIMITS.label) } : {}),
      ...(clean(q.get("note"), LIMITS.note) ? { note: clean(q.get("note"), LIMITS.note) } : {}),
      ...(ref ? { ref } : {}),
    },
  };
}
