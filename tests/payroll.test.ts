import { describe, expect, it } from "vitest";
import { chunk, MAX_ROWS, parsePayroll, TEMPLATE, toCsv } from "@/lib/payroll";

const A = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const B = "regy3WAeRXMYuMYxr5iK3Bf9Arr3PcxGxyzAddbiqDQ";
const C = "ring1GaLCuJnkUMVkX2JeZLTTX17wKsV4fZmPVzXANW";

describe("parsePayroll", () => {
  it("reads name,address,amount with a header", () => {
    const { rows, skipped } = parsePayroll(`name,address,amount\nAna,${A},1.25\nBen,${B},0.8`, 9);
    expect(skipped).toBe(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ label: "Ana", address: A, amount: 1_250_000_000n, line: 2 });
    expect(rows[1].error).toBeUndefined();
  });

  it("accepts address-first, semicolons, tabs, quotes and comments", () => {
    const { rows } = parsePayroll(`# comment\n${A};2\n"${B}"\t3\t"Ben"\n\n`, 6);
    expect(rows.map((r) => [r.address, r.amount, r.label])).toEqual([
      [A, 2_000_000n, undefined],
      [B, 3_000_000n, "Ben"],
    ]);
  });

  it("flags invalid address, missing amount, precision, zero and duplicates", () => {
    const { rows } = parsePayroll(`Cam,notanaddress,3\nDee,${A}\n${B},1.0000001\n${C},0\nAna,${A},1\nAna2,${A},2`, 6);
    expect(rows[0]).toMatchObject({ error: "Invalid address", address: "notanaddress", label: "Cam" });
    expect(rows[1].error).toBe("Missing amount");
    expect(rows[2].error).toMatch(/decimals/);
    expect(rows[3].error).toMatch(/> 0/);
    expect(rows[4].error).toBeUndefined();
    expect(rows[5].error).toMatch(/Duplicate of line 5/);
  });

  it("caps at MAX_ROWS", () => {
    const many = Array.from({ length: MAX_ROWS + 5 }, (_, i) => `${A},${i + 1}`).join("\n");
    const { rows, truncated } = parsePayroll(many, 9);
    expect(truncated).toBe(true);
    expect(rows).toHaveLength(MAX_ROWS);
  });

  it("template parses to zero payable rows (no sample address)", () => {
    expect(parsePayroll(TEMPLATE, 9).rows).toHaveLength(0);
  });
});

describe("chunk / csv", () => {
  it("chunks into batches of 15", () => {
    const c = chunk(Array.from({ length: 31 }, (_, i) => i));
    expect(c.map((x) => x.length)).toEqual([15, 15, 1]);
  });
  it("escapes CSV fields", () => {
    expect(toCsv([["a,b", 'say "hi"', 3]])).toBe(`"a,b","say ""hi""",3\n`);
  });
});
