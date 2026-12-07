import { NextResponse } from "next/server";
import { encodeFunctionData, keccak256, toHex, type Address, type Hex } from "viem";
import {
  PHAROS_CHAIN_ID,
  SPONSOR_ABI,
  SPONSOR_ADDRESS,
  VAULT_ABI,
  VAULT_ADDRESS,
  decodeSponsorError,
  getPublicClient,
} from "@/lib/contracts";
import { getRelayerWalletClient } from "@/lib/relayer";

export async function GET(req: Request) {
  const paymentSigHeader = req.headers.get("PAYMENT-SIGNATURE") || req.headers.get("payment-signature");

  if (!paymentSigHeader) {
    const challenge = {
      x402Version: 1,
      scheme: "quotagate-sponsored",
      network: `eip155:${PHAROS_CHAIN_ID}`,
      resource: "/api/x402/signal",
      sponsor: SPONSOR_ADDRESS,
      target: VAULT_ADDRESS,
      description: "Pharos RealFi Signal Feed — 0-gas sponsored receipt settlement via QuotaGate",
      maxAmountRequired: "0",
      asset: "PHRS (Sponsored)",
    };
    const encoded = Buffer.from(JSON.stringify(challenge), "utf8").toString("base64");
    return NextResponse.json(
      {
        error: "Payment Required (x402)",
        challenge,
      },
      {
        status: 402,
        headers: {
          "PAYMENT-REQUIRED": encoded,
          "Cache-Control": "no-store",
        },
      }
    );
  }

  try {
    const decodedJson = JSON.parse(Buffer.from(paymentSigHeader, "base64").toString("utf8")) as {
      policyId: string;
      user: Address;
      target: Address;
      data: Hex;
      gasLimit: string;
      deadline: string;
      sessionSig: Hex;
      resourceId?: string;
    };

    const publicClient = getPublicClient();
    const walletClient = getRelayerWalletClient();

    const args = [
      BigInt(decodedJson.policyId),
      decodedJson.user,
      decodedJson.target || VAULT_ADDRESS,
      decodedJson.data ||
        encodeFunctionData({
          abi: VAULT_ABI,
          functionName: "recordReceipt",
          args: [
            decodedJson.resourceId || "x402-signal-pharos",
            keccak256(toHex(decodedJson.sessionSig)),
            "x402 settled via QuotaGate",
          ],
        }),
      BigInt(decodedJson.gasLimit),
      BigInt(decodedJson.deadline),
      decodedJson.sessionSig,
    ] as const;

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
      return NextResponse.json({ error: "x402 settlement reverted on-chain", txHash }, { status: 400 });
    }

    const paymentResponse = Buffer.from(
      JSON.stringify({
        settled: true,
        txHash,
        network: `eip155:${PHAROS_CHAIN_ID}`,
        payer: decodedJson.user,
        sponsor: SPONSOR_ADDRESS,
      }),
      "utf8"
    ).toString("base64");

    return NextResponse.json(
      {
        signal: {
          pair: "PHRS/USDC",
          price: "1.428",
          regime: "Atlantic RealFi Active",
          settledOnChain: true,
          txHash,
          timestamp: new Date().toISOString(),
        },
      },
      {
        status: 200,
        headers: {
          "PAYMENT-RESPONSE": paymentResponse,
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    const decoded = decodeSponsorError(err);
    return NextResponse.json(
      {
        error: decoded.message,
        decodedError: decoded.errorName,
        args: decoded.args,
      },
      { status: 400 }
    );
  }
}
