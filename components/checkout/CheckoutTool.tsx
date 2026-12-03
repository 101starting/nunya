"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import { ArrowUpRight, Check, Code2, Plus, QrCode, RefreshCw, Store as StoreIcon, Trash2, TriangleAlert } from "lucide-react";
import { useWallet } from "@/components/providers/WalletProvider";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { AccessGate } from "@/components/app/AccessGate";
import { AmountInput, TokenSelector } from "@/components/app/inputs";
import { CopyButton } from "@/components/ui/CopyButton";
import { Button } from "@/components/ui/Button";
import { ASSETS, assetByMint } from "@/lib/assets";
import { buildPayUrl, LIMITS } from "@/lib/paylink";
import { clearOrders, embedSnippet, loadOrders, newRef, reconcile, saveOrders, tailFor, type Order, type Store } from "@/lib/checkout";
import { explorerTx } from "@/lib/config";
import { formatUnits, parseUnits, shorten } from "@/lib/format";
import { EASE_OUT } from "@/lib/motion";

export function CheckoutTool() {
  const wallet = useWallet();
  const p = usePrivacy();
  const addr = wallet.address;
  const [store, setStore] = useState<Store | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [origin, setOrigin] = useState("");
  const [desc, setDesc] = useState("");
  const [price, setPrice] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => setOrigin(window.location.origin), []);

  // Load this merchant's orders.
  useEffect(() => {
    setLoaded(false);
    if (!addr) return;
    const d = loadOrders(addr);
    setStore(d.store ?? { name: "", to: addr, mint: ASSETS[0].mint });
    setOrders(d.orders);
    setLoaded(true);
  }, [addr]);

  // Persist.
  useEffect(() => {
    if (addr && loaded && store) saveOrders(addr, { store, orders });
  }, [addr, loaded, store, orders]);

  // Reconcile against decrypted history whenever it changes.
  useEffect(() => {
    if (p.status !== "ready" || !orders.length) return;
    const { orders: next, changed } = reconcile(orders, p.history);
    if (changed) setOrders(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.history, p.status]);

  const asset = assetByMint(store?.mint ?? ASSETS[0].mint) ?? ASSETS[0];
  const parsedPrice = price ? parseUnits(price, asset.decimals) : null;
  const priceError = price ? (parsedPrice === null ? `Max ${asset.decimals} decimals` : parsedPrice <= 0n ? "Enter more than zero" : null) : null;
  const canCreate = Boolean(store && parsedPrice && parsedPrice > 0n && !priceError);

  const createOrder = () => {
    if (!store || !parsedPrice || !canCreate) return;
    const taken = new Set(orders.filter((o) => !o.paid && o.mint === asset.mint).map((o) => BigInt(o.amount) - parsedPrice));
    const tail = tailFor(asset.decimals, taken);
    const floor = p.history.reduce((m, h) => (h.slot > m ? h.slot : m), 0n);
    const order: Order = {
      ref: newRef(),
      createdAt: Date.now(),
      mint: asset.mint,
      symbol: asset.symbol,
      decimals: asset.decimals,
      base: price,
      amount: (parsedPrice + tail).toString(),
      ...(desc.trim() ? { description: desc.trim().slice(0, LIMITS.note) } : {}),
      afterSlot: floor.toString(),
    };
    setOrders((o) => [order, ...o]);
    setDesc("");
    setPrice("");
  };

  const urlFor = (o: Order) =>
    buildPayUrl(origin, {
      to: store!.to,
      asset: assetByMint(o.mint) ?? asset,
      amount: formatUnits(BigInt(o.amount), o.decimals, o.decimals).replace(/,/g, ""),
      ...(store?.name ? { label: store.name } : {}),
      ...(o.description ? { note: o.description } : {}),
      ref: o.ref,
    });

  const stats = useMemo(() => {
    const paid = orders.filter((o) => o.paid);
    return { open: orders.length - paid.length, paid: paid.length };
  }, [orders]);

  if (!addr) {
    return (
      <div className="surface flex flex-col items-center rounded-[28px] px-6 py-20 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full border border-line-strong text-lime">
          <StoreIcon className="h-5 w-5" />
        </span>
        <h3 className="mt-5 text-xl font-semibold tracking-[-0.03em]">Connect the wallet that gets paid.</h3>
        <p className="mt-2 max-w-md text-[14px] text-fog">Orders are matched to payments using that wallet&apos;s decrypted history, so the payout address is always the connected one.</p>
        <Button className="mt-6" onClick={wallet.openModal}>
          Connect wallet
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
      {/* Left: store + new order */}
      <div className="space-y-6 xl:sticky xl:top-24 xl:self-start">
        <section className="surface rounded-[24px] p-5 sm:p-6">
          <AccessGate />
          {p.registered === false && (
            <div className="mt-4 flex gap-3 rounded-2xl border border-amber/25 bg-amber/[0.04] p-4 text-[13px] text-fog">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
              <div>
                Checkout needs confidential payments to detect orders. <Link href="/app/receive" className="text-bone underline decoration-line-strong underline-offset-4 hover:decoration-lime">Register your private wallet</Link> first.
              </div>
            </div>
          )}
          <div className="mt-6 space-y-4">
            <label htmlFor="store-name" className="block rounded-2xl border border-line bg-white/[0.02] px-4 py-3 focus-within:border-lime/50">
              <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-smoke">Store name</span>
              <input
                id="store-name"
                value={store?.name ?? ""}
                maxLength={LIMITS.label}
                onChange={(e) => setStore((s) => (s ? { ...s, name: e.target.value } : s))}
                placeholder="Night Shift Coffee"
                className="mt-1 w-full bg-transparent text-[15px] text-bone placeholder:text-ash focus:outline-none focus-visible:outline-none"
              />
            </label>
            <div className="flex items-center justify-between gap-3">
              <TokenSelector assets={ASSETS.map((a) => ({ ...a, amount: 0n }))} value={asset.mint} onChange={(m) => setStore((s) => (s ? { ...s, mint: m } : s))} balanceLabel="asset" />
              <span className="text-right font-mono text-[11px] text-smoke">pays {shorten(addr, 4, 4)}</span>
            </div>
          </div>
        </section>

        <section className="surface rounded-[24px] p-5 sm:p-6" aria-label="New order">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">New order</div>
          <label htmlFor="order-desc" className="mt-4 block rounded-2xl border border-line bg-white/[0.02] px-4 py-3 focus-within:border-lime/50">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-smoke">What&apos;s it for</span>
            <input id="order-desc" value={desc} maxLength={LIMITS.note} onChange={(e) => setDesc(e.target.value)} placeholder="2× oat flat white" className="mt-1 w-full bg-transparent text-[15px] text-bone placeholder:text-ash focus:outline-none focus-visible:outline-none" />
          </label>
          <div className="mt-5">
            <AmountInput id="order-price" value={price} onChange={setPrice} decimals={asset.decimals} symbol={asset.symbol} max={null} maxLabel="" error={priceError} />
          </div>
          <Button className="mt-5 w-full" onClick={createOrder} disabled={!canCreate}>
            <Plus className="h-4 w-4" /> Create order
          </Button>
          <p className="mt-3 text-[12px] leading-relaxed text-smoke">
            Each order adds a tiny unique tag to the price (under {asset.decimals >= 9 ? "0.00001 SOL" : "a tenth of a cent"}) so its payment can be recognised — transfers can&apos;t carry a memo.
          </p>
        </section>
      </div>

      {/* Right: orders */}
      <section aria-labelledby="orders-title" className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="orders-title" className="text-2xl font-semibold tracking-[-0.03em]">
              Orders
            </h2>
            <p className="mt-1 font-mono text-[11.5px] text-smoke">
              {stats.open} open · {stats.paid} paid ·{" "}
              {p.status === "ready" ? (
                <span className="text-lime">watching for payments</span>
              ) : (
                "unlock to detect payments"
              )}
            </p>
          </div>
          {p.status === "ready" && (
            <button onClick={() => p.refresh()} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] text-fog hover:border-line-strong hover:text-bone">
              <RefreshCw className={`h-3.5 w-3.5 ${p.syncing ? "animate-spin" : ""}`} /> Check now
            </button>
          )}
        </div>

        <ul className="mt-6 space-y-3">
          <AnimatePresence initial={false}>
            {orders.map((o) => (
              <OrderCard key={o.ref} order={o} url={store && origin ? urlFor(o) : ""} storeName={store?.name ?? ""} onDelete={() => setOrders((list) => list.filter((x) => x.ref !== o.ref))} />
            ))}
          </AnimatePresence>
          {orders.length === 0 && (
            <li className="rounded-[20px] border border-dashed border-line-strong px-6 py-14 text-center text-sm text-fog">
              No orders yet. Create one and send the link — or drop the button on your site.
            </li>
          )}
        </ul>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-[12px] text-smoke">
          <span>Orders are saved in this browser for {shorten(addr, 4, 4)} — descriptions and prices, never keys.</span>
          {orders.length > 0 &&
            (confirmClear ? (
              <span className="flex items-center gap-2">
                Delete all {orders.length} orders from this browser?
                <button
                  onClick={() => {
                    clearOrders(addr);
                    setOrders([]);
                    setConfirmClear(false);
                  }}
                  className="rounded-full border border-danger/40 px-3 py-1 text-danger hover:bg-danger/10"
                >
                  Delete
                </button>
                <button onClick={() => setConfirmClear(false)} className="rounded-full border border-line px-3 py-1 text-fog hover:text-bone">
                  Keep
                </button>
              </span>
            ) : (
              <button onClick={() => setConfirmClear(true)} className="inline-flex items-center gap-1.5 text-fog hover:text-danger">
                <Trash2 className="h-3.5 w-3.5" /> Clear orders
              </button>
            ))}
        </div>
      </section>
    </div>
  );
}

function OrderCard({ order, url, storeName, onDelete }: { order: Order; url: string; storeName: string; onDelete: () => void }) {
  const [panel, setPanel] = useState<null | "qr" | "embed">(null);
  const [qr, setQr] = useState<string | null>(null);
  const exact = formatUnits(BigInt(order.amount), order.decimals, order.decimals);
  const label = `Pay ${exact} ${order.symbol} privately`;

  useEffect(() => {
    if (panel !== "qr" || !url) return;
    QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#ECEFE8", light: "#00000000" } }).then(setQr).catch(() => setQr(null));
  }, [panel, url]);

  return (
    <motion.li layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.4, ease: EASE_OUT }} className={`overflow-hidden rounded-[20px] border ${order.paid ? "border-lime/25 bg-lime/[0.03]" : "border-line bg-ink-2"}`}>
      <div className="flex flex-col gap-4 p-5 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-smoke">
            #{order.ref} · {new Date(order.createdAt).toLocaleString()}
          </div>
          <div className="mt-1 truncate text-[15px]">{order.description ?? `${storeName || "Order"}`}</div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 font-mono text-[14px] tabular">
            <span className="whitespace-nowrap">
              {exact} <span className="text-smoke">{order.symbol}</span>
            </span>
            <span className="whitespace-nowrap text-[11px] text-ash">price {order.base} + order tag</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {order.paid ? (
            <a href={explorerTx(order.paid.signature)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 rounded-full border border-lime/40 bg-lime/10 px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-lime">
              <Check className="h-3.5 w-3.5" strokeWidth={3} /> Paid <ArrowUpRight className="h-3 w-3" />
            </a>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-fog">
                <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-amber" /> Awaiting
              </span>
              {url && <CopyButton value={url} label="Link" />}
              <IconToggle active={panel === "qr"} onClick={() => setPanel(panel === "qr" ? null : "qr")} label="QR code">
                <QrCode className="h-3.5 w-3.5" />
              </IconToggle>
              <IconToggle active={panel === "embed"} onClick={() => setPanel(panel === "embed" ? null : "embed")} label="Embed button">
                <Code2 className="h-3.5 w-3.5" />
              </IconToggle>
            </>
          )}
          <button onClick={onDelete} className="rounded-full p-2 text-smoke hover:bg-white/5 hover:text-danger" aria-label={`Delete order ${order.ref}`}>
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <AnimatePresence initial={false}>
        {panel && !order.paid && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE_OUT }} className="overflow-hidden border-t border-line">
            {panel === "qr" ? (
              <div className="flex items-center gap-5 p-5">
                <div className="h-36 w-36 shrink-0 rounded-xl border border-line bg-ink p-2.5 [&>svg]:h-full [&>svg]:w-full" role="img" aria-label={`QR code for order ${order.ref}`} dangerouslySetInnerHTML={qr ? { __html: qr } : undefined} />
                <p className="text-[13px] leading-relaxed text-fog">Show this at the counter. The customer scans, connects, and pays the exact amount — the order flips to Paid here once it lands.</p>
              </div>
            ) : (
              <div className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Paste into any site</span>
                  <CopyButton value={embedSnippet(url, label)} label="Copy HTML" />
                </div>
                <pre className="overflow-x-auto rounded-xl border border-line bg-[#060706] p-4 font-mono text-[11.5px] leading-relaxed text-fog">{embedSnippet(url, label)}</pre>
                <div className="mt-4 flex items-center gap-3">
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Preview</span>
                  <span className="inline-flex items-center rounded-full bg-lime px-5 py-3 text-[15px] font-semibold text-ink">{label}</span>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

function IconToggle({ active, onClick, label, children }: { active: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={active} aria-label={label} title={label} className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${active ? "border-lime/50 text-lime" : "border-line text-fog hover:border-line-strong hover:text-bone"}`}>
      {children}
    </button>
  );
}
