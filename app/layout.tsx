import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Bricolage_Grotesque } from "next/font/google";
import { Providers } from "@/components/providers/Providers";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-bricolage",
  display: "swap",
});

const SITE_URL = "https://nunyabiz.fun";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "NUNYA — Quantum-resistant keys. Private payments.",
  description: "A quantum-resistant vault and private transfers on Solana. Hash-based keys built to outlast quantum computers. Your transactions don't need an audience.",
  openGraph: {
    title: "NUNYA — Quantum-resistant keys. Private payments.",
    description: "A quantum-resistant vault and private transfers on Solana.",
    type: "website",
    siteName: "NUNYA",
  },
  twitter: { card: "summary_large_image", title: "NUNYA — Quantum-resistant keys. Private payments.", description: "A quantum-resistant vault and private transfers on Solana." },
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#070707",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable} ${bricolage.variable}`}>
      <body className="grain bg-ink text-bone">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-lime focus:px-4 focus:py-2 focus:text-ink"
        >
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
