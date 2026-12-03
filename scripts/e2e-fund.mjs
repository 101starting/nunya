// Sends SOL from the .e2e master key: node scripts/e2e-fund.mjs <address> [sol]  (E2E_NETWORK=mainnet for mainnet)
import fs from "node:fs";
import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createKeyPairFromPrivateKeyBytes,
  createSolanaRpc,
  createTransactionMessage,
  getAddressFromPublicKey,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  lamports,
  partiallySignTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";

const [to, sol = "0.3"] = process.argv.slice(2);
const NET = process.env.E2E_NETWORK === "mainnet" ? "mainnet" : "devnet";
const key = (process.env.HELIUS_API_KEY ?? fs.readFileSync(".env.local", "utf8").match(/^HELIUS_API_KEY=(.*)$/m)?.[1] ?? "").replace(/["\r\s]/g, "");
const rpc = createSolanaRpc(`https://${NET}.helius-rpc.com/?api-key=${key}`);
const seed = Uint8Array.from(Buffer.from(JSON.parse(fs.readFileSync(NET === "mainnet" ? ".e2e/master-mainnet.json" : ".e2e/master.json", "utf8")).seed, "hex"));
const kp = await createKeyPairFromPrivateKeyBytes(seed);
const from = await getAddressFromPublicKey(kp.publicKey);
const { value: bh } = await rpc.getLatestBlockhash().send();
const msg = pipe(
  createTransactionMessage({ version: 0 }),
  (m) => setTransactionMessageFeePayer(from, m),
  (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
  (m) => appendTransactionMessageInstructions([getTransferSolInstruction({ source: { address: from }, destination: to, amount: lamports(BigInt(Math.round(Number(sol) * 1e9))) })], m),
);
const signed = await partiallySignTransaction([kp], compileTransaction(msg));
await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64" }).send();
const sig = getSignatureFromTransaction(signed);
for (let i = 0; i < 40; i++) {
  const s = await rpc.getSignatureStatuses([sig]).send();
  if (s.value[0]?.confirmationStatus) {
    console.log(`sent ${sol} SOL to ${to}: ${sig}`);
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 750));
}
console.log("not confirmed", sig);
process.exit(1);
