import {
  createPublicClient,
  http,
  decodeErrorResult,
  BaseError,
  ContractFunctionRevertedError,
  type Address,
  type Hex,
} from "viem";
import deployments from "./deployments.json";

export const PHAROS_CHAIN_ID = deployments.network.chainId;
export const PHAROS_RPC_URL =
  process.env.NEXT_PUBLIC_PHAROS_RPC_URL || deployments.network.rpcUrl;
export const PHAROS_EXPLORER_URL =
  process.env.NEXT_PUBLIC_EXPLORER_URL || deployments.network.explorerUrl;

export const SPONSOR_ADDRESS = deployments.contracts.QuotaGateSponsor.address as Address;
export const VAULT_ADDRESS = deployments.contracts.RealFiReceiptVault.address as Address;
export const DEFAULT_POLICY_ID = BigInt(deployments.defaultPolicyId);

export const PHAROS_ATLANTIC = {
  id: PHAROS_CHAIN_ID,
  name: "Pharos Atlantic Testnet",
  nativeCurrency: { name: "PHRS", symbol: "PHRS", decimals: 18 },
  rpcUrls: {
    default: { http: [PHAROS_RPC_URL] },
  },
  blockExplorers: {
    default: { name: "PharosScan", url: PHAROS_EXPLORER_URL },
  },
} as const;

export const SPONSOR_ABI = [
  {
    type: "function",
    name: "policyCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "totalGlobalSponsoredTxs",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "policies",
    stateMutability: "view",
    inputs: [{ name: "policyId", type: "uint256" }],
    outputs: [
      { name: "owner", type: "address" },
      { name: "maxTxPerEpoch", type: "uint32" },
      { name: "maxGasPerEpoch", type: "uint64" },
      { name: "epochDuration", type: "uint64" },
      { name: "maxGasPerTx", type: "uint64" },
      { name: "globalTxCap", type: "uint256" },
      { name: "totalSponsoredTxs", type: "uint256" },
      { name: "paused", type: "bool" },
    ],
  },
  {
    type: "function",
    name: "nonces",
    stateMutability: "view",
    inputs: [
      { name: "policyId", type: "uint256" },
      { name: "user", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "getQuotaStatus",
    stateMutability: "view",
    inputs: [
      { name: "policyId", type: "uint256" },
      { name: "user", type: "address" },
    ],
    outputs: [
      { name: "active", type: "bool" },
      { name: "sessionKey", type: "address" },
      { name: "expiry", type: "uint64" },
      { name: "txUsed", type: "uint32" },
      { name: "txLimit", type: "uint32" },
      { name: "gasUsed", type: "uint64" },
      { name: "gasLimit", type: "uint64" },
      { name: "epochEndsAt", type: "uint64" },
      { name: "nonce", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "createPolicy",
    stateMutability: "nonpayable",
    inputs: [
      { name: "maxTxPerEpoch", type: "uint32" },
      { name: "maxGasPerEpoch", type: "uint64" },
      { name: "epochDuration", type: "uint64" },
      { name: "maxGasPerTx", type: "uint64" },
      { name: "globalTxCap", type: "uint256" },
      { name: "targets", type: "address[]" },
      { name: "selectors", type: "bytes4[][]" },
    ],
    outputs: [{ name: "policyId", type: "uint256" }],
  },
  {
    type: "function",
    name: "activateSession",
    stateMutability: "nonpayable",
    inputs: [
      { name: "policyId", type: "uint256" },
      { name: "user", type: "address" },
      { name: "sessionKey", type: "address" },
      { name: "expiry", type: "uint64" },
      { name: "deadline", type: "uint256" },
      { name: "userSig", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "executeSponsored",
    stateMutability: "nonpayable",
    inputs: [
      { name: "policyId", type: "uint256" },
      { name: "user", type: "address" },
      { name: "target", type: "address" },
      { name: "data", type: "bytes" },
      { name: "gasLimit", type: "uint64" },
      { name: "deadline", type: "uint256" },
      { name: "sessionSig", type: "bytes" },
    ],
    outputs: [{ name: "", type: "bytes" }],
  },
  { type: "error", name: "PolicyNotFound", inputs: [{ name: "policyId", type: "uint256" }] },
  { type: "error", name: "PolicyPaused", inputs: [{ name: "policyId", type: "uint256" }] },
  { type: "error", name: "NotPolicyOwner", inputs: [{ name: "policyId", type: "uint256" }, { name: "caller", type: "address" }] },
  { type: "error", name: "InvalidPolicyConfig", inputs: [] },
  { type: "error", name: "InvalidSignature", inputs: [] },
  { type: "error", name: "SignatureExpired", inputs: [{ name: "deadline", type: "uint256" }] },
  { type: "error", name: "InvalidSessionKey", inputs: [] },
  { type: "error", name: "SessionNotActive", inputs: [{ name: "policyId", type: "uint256" }, { name: "user", type: "address" }] },
  { type: "error", name: "SessionExpired", inputs: [{ name: "policyId", type: "uint256" }, { name: "user", type: "address" }, { name: "expiry", type: "uint64" }] },
  { type: "error", name: "CalldataTooShort", inputs: [] },
  { type: "error", name: "TargetNotAllowed", inputs: [{ name: "policyId", type: "uint256" }, { name: "target", type: "address" }, { name: "selector", type: "bytes4" }] },
  { type: "error", name: "GasLimitTooHigh", inputs: [{ name: "policyId", type: "uint64" }, { name: "requested", type: "uint64" }, { name: "maxAllowed", type: "uint64" }] },
  { type: "error", name: "TxQuotaExceeded", inputs: [{ name: "policyId", type: "uint256" }, { name: "user", type: "address" }, { name: "used", type: "uint32" }, { name: "limit", type: "uint32" }] },
  { type: "error", name: "GasQuotaExceeded", inputs: [{ name: "policyId", type: "uint256" }, { name: "user", type: "address" }, { name: "used", type: "uint64" }, { name: "requested", type: "uint64" }, { name: "limit", type: "uint64" }] },
  { type: "error", name: "GlobalCapExceeded", inputs: [{ name: "policyId", type: "uint256" }, { name: "used", type: "uint256" }, { name: "cap", type: "uint256" }] },
  { type: "error", name: "TargetCallFailed", inputs: [{ name: "reason", type: "bytes" }] },
] as const;

export const VAULT_ABI = [
  {
    type: "function",
    name: "receiptCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "actionScores",
    stateMutability: "view",
    inputs: [{ name: "user", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "recordReceipt",
    stateMutability: "nonpayable",
    inputs: [
      { name: "resourceId", type: "string" },
      { name: "paymentRef", type: "bytes32" },
      { name: "note", type: "string" },
    ],
    outputs: [{ name: "receiptId", type: "uint256" }],
  },
  {
    type: "function",
    name: "claimActionBadge",
    stateMutability: "nonpayable",
    inputs: [{ name: "actionType", type: "uint256" }],
    outputs: [{ name: "newScore", type: "uint256" }],
  },
  {
    type: "function",
    name: "restrictedAdminAction",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
] as const;

export function getPublicClient() {
  return createPublicClient({
    chain: PHAROS_ATLANTIC,
    transport: http(PHAROS_RPC_URL),
  });
}

export function decodeSponsorError(err: unknown): {
  errorName: string;
  args: string[];
  raw?: string;
  message: string;
} {
  if (err instanceof BaseError) {
    const revertErr = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revertErr instanceof ContractFunctionRevertedError && revertErr.data) {
      return {
        errorName: revertErr.data.errorName,
        args: (revertErr.data.args ?? []).map((a: unknown) => (typeof a === "bigint" ? a.toString() : String(a))),
        raw: revertErr.raw,
        message: `${revertErr.data.errorName}(${(revertErr.data.args ?? []).join(", ")})`,
      };
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  const hexMatch = msg.match(/0x[0-9a-fA-F]{8,}/);
  if (hexMatch) {
    try {
      const decoded = decodeErrorResult({
        abi: SPONSOR_ABI,
        data: hexMatch[0] as Hex,
      });
      const args = (decoded.args ?? []).map((a: unknown) => (typeof a === "bigint" ? a.toString() : String(a)));
      return {
        errorName: decoded.errorName,
        args,
        raw: hexMatch[0],
        message: `${decoded.errorName}(${args.join(", ")})`,
      };
    } catch {
      // fall through
    }
  }
  return {
    errorName: "RpcError",
    args: [],
    message: msg,
  };
}

export { deployments };
