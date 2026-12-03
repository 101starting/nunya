// Shared timeline for the NUNYA launch film (picture + score). Seconds. 120 BPM → one beat = 0.5s.
export const BPM = 120;
export const BEAT = 60 / BPM;
export const DURATION = 43.5;

export const CUES = {
  // 01 HOOK
  hit: 0.0, // spark flares in the void
  rush: 0.22, // camera dives into the ledger: every transfer signed by a wallet key
  freeze: 1.9, // time stops; slow drift
  copyEvery: 2.0,
  copyPublic: 2.6,
  // 02 BUILD
  map: 4, // whip into the constellation of one wallet
  who: 4.5,
  much: 5.5,
  often: 6.5,
  forever: 7.5,
  push: 8.4, // riser, push toward "you"
  gap: 8.88, // silence before the drop
  // 03 REVEAL
  drop: 9, // the lime wave: NUNYA seals it
  implode: 9.75,
  orb: 10.25,
  phoneRise: 12,
  // 04 EXPERIENCE
  vault: 14, // the quantum vault leads, and gets the longest shot
  send: 19,
  pay: 22,
  checkout: 25,
  // 05 PEAK
  peak: 28,
  tableau: 32.5,
  audience: 33.15,
  cut: 35, // hard cut to black + silence
  // 06 BRAND
  logo: 35.6,
  tagline: 38.7,
  cta: 39.7,
};
