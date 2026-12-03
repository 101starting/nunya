import { describe, expect, it } from "vitest";
import { base58Decode, formatUnits, isSolanaAddress, parseUnits, sanitizeAmountInput, shorten } from "@/lib/format";

const A = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

describe("parseUnits", () => {
  it("parses whole and fractional amounts", () => {
    expect(parseUnits("1", 9)).toBe(1_000_000_000n);
    expect(parseUnits("1.5", 9)).toBe(1_500_000_000n);
    expect(parseUnits("0.000000001", 9)).toBe(1n);
    expect(parseUnits(".5", 6)).toBe(500_000n);
    expect(parseUnits("2.", 6)).toBe(2_000_000n);
    expect(parseUnits("1,000.25", 6)).toBe(1_000_250_000n);
  });
  it("rejects bad input and excess precision", () => {
    expect(parseUnits("", 9)).toBeNull();
    expect(parseUnits(".", 9)).toBeNull();
    expect(parseUnits("abc", 9)).toBeNull();
    expect(parseUnits("1.2.3", 9)).toBeNull();
    expect(parseUnits("-1", 9)).toBeNull();
    expect(parseUnits("0.0000001", 6)).toBeNull();
  });
});

describe("formatUnits", () => {
  it("groups, trims and truncates", () => {
    expect(formatUnits(1_234_567_890_000n, 9)).toBe("1,234.56789");
    expect(formatUnits(1_000_000_000n, 9)).toBe("1");
    expect(formatUnits(1n, 9, 9)).toBe("0.000000001");
    expect(formatUnits(1n, 9)).toBe("0"); // below default 6 fraction digits
    expect(formatUnits(-2_500_000n, 6)).toBe("-2.5");
  });
  it("round-trips with parseUnits at full precision", () => {
    for (const v of [0n, 1n, 42n, 8_500_009_854n, 123_456_789_012_345n]) {
      expect(parseUnits(formatUnits(v, 9, 9).replace(/,/g, ""), 9)).toBe(v);
    }
  });
});

describe("sanitizeAmountInput", () => {
  it("keeps one dot, digits only, bounded decimals", () => {
    expect(sanitizeAmountInput("1.2.5abc", 9)).toBe("1.25");
    expect(sanitizeAmountInput("1,5", 9)).toBe("1.5");
    expect(sanitizeAmountInput("0001.0", 9)).toBe("1.0");
    expect(sanitizeAmountInput("1.1234567", 6)).toBe("1.123456");
    expect(sanitizeAmountInput("$12", 6)).toBe("12");
  });
});

describe("addresses", () => {
  it("accepts 32-byte base58 and rejects everything else", () => {
    expect(isSolanaAddress(A)).toBe(true);
    expect(isSolanaAddress("11111111111111111111111111111111")).toBe(true);
    expect(isSolanaAddress("notanaddress")).toBe(false);
    expect(isSolanaAddress(A + "1")).toBe(false);
    expect(isSolanaAddress(A.replace("W", "0"))).toBe(false); // 0 is not base58
    expect(isSolanaAddress("")).toBe(false);
  });
  it("decodes base58 to 32 bytes", () => {
    expect(base58Decode(A)?.length).toBe(32);
    expect(base58Decode("11111111111111111111111111111111")).toEqual(new Uint8Array(32));
  });
  it("shortens", () => {
    expect(shorten(A)).toBe("9WzD…AWWM");
    expect(shorten("abc")).toBe("abc");
  });
});
