import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  // Unit tests pin devnet so network-specific assertions stay stable.
  test: { environment: "node", include: ["tests/**/*.test.ts"], env: { NEXT_PUBLIC_SOLANA_NETWORK: "devnet" } },
});
