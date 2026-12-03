import { describe, expect, it } from "vitest";
import { buildPayUrl, parsePayHash } from "@/lib/paylink";
import { ASSETS } from "@/lib/assets";

const TO = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const SOL = ASSETS[0];
const USDC = ASSETS[1];
const hashOf = (url: string) => url.slice(url.indexOf("#"));

describe("pay links", () => {
  it("round-trips every field", () => {
    const url = buildPayUrl("https://x.test", { to: TO, asset: USDC, amount: "8.500321", label: "Night Shift", note: "2× flat white, oat", ref: "GBMFNF" });
    expect(url.startsWith("https://x.test/pay#")).toBe(true);
    const r = parsePayHash(hashOf(url));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.request).toMatchObject({ to: TO, amount: "8.500321", label: "Night Shift", note: "2× flat white, oat", ref: "GBMFNF", network: "devnet" });
    expect(r.request.asset.symbol).toBe("USDC");
  });

  it("keeps details out of the path and query (fragment only)", () => {
    const url = new URL(buildPayUrl("https://x.test", { to: TO, asset: SOL, amount: "1" }));
    expect(url.pathname).toBe("/pay");
    expect(url.search).toBe("");
    expect(url.hash).toContain(TO);
  });

  it("supports payer-chosen amounts", () => {
    const r = parsePayHash(hashOf(buildPayUrl("https://x.test", { to: TO, asset: SOL })));
    expect(r.ok && r.request.amount).toBe(undefined);
  });

  it("rejects broken links with a reason", () => {
    expect(parsePayHash("")).toMatchObject({ ok: false });
    expect(parsePayHash("#to=nope&asset=SOL")).toMatchObject({ ok: false, reason: expect.stringMatching(/address/) });
    expect(parsePayHash(`#to=${TO}&asset=DOGE`)).toMatchObject({ ok: false, reason: expect.stringMatching(/asset/) });
    expect(parsePayHash(`#to=${TO}&asset=SOL&amt=-1`)).toMatchObject({ ok: false });
    expect(parsePayHash(`#to=${TO}&asset=SOL&amt=0`)).toMatchObject({ ok: false });
    expect(parsePayHash(`#to=${TO}&asset=USDC&amt=1.0000001`)).toMatchObject({ ok: false }); // 7 decimals > 6
    expect(parsePayHash(`#to=${TO}&asset=SOL&ref=<script>`)).toMatchObject({ ok: false });
  });

  it("refuses links for the other network", () => {
    expect(parsePayHash(`#to=${TO}&asset=SOL&net=mainnet`)).toMatchObject({ ok: false, reason: expect.stringMatching(/Mainnet/) });
  });

  it("strips control characters and truncates long text", () => {
    const r = parsePayHash(`#to=${TO}&asset=SOL&label=${encodeURIComponent("A\u0000B" + "x".repeat(200))}&note=${encodeURIComponent("n".repeat(500))}`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.request.label?.startsWith("AB")).toBe(true);
    expect(r.request.label!.length).toBe(60);
    expect(r.request.note!.length).toBe(140);
  });

  it("accepts the asset by mint as well as symbol", () => {
    expect(parsePayHash(`#to=${TO}&asset=${USDC.mint}`)).toMatchObject({ ok: true });
  });
});
