import type { Metadata } from "next";
import "./globals.css";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "QuotaGate — Activate Once. Run Gasless With On-Chain Quota Guards.",
  description:
    "Solidity-enforced per-user tx caps, gasLimit budgets, and selector allowlists on Pharos Atlantic Testnet (Chain 688689).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#06090f] text-slate-200 antialiased selection:bg-emerald-500/20 selection:text-emerald-200">
        <Navbar />
        <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-9">{children}</main>
      </body>
    </html>
  );
}
