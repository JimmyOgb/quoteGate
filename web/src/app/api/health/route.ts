import { NextResponse } from "next/server";
import { formatEther } from "viem";
import {
  PHAROS_CHAIN_ID,
  PHAROS_RPC_URL,
  SPONSOR_ADDRESS,
  VAULT_ADDRESS,
  deployments,
  getPublicClient,
} from "@/lib/contracts";
import { getRelayerWalletClient } from "@/lib/relayer";

export const dynamic = "force-dynamic";

export async function GET() {
  const publicClient = getPublicClient();

  let rpcLive = false;
  let blockNumber: string | null = null;
  let chainId: number | null = null;
  let rpcError: string | null = null;

  try {
    const [bn, cid] = await Promise.all([
      publicClient.getBlockNumber(),
      publicClient.getChainId(),
    ]);
    rpcLive = cid === PHAROS_CHAIN_ID;
    blockNumber = bn.toString();
    chainId = cid;
  } catch (err) {
    rpcError = err instanceof Error ? err.message : "RPC check failed";
  }

  let relayerConfigured = false;
  let relayerAddress: string = deployments.relayerAddress;
  let relayerBalancePhrs: string | null = null;

  try {
    const walletClient = getRelayerWalletClient();
    relayerConfigured = true;
    relayerAddress = walletClient.account.address;
    if (rpcLive) {
      const bal = await publicClient.getBalance({ address: walletClient.account.address });
      relayerBalancePhrs = Number(formatEther(bal)).toFixed(4);
    }
  } catch {
    relayerConfigured = false;
  }

  return NextResponse.json(
    {
      status: rpcLive && relayerConfigured ? "live" : rpcLive ? "rpc-only" : "degraded",
      rpcLive,
      rpcUrl: PHAROS_RPC_URL,
      chainId,
      blockNumber,
      relayerConfigured,
      relayerAddress,
      relayerBalancePhrs,
      contracts: {
        QuotaGateSponsor: SPONSOR_ADDRESS,
        RealFiReceiptVault: VAULT_ADDRESS,
      },
      rpcError,
      timestamp: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
