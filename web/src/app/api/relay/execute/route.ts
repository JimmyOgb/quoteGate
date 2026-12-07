import { NextResponse } from "next/server";
import type { Address, Hex } from "viem";
import {
  SPONSOR_ABI,
  SPONSOR_ADDRESS,
  decodeSponsorError,
  getPublicClient,
} from "@/lib/contracts";
import { getRelayerWalletClient } from "@/lib/relayer";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      policyId,
      user,
      target,
      data,
      gasLimit,
      deadline,
      sessionSig,
      bypassPreflight = false,
    } = body as {
      policyId: string;
      user: Address;
      target: Address;
      data: Hex;
      gasLimit: string;
      deadline: string;
      sessionSig: Hex;
      bypassPreflight?: boolean;
    };

    if (!policyId || !user || !target || !data || !gasLimit || !deadline || !sessionSig) {
      return NextResponse.json({ error: "Missing required executeSponsored fields" }, { status: 400 });
    }

    const publicClient = getPublicClient();
    const walletClient = getRelayerWalletClient();

    const args = [
      BigInt(policyId),
      user,
      target,
      data,
      BigInt(gasLimit),
      BigInt(deadline),
      sessionSig,
    ] as const;

    if (bypassPreflight) {
      // Capture exact live RPC eth_call revert first, then optionally attempt forced-gas broadcast
      let decodedRevert: ReturnType<typeof decodeSponsorError> | null = null;
      try {
        await publicClient.simulateContract({
          address: SPONSOR_ADDRESS,
          abi: SPONSOR_ABI,
          functionName: "executeSponsored",
          args,
          account: walletClient.account.address,
        });
      } catch (simErr) {
        decodedRevert = decodeSponsorError(simErr);
      }

      if (decodedRevert) {
        let revertedTxHash: Hex | null = null;
        try {
          const hash = await walletClient.writeContract({
            address: SPONSOR_ADDRESS,
            abi: SPONSOR_ABI,
            functionName: "executeSponsored",
            args,
            gas: 250_000n,
          });
          const receipt = await publicClient.waitForTransactionReceipt({ hash });
          if (receipt.status === "reverted") {
            revertedTxHash = hash;
          }
        } catch {
          // Node rejected pre-mempool; eth_call revert proof is already captured
        }

        return NextResponse.json(
          {
            error: decodedRevert.message,
            decodedError: decodedRevert.errorName,
            args: decodedRevert.args,
            raw: decodedRevert.raw,
            revertedTxHash,
          },
          { status: 400 }
        );
      }
    }

    const estGas = await publicClient.estimateContractGas({
      address: SPONSOR_ADDRESS,
      abi: SPONSOR_ABI,
      functionName: "executeSponsored",
      args,
      account: walletClient.account,
    });
    const gasWithBuffer = (estGas * 120n) / 100n;

    const txHash = await walletClient.writeContract({
      address: SPONSOR_ADDRESS,
      abi: SPONSOR_ABI,
      functionName: "executeSponsored",
      args,
      gas: gasWithBuffer,
    });

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") {
      return NextResponse.json(
        { error: "executeSponsored reverted on-chain", txHash },
        { status: 400 }
      );
    }

    const quotaRaw = await publicClient.readContract({
      address: SPONSOR_ADDRESS,
      abi: SPONSOR_ABI,
      functionName: "getQuotaStatus",
      args: [BigInt(policyId), user],
    });

    return NextResponse.json({
      txHash,
      gasEstimated: estGas.toString(),
      gasSent: gasWithBuffer.toString(),
      quota: {
        active: quotaRaw[0],
        sessionKey: quotaRaw[1],
        expiry: quotaRaw[2].toString(),
        txUsed: Number(quotaRaw[3]),
        txLimit: Number(quotaRaw[4]),
        gasUsed: quotaRaw[5].toString(),
        gasLimit: quotaRaw[6].toString(),
        epochEndsAt: quotaRaw[7].toString(),
        nonce: quotaRaw[8].toString(),
      },
    });
  } catch (err) {
    const decoded = decodeSponsorError(err);
    return NextResponse.json(
      {
        error: decoded.message,
        decodedError: decoded.errorName,
        args: decoded.args,
        raw: decoded.raw,
      },
      { status: 400 }
    );
  }
}
