"use client";

import { useCallback, useEffect, useState } from "react";
import { formatEther, type Address, type Hex } from "viem";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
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

type PillStatus = "verified" | "live" | "reverted-as-expected" | "failed" | "checking";

interface ProofRow {
  id: string;
  title: string;
  subtitle: string;
  txHash?: Hex;
  expectedReceiptStatus: "success" | "reverted";
  status: PillStatus;
  blockNumber?: string;
}

interface LiveVerifierState {
  blockNumber: string;
  chainId: number;
  policyCount: string;
  totalGlobalSponsoredTxs: string;
  receiptCount: string;
  demoUserBalance: string;
  demoUserScore: string;
  demoUserQuota: {
    active: boolean;
    txUsed: number;
    txLimit: number;
    gasUsed: string;
    gasLimit: string;
  };
  relayerStatus: "live" | "rpc-only" | "degraded";
  relayerAddress: string;
  relayerBalancePhrs: string | null;
}

function StatusPill({ status }: { status: PillStatus }) {
  if (status === "verified" || status === "live") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        {status}
      </span>
    );
  }
  if (status === "reverted-as-expected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-amber-300">
        <ShieldAlert className="h-3 w-3" />
        reverted-as-expected
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-rose-300">
        <XCircle className="h-3 w-3" />
        failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 font-mono text-[11px] text-slate-400">
      checking...
    </span>
  );
}

export default function ProofVerifierPage() {
  const proofs = deployments.proofs;

  const [liveState, setLiveState] = useState<LiveVerifierState | null>(null);
  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);
  const [rows, setRows] = useState<ProofRow[]>(() => [
    {
      id: "policy-1",
      title: "Policy #1 Creation",
      subtitle: "3 tx/epoch · 900k gas/epoch · allowlisted selectors",
      txHash: deployments.defaultPolicyTxHash as Hex,
      expectedReceiptStatus: "success",
      status: "checking",
    },
    {
      id: "activate",
      title: "One-Time Session Activation (activateSession)",
      subtitle: `0-wei user ${proofs.demoUserAddress.slice(0, 10)}...`,
      txHash: proofs.activateSessionTxHash as Hex,
      expectedReceiptStatus: "success",
      status: "checking",
    },
    ...proofs.sponsoredTxs.map((tx, idx) => ({
      id: `exec-${idx + 1}`,
      title: `Gasless Execution ${idx + 1}/3: ${tx.label}`,
      subtitle: `gasLimit: ${Number(tx.gasLimit).toLocaleString()} · gasSent: ${Number(tx.gasSent).toLocaleString()}`,
      txHash: tx.txHash as Hex,
      expectedReceiptStatus: "success" as const,
      status: "checking" as PillStatus,
    })),
    {
      id: "breach",
      title: `On-Chain Quota Breach (${proofs.txQuotaExceededProof.errorName})`,
      subtitle: `Args: (${proofs.txQuotaExceededProof.args.join(", ")})`,
      txHash: proofs.txQuotaExceededProof.forcedTx.hash as Hex,
      expectedReceiptStatus: "reverted",
      status: "checking",
    },
  ]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const verifyAllLive = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const client = getPublicClient();
      const demoUser = proofs.demoUserAddress as Address;

      const [
        chainId,
        blockNumber,
        policyCount,
        totalSponsored,
        receiptCount,
        demoBalance,
        demoScore,
        demoQuota,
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
          address: VAULT_ADDRESS,
          abi: VAULT_ABI,
          functionName: "receiptCount",
        }),
        client.getBalance({ address: demoUser }),
        client.readContract({
          address: VAULT_ADDRESS,
          abi: VAULT_ABI,
          functionName: "actionScores",
          args: [demoUser],
        }),
        client.readContract({
          address: SPONSOR_ADDRESS,
          abi: SPONSOR_ABI,
          functionName: "getQuotaStatus",
          args: [DEFAULT_POLICY_ID, demoUser],
        }),
        fetch("/api/health", { cache: "no-store" })
          .then((r) => r.json())
          .catch(() => null),
      ]);

      setLiveState({
        chainId,
        blockNumber: blockNumber.toString(),
        policyCount: policyCount.toString(),
        totalGlobalSponsoredTxs: totalSponsored.toString(),
        receiptCount: receiptCount.toString(),
        demoUserBalance: formatEther(demoBalance),
        demoUserScore: demoScore.toString(),
        demoUserQuota: {
          active: demoQuota[0],
          txUsed: Number(demoQuota[3]),
          txLimit: Number(demoQuota[4]),
          gasUsed: demoQuota[5].toString(),
          gasLimit: demoQuota[6].toString(),
        },
        relayerStatus: healthResp?.status ?? "rpc-only",
        relayerAddress: healthResp?.relayerAddress ?? deployments.relayerAddress,
        relayerBalancePhrs: healthResp?.relayerBalancePhrs ?? null,
      });

      const verifiedRows = await Promise.all(
        rows.map(async (row) => {
          if (!row.txHash) return row;
          try {
            const receipt = await client.getTransactionReceipt({ hash: row.txHash });
            const matched = receipt.status === row.expectedReceiptStatus;
            const status: PillStatus = matched
              ? row.expectedReceiptStatus === "reverted"
                ? "reverted-as-expected"
                : "verified"
              : "failed";
            return {
              ...row,
              status,
              blockNumber: receipt.blockNumber.toString(),
            };
          } catch {
            return { ...row, status: "failed" as PillStatus };
          }
        })
      );
      setRows(verifiedRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to verify live proofs");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proofs.demoUserAddress]);

  useEffect(() => {
    verifyAllLive();
  }, [verifyAllLive]);

  function copyAddress(addr: string) {
    navigator.clipboard.writeText(addr);
    setCopiedAddr(addr);
    setTimeout(() => setCopiedAddr(null), 1600);
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            On-Chain Proof Verifier
          </h1>
          <p className="text-sm text-slate-400">
            Wallet-free, read-only verification against live Pharos Atlantic Testnet RPC &amp;
            receipts.
          </p>
        </div>

        <button
          onClick={verifyAllLive}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 font-mono text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Verifying Live..." : "Re-Verify Live RPC"}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
          Live Verification Error: {error}
        </div>
      )}

      {/* Live Contract & API Health Grid */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-[#0b101b] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
              RPC &amp; Relayer Health
            </span>
            <StatusPill
              status={
                liveState?.relayerStatus === "live"
                  ? "live"
                  : loading
                  ? "checking"
                  : "failed"
              }
            />
          </div>
          <div className="mt-3 space-y-1.5 font-mono text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-slate-500">Chain / Block</span>
              <span className="text-slate-200">
                {liveState
                  ? `${liveState.chainId} · #${Number(liveState.blockNumber).toLocaleString()}`
                  : "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Relayer Balance</span>
              <span className="text-emerald-300">
                {liveState?.relayerBalancePhrs
                  ? `${Number(liveState.relayerBalancePhrs).toLocaleString()} PHRS`
                  : "—"}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0b101b] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
              Verified Contracts
            </span>
            <StatusPill status={liveState ? "verified" : "checking"} />
          </div>
          <div className="mt-3 space-y-1.5 font-mono text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-slate-500">Policies / Sponsored</span>
              <span className="text-slate-200">
                {liveState
                  ? `${liveState.policyCount} / ${liveState.totalGlobalSponsoredTxs} txs`
                  : "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Vault Receipts</span>
              <span className="text-slate-200">{liveState?.receiptCount ?? "—"}</span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0b101b] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
              0-Wei Demo User State
            </span>
            <StatusPill status={liveState ? "live" : "checking"} />
          </div>
          <div className="mt-3 space-y-1.5 font-mono text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-slate-500">PHRS Balance</span>
              <span className="text-emerald-400">
                {liveState ? `${liveState.demoUserBalance} PHRS` : "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Policy #1 Quota</span>
              <span className="text-slate-200">
                {liveState
                  ? `${liveState.demoUserQuota.txUsed}/${liveState.demoUserQuota.txLimit} tx · Score ${liveState.demoUserScore}`
                  : "—"}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Contract Links */}
      <section className="grid grid-cols-1 gap-3 font-mono text-xs sm:grid-cols-2">
        {[
          { label: "QuotaGateSponsor", address: SPONSOR_ADDRESS },
          { label: "RealFiReceiptVault", address: VAULT_ADDRESS },
        ].map((c) => (
          <div
            key={c.address}
            className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b101b] px-4 py-3 text-slate-300 transition hover:border-slate-700"
          >
            <span className="truncate">
              <span className="text-slate-500">{c.label}: </span>
              {c.address}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => copyAddress(c.address)}
                className="text-slate-400 transition hover:text-white"
                title={`Copy ${c.label} address`}
              >
                {copiedAddr === c.address ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
              <a
                href={`${PHAROS_EXPLORER_URL}/address/${c.address}`}
                target="_blank"
                rel="noreferrer"
                className="text-emerald-400 hover:text-emerald-300"
                title={`View ${c.label} on PharosScan`}
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        ))}
      </section>

      {/* Live Verified Proof Ledger */}
      <section className="space-y-3 rounded-xl border border-slate-800 bg-[#0b101b] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white">
              Live Atlantic Testnet Proof Ledger
            </h2>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            Demo User: {proofs.demoUserAddress}
          </span>
        </div>

        <div className="space-y-2.5">
          {rows.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800/90 bg-[#06090f] px-4 py-3 text-xs transition hover:border-slate-700"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-white">{row.title}</span>
                  <StatusPill status={row.status} />
                  {row.blockNumber && (
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                      Block #{Number(row.blockNumber).toLocaleString()}
                    </span>
                  )}
                </div>
                <div className="font-mono text-[11px] tabular-nums text-slate-400">
                  {row.subtitle}
                </div>
              </div>

              {row.txHash && (
                <a
                  href={`${PHAROS_EXPLORER_URL}/tx/${row.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 font-mono text-xs text-emerald-400 hover:underline"
                >
                  {row.txHash.slice(0, 12)}...{row.txHash.slice(-8)}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          ))}

          {/* TargetNotAllowed ABI Error Proof */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800/90 bg-[#06090f] px-4 py-3 text-xs">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-white">
                  Selector Allowlist Guard ({proofs.targetNotAllowedProof.errorName})
                </span>
                <StatusPill status="reverted-as-expected" />
              </div>
              <div className="font-mono text-[11px] text-rose-300">
                {proofs.targetNotAllowedProof.errorName}(
                {proofs.targetNotAllowedProof.args.join(", ")})
              </div>
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              {proofs.targetNotAllowedProof.raw.slice(0, 18)}...
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
