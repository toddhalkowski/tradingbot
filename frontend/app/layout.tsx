import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { AmbientNetwork } from "@/components/layout/ambient-network";
import { PageTransition } from "@/components/layout/page-transition";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "TradingBot | Solana Meme Coin Portfolio Command Center",
  description: "Portfolio-first Solana meme coin terminal with DEX Screener market data, live signal logs, and paper portfolio analytics.",
  robots: {
    index: false,
    follow: false
  }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${geist.variable} ${geistMono.variable}`}>
        <AmbientNetwork />
        <div className="relative z-10 min-h-screen">
          <div className="mx-auto flex min-h-screen w-full max-w-[1920px]">
            <Sidebar />
            <main className="min-w-0 flex-1 px-3 py-3 sm:px-4 md:px-6 lg:px-8">
              <Topbar />
              <PageTransition>{children}</PageTransition>
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
