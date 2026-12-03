# NUNYA

*Nunya business.* **Quantum-resistant keys. Private payments.** On Solana.

**Live:** [nunyabiz.fun](https://nunyabiz.fun) · **Verify it yourself:** [nunyabiz.fun/verify](https://nunyabiz.fun/verify)

NUNYA does two things:

1. **Quantum Vault.** A Solana vault for SOL and USDC that is spent with hash-based one-time signatures
   (Winternitz over SHA-256) instead of Ed25519. Shor's algorithm breaks elliptic-curve keys; it has no
   curve to attack here. The vault runs on Blueshift's open-source
   [WinterWallet](https://github.com/blueshift-gg/winterwallet) program, and Solana's validators check
   every signature on-chain.
2. **Private payments.** Confidential transfers, pay-me links, payroll and checkout on
   [Helius Privacy](https://www.helius.dev/privacy), through the official
   [`@heliuslabs/spr`](https://www.npmjs.com/package/@heliuslabs/spr) SDK. Amounts are encrypted and
   proven with zero-knowledge proofs.

Together: **quantum-safe savings.** Get paid privately, then move it into the vault.

NUNYA is non-custodial. Wallet keys never leave the wallet, the vault phrase never leaves the browser tab,
and there is no NUNYA database.

---

## Proof

Everything below can be checked without trusting this repo's authors.

### 1. The signing code is byte-identical to the reference implementation

`lib/quantum/winternitz.ts` is checked against Blueshift's published fixtures
([`tests/fixtures/winterwallet`](tests/fixtures/winterwallet), copied from
[their repo](https://github.com/blueshift-gg/winterwallet/tree/master/fixtures)): wallet IDs, every
one-time-key root, signatures (byte for byte), Merkle roots, and the exact instruction bytes for
initialize, deposit, withdraw, close and token transfers.

```bash
npm test        # 81 tests, 32 of them for the vault
```

The same check runs in your browser at [nunyabiz.fun/verify](https://nunyabiz.fun/verify) (11 checks,
under a second, nothing sent anywhere).

### 2. The program is live, and the same binary runs on mainnet and devnet

| | |
|---|---|
| Program | [`winter5vMwvf51xrSVPTxbAAD6qiSTmPeRTSizMCQCa`](https://explorer.solana.com/address/winter5vMwvf51xrSVPTxbAAD6qiSTmPeRTSizMCQCa) |
| Binary SHA-256 (mainnet = devnet) | `7d93a6c7ada77063ba331d08cd0c5c9473b35b19f2a79d1cbda893161b371abf` |
| Source | [github.com/blueshift-gg/winterwallet](https://github.com/blueshift-gg/winterwallet) |

The Verify page downloads the deployed binary from both networks and hashes it in your browser.

### 3. Real transactions against the live program

Scripted end-to-end runs on devnet ([`scripts/quantum-devnet.mjs`](scripts/quantum-devnet.mjs),
[`scripts/quantum-tokens-devnet.mjs`](scripts/quantum-tokens-devnet.mjs)), 10/10 steps passing in each.

**SOL vault**

| Step | Transaction |
|---|---|
| Create + fund vault | [`265Etv7M…UWvkD8`](https://explorer.solana.com/tx/265Etv7MqhjgwzndWtfzzCNyLcYVSuDvAW8TdVpzjiDjJg7hT9Yj8Sr7gSo8BYdiDvDd1TyVfz772eYYW8UWvkD8?cluster=devnet) |
| Deposit more SOL | [`5mF59AeE…5oXT7Lx`](https://explorer.solana.com/tx/5mF59AeE236Zb8wv82ut3pD6E9ofyCywe9gs2hUGrKB1JR6JofN1UmhTM9iECW1k7NESKMQmE2GLPzxGD5oXT7Lx?cluster=devnet) |
| Withdraw (one-time key #1) | [`dbgLrRtA…9wdxmhm`](https://explorer.solana.com/tx/dbgLrRtAkMz95wXsoBCsjiHHvwVj6CyVSSfDCwzx6hvm3a2WbkwY3op1ZFvNXGZXigrx7cNLKY8TvJR39wdxmhm?cluster=devnet) |
| Close (one-time key #2) | [`3TgzkETe…9AE8KFQu`](https://explorer.solana.com/tx/3TgzkETeBd33VVACiPoDxovcPaXkGZAW67L2kGv3Z8ftkJU8PggZj6r4d4tQ2KenJQYnjb6nuQWmgYi99AE8KFQu?cluster=devnet) |
| Withdrawal signed by the wrong key | rejected by the program: `missing required signature` |
| Replay of a used signature | rejected by the program: `missing required signature` |

**Token vault** (an SPL test token on the same Token program as USDC)

| Step | Transaction |
|---|---|
| Create test token | [`32h6qe5K…SvwvE8`](https://explorer.solana.com/tx/32h6qe5K11mSZj39otLXsya3UHCwGnadbupFP7qTnGQMSk7j78BkVgfVuX5isckNfg8Zta4Th4VVYbTpReSvwvE8?cluster=devnet) |
| Create vault | [`26jKfkw3…J4jrzok`](https://explorer.solana.com/tx/26jKfkw3ykZYPeAFmxpyefpQ2RZdHPQNiUnR2E2qRsnDRMXVorE4r9xwngarDmU4mCaqkvaDNQcfTquvqJ4jrzok?cluster=devnet) |
| Deposit tokens | [`3KtYjXqQ…n8way1As`](https://explorer.solana.com/tx/3KtYjXqQtcEJqFskAkyc4CrVH2hHj36YU9jMV6QoRKHP9zr9SeE7v1xUvSVSZm7uu5GYoJPh7mTtPpotn8way1As?cluster=devnet) |
| Withdraw (one-time key #1) | [`3JMoZDnb…3sWmKCKu`](https://explorer.solana.com/tx/3JMoZDnbyiTz447fabaUQVpUfzif6CHAPg2AWnthQhTgwdkg6xZSMgyvtuquJcnQwGyurnR6WT1bqKxu3sWmKCKu?cluster=devnet) |
| Withdraw (one-time key #2) | [`4xXDXree…y4sCt9hi`](https://explorer.solana.com/tx/4xXDXreeRMPArav7eYTu3D5w5Rb926eTcje2tPe7Uwm2hYK5W1Ccotv6BoHBYGhAViwSGFra2T7TKUt7y4sCt9hi?cluster=devnet) |
| Close vault + token account (key #3) | [`2jzqPTox…JwcVQLyz`](https://explorer.solana.com/tx/2jzqPToxrNPdtrktX74suwKc8VxaPo24wRGhtwT1TGfYGbfZDgZ8DtiQxAmRjSxyUgLb2Q1fg6cLNjDAwJcVQLyz?cluster=devnet) |
| Token withdrawal signed by the wrong key | rejected by the program |
| Replay of a used signature | rejected by the program |

Run them yourself with a little devnet SOL (see [Scripts](#scripts)).

---

## How the vault works

- **Keys.** A 24-word BIP-39 phrase is generated in the browser tab. Every one-time key derives from it;
  none derive from your wallet. The phrase is never stored or sent.
- **One key, one signature.** The vault account stores a commitment (Merkle root) to its next one-time
  key. Each spend is signed with that key over the vault ID, the current root, the *next* root, every
  account involved and the exact instructions, then the vault moves to the next key. A used signature is
  worthless to replay.
- **Checked on-chain.** The program recomputes the signature's ~6,000 SHA-256 steps inside the
  transaction. No valid hash signature, no movement.
- **Tokens.** The vault's PDA owns its associated token accounts. Deposits are plain token transfers in;
  withdrawals are token transfers the vault authorizes with its one-time signature.

Safety rules enforced in [`lib/quantum/vault.ts`](lib/quantum/vault.ts), because a one-time key forgives
nothing:

1. Only ever sign at the position the **chain** says is current. Local state is a hint, never the authority.
2. Pin the message per position before signing. A spend that didn't land can be re-sent (same signature);
   a *different* message at that position is refused.
3. Never create a vault at an address with history (a closed vault's first keys are spent).
4. Create and fund atomically, and only deposit when the on-chain key is provably yours.
5. Close only when token accounts are empty; their rent is swept back with the vault.

| File | What |
|---|---|
| [`lib/quantum/winternitz.ts`](lib/quantum/winternitz.ts) | Winternitz one-time signatures, key derivation, Merkle roots |
| [`lib/quantum/winterwallet.ts`](lib/quantum/winterwallet.ts) | Program client: instruction encodings, PDAs, token accounts |
| [`lib/quantum/vault.ts`](lib/quantum/vault.ts) | The vault, with the safety rules above |
| [`lib/quantum/rpc.ts`](lib/quantum/rpc.ts) | Sending and confirming vault transactions |
| [`components/quantum/QuantumVault.tsx`](components/quantum/QuantumVault.tsx) | The vault UI (`/app/vault`) |
| [`components/verify/VerifyPanel.tsx`](components/verify/VerifyPanel.tsx) | The Verify page (`/verify`) |

## How private payments work

| Route | What it does |
| --- | --- |
| `/app` | Private ledger: decrypted balances and history, who can see what per transaction, CSV export |
| `/app/send` · `/fund` · `/receive` | Confidential send / public withdrawal, SOL + USDC deposits, address + registration |
| `/app/vault` | The Quantum Vault |
| `/app/request` | Pay-me links. Details live in the URL fragment (`/pay#…`), never sent to a server |
| `/pay` | Public payer page: registry check, unlock, top-up shortfall, pay, receipt |
| `/app/payroll` | CSV → confidential batches of up to 15, optional public withdrawals, receipt CSV |
| `/app/checkout` | Orders with a unique amount tag, QR + embeddable button, auto "Paid" on matching inbound transfers |
| `/verify` | Re-run the proof, read the program from the chain, follow the transactions |

- **Wallets.** Wallet Standard directly (`components/providers/WalletProvider.tsx`): any standard
  Solana wallet with `signMessage` + `signTransaction`. The wallet signs every transaction.
- **Privacy engine.** `lib/privacy/engine.ts` is the interface the UI uses; `lib/privacy/helius.ts`
  implements it with the SDK. Viewing keys are derived in memory from a wallet signature over the SDK's
  derivation message. Nothing private is persisted: keys, balances, history and payroll lists live in
  memory for the tab.
- **Proxy.** `app/api/helius/[...path]` forwards to a fixed set of upstreams (RPC, the `/v1/spr`
  indexer and prover, the signed TEE policy) and adds the API key server-side. Same-origin only. Prover
  payloads are HPKE-encrypted by the SDK to an attested enclave, so the proxy only relays ciphertext.

| Privacy (Default Ring) | Asset | Amount | Sender | Recipient |
|---|---|---|---|---|
| Deposit (public → private) | public | public | public | public |
| Confidential transfer | **encrypted** | **encrypted** | public | public |
| Withdraw (private → public) | public | public | public | public |

Source: [Helius privacy concepts](https://www.helius.dev/docs/privacy/concepts/overview).

---

## Run it

```bash
npm install          # also runs scripts/postinstall.mjs (see Notes)
cp .env.example .env.local
# set HELIUS_API_KEY (server-only): https://dashboard.helius.dev
npm run dev
```

| Env | Where | Purpose |
| --- | --- | --- |
| `HELIUS_API_KEY` | server only | Helius RPC, indexer and prover gateway |
| `NEXT_PUBLIC_SOLANA_NETWORK` | public | `mainnet` (default) or `devnet` |

Without `HELIUS_API_KEY` the site runs as a labeled demo: wallet connection and public balances are real,
private transactions are off.

### Scripts

| Command | What |
|---|---|
| `npm test` | Unit tests (Vitest), including the reference-fixture checks |
| `npm run typecheck` | TypeScript |
| `node scripts/quantum-devnet.mjs` | Full SOL vault cycle on devnet against the live program |
| `node scripts/quantum-tokens-devnet.mjs` | Full token vault cycle on devnet with a throwaway SPL token |

The devnet scripts pay fees from a keypair you provide (`.e2e/master.json` with a hex `seed`, or a file
given as `PAYER_FILE`). `.e2e/` is git-ignored; nothing in it is ever committed.

Stack: Next.js 16, React 19, TypeScript, Tailwind v4, `@solana/kit`, `@heliuslabs/spr`, `@noble/hashes`,
`@scure/bip39`.

## Trust assumptions

Stated plainly, so you can judge for yourself:

- **WinterWallet** is Blueshift's program, MIT-licensed and open source. NUNYA did not write it. The
  upgrade authority is shown live on the Verify page.
- **Helius Privacy** runs the private-payment rails: its on-chain programs, indexer and prover enclave.
  The SDK is `0.9.0-alpha`.
- **The vault is transparent by design.** Balances and movements are public on-chain; it protects
  *ownership* against quantum attacks, not privacy. Private payments are the other half.
- **Your vault phrase is the only key.** Lose it and the vault can't be spent. NUNYA can't recover it.
- NUNYA is an independent interface, not affiliated with Helius or Blueshift, and has not had a
  third-party audit. Not financial advice.

## Notes

- `scripts/postinstall.mjs` copies two WASM files inside `@lightprotocol/hasher.rs` so Turbopack can
  resolve a fallback `new URL(..., import.meta.url)`; the inlined WASM is what actually loads.
- The SDK emits Solana **v1** transactions. Wallets that can't parse v1 fail at signing with a clear error.

## License

[MIT](LICENSE). The WinterWallet program and the Helius SDK are covered by their own licenses.
