import { NextResponse } from "next/server";
import type { Hex } from "viem";
import { inspect0x53Receipt, serializeJson } from "@quotagate/guard";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const txHash = searchParams.get("txHash") as Hex | null;

  if (!txHash || !txHash.startsWith("0x") || txHash.length !== 66) {
    return NextResponse.json(
      { ok: false, error: "Valid 32-byte txHash (0x...) is required" },
      { status: 400 }
    );
  }

  try {
    const result = await inspect0x53Receipt(txHash);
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
