export function shorten(address: string, head = 4, tail = 4) {
  if (address.length <= head + tail + 1) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

/** Format base units with grouping, trimming trailing zeros. */
export function formatUnits(amount: bigint, decimals: number, maxFraction = 6) {
  const neg = amount < 0n;
  const abs = neg ? -amount : amount;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  let frac = (abs % base).toString().padStart(decimals, "0").slice(0, maxFraction).replace(/0+$/, "");
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${wholeStr}${frac ? "." + frac : ""}`;
}

/** Parse a user-typed decimal string to base units. Returns null when invalid. */
export function parseUnits(value: string, decimals: number): bigint | null {
  const v = value.trim().replace(/,/g, "");
  if (!/^\d*\.?\d*$/.test(v) || v === "" || v === ".") return null;
  const [w = "0", f = ""] = v.split(".");
  if (f.length > decimals) return null;
  try {
    return BigInt(w || "0") * 10n ** BigInt(decimals) + BigInt((f.padEnd(decimals, "0")) || "0");
  } catch {
    return null;
  }
}

/** Keep the amount field sane while typing: digits, one dot, bounded decimals. */
export function sanitizeAmountInput(value: string, decimals: number) {
  let v = value.replace(/,/g, ".").replace(/[^\d.]/g, "");
  const firstDot = v.indexOf(".");
  if (firstDot !== -1) v = v.slice(0, firstDot + 1) + v.slice(firstDot + 1).replace(/\./g, "");
  const [w, f] = v.split(".");
  if (f !== undefined) v = `${w}.${f.slice(0, decimals)}`;
  if (/^0\d/.test(v)) v = v.replace(/^0+(?=\d)/, "");
  return v;
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58Decode(s: string): Uint8Array | null {
  if (!BASE58.test(s)) return null;
  let n = 0n;
  for (const c of s) n = n * 58n + BigInt(ALPHABET.indexOf(c));
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  for (const c of s) {
    if (c === "1") bytes.unshift(0);
    else break;
  }
  return new Uint8Array(bytes);
}

/** A Solana address is base58 that decodes to exactly 32 bytes. */
export function isSolanaAddress(s: string) {
  const t = s.trim();
  if (t.length < 32 || t.length > 44) return false;
  const b = base58Decode(t);
  return b !== null && b.length === 32;
}
