import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { fetchUpstreamGyms, resolveUpstreamImageSource } from "@/lib/liveGyms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SAFE_ID_RE = /^[A-Za-z0-9_-]{4,80}$/;
const ALLOWED_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
]);
const DATA_IMAGE_RE = /^data:(image\/(?:jpeg|jpg|png|webp|avif));base64,([A-Za-z0-9+/=]+)$/i;

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id")?.trim() || "";
  if (!SAFE_ID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid gym id" }, { status: 400 });
  }

  try {
    const gyms = await fetchUpstreamGyms();
    const match = gyms.find((g) => g.id === id);
    if (!match) {
      return NextResponse.json({ error: "Gym not found" }, { status: 404 });
    }

    const src = resolveUpstreamImageSource(match);
    if (!src) {
      return NextResponse.json({ error: "No image available" }, { status: 404 });
    }

    const dataMatch = src.match(DATA_IMAGE_RE);
    if (dataMatch) {
      const mime = dataMatch[1].toLowerCase() === "image/jpg" ? "image/jpeg" : dataMatch[1].toLowerCase();
      const bytes = Buffer.from(dataMatch[2], "base64");
      return new NextResponse(bytes, {
        status: 200,
        headers: {
          "Content-Type": mime,
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const imgRes = await fetch(src, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!imgRes.ok) {
      return NextResponse.json({ error: "Upstream image unavailable" }, { status: 502 });
    }

    const rawMime = (imgRes.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIME.has(rawMime)) {
      return NextResponse.json({ error: "Unsupported image format" }, { status: 415 });
    }

    const bytes = Buffer.from(await imgRes.arrayBuffer());
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": rawMime === "image/jpg" ? "image/jpeg" : rawMime,
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.warn("[api/gyms/image] Error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Failed to load image" }, { status: 502 });
  }
}
