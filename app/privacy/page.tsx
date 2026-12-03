import type { Metadata } from "next";
import { CONTACT, LegalPage, OPERATOR } from "@/components/layout/LegalPage";

export const metadata: Metadata = { title: "Privacy — NUNYA", description: "What NUNYA can and can't see, what stays in your browser, and what the blockchain records." };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" kicker="Privacy">
      <p className="lead">
        Short version: we don&apos;t run accounts, analytics or ad trackers, and we never see your keys. Some requests pass through our server so we can keep
        our Helius API key private. The blockchain itself is public and permanent.
      </p>
      <h2>Who we are</h2>
      <p>NUNYA is operated by {OPERATOR}. Contact: {CONTACT}.</p>

      <h2>What never leaves your browser</h2>
      <ul>
        <li>Your wallet&apos;s private keys (your wallet keeps them).</li>
        <li>Your private-balance keys, derived from a signature in your browser and kept in memory only.</li>
        <li>Your decrypted balances and history.</li>
        <li>Pay-link details: they sit after the &ldquo;#&rdquo; in the link, which browsers do not send to servers.</li>
        <li>Payroll lists you paste or upload.</li>
      </ul>

      <h2>What your browser stores</h2>
      <ul>
        <li>Local storage: the name of the last wallet you connected, and checkout orders (descriptions and prices) if you use Checkout.</li>
        <li>We do not set cookies.</li>
      </ul>
      <p>You can clear all of this in your browser&apos;s site settings, or with &ldquo;Clear orders&rdquo; in Checkout.</p>

      <h2>What passes through our server</h2>
      <p>
        To keep our API key secret, the app sends Solana RPC, indexer and prover requests to our server, which forwards them to Helius. These requests can
        include public wallet addresses, transaction data and view tags used to find your encrypted notes. Proof requests are encrypted end-to-end to an
        attested prover enclave, so our server cannot read them. We do not keep a separate log of these requests. Our hosting provider (Vercel) keeps
        standard technical logs such as IP address, time and requested path.
      </p>

      <h2>Third parties</h2>
      <ul>
        <li>Helius receives the forwarded requests above and processes them under its own privacy policy.</li>
        <li>Vercel hosts the site and processes request logs.</li>
        <li>Google Fonts may receive requests for the site&apos;s typefaces.</li>
        <li>Your wallet provider (for example Phantom) operates under its own policy.</li>
      </ul>

      <h2>What the blockchain records</h2>
      <p>
        Everything you send to Solana is public and permanent. In the Default Ring, the sender and recipient of a confidential transfer are visible; the asset
        and amount are encrypted. Deposits and withdrawals are fully visible. Registering a private wallet publishes your public viewing and nullifier keys. We
        cannot delete or change anything on the blockchain.
      </p>

      <h2>Your rights</h2>
      <p>
        Because we don&apos;t run accounts, we hold very little that identifies you. If you have a request about data we or our hosting provider may hold,
        contact {CONTACT}.
      </p>

      <h2>Changes</h2>
      <p>If this policy changes, the date at the top changes too.</p>
    </LegalPage>
  );
}
