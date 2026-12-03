import { describe, expect, it } from "vitest";
import { explainError } from "@/lib/privacy/engine";
import { DEPOSIT_REVEALS, KIND_REVEALS, MODES } from "@/lib/privacy/modes";

const err = (code: string, extra: object = {}) => Object.assign(new Error("x"), { code, ...extra });

describe("explainError", () => {
  it("maps wallet rejection", () => {
    const e = Object.assign(new Error("Request declined in your wallet."), { name: "WalletRejectedError" });
    expect(explainError(e)).toMatch(/declined/);
  });
  it("maps SDK codes to plain sentences", () => {
    expect(explainError(err("WALLET_INSUFFICIENT_BALANCE"))).toMatch(/Not enough private balance/);
    expect(explainError(err("WALLET_RECIPIENT_NOT_REGISTERED"))).toMatch(/Withdraw to public/);
    expect(explainError(err("WALLET_TOO_MANY_INPUTS"))).toMatch(/Merge/);
    expect(explainError(err("X", { causeCode: "WALLET_UNRESOLVED_ASSET" }))).toMatch(/isn't registered/);
  });
  it("recognises an auth failure before the generic RPC message", () => {
    expect(explainError(err("CLIENT_RPC", { details: { status: 401 } }))).toMatch(/API key/);
    expect(explainError(err("CLIENT_RPC"))).toMatch(/RPC/);
  });
  it("doesn't mistake numbers containing 401 for auth errors", () => {
    expect(explainError(new Error("slot 1401999 not found"))).not.toMatch(/API key/);
  });
  it("truncates long raw messages", () => {
    expect(explainError(new Error("x".repeat(500))).length).toBeLessThanOrEqual(181);
  });
});

describe("privacy model claims", () => {
  it("never claims the Default Ring hides participants", () => {
    const def = MODES.find((m) => m.id === "private")!;
    expect(def.reveals).toEqual({ asset: "hidden", amount: "hidden", sender: "public", recipient: "public" });
    expect(KIND_REVEALS.privateTransfer.sender).toBe("public");
    expect(KIND_REVEALS.privateTransfer.recipient).toBe("public");
  });
  it("treats deposits and withdrawals as fully public", () => {
    for (const v of [DEPOSIT_REVEALS, KIND_REVEALS.deposit, KIND_REVEALS.publicWithdrawal]) {
      expect(Object.values(v).every((x) => x === "public")).toBe(true);
    }
  });
  it("keeps anonymous mode unavailable in this app", () => {
    expect(MODES.find((m) => m.id === "anonymous")?.available).toBe(false);
  });
});

describe("SDK alignment", () => {
  it("uses the SDK's own id for native SOL", async () => {
    const { SOL_MINT } = await import("@heliuslabs/spr");
    const { SOL_MINT_ADDRESS } = await import("@/lib/privacy/engine");
    expect(SOL_MINT_ADDRESS).toBe(SOL_MINT);
  });
  it("the default asset list leads with SDK-native SOL", async () => {
    const { ASSETS } = await import("@/lib/assets");
    const { SOL_MINT } = await import("@heliuslabs/spr");
    expect(ASSETS[0].mint).toBe(SOL_MINT);
  });
});
