"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
  Zap,
} from "lucide-react";
import {
  DEFAULT_POLICY_ID,
  PHAROS_EXPLORER_URL,
  SPONSOR_ABI,
  SPONSOR_ADDRESS,
  VAULT_ABI,
  VAULT_ADDRESS,
  deployments,
  getPublicClient,
} from "@/lib/contracts";

interface LiveChainReadout {
  chainId: number;
  blockNumber: string;
  policyCount: string;
  totalGlobalSponsoredTxs: string;
  receiptCount: string;
  policy1: {
    maxTxPerEpoch: number;
    maxGasPerEpoch: string;
    epochDuration: string;
    maxGasPerTx: string;
    totalSponsoredTxs: string;
    paused: boolean;
  };
  relayerStatus: "live" | "rpc-only" | "degraded";
  relayerAddress: string;
  relayerBalancePhrs: string | null;
}

function shortHex(hex: string, start = 8, end = 6) {
  return `${hex.slice(0, start)}...${hex.slice(-end)}`;
}

export default function LandingPage() {
  const [readout, setReadout] = useState<LiveChainReadout | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);

  async function loadLiveState() {
    setLoading(true);
    setError(null);
    try {
      const client = getPublicClient();
      const [
        chainId,
        blockNumber,
        policyCount,
        totalSponsored,
        policy1Raw,
        receiptCount,
        healthResp,
      ] = await Promise.all([
        client.getChainId(),
        client.getBlockNumber(),
        client.readContract({
          address: SPONSOR_ADDRESS,
          abi: SPONSOR_ABI,
          functionName: "policyCount",
        }),
        client.readContract({
          address: SPONSOR_ADDRESS,
          abi: SPONSOR_ABI,
          functionName: "totalGlobalSponsoredTxs",
        }),
        client.readContract({
          address: SPONSOR_ADDRESS,
          abi: SPONSOR_ABI,
          functionName: "policies",
          args: [DEFAULT_POLICY_ID],
        }),
        client.readContract({
          address: VAULT_ADDRESS,
          abi: VAULT_ABI,
          functionName: "receiptCount",
        }),
        fetch("/api/health", { cache: "no-store" })
          .then((r) => r.json())
          .catch(() => null),
      ]);

      setReadout({
        chainId,
        blockNumber: blockNumber.toString(),
        policyCount: policyCount.toString(),
        totalGlobalSponsoredTxs: totalSponsored.toString(),
        receiptCount: receiptCount.toString(),
        policy1: {
          maxTxPerEpoch: Number(policy1Raw[1]),
          maxGasPerEpoch: policy1Raw[2].toString(),
          epochDuration: policy1Raw[3].toString(),
          maxGasPerTx: policy1Raw[4].toString(),
          totalSponsoredTxs: policy1Raw[6].toString(),
          paused: policy1Raw[7],
        },
        relayerStatus: healthResp?.status ?? "rpc-only",
        relayerAddress: healthResp?.relayerAddress ?? deployments.relayerAddress,
        relayerBalancePhrs: healthResp?.relayerBalancePhrs ?? null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to query Pharos Atlantic RPC");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLiveState();
  }, []);

  function copyAddress(addr: string) {
    navigator.clipboard.writeText(addr);
    setCopiedAddr(addr);
    setTimeout(() => setCopiedAddr(null), 1600);
  }

  const proofs = deployments.proofs;

  return (
    <div className="space-y-10 pb-12">
      {/* 1. Above-the-Fold Hero */}
      <section className="grid grid-cols-1 items-start gap-8 pt-1 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7 lg:pt-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] tracking-wide text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            LIVE ON PHAROS ATLANTIC TESTNET · CHAIN 688689
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-[2.75rem] sm:leading-[1.12]">
            Activate once. Run gasless with on-chain quota guards.
          </h1>

          <p className="max-w-xl text-[15px] leading-relaxed text-slate-400">
            QuotaGate lets developers enforce per-user tx caps,{" "}
            <code className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-xs text-slate-200">
              gas_limit
            </code>
            -based gas budgets, and selector allowlists directly in Solidity—blocking runaway agents
            and bots even if the relayer is bypassed.
          </p>

          {/* Hero CTA Trio */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Link
              href="/app"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 sm:text-sm"
            >
              Try Live Demo — No Wallet
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/proof"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 sm:text-sm"
            >
              Verify On-Chain Proof
            </Link>
            <Link
              href="/app"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-transparent px-3.5 py-2.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:bg-slate-900/60 hover:text-white sm:text-sm"
            >
              Launch App
              <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
            </Link>
          </div>
        </div>

        {/* Hero Visual: Live Chain-State Readout Card */}
        <div className="rounded-xl border border-slate-800 bg-[#0b101b] p-5 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  error
                    ? "bg-rose-400"
                    : readout?.relayerStatus === "live"
                    ? "bg-emerald-400"
                    : "bg-amber-400"
                }`}
              />
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                Live Chain Readout
              </span>
            </div>
            <button
              onClick={loadLiveState}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-[11px] tabular-nums text-slate-400 transition hover:border-slate-700 hover:text-white disabled:opacity-50"
              title="Refresh from Atlantic RPC"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              {readout ? `#${Number(readout.blockNumber).toLocaleString()}` : "Syncing"}
            </button>
          </div>

          {error ? (
            <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
              RPC Read Error: {error}
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {/* 3-KPI Grid */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg border border-slate-800/90 bg-[#06090f] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                    Sponsored
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-400">
                    {loading ? "—" : readout?.totalGlobalSponsoredTxs ?? "—"}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-[#06090f] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                    Receipts
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                    {loading ? "—" : readout?.receiptCount ?? "—"}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-[#06090f] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                    Relayer
                  </div>
                  <div className="mt-1 font-mono text-xs font-semibold tabular-nums">
                    {loading ? (
                      <span className="text-slate-500">—</span>
                    ) : readout?.relayerStatus === "live" ? (
                      <span className="text-emerald-400">
                        {readout.relayerBalancePhrs
                          ? `${Number(readout.relayerBalancePhrs).toFixed(0)} PHRS`
                          : "LIVE"}
                      </span>
                    ) : (
                      <span className="text-amber-300">
                        {readout?.relayerStatus?.toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Divider + Policy #1 Guardrails */}
              <div className="border-t border-slate-800/80 pt-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-slate-200">
                    Policy #1 Guardrails (Live)
                  </span>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                    {readout?.policy1.paused ? "PAUSED" : "ACTIVE"}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-y-1.5 font-mono text-xs tabular-nums">
                  <span className="text-slate-500">Tx Cap / Epoch</span>
                  <span className="text-right text-slate-200">
                    {loading ? "—" : `${readout?.policy1.maxTxPerEpoch} tx`}
                  </span>
                  <span className="text-slate-500">Gas Budget / Epoch</span>
                  <span className="text-right text-slate-200">
                    {loading
                      ? "—"
                      : `${Number(readout?.policy1.maxGasPerEpoch ?? 0).toLocaleString()} gas`}
                  </span>
                  <span className="text-slate-500">Max Gas / Tx</span>
                  <span className="text-right text-slate-200">
                    {loading
                      ? "—"
                      : `${Number(readout?.policy1.maxGasPerTx ?? 0).toLocaleString()} gas`}
                  </span>
                  <span className="text-slate-500">Policies Registered</span>
                  <span className="text-right text-slate-200">
                    {loading ? "—" : readout?.policyCount}
                  </span>
                </div>
              </div>

              {/* Verified Contracts with Copy + Explorer */}
              <div className="space-y-1.5 border-t border-slate-800/80 pt-3 font-mono text-[11px]">
                {[
                  { label: "QuotaGateSponsor", address: SPONSOR_ADDRESS },
                  { label: "RealFiReceiptVault", address: VAULT_ADDRESS },
                ].map((c) => (
                  <div
                    key={c.address}
                    className="flex items-center justify-between rounded-md border border-slate-800/80 bg-[#06090f] px-2.5 py-1.5 transition hover:border-slate-700"
                  >
                    <span className="text-slate-500">{c.label}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyAddress(c.address)}
                        className="text-slate-400 transition hover:text-white"
                        title={`Copy ${c.label} address`}
                      >
                        {copiedAddr === c.address ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                      <a
                        href={`${PHAROS_EXPLORER_URL}/address/${c.address}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-emerald-300 hover:underline"
                      >
                        {shortHex(c.address)}
                        <ExternalLink className="h-3 w-3 text-slate-500" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. Stakes / Comparison Strip */}
      <section className="grid grid-cols-1 overflow-hidden rounded-xl border border-slate-800 bg-[#0b101b] md:grid-cols-2">
        <div className="border-b border-slate-800 bg-rose-500/[0.025] p-5 md:border-b-0 md:border-r">
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-rose-400">
            <XCircle className="h-4 w-4 shrink-0" />
            Off-Chain Relayer Rate Limits
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Bypassable via direct RPC or leaked keys, drainable by bot sybils, and blind to Pharos
            upfront <code className="font-mono text-xs text-slate-300">gas_limit</code> charges.
          </p>
        </div>
        <div className="bg-emerald-500/[0.035] p-5">
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            QuotaGate On-Chain Guards
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            1-signature EIP-712 session activation, Solidity-enforced{" "}
            <code className="font-mono text-xs text-emerald-300">TxQuotaExceeded</code> &amp;{" "}
            <code className="font-mono text-xs text-emerald-300">TargetNotAllowed</code> reverts,
            and deterministic Pharos{" "}
            <code className="font-mono text-xs text-emerald-300">gas_limit</code> accounting.
          </p>
        </div>
      </section>

      {/* 3. Annotated 01 -> 04 Mechanism Walkthrough */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-white">
              How QuotaGate Enforces Gasless Safety
            </h2>
            <p className="text-sm text-slate-400">
              Every step maps to live verified transactions on Pharos Atlantic Testnet.
            </p>
          </div>
          <Link
            href="/proof"
            className="inline-flex items-center gap-1 font-mono text-xs text-emerald-400 hover:underline"
          >
            Inspect Full Proof Ledger
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {/* 01 Create Policy */}
          <article className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0b101b] p-4 transition hover:border-slate-700">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                  01
                </span>
                <Lock className="h-4 w-4 text-slate-500" />
              </div>
              <h3 className="text-sm font-semibold text-white">Create Policy</h3>
              <p className="text-xs leading-relaxed text-slate-400">
                Policy #1 locks <span className="font-mono text-slate-200">3 tx/epoch</span>,{" "}
                <span className="font-mono text-slate-200">900k gas/epoch</span>, and allowlisted
                vault selectors.
              </p>
            </div>
            <div className="mt-4 border-t border-slate-800/80 pt-3 font-mono text-[11px]">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                Policy #1 Creation
              </div>
              <a
                href={`${PHAROS_EXPLORER_URL}/tx/${deployments.defaultPolicyTxHash}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 rounded border border-slate-800 bg-[#06090f] px-2 py-1 text-emerald-400 transition hover:border-emerald-500/40"
              >
                {shortHex(deployments.defaultPolicyTxHash)}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </article>

          {/* 02 Activate Once */}
          <article className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0b101b] p-4 transition hover:border-slate-700">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                  02
                </span>
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              </div>
              <h3 className="text-sm font-semibold text-white">Activate Once</h3>
              <p className="text-xs leading-relaxed text-slate-400">
                0-wei user{" "}
                <span className="font-mono text-slate-200">
                  {shortHex(proofs.demoUserAddress, 6, 4)}
                </span>{" "}
                signs 1 EIP-712 message to bind an ephemeral session key.
              </p>
            </div>
            <div className="mt-4 border-t border-slate-800/80 pt-3 font-mono text-[11px]">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                activateSession
              </div>
              <a
                href={`${PHAROS_EXPLORER_URL}/tx/${proofs.activateSessionTxHash}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 rounded border border-slate-800 bg-[#06090f] px-2 py-1 text-emerald-400 transition hover:border-emerald-500/40"
              >
                {shortHex(proofs.activateSessionTxHash)}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </article>

          {/* 03 Run Gasless */}
          <article className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0b101b] p-4 transition hover:border-slate-700">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                  03
                </span>
                <Zap className="h-4 w-4 text-emerald-400" />
              </div>
              <h3 className="text-sm font-semibold text-white">Run Gasless</h3>
              <p className="text-xs leading-relaxed text-slate-400">
                3/3 zero-popup executions &amp; x402 signal receipts settled on-chain with 0 PHRS
                balance.
              </p>
            </div>
            <div className="mt-4 border-t border-slate-800/80 pt-3 font-mono text-[11px]">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                Exec #3 (x402 Receipt)
              </div>
              <a
                href={`${PHAROS_EXPLORER_URL}/tx/${proofs.sponsoredTxs[2].txHash}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 rounded border border-slate-800 bg-[#06090f] px-2 py-1 text-emerald-400 transition hover:border-emerald-500/40"
              >
                {shortHex(proofs.sponsoredTxs[2].txHash)}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </article>

          {/* 04 On-Chain Revert Proof */}
          <article className="flex flex-col justify-between rounded-xl border border-rose-500/30 bg-rose-500/[0.035] p-4 transition hover:border-rose-500/50">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-300">
                  04
                </span>
                <ShieldAlert className="h-4 w-4 text-rose-400" />
              </div>
              <h3 className="text-sm font-semibold text-white">On-Chain Revert Proof</h3>
              <p className="text-xs leading-relaxed text-slate-400">
                Call #4 &amp; restricted selectors revert in Solidity:{" "}
                <code className="font-mono text-rose-300">TxQuotaExceeded</code> &amp;{" "}
                <code className="font-mono text-rose-300">TargetNotAllowed</code>.
              </p>
            </div>
            <div className="mt-4 border-t border-rose-500/20 pt-3 font-mono text-[11px]">
              <div className="text-[10px] uppercase tracking-wider text-rose-300/80">
                Reverted Breach Tx
              </div>
              <a
                href={`${PHAROS_EXPLORER_URL}/tx/${proofs.txQuotaExceededProof.forcedTx.hash}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 rounded border border-rose-500/30 bg-[#06090f] px-2 py-1 text-rose-300 transition hover:border-rose-400/60"
              >
                {shortHex(proofs.txQuotaExceededProof.forcedTx.hash)}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
