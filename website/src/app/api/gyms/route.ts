import { NextResponse } from "next/server";
import { getLiveGymsPayload } from "@/lib/liveGyms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const payload = await getLiveGymsPayload();
  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
