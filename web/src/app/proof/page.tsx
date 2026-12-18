"use client";

import { useState } from "react";
import { ExternalLink, CheckCircle2, ShieldAlert, SearchCheck } from "lucide-react";
import evidence from "@/lib/evidence.json";

const EXPLORER = "https://atlantic.pharosscan.xyz";

export default function ProofLedgerPage() {
  const [liveCheck, setLiveCheck] = useState<Record<string, string>>({});

  async function verifyLive(txHash: string) {
    setLiveCheck((prev) => ({ ...prev, [txHash]: "Checking Atlantic RPC..." }));
    try {
      const res = await fetch(`/api/guard/inspect?txHash=${encodeURIComponent(txHash)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      setLiveCheck((prev) => ({
        ...prev,
        [txHash]: `Live Verified: ${data.result.classification} | Block #${data.result.blockNumber} | Fee ${data.result.actualGasFeePros} PROS`,
      }));
    } catch (err) {
      setLiveCheck((prev) => ({
        ...prev,
        [txHash]: `Error: ${err instanceof Error ? err.message : String(err)}`,
      }));
    }
  }

  const rows = [
    {
      label: "Boundary 1: Account C Unauthorized / Zero-Budget Probe",
      account: "Account C",
      data: evidence.boundaries.boundary1_accountC_decline,
      quotaDelta: "0 PROS (A & B untouched)",
    },
    {
      label: "Boundary 2: Account A Revert Burn (--override-preflight)",
      account: "Account A",
      data: evidence.boundaries.boundary2_accountA_revertBurn,
      quotaDelta: "-0.0011 PROS (ChallengeSponsor)",
    },
    {
      label: "Mandatory Account B Control Tx (run(1))",
      account: "Account B",
      data: evidence.boundaries.control_accountB_success,
      quotaDelta: "-0.00053477 PROS (ChallengeSponsor)",
    },
  ];

  const accounts = [
    { name: "Account A", init: evidence.initialSnapshot.accounts.A, fin: evidence.finalSnapshot.accounts.A },
    { name: "Account B", init: evidence.initialSnapshot.accounts.B, fin: evidence.finalSnapshot.accounts.B },
    { name: "Account C", init: evidence.initialSnapshot.accounts.C, fin: evidence.finalSnapshot.accounts.C },
  ];

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div>
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          On-Chain Verified · Blocks #{evidence.initialSnapshot.blockNumber} → #
          {evidence.finalSnapshot.blockNumber}
        </div>
        <h1 className="mt-3 text-2xl font-bold text-white sm:text-3xl">
          A / B / C Boundary Proof Ledger &amp; 3-Layer Fee Attribution
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Generated from <code className="text-slate-300">scripts/verify-boundaries.mjs</code> on
          Pharos Atlantic Testnet (Chain ID 688689). Zero private keys stored or exposed.
        </p>
      </div>

      {/* Account Snapshots Table */}
      <section className="rounded-2xl border border-slate-800 bg-[#0a0f1a] p-6">
        <h2 className="text-base font-semibold text-white">
          Initial vs Final Account &amp; Quota Snapshots
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-4">Account</th>
                <th className="py-2 pr-4">Address</th>
                <th className="py-2 pr-4">Initial PROS</th>
                <th className="py-2 pr-4">Final PROS</th>
                <th className="py-2 pr-4">Initial ChallengeSponsor</th>
                <th className="py-2">Final ChallengeSponsor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {accounts.map((a) => (
                <tr key={a.name} className="text-slate-200">
                  <td className="py-2.5 pr-4 font-sans font-semibold text-white">{a.name}</td>
                  <td className="py-2.5 pr-4 text-slate-400">
                    <a
                      href={`${EXPLORER}/address/${a.init.address}`}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-emerald-300"
                    >
                      {a.init.address.slice(0, 10)}...{a.init.address.slice(-6)}
                    </a>
                  </td>
                  <td className="py-2.5 pr-4">{a.init.balancePros}</td>
                  <td className="py-2.5 pr-4">{a.fin.balancePros}</td>
                  <td className="py-2.5 pr-4">{a.init.challengeSponsorRemainingPros}</td>
                  <td className="py-2.5 text-emerald-300">{a.fin.challengeSponsorRemainingPros}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Boundary Proof Cards */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-white">
          Confirmed <code className="text-emerald-300">0x53</code> Boundary Transactions
        </h2>
        {rows.map((r) => {
          const f = r.data.forensics;
          const isSuccess = f.classification === "APPROVED_SUCCESS";
          return (
            <div
              key={f.txHash}
              className="rounded-2xl border border-slate-800 bg-[#0a0f1a] p-5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {isSuccess ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-amber-400" />
                  )}
                  <span className="text-sm font-semibold text-white">{r.label}</span>
                </div>
                <span className="rounded bg-slate-800 px-2.5 py-0.5 font-mono font-semibold text-emerald-300">
                  {f.classification}
                </span>
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-slate-800 bg-[#060a12] p-2.5">
                  <div className="text-slate-500">Tx Hash (Block #{f.blockNumber})</div>
                  <a
                    href={`${EXPLORER}/tx/${f.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-0.5 inline-flex items-center gap-1 font-mono text-emerald-400 hover:underline"
                  >
                    {f.txHash.slice(0, 14)}...{f.txHash.slice(-8)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#060a12] p-2.5">
                  <div className="text-slate-500">Type / Status / Sponsor Log</div>
                  <div className="mt-0.5 font-mono text-white">
                    {f.type} · {f.status} · Log: {String(f.quotaReservedLogFound)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#060a12] p-2.5">
                  <div className="text-slate-500">Gas Fee / Sender Delta</div>
                  <div className="mt-0.5 font-mono text-white">
                    {f.actualGasFeePros} PROS · Δ {f.senderDeltaPros} PROS
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#060a12] p-2.5">
                  <div className="text-slate-500">Quota / Budget Delta</div>
                  <div className="mt-0.5 font-mono text-amber-300">{r.quotaDelta}</div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-400">{f.explanation}</span>
                <button
                  onClick={() => verifyLive(f.txHash)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-medium text-slate-200 hover:border-sky-500/50"
                >
                  <SearchCheck className="h-3.5 w-3.5 text-sky-400" />
                  Verify Live on Atlantic RPC
                </button>
              </div>
              {liveCheck[f.txHash] && (
                <div className="mt-2 rounded border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 font-mono text-[11px] text-sky-300">
                  {liveCheck[f.txHash]}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </main>
  );
}
