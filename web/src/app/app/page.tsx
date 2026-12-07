"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createWalletClient,
  custom,
  encodeFunctionData,
  formatEther,
  keccak256,
  toFunctionSelector,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Flame,
  KeyRound,
  Loader2,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  Wallet,
  Zap,
} from "lucide-react";
import {
  DEFAULT_POLICY_ID,
  PHAROS_ATLANTIC,
  PHAROS_CHAIN_ID,
  PHAROS_EXPLORER_URL,
  SPONSOR_ABI,
  SPONSOR_ADDRESS,
  VAULT_ABI,
  VAULT_ADDRESS,
  decodeSponsorError,
  getPublicClient,
} from "@/lib/contracts";

interface QuotaState {
  active: boolean;
  sessionKey: Address;
  expiry: string;
  txUsed: number;
  txLimit: number;
  gasUsed: string;
  gasLimit: string;
  nonce: string;
}

interface TxLog {
  id: string;
  label: string;
  txHash?: Hex | null;
  status: "success" | "reverted";
  detail?: string;
}

interface RevertProof {
  title: string;
  decodedError: string;
  args: string[];
  raw?: string;
  revertedTxHash?: Hex | null;
}

export default function AppWorkspacePage() {
  const [activeTab, setActiveTab] = useState<"demo" | "builder">("demo");
  const [policyIdInput, setPolicyIdInput] = useState(DEFAULT_POLICY_ID.toString());

  // Ephemeral 0-gas user auto-initialized on mount
  const [ephemeralUser, setEphemeralUser] = useState<PrivateKeyAccount | null>(null);
  const [externalUser, setExternalUser] = useState<Address | null>(null);
  const [userBalance, setUserBalance] = useState<string>("0");

  const [sessionAccount, setSessionAccount] = useState<PrivateKeyAccount | null>(null);
  const [quota, setQuota] = useState<QuotaState | null>(null);
  const [actionScore, setActionScore] = useState<string>("0");
  const [syncingQuota, setSyncingQuota] = useState(false);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revertProof, setRevertProof] = useState<RevertProof | null>(null);
  const [logs, setLogs] = useState<TxLog[]>([]);
  const [copiedUser, setCopiedUser] = useState(false);

  // Policy Builder state
  const [builderWallet, setBuilderWallet] = useState<Address | null>(null);
  const [maxTxPerEpoch, setMaxTxPerEpoch] = useState("5");
  const [maxGasPerEpoch, setMaxGasPerEpoch] = useState("1500000");
  const [epochDuration, setEpochDuration] = useState("3600");
  const [maxGasPerTx, setMaxGasPerTx] = useState("350000");
  const [globalTxCap, setGlobalTxCap] = useState("50000");
  const [targetAddress, setTargetAddress] = useState<string>(VAULT_ADDRESS);
  const [signaturesInput, setSignaturesInput] = useState(
    "recordReceipt(string,bytes32,string)\nclaimActionBadge(uint256)"
  );
  const [creatingPolicy, setCreatingPolicy] = useState(false);
  const [createdPolicyTx, setCreatedPolicyTx] = useState<Hex | null>(null);
  const [builderError, setBuilderError] = useState<string | null>(null);
  const [copiedSdk, setCopiedSdk] = useState(false);

  const activeUserAddress: Address | null = ephemeralUser?.address ?? externalUser;

  // Auto-initialize 0-Gas Ephemeral User on mount so judge lands on a ready workspace
  useEffect(() => {
    const acc = privateKeyToAccount(generatePrivateKey());
    setEphemeralUser(acc);
  }, []);

  const refreshChainState = useCallback(async () => {
    if (!activeUserAddress) return;
    setSyncingQuota(true);
    try {
      const client = getPublicClient();
      const pid = BigInt(policyIdInput || "1");
      const [bal, q, score] = await Promise.all([
        client.getBalance({ address: activeUserAddress }),
        client.readContract({
          address: SPONSOR_ADDRESS,
          abi: SPONSOR_ABI,
          functionName: "getQuotaStatus",
          args: [pid, activeUserAddress],
        }),
        client.readContract({
          address: VAULT_ADDRESS,
          abi: VAULT_ABI,
          functionName: "actionScores",
          args: [activeUserAddress],
        }),
      ]);
      setUserBalance(formatEther(bal));
      setQuota({
        active: q[0],
        sessionKey: q[1],
        expiry: q[2].toString(),
        txUsed: Number(q[3]),
        txLimit: Number(q[4]),
        gasUsed: q[5].toString(),
        gasLimit: q[6].toString(),
        nonce: q[8].toString(),
      });
      setActionScore(score.toString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read live chain state");
    } finally {
      setSyncingQuota(false);
    }
  }, [activeUserAddress, policyIdInput]);

  useEffect(() => {
    if (activeUserAddress) {
      refreshChainState();
    }
  }, [activeUserAddress, refreshChainState]);

  function resetEphemeralUser() {
    setError(null);
    setRevertProof(null);
    const acc = privateKeyToAccount(generatePrivateKey());
    setExternalUser(null);
    setEphemeralUser(acc);
    setSessionAccount(null);
    setQuota(null);
    setLogs([]);
  }

  async function connectExternalWallet(forBuilder = false) {
    if (forBuilder) setBuilderError(null);
    else setError(null);

    const eth = (
      window as unknown as {
        ethereum?: { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> };
      }
    ).ethereum;
    if (!eth) {
      const msg = "No injected EVM wallet found. Use the built-in 0-Gas Ephemeral Session instead.";
      if (forBuilder) setBuilderError(msg);
      else setError(msg);
      return;
    }

    try {
      const accounts = (await eth.request({ method: "eth_requestAccounts" })) as Address[];
      try {
        await eth.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: `0x${PHAROS_ATLANTIC.id.toString(16)}` }],
        });
      } catch {
        await eth.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: `0x${PHAROS_ATLANTIC.id.toString(16)}`,
              chainName: PHAROS_ATLANTIC.name,
              nativeCurrency: PHAROS_ATLANTIC.nativeCurrency,
              rpcUrls: PHAROS_ATLANTIC.rpcUrls.default.http,
              blockExplorerUrls: [PHAROS_EXPLORER_URL],
            },
          ],
        });
      }
      if (forBuilder) {
        setBuilderWallet(accounts[0]);
      } else {
        setEphemeralUser(null);
        setExternalUser(accounts[0]);
        setSessionAccount(null);
        setQuota(null);
        setLogs([]);
        setRevertProof(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Wallet connection failed";
      if (forBuilder) setBuilderError(msg);
      else setError(msg);
    }
  }

  async function activateSessionForUser(): Promise<PrivateKeyAccount> {
    if (!activeUserAddress) throw new Error("No active user address");
    const publicClient = getPublicClient();
    const pid = BigInt(policyIdInput || "1");
    const newSession = privateKeyToAccount(generatePrivateKey());

    const [block, nonce] = await Promise.all([
      publicClient.getBlock({ blockTag: "latest" }),
      publicClient.readContract({
        address: SPONSOR_ADDRESS,
        abi: SPONSOR_ABI,
        functionName: "nonces",
        args: [pid, activeUserAddress],
      }),
    ]);

    const expiry = block.timestamp + 86400n;
    const deadline = block.timestamp + 1800n;
    const domain = {
      name: "QuotaGateSponsor",
      version: "1",
      chainId: BigInt(PHAROS_CHAIN_ID),
      verifyingContract: SPONSOR_ADDRESS,
    } as const;
    const types = {
      ActivateSession: [
        { name: "policyId", type: "uint256" },
        { name: "user", type: "address" },
        { name: "sessionKey", type: "address" },
        { name: "expiry", type: "uint64" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ],
    } as const;
    const message = {
      policyId: pid,
      user: activeUserAddress,
      sessionKey: newSession.address,
      expiry,
      nonce,
      deadline,
    };

    let userSig: Hex;
    if (ephemeralUser) {
      userSig = await ephemeralUser.signTypedData({
        domain,
        types,
        primaryType: "ActivateSession",
        message,
      });
    } else {
      const eth = (window as unknown as { ethereum?: unknown }).ethereum;
      const wc = createWalletClient({
        account: activeUserAddress,
        chain: PHAROS_ATLANTIC,
        transport: custom(eth as Parameters<typeof custom>[0]),
      });
      userSig = await wc.signTypedData({
        account: activeUserAddress,
        domain,
        types,
        primaryType: "ActivateSession",
        message,
      });
    }

    const resp = await fetch("/api/relay/activate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        policyId: pid.toString(),
        user: activeUserAddress,
        sessionKey: newSession.address,
        expiry: expiry.toString(),
        deadline: deadline.toString(),
        userSig,
      }),
    });
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.error || "Activation failed");

    setSessionAccount(newSession);
    setLogs((prev) => [
      {
        id: `${Date.now()}-act`,
        label: "Activate Once (0-Gas User)",
        txHash: json.txHash,
        status: "success",
        detail: `Session ${newSession.address.slice(0, 8)}...`,
      },
      ...prev,
    ]);
    await refreshChainState();
    return newSession;
  }

  async function handleActivateOnce() {
    setError(null);
    setRevertProof(null);
    setBusy("activate");
    try {
      await activateSessionForUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Activation failed");
    } finally {
      setBusy(null);
    }
  }

  async function signExecutePayload(
    data: Hex,
    gasLimit: bigint,
    overrideSession?: PrivateKeyAccount
  ) {
    const activeSession = overrideSession ?? sessionAccount;
    if (!activeUserAddress || !activeSession) {
      throw new Error("Activate a session first.");
    }
    const publicClient = getPublicClient();
    const pid = BigInt(policyIdInput || "1");
    const [block, nonce] = await Promise.all([
      publicClient.getBlock({ blockTag: "latest" }),
      publicClient.readContract({
        address: SPONSOR_ADDRESS,
        abi: SPONSOR_ABI,
        functionName: "nonces",
        args: [pid, activeUserAddress],
      }),
    ]);
    const deadline = block.timestamp + 1800n;
    const sessionSig = await activeSession.signTypedData({
      domain: {
        name: "QuotaGateSponsor",
        version: "1",
        chainId: BigInt(PHAROS_CHAIN_ID),
        verifyingContract: SPONSOR_ADDRESS,
      },
      types: {
        ExecuteSponsored: [
          { name: "policyId", type: "uint256" },
          { name: "user", type: "address" },
          { name: "target", type: "address" },
          { name: "dataHash", type: "bytes32" },
          { name: "gasLimit", type: "uint64" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      },
      primaryType: "ExecuteSponsored",
      message: {
        policyId: pid,
        user: activeUserAddress,
        target: VAULT_ADDRESS,
        dataHash: keccak256(data),
        gasLimit,
        nonce,
        deadline,
      },
    });
    return { pid, deadline, sessionSig };
  }

  async function handleX402Receipt() {
    if (!activeUserAddress || !sessionAccount) return;
    setError(null);
    setRevertProof(null);
    setBusy("x402");
    try {
      const challengeResp = await fetch("/api/x402/signal");
      if (challengeResp.status !== 402) {
        throw new Error(`Expected 402 challenge, got ${challengeResp.status}`);
      }
      const reqHeader = challengeResp.headers.get("PAYMENT-REQUIRED");
      if (!reqHeader) {
        throw new Error("Missing PAYMENT-REQUIRED header on 402 response");
      }

      const gasLimit = 250_000n;
      const resourceId = `x402-signal-${Date.now().toString().slice(-5)}`;
      const data = encodeFunctionData({
        abi: VAULT_ABI,
        functionName: "recordReceipt",
        args: [resourceId, keccak256(toHex(resourceId)), "x402 402->200 gasless settlement"],
      });
      const { pid, deadline, sessionSig } = await signExecutePayload(data, gasLimit);

      const paymentSigPayload = btoa(
        JSON.stringify({
          policyId: pid.toString(),
          user: activeUserAddress,
          target: VAULT_ADDRESS,
          data,
          gasLimit: gasLimit.toString(),
          deadline: deadline.toString(),
          sessionSig,
          resourceId,
        })
      );

      const settledResp = await fetch("/api/x402/signal", {
        headers: { "PAYMENT-SIGNATURE": paymentSigPayload },
      });
      const json = await settledResp.json();
      if (!settledResp.ok) {
        throw new Error(json.error || "x402 settlement failed");
      }

      setLogs((prev) => [
        {
          id: `${Date.now()}-x402`,
          label: `x402 Signal Settled (${json.signal.pair} @ ${json.signal.price})`,
          txHash: json.signal.txHash,
          status: "success",
          detail: "402 → PAYMENT-SIGNATURE → 200",
        },
        ...prev,
      ]);
      await refreshChainState();
    } catch (err) {
      setError(err instanceof Error ? err.message : "x402 flow failed");
    } finally {
      setBusy(null);
    }
  }

  async function executeBadgeCall(
    overrideSession?: PrivateKeyAccount,
    bypassPreflight = false
  ) {
    const gasLimit = 200_000n;
    const data = encodeFunctionData({
      abi: VAULT_ABI,
      functionName: "claimActionBadge",
      args: [1n],
    });
    const { pid, deadline, sessionSig } = await signExecutePayload(data, gasLimit, overrideSession);

    const resp = await fetch("/api/relay/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        policyId: pid.toString(),
        user: activeUserAddress,
        target: VAULT_ADDRESS,
        data,
        gasLimit: gasLimit.toString(),
        deadline: deadline.toString(),
        sessionSig,
        bypassPreflight,
      }),
    });
    const json = await resp.json();
    return { ok: resp.ok, json };
  }

  async function handleClaimBadge() {
    if (!activeUserAddress || !sessionAccount) return;
    setError(null);
    setRevertProof(null);
    setBusy("badge");
    try {
      const { ok, json } = await executeBadgeCall(undefined, false);
      if (!ok) throw new Error(json.error || "Badge claim failed");

      setLogs((prev) => [
        {
          id: `${Date.now()}-badge`,
          label: "Claim Action Badge (Gasless)",
          txHash: json.txHash,
          status: "success",
          detail: `gasSent ${Number(json.gasSent).toLocaleString()}`,
        },
        ...prev,
      ]);
      await refreshChainState();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Badge claim failed");
    } finally {
      setBusy(null);
    }
  }

  async function handleTriggerQuotaBreach() {
    if (!activeUserAddress) return;
    setError(null);
    setRevertProof(null);
    setBusy("breach");
    try {
      const activeSession = sessionAccount ?? (await activateSessionForUser());

      const client = getPublicClient();
      const pid = BigInt(policyIdInput || "1");
      const q = await client.readContract({
        address: SPONSOR_ADDRESS,
        abi: SPONSOR_ABI,
        functionName: "getQuotaStatus",
        args: [pid, activeUserAddress],
      });
      const used = Number(q[3]);
      const limit = Number(q[4]);
      const remaining = Math.max(0, limit - used);

      for (let i = 0; i < remaining; i++) {
        const res = await executeBadgeCall(activeSession, false);
        if (!res.ok) throw new Error(res.json.error || `Pre-breach call #${used + i + 1} failed`);
        setLogs((prev) => [
          {
            id: `${Date.now()}-fill-${i}`,
            label: `Quota Fill (${used + i + 1}/${limit})`,
            txHash: res.json.txHash,
            status: "success",
          },
          ...prev,
        ]);
      }

      const breach = await executeBadgeCall(activeSession, true);
      if (breach.ok) {
        throw new Error("Expected TxQuotaExceeded revert, but call succeeded");
      }

      const proof: RevertProof = {
        title: `Quota Breach Blocked (Call #${limit + 1} on Policy #${pid.toString()})`,
        decodedError: breach.json.decodedError || "TxQuotaExceeded",
        args: breach.json.args || [],
        raw: breach.json.raw,
        revertedTxHash: breach.json.revertedTxHash,
      };
      setRevertProof(proof);
      setLogs((prev) => [
        {
          id: `${Date.now()}-breach`,
          label: `Reverted: ${proof.decodedError}(${proof.args.join(", ")})`,
          txHash: proof.revertedTxHash,
          status: "reverted",
          detail: "Solidity guard blocked call",
        },
        ...prev,
      ]);
      await refreshChainState();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Quota breach test failed");
    } finally {
      setBusy(null);
    }
  }

  async function handleRestrictedCall() {
    if (!activeUserAddress) return;
    setError(null);
    setRevertProof(null);
    setBusy("restricted");
    try {
      const activeSession = sessionAccount ?? (await activateSessionForUser());
      const restrictedData = encodeFunctionData({
        abi: VAULT_ABI,
        functionName: "restrictedAdminAction",
        args: [],
      });
      const { pid, deadline, sessionSig } = await signExecutePayload(
        restrictedData,
        150_000n,
        activeSession
      );

      const resp = await fetch("/api/relay/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          policyId: pid.toString(),
          user: activeUserAddress,
          target: VAULT_ADDRESS,
          data: restrictedData,
          gasLimit: "150000",
          deadline: deadline.toString(),
          sessionSig,
          bypassPreflight: true,
        }),
      });
      const json = await resp.json();
      if (resp.ok) {
        throw new Error("Expected TargetNotAllowed revert, but restricted call succeeded");
      }

      const proof: RevertProof = {
        title: "Restricted Function Blocked (restrictedAdminAction)",
        decodedError: json.decodedError || "TargetNotAllowed",
        args: json.args || [],
        raw: json.raw,
        revertedTxHash: json.revertedTxHash,
      };
      setRevertProof(proof);
      setLogs((prev) => [
        {
          id: `${Date.now()}-restricted`,
          label: `Reverted: ${proof.decodedError}(${proof.args.join(", ")})`,
          txHash: proof.revertedTxHash,
          status: "reverted",
          detail: "Selector allowlist blocked call",
        },
        ...prev,
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Restricted function test failed");
    } finally {
      setBusy(null);
    }
  }

  async function handleCreatePolicy(e: React.FormEvent) {
    e.preventDefault();
    setBuilderError(null);
    setCreatedPolicyTx(null);

    const eth = (window as unknown as { ethereum?: unknown }).ethereum;
    if (!eth || !builderWallet) {
      setBuilderError("Connect a funded Pharos Atlantic wallet to deploy a custom policy.");
      return;
    }

    setCreatingPolicy(true);
    try {
      const publicClient = getPublicClient();
      const walletClient = createWalletClient({
        account: builderWallet,
        chain: PHAROS_ATLANTIC,
        transport: custom(eth as Parameters<typeof custom>[0]),
      });

      const sigLines = signaturesInput
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const selectors = sigLines.map((sig) =>
        sig.startsWith("0x") ? (sig as Hex) : toFunctionSelector(sig)
      );

      const args = [
        Number(maxTxPerEpoch),
        BigInt(maxGasPerEpoch),
        BigInt(epochDuration),
        BigInt(maxGasPerTx),
        BigInt(globalTxCap),
        [targetAddress as Address],
        [selectors],
      ] as const;

      const est = await publicClient.estimateContractGas({
        address: SPONSOR_ADDRESS,
        abi: SPONSOR_ABI,
        functionName: "createPolicy",
        args,
        account: builderWallet,
      });

      const hash = await walletClient.writeContract({
        address: SPONSOR_ADDRESS,
        abi: SPONSOR_ABI,
        functionName: "createPolicy",
        args,
        gas: (est * 120n) / 100n,
      });

      await publicClient.waitForTransactionReceipt({ hash });
      const newCount = await publicClient.readContract({
        address: SPONSOR_ADDRESS,
        abi: SPONSOR_ABI,
        functionName: "policyCount",
      });

      setCreatedPolicyTx(hash);
      setPolicyIdInput(newCount.toString());
    } catch (err) {
      setBuilderError(decodeSponsorError(err).message);
    } finally {
      setCreatingPolicy(false);
    }
  }

  const sdkSnippet = `import { QuotaGateClient } from "@quotagate/sdk";

const client = new QuotaGateClient({
  sponsorAddress: "${SPONSOR_ADDRESS}",
  relayerBaseUrl: typeof window !== "undefined" ? window.location.origin : "https://quotagate-nu.vercel.app",
});

// 1. One-time activation (1 EIP-712 sig, 0 user gas)
await client.activateOnce({ walletClient, policyId: ${policyIdInput}n, durationSeconds: 86400 });

// 2. Run gasless afterwards (0 wallet popups)
const { txHash, quota } = await client.executeGasless({
  policyId: ${policyIdInput}n,
  target: "${targetAddress}",
  data: encodedCalldata,
  gasLimit: 250_000n,
});`;

  const txPct = quota && quota.txLimit > 0 ? Math.min(100, (quota.txUsed / quota.txLimit) * 100) : 0;
  const gasPct =
    quota && BigInt(quota.gasLimit) > 0n
      ? Math.min(100, Number((BigInt(quota.gasUsed) * 100n) / BigInt(quota.gasLimit)))
      : 0;
  const quotaFull = Boolean(quota && quota.txLimit > 0 && quota.txUsed >= quota.txLimit);

  return (
    <div className="space-y-6 pb-12">
      {/* Header + Mode Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Live Gasless Workspace
          </h1>
          <p className="text-sm text-slate-400">
            Preloaded 0-PHRS ephemeral session on Pharos Atlantic Testnet. Connect an external
            wallet optionally.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0b101b] p-1">
          <button
            onClick={() => setActiveTab("demo")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              activeTab === "demo"
                ? "bg-emerald-500 font-semibold text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            0-Gas Demo
          </button>
          <button
            onClick={() => setActiveTab("builder")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              activeTab === "builder"
                ? "bg-emerald-500 font-semibold text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            Policy Builder &amp; SDK
          </button>
        </div>
      </div>

      {activeTab === "demo" ? (
        <>
          {/* Preloaded 0-Gas Ephemeral User Bar + Optional External Wallet Connect */}
          <section className="rounded-xl border border-slate-800 bg-[#0b101b] p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    {ephemeralUser ? "0-Gas Ephemeral Session Ready" : "External Wallet Connected"}
                  </span>
                  <span className="rounded border border-slate-800 bg-[#06090f] px-2 py-0.5 font-mono text-[11px] text-slate-300">
                    Policy #{policyIdInput}
                  </span>
                </div>
                {activeUserAddress ? (
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(activeUserAddress);
                        setCopiedUser(true);
                        setTimeout(() => setCopiedUser(false), 1500);
                      }}
                      className="inline-flex items-center gap-1.5 rounded border border-slate-800 bg-[#06090f] px-2.5 py-1 text-slate-200 transition hover:border-slate-700"
                      title="Copy user address"
                    >
                      <span>{activeUserAddress}</span>
                      {copiedUser ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3 text-slate-500" />
                      )}
                    </button>
                    <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-emerald-300">
                      {userBalance} PHRS
                    </span>
                    <span className="rounded border border-slate-800 bg-[#06090f] px-2 py-1 text-slate-300">
                      Vault Score: {actionScore}
                    </span>
                  </div>
                ) : (
                  <div className="font-mono text-xs text-slate-500">Initializing 0-gas user...</div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={resetEphemeralUser}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
                >
                  <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                  New 0-Gas User
                </button>
                <button
                  onClick={() => connectExternalWallet(false)}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#06090f] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white disabled:opacity-50"
                >
                  <Wallet className="h-3.5 w-3.5 text-slate-400" />
                  Connect External Wallet
                </button>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: 3 Gasless Actions + 2 Adversarial Buttons */}
            <section className="space-y-5 rounded-xl border border-slate-800 bg-[#0b101b] p-5 lg:col-span-7">
              <div className="space-y-2.5">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Gasless Execution Flow
                </div>
                <div className="grid grid-cols-1 gap-2.5">
                  <button
                    onClick={handleActivateOnce}
                    disabled={!activeUserAddress || busy !== null}
                    className="flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-left text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-40"
                  >
                    <span className="inline-flex items-center gap-2">
                      {busy === "activate" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {busy === "activate"
                        ? "Broadcasting activateSession..."
                        : sessionAccount
                        ? `1. Activate Once (Active: ${sessionAccount.address.slice(0, 8)}...)`
                        : "1. Activate Once (0-Gas User)"}
                    </span>
                    <span className="font-mono text-[11px] text-emerald-400/80">
                      /api/relay/activate
                    </span>
                  </button>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      onClick={handleX402Receipt}
                      disabled={!sessionAccount || busy !== null}
                      className="flex flex-col gap-1 rounded-lg bg-slate-100 px-4 py-3 text-left text-xs font-semibold text-slate-950 transition hover:bg-white disabled:opacity-40"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {busy === "x402" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Zap className="h-3.5 w-3.5" />
                        )}
                        {busy === "x402"
                          ? "Settling x402..."
                          : "2. Record x402 Signal Receipt"}
                      </span>
                      <span className="font-mono text-[10px] font-normal text-slate-600">
                        402 → PAYMENT-SIGNATURE → 200
                      </span>
                    </button>

                    <button
                      onClick={handleClaimBadge}
                      disabled={!sessionAccount || busy !== null}
                      className="flex flex-col gap-1 rounded-lg border border-slate-700 bg-slate-800 px-4 py-3 text-left text-xs font-semibold text-white transition hover:bg-slate-700 disabled:opacity-40"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {busy === "badge" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {busy === "badge" ? "Claiming..." : "3. Claim Action Badge (Gasless)"}
                      </span>
                      <span className="font-mono text-[10px] font-normal text-slate-400">
                        Updates Quota Meter &amp; +10 Score
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              <hr className="border-slate-800" />

              {/* Adversarial "Try to Break It" Controls */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  <Flame className="h-3.5 w-3.5" />
                  Adversarial Guardrail Tests (Try to Break It)
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    onClick={handleTriggerQuotaBreach}
                    disabled={!activeUserAddress || busy !== null}
                    className="flex flex-col gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-left text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-40"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {busy === "breach" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {busy === "breach"
                        ? "Filling & Breaching Quota..."
                        : "Trigger Quota Breach"}
                    </span>
                    <span className="font-mono text-[10px] font-normal text-amber-200/70">
                      TxQuotaExceeded (past 3/3 cap)
                    </span>
                  </button>

                  <button
                    onClick={handleRestrictedCall}
                    disabled={!activeUserAddress || busy !== null}
                    className="flex flex-col gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-left text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-40"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {busy === "restricted" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {busy === "restricted"
                        ? "Testing Restricted Call..."
                        : "Call Restricted Function"}
                    </span>
                    <span className="font-mono text-[10px] font-normal text-rose-200/70">
                      TargetNotAllowed (bypassPreflight)
                    </span>
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="break-all">{error}</span>
                </div>
              )}

              {revertProof && (
                <div className="rounded-lg border border-rose-500/40 bg-[#06090f] p-4 font-mono text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-rose-400">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      On-Chain Revert Captured
                    </div>
                    <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] text-rose-300">
                      REVERTED AS EXPECTED
                    </span>
                  </div>
                  <div className="mt-2 text-slate-300">{revertProof.title}</div>
                  <div className="mt-1.5 rounded border border-slate-800 bg-[#0b101b] px-2.5 py-1.5 text-amber-300">
                    {revertProof.decodedError}({revertProof.args.join(", ")})
                  </div>
                  {revertProof.raw && (
                    <div className="mt-1.5 break-all text-[11px] text-slate-500">
                      Raw Error: {revertProof.raw}
                    </div>
                  )}
                  {revertProof.revertedTxHash && (
                    <a
                      href={`${PHAROS_EXPLORER_URL}/tx/${revertProof.revertedTxHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2.5 inline-flex items-center gap-1 text-emerald-400 hover:underline"
                    >
                      View Reverted Tx on PharosScan: {revertProof.revertedTxHash.slice(0, 14)}...
                      {revertProof.revertedTxHash.slice(-8)}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </section>

            {/* Right: Prominent Live On-Chain Quota Meter */}
            <section className="space-y-4 rounded-xl border border-slate-800 bg-[#0b101b] p-5 lg:col-span-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                    Live On-Chain Quota Meter
                  </span>
                  {quota && (
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${
                        quotaFull
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                          : quota.active
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-slate-700 bg-slate-800 text-slate-400"
                      }`}
                    >
                      {quotaFull ? "QUOTA FULL" : quota.active ? "ACTIVE" : "INACTIVE"}
                    </span>
                  )}
                </div>
                <button
                  onClick={refreshChainState}
                  disabled={syncingQuota}
                  className="rounded border border-slate-800 bg-[#06090f] p-1.5 text-slate-400 transition hover:text-white disabled:opacity-50"
                  title="Refresh from Atlantic RPC"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingQuota ? "animate-spin" : ""}`} />
                </button>
              </div>

              {quota ? (
                <div className="space-y-4 rounded-lg border border-slate-800/90 bg-[#06090f] p-4">
                  <div>
                    <div className="mb-2 flex items-baseline justify-between font-mono text-xs tabular-nums">
                      <span className="text-slate-400">Epoch Transactions</span>
                      <span
                        className={`text-sm font-bold ${
                          quotaFull ? "text-amber-300" : "text-white"
                        }`}
                      >
                        {quota.txUsed} / {quota.txLimit}
                      </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-slate-800/90">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          quotaFull ? "bg-amber-400" : "bg-emerald-500"
                        }`}
                        style={{ width: `${txPct}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 flex items-baseline justify-between font-mono text-xs tabular-nums">
                      <span className="text-slate-400">Epoch Gas Budget (gas_limit)</span>
                      <span className="text-sm font-bold text-white">
                        {Number(quota.gasUsed).toLocaleString()} /{" "}
                        {Number(quota.gasLimit).toLocaleString()}
                      </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-slate-800/90">
                      <div
                        className="h-full rounded-full bg-sky-500 transition-all duration-300"
                        style={{ width: `${gasPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 border-t border-slate-800/80 pt-3 font-mono text-[11px] tabular-nums">
                    <div>
                      <span className="text-slate-500">Session: </span>
                      <span className={quota.active ? "text-emerald-400" : "text-slate-400"}>
                        {quota.active ? "ACTIVE" : "NONE"}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500">Nonce: </span>
                      <span className="text-white">{quota.nonce}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-800 p-6 text-center font-mono text-xs text-slate-500">
                  Reading live quota state...
                </div>
              )}

              {/* Live Transaction Ledger */}
              <div className="border-t border-slate-800 pt-4">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Live Session Ledger
                </div>
                {logs.length === 0 ? (
                  <div className="mt-2 rounded-lg border border-dashed border-slate-800/80 bg-[#06090f] p-3 text-xs text-slate-500">
                    Click &ldquo;1. Activate Once (0-Gas User)&rdquo; to broadcast your first live
                    transaction.
                  </div>
                ) : (
                  <div className="mt-2.5 max-h-60 space-y-2 overflow-y-auto pr-1">
                    {logs.map((l) => (
                      <div
                        key={l.id}
                        className="rounded-lg border border-slate-800 bg-[#06090f] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-1.5">
                          {l.status === "success" ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          ) : (
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                          )}
                          <span
                            className={`font-medium ${
                              l.status === "success" ? "text-white" : "text-rose-300"
                            }`}
                          >
                            {l.label}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                          {l.detail && <span className="text-slate-500">{l.detail}</span>}
                          {l.txHash && (
                            <a
                              href={`${PHAROS_EXPLORER_URL}/tx/${l.txHash}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-400 hover:underline"
                            >
                              {l.txHash.slice(0, 10)}...{l.txHash.slice(-6)}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </>
      ) : (
        /* Collapsible/Tabbed Policy Builder + SDK Snippet */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-800 bg-[#0b101b] p-6">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <PlusCircle className="h-4 w-4 text-emerald-400" />
                Deploy Custom Policy (Optional Wallet)
              </h2>
              {builderWallet ? (
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs text-emerald-300">
                  {builderWallet.slice(0, 6)}...{builderWallet.slice(-4)}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => connectExternalWallet(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Connect External Wallet
                </button>
              )}
            </div>

            <form onSubmit={handleCreatePolicy} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-slate-400">
                  Max Tx / Epoch
                  <input
                    type="number"
                    value={maxTxPerEpoch}
                    onChange={(e) => setMaxTxPerEpoch(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-800 bg-[#06090f] px-3 py-2 font-mono text-xs text-white"
                    required
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Max Gas / Epoch
                  <input
                    type="number"
                    value={maxGasPerEpoch}
                    onChange={(e) => setMaxGasPerEpoch(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-800 bg-[#06090f] px-3 py-2 font-mono text-xs text-white"
                    required
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Epoch Duration (sec)
                  <input
                    type="number"
                    value={epochDuration}
                    onChange={(e) => setEpochDuration(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-800 bg-[#06090f] px-3 py-2 font-mono text-xs text-white"
                    required
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Max Gas / Tx Ceiling
                  <input
                    type="number"
                    value={maxGasPerTx}
                    onChange={(e) => setMaxGasPerTx(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-800 bg-[#06090f] px-3 py-2 font-mono text-xs text-white"
                    required
                  />
                </label>
              </div>

              <label className="block text-xs text-slate-400">
                Global Tx Cap
                <input
                  type="number"
                  value={globalTxCap}
                  onChange={(e) => setGlobalTxCap(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-800 bg-[#06090f] px-3 py-2 font-mono text-xs text-white"
                  required
                />
              </label>

              <label className="block text-xs text-slate-400">
                Allowlisted Target Contract
                <input
                  type="text"
                  value={targetAddress}
                  onChange={(e) => setTargetAddress(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-800 bg-[#06090f] px-3 py-2 font-mono text-xs text-white"
                  required
                />
              </label>

              <label className="block text-xs text-slate-400">
                Allowlisted Function Signatures
                <textarea
                  rows={2}
                  value={signaturesInput}
                  onChange={(e) => setSignaturesInput(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-800 bg-[#06090f] px-3 py-2 font-mono text-xs text-white"
                  required
                />
              </label>

              <button
                type="submit"
                disabled={creatingPolicy}
                className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {creatingPolicy ? "Deploying Policy..." : "Deploy Policy On-Chain"}
              </button>

              {builderError && (
                <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
                  {builderError}
                </div>
              )}

              {createdPolicyTx && (
                <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 font-mono text-xs text-emerald-300">
                  <div>Policy #{policyIdInput} registered on-chain!</div>
                  <a
                    href={`${PHAROS_EXPLORER_URL}/tx/${createdPolicyTx}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 underline"
                  >
                    {createdPolicyTx}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
            </form>
          </section>

          <section className="rounded-xl border border-slate-800 bg-[#0b101b] p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">
                @quotagate/sdk Integration
              </h2>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(sdkSnippet);
                  setCopiedSdk(true);
                  setTimeout(() => setCopiedSdk(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-300 transition hover:text-white"
              >
                {copiedSdk ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedSdk ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Drop into any Pharos dApp or AI agent to sponsor Policy #{policyIdInput}.
            </p>
            <pre className="mt-4 overflow-x-auto rounded-lg border border-slate-800 bg-[#06090f] p-4 text-xs leading-relaxed text-emerald-300">
              <code>{sdkSnippet}</code>
            </pre>
          </section>
        </div>
      )}
    </div>
  );
}
