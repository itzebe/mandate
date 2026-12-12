import type { Metadata } from "next";
import { Archivo, Fraunces, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const sans = Archivo({ subsets: ["latin"], variable: "--font-sans" });
const display = Fraunces({ subsets: ["latin"], variable: "--font-display" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-mono" });

export const metadata: Metadata = {
  metadataBase: new URL("https://mandate-smoky.vercel.app"),
  title: "Mandate — guardrails for agents that trade tokenized stocks",
  description:
    "Give an AI agent a bounded, revocable, onchain permission to trade tokenized US stocks on Base. Violations revert.",
  keywords: [
    "Base",
    "tokenized stocks",
    "AI agents",
    "onchain mandate",
    "Stocks Maxxing Season",
    "agentic finance",
    "Web3 security",
  ],
  authors: [{ name: "Itzebe", url: "https://github.com/itzebe" }],
  creator: "Itzebe",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Mandate",
    title: "Mandate — guardrails for agents that trade tokenized stocks",
    description:
      "Give an AI agent a bounded, revocable, onchain permission to trade tokenized US stocks on Base. Violations revert.",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Mandate — onchain guardrails for agents that trade tokenized stocks" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Mandate — guardrails for agents that trade tokenized stocks",
    description:
      "Give an AI agent a bounded, revocable, onchain permission to trade tokenized US stocks on Base. Violations revert.",
    images: ["/og.png"],
  },
  robots: { index: true, follow: true },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Mandate",
  applicationCategory: "FinanceApplication",
  operatingSystem: "Web",
  url: "https://mandate-smoky.vercel.app",
  description:
    "Onchain mandate account for AI agents trading tokenized stocks on Base. Allowlist, per-trade cap, rolling daily cap, portfolio ceiling, per-stock weight cap, expiry, and revoke.",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  author: { "@type": "Person", name: "Itzebe", url: "https://github.com/itzebe" },
  codeRepository: "https://github.com/itzebe/mandate",
  license: "https://github.com/itzebe/mandate/blob/main/LICENSE",
  isAccessibleForFree: true,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${mono.variable}`}>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {children}
      </body>
    </html>
  );
}
