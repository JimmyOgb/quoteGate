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
    const { policyId, user, sessionKey, expiry, deadline, userSig } = body as {
      policyId: string;
      user: Address;
      sessionKey: Address;
      expiry: string;
      deadline: string;
      userSig: Hex;
    };

    if (!policyId || !user || !sessionKey || !expiry || !deadline || !userSig) {
      return NextResponse.json({ error: "Missing required activation fields" }, { status: 400 });
    }

    const publicClient = getPublicClient();
    const walletClient = getRelayerWalletClient();

    const args = [
      BigInt(policyId),
      user,
      sessionKey,
      BigInt(expiry),
      BigInt(deadline),
      userSig,
    ] as const;

    const estGas = await publicClient.estimateContractGas({
      address: SPONSOR_ADDRESS,
      abi: SPONSOR_ABI,
      functionName: "activateSession",
      args,
      account: walletClient.account,
    });
    const gasWithBuffer = (estGas * 120n) / 100n;

    const txHash = await walletClient.writeContract({
      address: SPONSOR_ADDRESS,
      abi: SPONSOR_ABI,
      functionName: "activateSession",
      args,
      gas: gasWithBuffer,
    });

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") {
      return NextResponse.json(
        { error: "activateSession reverted on-chain", txHash },
        { status: 400 }
      );
    }

    return NextResponse.json({
      txHash,
      gasEstimated: estGas.toString(),
      gasSent: gasWithBuffer.toString(),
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
