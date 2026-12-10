import { NextResponse } from "next/server";
import { encodeFunctionData, type Address, type Hex } from "viem";
import {
  ATLANTIC_CONTRACTS,
  REFERENCE_APP_ABI,
  preflight0x53,
  serializeJson,
} from "@quotagate/guard";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      sender: Address;
      to?: Address;
      payer?: Address;
      data?: Hex;
      runInput?: string | number;
      gasLimit?: string | number;
    };

    if (!body.sender) {
      return NextResponse.json({ ok: false, error: "sender is required" }, { status: 400 });
    }

    let data = body.data;
    if (!data && body.runInput !== undefined && body.runInput !== "") {
      data = encodeFunctionData({
        abi: REFERENCE_APP_ABI,
        functionName: "run",
        args: [BigInt(body.runInput)],
      });
    }

    const result = await preflight0x53({
      sender: body.sender,
      to: body.to ?? ATLANTIC_CONTRACTS.referenceApp,
      payer: body.payer ?? ATLANTIC_CONTRACTS.faucetSponsor,
      data: data ?? "0x",
      gasLimit: body.gasLimit ? BigInt(body.gasLimit) : undefined,
    });

    return new NextResponse(serializeJson({ ok: true, result }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
