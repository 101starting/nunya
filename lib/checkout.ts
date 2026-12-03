import { SOL_MINT_ADDRESS, WRAPPED_SOL_MINT, type HistoryRow } from "./privacy/engine.ts";

/**
 * Merchant orders.
 *
 * Confidential transfers carry no memo, so each order gets a unique "tail":
 * a few base units added to the price (under a tenth of a cent for USDC, a
 * hundred-thousandth of a SOL). Only sender and merchant can see amounts, and
 * the merchant matches an inbound payment to its order by exact amount.
 *
 * Orders live in this browser's localStorage, scoped to the merchant address.
 * They hold descriptions and prices — never keys.
 */

export interface Order {
  ref: string;
  createdAt: number;
  mint: string;
  symbol: string;
  decimals: number;
  base: string; // display price before the tail
  amount: string; // exact amount to pay, base units, as string
  description?: string;
  /** Inbound rows at or below this slot existed before the order, so they can never pay it. */
  afterSlot: string;
  paid?: { signature: string; slot: string; at: number | null };
}

export interface Store {
  name: string;
  to: string;
  mint: string;
}

const key = (addr: string) => `nunya:checkout:${addr}`;

export function loadOrders(addr: string): { store?: Store; orders: Order[] } {
  try {
    const raw = localStorage.getItem(key(addr));
    if (!raw) return { orders: [] };
    const j = JSON.parse(raw);
    // Older builds stored SOL under the wrapped-SOL mint; the SDK reports native SOL as the system id.
    const fix = (m: string) => (m === WRAPPED_SOL_MINT ? SOL_MINT_ADDRESS : m);
    const orders: Order[] = Array.isArray(j.orders) ? j.orders.map((o: Order) => ({ ...o, mint: fix(o.mint) })) : [];
    return { store: j.store ? { ...j.store, mint: fix(j.store.mint) } : undefined, orders };
  } catch {
    return { orders: [] };
  }
}

export function saveOrders(addr: string, data: { store?: Store; orders: Order[] }) {
  try {
    localStorage.setItem(key(addr), JSON.stringify(data));
  } catch {}
}

export function clearOrders(addr: string) {
  try {
    localStorage.removeItem(key(addr));
  } catch {}
}

const ALPH = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newRef() {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(b, (x) => ALPH[x % ALPH.length]).join("");
}

/** Unique tail in base units, avoiding tails already used by open orders of the same asset and price. */
export function tailFor(decimals: number, taken: Set<bigint>): bigint {
  const max = decimals >= 9 ? 9999n : decimals >= 6 ? 999n : 99n;
  for (let i = 0; i < 50; i++) {
    const r = BigInt(crypto.getRandomValues(new Uint32Array(1))[0]) % max;
    const t = r + 1n;
    if (!taken.has(t)) return t;
  }
  return 1n;
}

/** Match unpaid orders against inbound confidential transfers. Each history row pays at most one order. */
export function reconcile(orders: Order[], history: HistoryRow[]): { orders: Order[]; changed: boolean } {
  const used = new Set(orders.filter((o) => o.paid).map((o) => o.paid!.signature));
  let changed = false;
  const inbound = history.filter((h) => h.kind === "privateTransfer" && h.direction === "inbound");
  const next = orders.map((o) => {
    if (o.paid) return o;
    const floor = BigInt(o.afterSlot || "0");
    const hit = inbound.find((h) => !used.has(h.signature) && h.slot > floor && h.mint === o.mint && h.amount.toString() === o.amount);
    if (!hit) return o;
    used.add(hit.signature);
    changed = true;
    return { ...o, paid: { signature: hit.signature, slot: hit.slot.toString(), at: null } };
  });
  return { orders: next, changed };
}

export function embedSnippet(url: string, text: string) {
  const safe = text.replace(/[<>&"]/g, "");
  return `<a href="${url}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;padding:12px 20px;border-radius:999px;background:#C6FF4A;color:#070707;font:600 15px/1 system-ui,sans-serif;text-decoration:none">${safe}</a>`;
}
