import { describe, expect, it } from "vitest";
import { embedSnippet, newRef, reconcile, tailFor, type Order } from "@/lib/checkout";
import type { HistoryRow } from "@/lib/privacy/engine";

const SOL = "11111111111111111111111111111111";
const USDC = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

const order = (o: Partial<Order>): Order => ({ ref: "AAAAAA", createdAt: 0, mint: SOL, symbol: "SOL", decimals: 9, base: "1", amount: "1000000123", afterSlot: "100", ...o });
const row = (r: Partial<HistoryRow>): HistoryRow => ({
  id: Math.random().toString(),
  signature: "sig" + Math.random(),
  slot: 200n,
  kind: "privateTransfer",
  direction: "inbound",
  mint: SOL,
  symbol: "SOL",
  decimals: 9,
  amount: 1_000_000_123n,
  ...r,
});

describe("reconcile", () => {
  it("marks an order paid on an exact inbound match after its slot", () => {
    const h = row({ signature: "S1" });
    const { orders, changed } = reconcile([order({})], [h]);
    expect(changed).toBe(true);
    expect(orders[0].paid?.signature).toBe("S1");
  });

  it("ignores near-misses, other assets, outbound, deposits and older rows", () => {
    const rows = [
      row({ amount: 1_000_000_124n }),
      row({ mint: USDC }),
      row({ direction: "outbound" }),
      row({ kind: "deposit" }),
      row({ slot: 100n }), // not after the order's floor
    ];
    expect(reconcile([order({})], rows).changed).toBe(false);
  });

  it("uses one payment for at most one order", () => {
    const h = row({ signature: "ONLY" });
    const { orders } = reconcile([order({ ref: "A" }), order({ ref: "B" })], [h]);
    expect(orders.filter((o) => o.paid).length).toBe(1);
  });

  it("never re-assigns an already-used signature", () => {
    const paid = order({ ref: "P", paid: { signature: "S", slot: "200", at: null } });
    const { orders } = reconcile([paid, order({ ref: "Q" })], [row({ signature: "S" })]);
    expect(orders.find((o) => o.ref === "Q")?.paid).toBeUndefined();
  });
});

describe("order tags", () => {
  it("stays within bounds and avoids taken tails", () => {
    for (let i = 0; i < 500; i++) {
      const t = tailFor(6, new Set([1n, 2n, 3n]));
      expect(t >= 1n && t <= 999n).toBe(true);
      expect([1n, 2n, 3n]).not.toContain(t);
      const s = tailFor(9, new Set());
      expect(s >= 1n && s <= 9999n).toBe(true);
    }
  });
  it("refs are 6 unambiguous characters", () => {
    for (let i = 0; i < 200; i++) expect(newRef()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });
  it("embed snippet strips HTML from the label", () => {
    expect(embedSnippet("https://x/pay#a", `<img onerror=1>"Pay"`)).not.toMatch(/<img|"Pay"/);
  });
});
