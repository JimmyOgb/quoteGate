import {
  createPublicClient,
  http,
  keccak256,
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { QUOTA_GATE_SPONSOR_ABI } from "./abi.js";

export { QUOTA_GATE_SPONSOR_ABI };

export const PHAROS_ATLANTIC_CHAIN = {
  id: 688689,
  name: "Pharos Atlantic Testnet",
  nativeCurrency: { name: "PHRS", symbol: "PHRS", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://atlantic.dplabs-internal.com"] },
  },
  blockExplorers: {
    default: { name: "PharosScan", url: "https://atlantic.pharosscan.xyz" },
  },
} as const;

export interface QuotaGateConfig {
  sponsorAddress: Address;
  relayerBaseUrl: string;
  rpcUrl?: string;
  chainId?: number;
}

export interface QuotaStatus {
  active: boolean;
  sessionKey: Address;
  expiry: bigint;
  txUsed: number;
  txLimit: number;
  gasUsed: bigint;
  gasLimit: bigint;
  epochEndsAt: bigint;
  nonce: bigint;
}

export interface SessionRecord {
  policyId: bigint;
  user: Address;
  sessionAccount: PrivateKeyAccount;
  sessionPrivateKey: Hex;
  expiry: bigint;
}

export interface ActivateOnceParams {
  walletClient: WalletClient;
  policyId: bigint | number;
  durationSeconds?: number;
}

export interface ExecuteGaslessParams {
  policyId: bigint | number;
  target: Address;
  data: Hex;
  gasLimit: bigint | number;
  user?: Address;
  sessionPrivateKey?: Hex;
  bypassPreflight?: boolean;
}

export class QuotaGateClient {
  public readonly sponsorAddress: Address;
  public readonly relayerBaseUrl: string;
  public readonly chainId: number;
  public readonly publicClient: PublicClient;
  private sessions = new Map<string, SessionRecord>();

  constructor(config: QuotaGateConfig) {
    this.sponsorAddress = config.sponsorAddress;
    this.relayerBaseUrl = config.relayerBaseUrl.replace(/\/$/, "");
    this.chainId = config.chainId ?? PHAROS_ATLANTIC_CHAIN.id;
    const rpcUrl = config.rpcUrl ?? PHAROS_ATLANTIC_CHAIN.rpcUrls.default.http[0];
    this.publicClient = createPublicClient({
      chain: {
        ...PHAROS_ATLANTIC_CHAIN,
        id: this.chainId,
        rpcUrls: { default: { http: [rpcUrl] } },
      },
      transport: http(rpcUrl),
    });
  }

  private getDomain() {
    return {
      name: "QuotaGateSponsor",
      version: "1",
      chainId: BigInt(this.chainId),
      verifyingContract: this.sponsorAddress,
    } as const;
  }

  public async getQuotaStatus(policyId: bigint | number, user: Address): Promise<QuotaStatus> {
    const res = await this.publicClient.readContract({
      address: this.sponsorAddress,
      abi: QUOTA_GATE_SPONSOR_ABI,
      functionName: "getQuotaStatus",
      args: [BigInt(policyId), user],
    });
    return {
      active: res[0],
      sessionKey: res[1],
      expiry: res[2],
      txUsed: Number(res[3]),
      txLimit: Number(res[4]),
      gasUsed: res[5],
      gasLimit: res[6],
      epochEndsAt: res[7],
      nonce: res[8],
    };
  }

  public async activateOnce(params: ActivateOnceParams): Promise<{
    txHash: Hex;
    sessionKey: Address;
    sessionPrivateKey: Hex;
    expiry: bigint;
    user: Address;
  }> {
    const policyId = BigInt(params.policyId);
    const account = params.walletClient.account;
    if (!account) {
      throw new Error("walletClient must have an active account");
    }
    const user = account.address;

    const sessionPrivateKey = generatePrivateKey();
    const sessionAccount = privateKeyToAccount(sessionPrivateKey);

    const [block, nonce] = await Promise.all([
      this.publicClient.getBlock({ blockTag: "latest" }),
      this.publicClient.readContract({
        address: this.sponsorAddress,
        abi: QUOTA_GATE_SPONSOR_ABI,
        functionName: "nonces",
        args: [policyId, user],
      }),
    ]);

    const duration = BigInt(params.durationSeconds ?? 86400);
    const expiry = block.timestamp + duration;
    const deadline = block.timestamp + 1800n;

    const userSig = await params.walletClient.signTypedData({
      account,
      domain: this.getDomain(),
      types: {
        ActivateSession: [
          { name: "policyId", type: "uint256" },
          { name: "user", type: "address" },
          { name: "sessionKey", type: "address" },
          { name: "expiry", type: "uint64" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      },
      primaryType: "ActivateSession",
      message: {
        policyId,
        user,
        sessionKey: sessionAccount.address,
        expiry,
        nonce,
        deadline,
      },
    });

    const resp = await fetch(`${this.relayerBaseUrl}/api/relay/activate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        policyId: policyId.toString(),
        user,
        sessionKey: sessionAccount.address,
        expiry: expiry.toString(),
        deadline: deadline.toString(),
        userSig,
      }),
    });

    const json = await resp.json();
    if (!resp.ok) {
      throw new Error(json.error || "Relayer activation failed");
    }

    this.sessions.set(`${policyId.toString()}:${user.toLowerCase()}`, {
      policyId,
      user,
      sessionAccount,
      sessionPrivateKey,
      expiry,
    });

    return {
      txHash: json.txHash as Hex,
      sessionKey: sessionAccount.address,
      sessionPrivateKey,
      expiry,
      user,
    };
  }

  public async executeGasless(params: ExecuteGaslessParams): Promise<{
    txHash: Hex;
    quota: QuotaStatus;
  }> {
    const policyId = BigInt(params.policyId);
    let sessionRecord: SessionRecord | undefined;

    if (params.user && params.sessionPrivateKey) {
      sessionRecord = {
        policyId,
        user: params.user,
        sessionAccount: privateKeyToAccount(params.sessionPrivateKey),
        sessionPrivateKey: params.sessionPrivateKey,
        expiry: 0n,
      };
    } else if (params.user) {
      sessionRecord = this.sessions.get(`${policyId.toString()}:${params.user.toLowerCase()}`);
    } else {
      for (const rec of this.sessions.values()) {
        if (rec.policyId === policyId) {
          sessionRecord = rec;
          break;
        }
      }
    }

    if (!sessionRecord) {
      throw new Error("No active session found. Call activateOnce() first.");
    }

    const gasLimit = BigInt(params.gasLimit);
    const [block, nonce] = await Promise.all([
      this.publicClient.getBlock({ blockTag: "latest" }),
      this.publicClient.readContract({
        address: this.sponsorAddress,
        abi: QUOTA_GATE_SPONSOR_ABI,
        functionName: "nonces",
        args: [policyId, sessionRecord.user],
      }),
    ]);
    const deadline = block.timestamp + 1800n;

    const sessionSig = await sessionRecord.sessionAccount.signTypedData({
      domain: this.getDomain(),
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
        policyId,
        user: sessionRecord.user,
        target: params.target,
        dataHash: keccak256(params.data),
        gasLimit,
        nonce,
        deadline,
      },
    });

    const resp = await fetch(`${this.relayerBaseUrl}/api/relay/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        policyId: policyId.toString(),
        user: sessionRecord.user,
        target: params.target,
        data: params.data,
        gasLimit: gasLimit.toString(),
        deadline: deadline.toString(),
        sessionSig,
        bypassPreflight: params.bypassPreflight ?? false,
      }),
    });

    const json = await resp.json();
    if (!resp.ok) {
      const err = new Error(json.decodedError || json.error || "Relayer execution failed");
      (err as Error & { details?: unknown }).details = json;
      throw err;
    }

    const quota = await this.getQuotaStatus(policyId, sessionRecord.user);
    return { txHash: json.txHash as Hex, quota };
  }
}
