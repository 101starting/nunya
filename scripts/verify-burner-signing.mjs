// Verifies the burner wallet's signing path against real Solana devnet:
// build a v1 transaction (the format the Helius SDK emits), round-trip it
// through decode → partiallySignTransaction → encode exactly like the burner
// does, then submit and confirm it. Run: node scripts/verify-burner-signing.mjs
import {
  appendTransactionMessageInstruction,
  compileTransaction,
  createKeyPairFromPrivateKeyBytes,
  createSolanaRpc,
  createTransactionMessage,
  getAddressFromPublicKey,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  lamports,
  partiallySignTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";

const RPC = process.env.DEVNET_RPC ?? "https://api.devnet.solana.com";
const rpc = createSolanaRpc(RPC);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const seed = crypto.getRandomValues(new Uint8Array(32));
const keyPair = await createKeyPairFromPrivateKeyBytes(seed);
const me = await getAddressFromPublicKey(keyPair.publicKey);
const other = await getAddressFromPublicKey((await createKeyPairFromPrivateKeyBytes(crypto.getRandomValues(new Uint8Array(32)))).publicKey);
console.log("burner", me);

// Fund it.
let funded = false;
for (let attempt = 0; attempt < 3 && !funded; attempt++) {
  try {
    const sig = await rpc.requestAirdrop(me, lamports(200_000_000n)).send();
    for (let i = 0; i < 30; i++) {
      const s = await rpc.getSignatureStatuses([sig]).send();
      if (s.value[0]?.confirmationStatus === "confirmed" || s.value[0]?.confirmationStatus === "finalized") {
        funded = true;
        break;
      }
      await sleep(1000);
    }
  } catch (e) {
    console.log("airdrop attempt failed:", e.message?.slice(0, 120));
    await sleep(3000);
  }
}
if (!funded) {
  console.log("RESULT: SKIPPED — devnet faucet refused (rate limit). Signing path not exercised on-chain.");
  process.exit(2);
}

for (const version of [1, 0, "legacy"]) {
  const { value: bh } = await rpc.getLatestBlockhash().send();
  const msg = pipe(
    createTransactionMessage({ version }),
    (m) => setTransactionMessageFeePayer(me, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
    (m) => appendTransactionMessageInstruction(getTransferSolInstruction({ source: { address: me }, destination: other, amount: lamports(1_000_000n) }), m),
  );
  const unsigned = compileTransaction(msg);
  // What the app hands the wallet:
  const wire = new Uint8Array(getTransactionEncoder().encode(unsigned));
  // What the burner does:
  const tx = getTransactionDecoder().decode(wire);
  const signed = await partiallySignTransaction([keyPair], tx);
  const signedWire = new Uint8Array(getTransactionEncoder().encode(signed));
  // What the app does with the result:
  const back = getTransactionDecoder().decode(signedWire);
  const sig = getSignatureFromTransaction(back);
  try {
    await rpc.sendTransaction(getBase64EncodedWireTransaction(back), { encoding: "base64", preflightCommitment: "confirmed" }).send();
    let ok = false;
    for (let i = 0; i < 40 && !ok; i++) {
      const s = await rpc.getSignatureStatuses([sig]).send();
      if (s.value[0]?.err) throw new Error("on-chain error " + JSON.stringify(s.value[0].err));
      ok = s.value[0]?.confirmationStatus === "confirmed" || s.value[0]?.confirmationStatus === "finalized";
      if (!ok) await sleep(750);
    }
    console.log(`v${version}: ${ok ? "CONFIRMED" : "NOT CONFIRMED"} ${sig}`);
  } catch (e) {
    console.log(`v${version}: FAILED ${e.message?.slice(0, 200)}`);
  }
}
