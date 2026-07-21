import type { Metadata } from "next";
import "./globals.css";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";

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
      <body>
        <div className="grid-glow min-h-screen">
          <div className="mx-auto flex min-h-screen w-full max-w-[1600px]">
            <Sidebar />
            <main className="min-w-0 flex-1 px-4 py-4 md:px-6 lg:px-8">
              <Topbar />
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
