import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Providers } from "@/components/providers";
import { TestnetBanner } from "@/components/network-switch";
import "./globals.css";

export const metadata: Metadata = {
  title: "PRE-HEDGE — Trade the upside. Hedge the downside.",
  description:
    "PRE-HEDGE connects perpetual trading exposure with prediction markets on Solana, so traders can discover and buy event-based protection on the PREDICT pm-AMM without closing their positions.",
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }], apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#f5f4f1", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <Providers>
          <TestnetBanner />
          {children}
        </Providers>
      </body>
    </html>
  );
}
