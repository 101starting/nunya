/** Real transactions from the scripted end-to-end runs (scripts/quantum-devnet.mjs, scripts/quantum-tokens-devnet.mjs). */
export interface ProofStep { label: string; signature: string; slot: string }
export interface ProofRun { title: string; network: "devnet" | "mainnet"; at: string; script: string; steps: ProofStep[]; rejected: string[] }

export const PROOF_RUNS: ProofRun[] = [
  {
    title: "SOL vault: create, deposit, withdraw, close",
    network: "devnet",
    at: "2026-12-03T17:06:34.120Z",
    script: "scripts/quantum-devnet.mjs",
    steps: [
      {
        "label": "create + fund vault",
        "signature": "265Etv7MqhjgwzndWtfzzCNyLcYVSuDvAW8TdVpzjiDjJg7hT9Yj8Sr7gSo8BYdiDvDd1TyVfz772eYYW8UWvkD8",
        "slot": "529093528"
      },
      {
        "label": "deposit more SOL",
        "signature": "5mF59AeE236Zb8wv82ut3pD6E9ofyCywe9gs2hUGrKB1JR6JofN1UmhTM9iECW1k7NESKMQmE2GLPzxGD5oXT7Lx",
        "slot": "529093536"
      },
      {
        "label": "withdraw SOL (one-time key #1)",
        "signature": "dbgLrRtAkMz95wXsoBCsjiHHvwVj6CyVSSfDCwzx6hvm3a2WbkwY3op1ZFvNXGZXigrx7cNLKY8TvJR39wdxmhm",
        "slot": "529093542"
      },
      {
        "label": "close vault (one-time key #2)",
        "signature": "3TgzkETeBd33VVACiPoDxovcPaXkGZAW67L2kGv3Z8ftkJU8PggZj6r4d4tQ2KenJQYnjb6nuQWmgYi99AE8KFQu",
        "slot": "529093549"
      }
    ],
    rejected: ["A withdrawal signed by the wrong key", "Replaying an already-used signature"],
  },
  {
    title: "Token vault: deposit, two withdrawals, close",
    network: "devnet",
    at: "2026-12-03T17:05:50.357Z",
    script: "scripts/quantum-tokens-devnet.mjs",
    steps: [
      {
        "label": "create test token + mint to payer",
        "signature": "32h6qe5K11mSZj39otLXsya3UHCwGnadbupFP7qTnGQMSk7j78BkVgfVuX5isckNfg8Zta4Th4VVYbTpReSvwvE8",
        "slot": "529093345"
      },
      {
        "label": "create vault",
        "signature": "26jKfkw3ykZYPeAFmxpyefpQ2RZdHPQNiUnR2E2qRsnDRMXVorE4r9xwngarDmU4mCaqkvaDNQcfTquvqJ4jrzok",
        "slot": "529093352"
      },
      {
        "label": "deposit tokens",
        "signature": "3KtYjXqQtcEJqFskAkyc4CrVH2hHj36YU9jMV6QoRKHP9zr9SeE7v1xUvSVSZm7uu5GYoJPh7mTtPpotn8way1As",
        "slot": "529093359"
      },
      {
        "label": "withdraw tokens (one-time key #1)",
        "signature": "3JMoZDnbyiTz447fabaUQVpUfzif6CHAPg2AWnthQhTgwdkg6xZSMgyvtuquJcnQwGyurnR6WT1bqKxu3sWmKCKu",
        "slot": "529093365"
      },
      {
        "label": "withdraw tokens (one-time key #2)",
        "signature": "4xXDXreeRMPArav7eYTu3D5w5Rb926eTcje2tPe7Uwm2hYK5W1Ccotv6BoHBYGhAViwSGFra2T7TKUt7y4sCt9hi",
        "slot": "529093372"
      },
      {
        "label": "close vault + token account (one-time key #3)",
        "signature": "2jzqPToxrNPdtrktX74suwKc8VxaPo24wRGhtwT1TGfYGbfZDgZ8DtiQxAmRjSxyUgLb2Q1fg6cLNjDAwJcVQLyz",
        "slot": "529093378"
      }
    ],
    rejected: ["A token withdrawal signed by the wrong key", "Replaying an already-used signature"],
  },
];
