// Devnet helper for promo capture: the .e2e master key privately pays <to> <lamports>.
// Registers and funds the master's private balance as needed.
import fs from "node:fs";
import { createKeyPairFromPrivateKeyBytes, getAddressEncoder, getAddressFromPublicKey, getBase64EncodedWireTransaction, getSignatureFromTransaction, partiallySignTransaction, signBytes } from "@solana/kit";
import * as spr from "@heliuslabs/spr";
import { SprClient, SignedTeePolicy } from "@heliuslabs/spr/client";
import { ed25519DerivationMessage } from "@heliuslabs/spr/keypair";
import { initializePoseidon } from "@heliuslabs/spr/wallet";

const [to, lamportsArg] = process.argv.slice(2);
const amount = BigInt(lamportsArg);
const KEY = fs.readFileSync(".env.local", "utf8").match(/^HELIUS_API_KEY=(.*)$/m)[1].replace(/["\r\s]/g, "");
const HOST = "https://devnet.helius-rpc.com";
const keyedFetch = (input, init) => {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!raw.startsWith(HOST)) return fetch(input, init);
  const u = new URL(raw);
  u.searchParams.set("api-key", KEY);
  return typeof input === "string" || input instanceof URL ? fetch(u.href, init) : fetch(new Request(u.href, input), init);
};
await initializePoseidon();
const client = new SprClient({ solanaRpcUrl: `${HOST}/`, indexerUrl: `${HOST}/v1/spr`, proverUrl: `${HOST}/v1/spr`, proverTee: SignedTeePolicy.forNetwork("devnet"), fetch: keyedFetch, commitment: "confirmed" });

const seed = Uint8Array.from(Buffer.from(JSON.parse(fs.readFileSync(".e2e/master.json", "utf8")).seed, "hex"));
const keyPair = await createKeyPairFromPrivateKeyBytes(seed);
const owner = await getAddressFromPublicKey(keyPair.publicKey);
const submit = async (tx) => {
  const s = await partiallySignTransaction([keyPair], tx);
  await client.solanaRpc.sendTransaction(getBase64EncodedWireTransaction(s), { encoding: "base64" }).send();
  const sig = getSignatureFromTransaction(s);
  return { sig, slot: await client.confirmTransaction(sig) };
};
const sigd = new Uint8Array(await signBytes(keyPair.privateKey, ed25519DerivationMessage(new Uint8Array(getAddressEncoder().encode(owner)))));
const keys = spr.LocalKeys.fromDerivationSeed({ solanaPublicKey: owner, derivationSeed: sigd }, client.proofService);
const wallet = new spr.Wallet({ identity: keys.address() });

const reg = await spr.buildRegistrationTransaction({ client, owner, address: keys.address() });
if (reg) await submit(reg);
await spr.syncWallet({ client, wallet, keys });
let bal = wallet.balance(spr.SOL_MINT).amount;
if (bal < amount + 1_000_000n) {
  const dep = await submit(await spr.buildDepositTransaction({ client, feePayer: owner, recipient: keys.address(), amount: amount + 3_000_000n - bal }));
  await spr.syncWallet({ client, wallet, keys, config: { requireSlot: dep.slot } });
}
const r = await submit(await spr.buildTransferTransaction({ client, wallet, keys, feePayer: owner, recipient: to, amount }));
console.log(`paid ${amount} lamports privately to ${to}: ${r.sig}`);
