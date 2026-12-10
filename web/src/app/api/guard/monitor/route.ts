import { NextResponse } from "next/server";
import { monitorAllKnownSponsors, serializeJson } from "@quotagate/guard";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const pools = await monitorAllKnownSponsors();
    return new NextResponse(serializeJson({ ok: true, pools }), {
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
