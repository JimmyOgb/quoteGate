"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Terminal, ExternalLink } from "lucide-react";
import { PHAROS_EXPLORER_URL, SPONSOR_ADDRESS } from "@/lib/contracts";

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/app", label: "App" },
  { href: "/proof", label: "Proof" },
];

export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070a11]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
              <Terminal className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-white">
              QuotaGate
            </span>
          </Link>

          <nav className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border border-slate-700 bg-slate-800/90 text-emerald-300"
                      : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-mono text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Atlantic · 688689
          </span>
          <a
            href={`${PHAROS_EXPLORER_URL}/address/${SPONSOR_ADDRESS}`}
            target="_blank"
            rel="noreferrer"
            className="hidden sm:inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900/90 px-2.5 py-1 text-[11px] font-mono text-slate-300 hover:border-slate-700 hover:text-white"
          >
            {SPONSOR_ADDRESS.slice(0, 6)}...{SPONSOR_ADDRESS.slice(-4)}
            <ExternalLink className="h-3 w-3 text-slate-500" />
          </a>
        </div>
      </div>
    </header>
  );
}
