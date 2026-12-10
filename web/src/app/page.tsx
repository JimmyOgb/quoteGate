"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Activity,
  SearchCheck,
  ArrowRight,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Terminal,
} from "lucide-react";

interface PoolItem {
  sponsor: string;
  name?: string;
  role?: string;
  blockNumber: string;
  lockedBalancePros: string;
  maxGasPriceGwei: string;
  pendingWithdrawPros: string;
  waterLevelThresholdPros: string;
  aboveWaterLevel: boolean;
  health: "HEALTHY" | "BELOW_WATER_LEVEL" | "EXIT_PENDING" | "EMPTY";
  challengePolicy?: {
    paused: boolean;
    allowedTarget: string;
    allowedSelector: string;
    maxGasLimitPerTx: string;
  };
}

const EXPLORER = "https://atlantic.pharosscan.xyz";

export default function HomePage() {
  const [pools, setPools] = useState<PoolItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPools = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/guard/monitor", { cache: "no-store" });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Failed to load SponsorRegistry");
      setPools(data.pools);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPools();
  }, [loadPools]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      {/* Hero */}
      <section className="rounded-2xl border border-slate-800/90 bg-gradient-to-b from-[#0b1220] to-[#070b12] p-6 sm:p-10">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          Track 2 · Preflight Guard, Receipt Forensics &amp; Pool Monitor
        </div>

        <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-5xl">
          Stop <span className="text-emerald-400">0x53</span> Quota Burns Before Signing.
        </h1>

        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
          On Pharos Atlantic (<code className="text-emerald-300">v0.19.0</code>), if{" "}
          <code className="text-slate-200">willPay(ctx)</code> approves a sponsored{" "}
          <code className="text-slate-200">0x53</code> transaction and the target reverts,{" "}
          <strong className="text-white">sender quota and payer gas are still burned</strong>.{" "}
          <strong className="text-white">@quotagate/guard</strong> runs a 4-stage preflight guard,
          3-layer receipt forensics, and live <code className="text-slate-200">SponsorRegistry</code>{" "}
          pool monitoring — zero wallet required.
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Link
            href="/app"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            Launch Preflight &amp; Forensics Console
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/proof"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/80 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
          >
            View Live A/B/C Proof Ledger
          </Link>
        </div>

        {/* 3 Core Engines */}
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-[#090e18] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <ShieldCheck className="h-4 w-4" />
              4-Stage Preflight Guard
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Checks sender activation, simulates target <code className="text-slate-300">eth_call</code>{" "}
              reverts, enforces tight <code className="text-slate-300">+20%</code> upfront{" "}
              <code className="text-slate-300">gasLimit</code> sizing, and previews{" "}
              <code className="text-slate-300">willPay</code> /{" "}
              <code className="text-slate-300">checkPayment</code>.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#090e18] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-400">
              <SearchCheck className="h-4 w-4" />
              3-Layer Receipt Forensics
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Reconciles <code className="text-slate-300">0x53</code> receipt status, pre/post block
              sender PROS deltas, and <code className="text-slate-300">QuotaReserved</code> /{" "}
              <code className="text-slate-300">QuotaSponsored</code> logs to attribute exact fee bearers.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#090e18] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
              <Activity className="h-4 w-4" />
              Live Pool Monitor
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Reads live locked PROS, <code className="text-slate-300">maxGasPrice</code>, pending
              exits, and water-level health directly from{" "}
              <code className="text-slate-300">SponsorRegistry</code>.
            </p>
          </div>
        </div>
      </section>

      {/* Live SponsorRegistry Pool Monitor */}
      <section className="mt-10 rounded-2xl border border-slate-800 bg-[#0a0f1a] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Live <span className="font-mono text-emerald-400">SponsorRegistry</span> Pool Monitor
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Real-time state from Pharos Atlantic RPC (
              <a
                href={`${EXPLORER}/address/0x6971878d08a820dcd2ac83a879752788ade4f6c5`}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-slate-300 underline decoration-slate-700 hover:text-white"
              >
                0x6971878d...ade4f6c5
              </a>
              )
            </p>
          </div>
          <button
            onClick={loadPools}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Live RPC
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            RPC error: {error}
          </div>
        )}

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {loading && pools.length === 0
            ? [0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-44 animate-pulse rounded-xl border border-slate-800 bg-slate-900/50"
                />
              ))
            : pools.map((p) => {
                const healthy = p.health === "HEALTHY";
                return (
                  <div
                    key={p.sponsor}
                    className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#070b12] p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">
                          {p.name || "Sponsor"}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            healthy
                              ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : "border border-amber-500/30 bg-amber-500/10 text-amber-300"
                          }`}
                        >
                          {healthy ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {p.health}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{p.role}</p>

                      <dl className="mt-4 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <dt className="text-slate-500">Locked Balance</dt>
                          <dd className="font-mono font-semibold text-emerald-300">
                            {Number(p.lockedBalancePros).toFixed(4)} PROS
                          </dd>
                        </div>
                        <div className="flex items-center justify-between">
                          <dt className="text-slate-500">Max Gas Price</dt>
                          <dd className="font-mono text-slate-200">{p.maxGasPriceGwei} gwei</dd>
                        </div>
                        <div className="flex items-center justify-between">
                          <dt className="text-slate-500">Pending Exit</dt>
                          <dd className="font-mono text-slate-200">{p.pendingWithdrawPros} PROS</dd>
                        </div>
                        <div className="flex items-center justify-between">
                          <dt className="text-slate-500">Block Height</dt>
                          <dd className="font-mono text-slate-400">#{p.blockNumber}</dd>
                        </div>
                      </dl>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3">
                      <span className="font-mono text-[11px] text-slate-500">
                        {p.sponsor.slice(0, 8)}...{p.sponsor.slice(-6)}
                      </span>
                      <a
                        href={`${EXPLORER}/address/${p.sponsor}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
                      >
                        PharosScan <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
        </div>

        {/* CLI Quickstart */}
        <div className="mt-6 rounded-xl border border-slate-800 bg-[#05080f] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <Terminal className="h-3.5 w-3.5 text-emerald-400" />
            SDK &amp; CLI Quickstart (<code className="text-emerald-300">@quotagate/guard</code>)
          </div>
          <pre className="mt-2 overflow-x-auto font-mono text-xs text-slate-400">
{`node packages/guard/dist/cli.js monitor all
node packages/guard/dist/cli.js preflight --sender 0xf19C...b420 --payer 0x0873...1356 --run 0
node packages/guard/dist/cli.js inspect 0xedaa7eaf60e432ef0c235016a1f20912b65d394e33d88f36e48229e793c91a3d`}
          </pre>
        </div>
      </section>
    </main>
  );
}
