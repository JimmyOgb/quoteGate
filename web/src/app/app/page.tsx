"use client";

import { useState } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  SearchCheck,
  Play,
  ExternalLink,
  CheckCircle2,
  XCircle,
} from "lucide-react";

const CONTRACTS = {
  faucetSponsor: "0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356",
  challengeSponsor: "0xfa219F1493D5ee63cEbC266327E40F0A299D431B",
  targetedSponsor: "0x78e4F60a08118F57b63f063bAC296cC38a4adA66",
  referenceApp: "0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983",
};

const SCENARIOS = [
  {
    id: "allow-b",
    label: "Account B run(1) → ALLOW (ChallengeSponsor)",
    sender: "0x927674743b28ABa55cE842e9d8161BBdd125bA07",
    payer: CONTRACTS.challengeSponsor,
    to: CONTRACTS.referenceApp,
    runInput: "1",
    gasLimit: "",
  },
  {
    id: "revert-a",
    label: "Account A run(0) → BLOCK (TARGET_REVERT_WILL_BURN_QUOTA)",
    sender: "0xf19C2a0b57c1fe8D6Db8B49BB748EC8dfc79b420",
    payer: CONTRACTS.challengeSponsor,
    to: CONTRACTS.referenceApp,
    runInput: "0",
    gasLimit: "",
  },
  {
    id: "decline-c",
    label: "Account C Zero Budget → BLOCK (INSUFFICIENT_SENDER_BUDGET)",
    sender: "0x0213AF6B94Edc83c6f6d4d7828BdB9dd248fee64",
    payer: CONTRACTS.challengeSponsor,
    to: CONTRACTS.referenceApp,
    runInput: "1",
    gasLimit: "",
  },
  {
    id: "bloat-a",
    label: "Gas Bloat (900k) → BLOCK (GAS_LIMIT_BLOAT)",
    sender: "0xf19C2a0b57c1fe8D6Db8B49BB748EC8dfc79b420",
    payer: CONTRACTS.challengeSponsor,
    to: CONTRACTS.referenceApp,
    runInput: "1",
    gasLimit: "900000",
  },
];

const SAMPLE_TXS = [
  {
    label: "Control: Account B Success (ChallengeSponsor)",
    hash: "0x58fba7b179f8f8ad8999bc696bc01f0b8e74e95aa47980001905417a450b1241",
  },
  {
    label: "Boundary 2: Account A Revert Burn (ChallengeSponsor)",
    hash: "0x1d52061616571da6debc5e40dbef752b3317ac6bd475edcc626562f4d68b6d4b",
  },
  {
    label: "Boundary 1: Account C Decline (ChallengeSponsor)",
    hash: "0xa5b60c946fe4b32eda556d0e9e66a36a4900421235287a247e46d785a9460570",
  },
];

export default function AppConsolePage() {
  const [sender, setSender] = useState(SCENARIOS[0].sender);
  const [payer, setPayer] = useState(SCENARIOS[0].payer);
  const [to, setTo] = useState(SCENARIOS[0].to);
  const [runInput, setRunInput] = useState(SCENARIOS[0].runInput);
  const [gasLimit, setGasLimit] = useState(SCENARIOS[0].gasLimit);
  const [preflightLoading, setPreflightLoading] = useState(false);
  const [preflightRes, setPreflightRes] = useState<any>(null);
  const [preflightErr, setPreflightErr] = useState<string | null>(null);

  const [txHash, setTxHash] = useState(SAMPLE_TXS[0].hash);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectRes, setInspectRes] = useState<any>(null);
  const [inspectErr, setInspectErr] = useState<string | null>(null);

  async function runPreflight(override?: {
    sender: string;
    payer: string;
    to: string;
    runInput: string;
    gasLimit: string;
  }) {
    const s = override ?? { sender, payer, to, runInput, gasLimit };
    setPreflightLoading(true);
    setPreflightErr(null);
    try {
      const res = await fetch("/api/guard/preflight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sender: s.sender,
          payer: s.payer,
          to: s.to,
          runInput: s.runInput,
          gasLimit: s.gasLimit || undefined,
        }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Preflight failed");
      setPreflightRes(data.result);
    } catch (err) {
      setPreflightErr(err instanceof Error ? err.message : String(err));
    } finally {
      setPreflightLoading(false);
    }
  }

  async function runInspect(overrideHash?: string) {
    const h = (overrideHash ?? txHash).trim();
    setInspectLoading(true);
    setInspectErr(null);
    try {
      const res = await fetch(`/api/guard/inspect?txHash=${encodeURIComponent(h)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Inspection failed");
      setInspectRes(data.result);
    } catch (err) {
      setInspectErr(err instanceof Error ? err.message : String(err));
    } finally {
      setInspectLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">
          0x53 Preflight Guard &amp; Receipt Forensics Console
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Live simulation &amp; post-execution attribution directly against Pharos Atlantic RPC. Zero
          wallet required.
        </p>
      </div>

      {/* Section 1: 4-Stage Preflight Guard */}
      <section className="rounded-2xl border border-slate-800 bg-[#0a0f1a] p-6">
        <div className="flex items-center gap-2 text-base font-semibold text-white">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
          1. 4-Stage <code className="text-emerald-300">0x53</code> Preflight Guard (
          <code className="text-slate-300">preflight0x53</code>)
        </div>

        {/* 1-Click Scenario Buttons */}
        <div className="mt-4 flex flex-wrap gap-2">
          {SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              onClick={() => {
                setSender(sc.sender);
                setPayer(sc.payer);
                setTo(sc.to);
                setRunInput(sc.runInput);
                setGasLimit(sc.gasLimit);
                runPreflight(sc);
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:bg-slate-800"
            >
              {sc.label}
            </button>
          ))}
        </div>

        {/* Custom Inputs */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="block text-xs">
            <span className="text-slate-400">Sender</span>
            <input
              value={sender}
              onChange={(e) => setSender(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-800 bg-[#05080f] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="text-slate-400">Payer (Sponsor)</span>
            <input
              value={payer}
              onChange={(e) => setPayer(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-800 bg-[#05080f] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="text-slate-400">Target (ReferenceApp)</span>
            <input
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-800 bg-[#05080f] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="text-slate-400">run(n) Input</span>
            <input
              value={runInput}
              onChange={(e) => setRunInput(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-800 bg-[#05080f] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="text-slate-400">Explicit gasLimit (optional)</span>
            <input
              value={gasLimit}
              onChange={(e) => setGasLimit(e.target.value)}
              placeholder="auto (+20%)"
              className="mt-1 w-full rounded-lg border border-slate-800 bg-[#05080f] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </label>
        </div>

        <button
          onClick={() => runPreflight()}
          disabled={preflightLoading}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {preflightLoading ? "Running 4-Stage Preflight..." : "Run 4-Stage Preflight"}
        </button>

        {preflightErr && (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            {preflightErr}
          </div>
        )}

        {preflightRes && (
          <div className="mt-5 rounded-xl border border-slate-800 bg-[#060a12] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {preflightRes.verdict === "ALLOW" ? (
                  <ShieldCheck className="h-5 w-5 text-emerald-400" />
                ) : (
                  <ShieldAlert className="h-5 w-5 text-rose-400" />
                )}
                <span
                  className={`rounded px-2 py-0.5 font-mono text-xs font-bold ${
                    preflightRes.verdict === "ALLOW"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-rose-500/20 text-rose-300"
                  }`}
                >
                  {preflightRes.verdict}
                </span>
                <span className="font-mono text-xs text-slate-300">{preflightRes.reasonCode}</span>
              </div>
              {preflightRes.savedQuotaBurn && (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                  Saved Quota Burn
                </span>
              )}
            </div>

            <p className="mt-2 text-xs text-slate-300">{preflightRes.summary}</p>

            <div className="mt-4 space-y-2">
              {preflightRes.stages.map((st: any) => (
                <div
                  key={st.stage}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-800/80 bg-[#0a101c] p-2.5 text-xs"
                >
                  {st.passed ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  )}
                  <div>
                    <div className="font-semibold text-white">
                      Stage {st.stage}: {st.name}
                    </div>
                    <div className="mt-0.5 text-slate-400">{st.detail}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 grid gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-lg border border-slate-800 bg-[#0a101c] p-2.5">
                <div className="text-slate-500">Estimated Gas</div>
                <div className="mt-0.5 font-mono text-white">
                  {preflightRes.gasPlan.estimatedGas ?? "n/a"}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0a101c] p-2.5">
                <div className="text-slate-500">Recommended (+20%)</div>
                <div className="mt-0.5 font-mono text-emerald-300">
                  {preflightRes.gasPlan.recommendedGas}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0a101c] p-2.5">
                <div className="text-slate-500">Effective gasLimit</div>
                <div className="mt-0.5 font-mono text-white">
                  {preflightRes.gasPlan.effectiveGasLimit}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0a101c] p-2.5">
                <div className="text-slate-500">Upfront Reserve</div>
                <div className="mt-0.5 font-mono text-amber-300">
                  {preflightRes.gasPlan.upfrontReservePros} PROS
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: 3-Layer Receipt Forensics Inspector */}
      <section className="rounded-2xl border border-slate-800 bg-[#0a0f1a] p-6">
        <div className="flex items-center gap-2 text-base font-semibold text-white">
          <SearchCheck className="h-5 w-5 text-sky-400" />
          2. 3-Layer <code className="text-sky-300">0x53</code> Receipt Forensics Inspector (
          <code className="text-slate-300">inspect0x53Receipt</code>)
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_TXS.map((tx) => (
            <button
              key={tx.hash}
              onClick={() => {
                setTxHash(tx.hash);
                runInspect(tx.hash);
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-sky-500/50 hover:bg-slate-800"
            >
              {tx.label}
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            value={txHash}
            onChange={(e) => setTxHash(e.target.value)}
            placeholder="0x..."
            className="flex-1 rounded-lg border border-slate-800 bg-[#05080f] px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
          />
          <button
            onClick={() => runInspect()}
            disabled={inspectLoading}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
          >
            <SearchCheck className="h-3.5 w-3.5" />
            {inspectLoading ? "Inspecting..." : "Inspect Tx Hash"}
          </button>
        </div>

        {inspectErr && (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            {inspectErr}
          </div>
        )}

        {inspectRes && (
          <div className="mt-5 rounded-xl border border-slate-800 bg-[#060a12] p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded bg-sky-500/20 px-2.5 py-1 font-mono font-bold text-sky-300">
                {inspectRes.classification}
              </span>
              <a
                href={inspectRes.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
              >
                View on PharosScan <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
            <p className="mt-2 text-slate-300">{inspectRes.explanation}</p>

            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-800 bg-[#0a101c] p-2.5">
                <div className="text-slate-500">Type / Status / Block</div>
                <div className="mt-0.5 font-mono text-white">
                  {inspectRes.type} · {inspectRes.status} · #{inspectRes.blockNumber}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0a101c] p-2.5">
                <div className="text-slate-500">Actual Gas Fee</div>
                <div className="mt-0.5 font-mono text-white">
                  {inspectRes.actualGasFeePros} PROS ({inspectRes.gasUsed} gas)
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0a101c] p-2.5">
                <div className="text-slate-500">Sender Balance Delta</div>
                <div className="mt-0.5 font-mono text-emerald-300">
                  {inspectRes.senderDeltaPros ?? "n/a"} PROS ({inspectRes.senderDeltaSource})
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
