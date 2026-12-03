import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/helius/[...path]/route";

const KEY = "test-key-123";
const ctx = (path: string[]) => ({ params: Promise.resolve({ path }) });
const req = (url: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
  new NextRequest(new URL(url, "http://localhost:3000"), { headers: { host: "localhost:3000", ...(init.headers ?? {}) }, method: init.method, body: init.body });

let calls: { url: string; init: RequestInit }[] = [];

beforeEach(() => {
  calls = [];
  process.env.HELIUS_API_KEY = KEY;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json", "set-cookie": "x=1", "x-sync": "true" } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.HELIUS_API_KEY;
});

describe("/api/helius proxy", () => {
  it("returns 503 without a key and never calls upstream", async () => {
    delete process.env.HELIUS_API_KEY;
    const res = await POST(req("/api/helius/rpc", { method: "POST", body: "{}" }), ctx(["rpc"]));
    expect(res.status).toBe(503);
    expect(calls).toHaveLength(0);
  });

  it("forwards JSON-RPC to Helius with the key added server-side", async () => {
    const res = await POST(req("/api/helius/rpc", { method: "POST", body: '{"jsonrpc":"2.0"}', headers: { "content-type": "application/json" } }), ctx(["rpc"]));
    expect(res.status).toBe(200);
    expect(calls[0].url).toBe(`https://devnet.helius-rpc.com/?api-key=${KEY}`);
  });

  it("maps /spr/* to /v1/spr/* and keeps the client's query, replacing any api-key", async () => {
    await POST(req("/api/helius/spr/prove/abc?x=1&api-key=evil", { method: "POST", body: "{}" }), ctx(["spr", "prove", "abc"]));
    const u = new URL(calls[0].url);
    expect(u.origin + u.pathname).toBe("https://devnet.helius-rpc.com/v1/spr/prove/abc");
    expect(u.searchParams.get("x")).toBe("1");
    expect(u.searchParams.getAll("api-key")).toEqual([KEY]);
  });

  it("relays only the two signed TEE policy files", async () => {
    await GET(req("/api/helius/tee-policy/devnet.json"), ctx(["tee-policy", "devnet.json"]));
    expect(calls[0].url).toBe("https://d3gbdb0egjwcw9.cloudfront.net/tee-policy/devnet.json");
    const bad = await GET(req("/api/helius/tee-policy/../../etc"), ctx(["tee-policy", "..", "..", "etc"]));
    expect(bad.status).toBe(404);
  });

  it("404s anything off the allowlist (no open relay)", async () => {
    for (const path of [["evil"], ["rpc", "extra"], ["spr", ".."], []]) {
      const res = await GET(req("/api/helius/x"), ctx(path));
      expect(res.status).toBe(404);
    }
    expect(calls).toHaveLength(0);
  });

  it("rejects cross-origin requests", async () => {
    const res = await POST(req("/api/helius/rpc", { method: "POST", body: "{}", headers: { origin: "https://evil.example" } }), ctx(["rpc"]));
    expect(res.status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("forwards SDK control headers but not client IP headers", async () => {
    await POST(req("/api/helius/spr/prove/k", { method: "POST", body: "{}", headers: { "x-sync": "true", "x-forwarded-for": "1.2.3.4", cookie: "secret=1" } }), ctx(["spr", "prove", "k"]));
    const h = new Headers(calls[0].init.headers);
    expect(h.get("x-sync")).toBe("true");
    expect(h.get("x-forwarded-for")).toBeNull();
    expect(h.get("cookie")).toBeNull();
  });

  it("doesn't pass upstream cookies back to the browser", async () => {
    const res = await POST(req("/api/helius/rpc", { method: "POST", body: "{}" }), ctx(["rpc"]));
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("x-sync")).toBe("true");
  });

  it("rejects oversized bodies", async () => {
    const res = await POST(req("/api/helius/rpc", { method: "POST", body: "x".repeat(2 * 1024 * 1024 + 1) }), ctx(["rpc"]));
    expect(res.status).toBe(413);
  });
});

describe("/api/helius proxy · TEE envelope", () => {
  it("forwards Spr-Tee request headers and returns the Spr-Tee response header", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "application/octet-stream", "spr-tee": "1" } });
      }),
    );
    const res = await POST(
      req("/api/helius/spr/prove/transfer/indexed", {
        method: "POST",
        body: "cipher",
        headers: { "content-type": "application/octet-stream", "spr-tee": "1", "spr-tee-enc": "abc", "spr-tee-ciphertext": "def" },
      }),
      ctx(["spr", "prove", "transfer", "indexed"]),
    );
    const h = new Headers(calls[0].init.headers);
    expect(h.get("spr-tee")).toBe("1");
    expect(h.get("spr-tee-enc")).toBe("abc");
    expect(h.get("spr-tee-ciphertext")).toBe("def");
    expect(res.headers.get("spr-tee")).toBe("1");
  });
});
