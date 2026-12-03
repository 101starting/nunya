import { isSolanaAddress, parseUnits } from "./format";
import { MAX_BATCH } from "./privacy/engine";

export const MAX_ROWS = 200;

export interface PayrollRow {
  id: string;
  line: number;
  label?: string;
  address: string;
  amountStr: string;
  amount: bigint | null;
  error?: string;
}

const NUM = /^\d+(\.\d+)?$/;

/**
 * Accepts `address,amount`, `address,amount,label` or `label,address,amount`.
 * Comma, semicolon or tab separated. Header rows and blank lines are skipped.
 */
export function parsePayroll(text: string, decimals: number): { rows: PayrollRow[]; skipped: number; truncated: boolean } {
  const lines = text.split(/\r?\n/);
  const rows: PayrollRow[] = [];
  let skipped = 0;
  const seen = new Map<string, number>();

  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const cells = line.split(/[,;\t]/).map((c) => c.trim().replace(/^"(.*)"$/, "$1"));
    const addrIdx = cells.findIndex((c) => isSolanaAddress(c));
    const amtIdx = cells.findIndex((c, j) => j !== addrIdx && NUM.test(c.replace(/,/g, "")));
    if (addrIdx === -1 && amtIdx === -1) {
      skipped++; // header or junk
      return;
    }
    // Without a valid address, treat the longest non-amount cell as the (bad) address so the error points at it.
    const guessIdx =
      addrIdx >= 0
        ? addrIdx
        : cells.reduce((best, c, j) => (j !== amtIdx && (best === -1 || c.length > cells[best].length) ? j : best), -1);
    const address = guessIdx >= 0 ? cells[guessIdx] : "";
    const label = cells.find((c, j) => j !== guessIdx && j !== amtIdx && c.length > 0)?.slice(0, 40);
    const amountStr = amtIdx >= 0 ? cells[amtIdx].replace(/,/g, "") : "";
    const amount = amountStr ? parseUnits(amountStr, decimals) : null;

    let error: string | undefined;
    if (addrIdx === -1) error = "Invalid address";
    else if (!amountStr) error = "Missing amount";
    else if (amount === null) error = `Max ${decimals} decimals`;
    else if (amount <= 0n) error = "Amount must be > 0";
    else if (seen.has(address)) error = `Duplicate of line ${seen.get(address)}`;
    // Only a valid row claims its address; an invalid one must not make a later valid row look like a duplicate.
    if (!error) seen.set(address, i + 1);

    rows.push({ id: `${i}-${address.slice(0, 6)}`, line: i + 1, ...(label ? { label } : {}), address, amountStr, amount, ...(error ? { error } : {}) });
  });

  const truncated = rows.length > MAX_ROWS;
  return { rows: rows.slice(0, MAX_ROWS), skipped, truncated };
}

export function chunk<T>(items: T[], size = MAX_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// No sample address on purpose: a template row is one paste away from a real payment.
export const TEMPLATE = `# name, solana address, amount  (lines starting with # are ignored)
# Ana, <recipient address>, 1.25
`;

export function toCsv(rows: (string | number)[][]) {
  return rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(",")).join("\n") + "\n";
}

export function downloadText(filename: string, text: string, type = "text/csv") {
  const blob = new Blob([text], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
