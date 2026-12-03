// @lightprotocol/hasher.rs (a dependency of @heliuslabs/spr) inlines its WASM,
// but keeps a fallback `new URL("x.wasm", import.meta.url)` that bundlers try
// to resolve statically. Place the files where that URL points so Turbopack
// and webpack can resolve it. The inlined bytes are what actually load.
import { copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const dist = join(process.cwd(), "node_modules", "@lightprotocol", "hasher.rs", "dist");
for (const file of ["light_wasm_hasher_bg.wasm", "hasher_wasm_simd_bg.wasm"]) {
  const src = join(dist, file);
  for (const sub of ["browser-fat/es", "browser-fat/cjs", "browser-slim/es", "browser-slim/cjs"]) {
    const dir = join(dist, sub);
    if (existsSync(src) && existsSync(dir)) copyFileSync(src, join(dir, file));
  }
}
