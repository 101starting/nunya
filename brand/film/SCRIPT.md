# NUNYA — "Expiry Date" · launch film

**Length** 43.5 s · **Format** 16:9 (1920×1080), 60 fps, H.264 + AAC 320 kbps, mastered to −14 LUFS.
**Score** original, 120 BPM, D minor resolving to D major at the brand reveal. No narration, so no caption track is needed: every word is on-screen type.

## Concept

Every Solana wallet signs with one key, forever. A large enough quantum computer breaks that key, and with it every signature the key will ever make. The film opens on that idea, then introduces the Quantum Vault: SOL held by hash-based one-time keys, a new key for every spend. Private payments follow as the rest of the product.

The brand artifact from the site, the black glass orb with its lime ring, is the hinge between the problem and the product. The wink is the sign-off.

## Accuracy notes

- Every screen in the film is the **real NUNYA app**, recorded from the actual site:
  - The phone home screen comes from production.
  - The app flows come from a devnet build using a throwaway wallet. Every transaction shown actually happened onchain: the vault creation and withdrawal, the send, the pay link and the checkout payment.
- Network labels were hidden in the devnet recordings; the UI is identical on mainnet.
- The copy only claims what the product does:
  - **"Hash-based keys." / "One key. One signature."**: the vault signs with Winternitz one-time signatures built from SHA-256.
  - **"Amounts, encrypted."**: private transfers encrypt the asset and amount.
- The quantum claims are about the vault. The film does not say private transfers are quantum-resistant.

## Script & shot breakdown

| # | Time | Shot | Picture | On-screen type | Sound |
|---|------|------|---------|----------------|-------|
| **01 HOOK** | 0.00–0.22 | Extreme close, locked | A single lime spark flares in black void | — | Sub hit + glass glint |
| | 0.22–1.90 | Dolly-in, speed ramp | Camera dives through a tunnel of thousands of signed transfers | — | Whoosh, rising tone, a rain of data ticks |
| | 1.90–4.00 | Time freeze, slow drift, rack focus | Everything hangs in the air; focus pulls onto one transfer | **Every key on Solana / has an expiry date.** | Near-silence, one low tone, a soft chord as the line lands |
| **02 BUILD** | 4.00–8.40 | Whip-in, pull-back orbit | One wallet's map: one key at the centre, lines to every transaction it ever signed | **One key. · Every signature. · Forever.** | Half-time pulse, sub bass, chord stabs |
| | 7.50–8.40 | Wide | The whole map turns red and flickers | **Until quantum.** | Reverse swell → impact |
| | 8.40–9.00 | Fast push to the key | — | — | Riser and snare roll, then 120 ms of silence |
| **03 REVEAL** | 9.00–9.75 | Push-through | A lime wave radiates from the centre and seals the map | — | **Drop**: impact, stab, a descending sparkle sweep |
| | 9.75–10.60 | Implosion | The map collapses into a point… and the NUNYA orb is born | — | Reverse swell → glint + sub |
| | 10.60–12.00 | Macro orbit, shallow depth of field | Black glass orb, lime ring, fragments in orbit | — | Half-time groove begins |
| | 12.00–14.00 | Crane up / dolly-in | The phone rises through the ring showing the live home screen: "Quantum-resistant keys. Private payments." | — | Whoosh up, riser |
| **04 EXPERIENCE** | 14.00–19.00 | Tracking shot, then a push-in | Real **Quantum Vault**: the 24-word phrase, "Vault created.", a withdrawal signed by a one-time key, then "one-time key #2 is next" | **The quantum / vault.** | Full groove, arp, UI tick |
| | 19.00–22.00 | Mirrored tracking shot | Real **Send** flow: amount typed, private wallet found, "Sent. Quietly." | **Send it. / Quietly.** | Whip whoosh, open hat |
| | 22.00–25.00 | Product framing → dolly-in | Real **pay link** on a phone → Pay → "Paid. Quietly." | **Get paid / with a link.** | — |
| | 25.00–28.00 | Product framing → dolly-in | Real **Checkout** on a phone: the order QR, then AWAITING flips to **PAID** | **Take payments. / Keep the receipts.** | Riser + snare roll into the peak |
| **05 PEAK** | 28.00–32.50 | Beat-cut macro pairs, then defocus | Three phrases, each two macro cuts on the beat: the vault's "Shor-proof signing" panel, the orb, the privacy lens's encrypted bars. The words land over the same shot, dimmed and defocused. | **Hash-based keys. · One key. One signature. · Amounts, encrypted.** | Kick/snare doubles on the cuts, impact + chord on each phrase |
| | 32.50–35.00 | Slow push, hero tableau | Display (the vault) and phone (home) side by side, the orb rising behind them like an eclipse | **Keys that outlast / the future.** | Full release, building riser |
| — | 35.00–35.60 | **Hard cut to black** | — | — | **Silence** |
| **06 BRAND** | 35.60–38.70 | Locked, centred | The wink reveal: the lid draws, three lashes, the lime spark twinkles in, the mark slides, NUNYA rises | — | Air swell, three lash ticks, glint, rising letter notes, D major pad |
| | 38.70–43.50 | Locked | End card | **None of their business.** · **Open the app → nunyabiz.fun** | Resolving chord, sub, tail |

## Copy

- Every key on Solana / has an expiry date.
- One key. Every signature. Forever. Until quantum.
- The quantum vault.
- Send it. Quietly.
- Get paid with a link.
- Take payments. Keep the receipts.
- Hash-based keys. One key. One signature. Amounts, encrypted.
- Keys that outlast the future.
- **Tagline:** None of their business.
- **CTA:** Open the app → nunyabiz.fun

## Production

Everything is generated by code in this repo; nothing is stock or AI-generated footage.

| Step | Command |
|------|---------|
| Record the real site, desktop | `npm run video:record` (add `vault` for the vault scene) |
| Record the real site, phone | `npm run video:record-mobile` |
| Picture | `node scripts/video/film/render.mjs land` |
| Score | `npm run video:score` |

**Picture:** a deterministic three.js stage (`scripts/video/film/film.js`) rendered one frame at a time in headless Edge on the GPU. It includes studio-lit device models, the site's orb, a ledger particle field, depth of field, restrained bloom and grain, with the recorded app frames as the screen textures. Typography is Geist and Bricolage Grotesque, animated with the same rise-through-a-mask motion as the logo reveal.

**Score:** synthesised sample by sample (`scripts/video/film/score.mjs`), mixed with sidechain ducking and reverb, then mastered with ffmpeg.
