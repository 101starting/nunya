import { NextRequest, NextResponse } from "next/server";

/**
 * Same-origin proxy for Helius Privacy endpoints.
 *
 * The Helius API key lives only on the server (HELIUS_API_KEY). The browser
 * talks to /api/helius/*, and this route forwards to a fixed set of upstreams.
 * Prover traffic is HPKE-encrypted end to end to an attested enclave, so the
 * proxy only ever sees ciphertext for proofs. The TEE policy is signed by
 * pinned Helius release keys, so relaying it changes nothing about trust.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Mainnet unless explicitly set to devnet.
const NETWORK = process.env.NEXT_PUBLIC_SOLANA_NETWORK === "devnet" ? "devnet" : "mainnet";
const RPC_HOST = `https://${NETWORK}.helius-rpc.com`;
const POLICY_HOST = "https://d3gbdb0egjwcw9.cloudfront.net";
const MAX_BODY = 2 * 1024 * 1024;

function upstreamFor(path: string[], search: URLSearchParams, key: string): string | null {
  const [head, ...rest] = path;
  if (head === "rpc" && rest.length === 0) {
    return `${RPC_HOST}/?api-key=${encodeURIComponent(key)}`;
  }
  if (head === "spr") {
    if (rest.some((p) => p === ".." || p.includes("/") || p.includes("\\"))) return null;
    const q = new URLSearchParams(search);
    q.delete("api-key");
    q.set("api-key", key);
    const tail = rest.map(encodeURIComponent).join("/");
    return `${RPC_HOST}/v1/spr${tail ? "/" + tail : ""}?${q.toString()}`;
  }
  if (head === "tee-policy" && rest.length === 1 && /^(devnet|mainnet)\.json$/.test(rest[0])) {
    return `${POLICY_HOST}/tee-policy/${rest[0]}`;
  }
  return null;
}

function sameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return true; // same-origin GETs may omit Origin
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const key = process.env.HELIUS_API_KEY;
  if (!key) {
    return NextResponse.json(
      { error: "HELIUS_NOT_CONFIGURED", message: "Set HELIUS_API_KEY on the server to enable private transactions." },
      { status: 503 },
    );
  }
  if (!sameOrigin(req)) {
    return NextResponse.json({ error: "FORBIDDEN_ORIGIN" }, { status: 403 });
  }
  const { path } = await ctx.params;
  const target = upstreamFor(path, req.nextUrl.searchParams, key);
  if (!target) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  let body: ArrayBuffer | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    body = await req.arrayBuffer();
    if (body.byteLength > MAX_BODY) return NextResponse.json({ error: "PAYLOAD_TOO_LARGE" }, { status: 413 });
  }

  const headers = new Headers();
  for (const h of ["content-type", "accept", "x-tee-session", "x-request-id"]) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  // Forward SDK control headers: X-Sync / X-Async, and the TEE envelope (Spr-Tee, Spr-Tee-Enc,
  // Spr-Tee-Ciphertext) that carries the HPKE-encrypted proof request. Never client IP headers.
  req.headers.forEach((v, k) => {
    if (k.startsWith("spr-")) headers.set(k, v);
    else if (k.startsWith("x-") && !k.startsWith("x-forwarded") && !k.startsWith("x-real-ip") && !k.startsWith("x-vercel")) headers.set(k, v);
  });

  try {
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body,
      redirect: "error",
      cache: "no-store",
    });
    const out = new Headers();
    upstream.headers.forEach((v, k) => {
      // The SDK verifies the Spr-Tee version header on every prover response.
      if (["content-type", "cache-control", "etag", "retry-after"].includes(k) || k.startsWith("x-") || k.startsWith("spr-")) out.set(k, v);
    });
    return new NextResponse(upstream.body, { status: upstream.status, headers: out });
  } catch {
    return NextResponse.json({ error: "UPSTREAM_UNREACHABLE" }, { status: 502 });
  }
}

export const GET = handle;
export const POST = handle;
