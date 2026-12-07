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
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#06090f]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-5 sm:gap-7">
          <Link href="/" className="group flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 transition group-hover:border-emerald-400/60 group-hover:bg-emerald-500/15">
              <Terminal className="h-3.5 w-3.5" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-white">
              QuotaGate
            </span>
          </Link>

          <nav aria-label="Primary" className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-slate-800/90 text-white"
                      : "text-slate-400 hover:bg-slate-800/40 hover:text-slate-200"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-2 -bottom-[11px] h-[2px] rounded-full bg-emerald-400" />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] tabular-nums text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Atlantic · 688689
          </span>
          <a
            href={`${PHAROS_EXPLORER_URL}/address/${SPONSOR_ADDRESS}`}
            target="_blank"
            rel="noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-[#0b101b] px-2.5 py-1 font-mono text-[11px] text-slate-300 transition hover:border-slate-700 hover:text-white"
          >
            {SPONSOR_ADDRESS.slice(0, 6)}...{SPONSOR_ADDRESS.slice(-4)}
            <ExternalLink className="h-3 w-3 text-slate-500" />
          </a>
        </div>
      </div>
    </header>
  );
}
