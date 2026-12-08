import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { clientIp, handleSuggest, LIMITS } from "../../../../web/src/server/suggest-core";

export const runtime = "nodejs";

function headersToRecord(req: NextRequest): Record<string, string | string[] | undefined> {
  const out: Record<string, string | string[] | undefined> = {};
  req.headers.forEach((value, key) => {
    out[key.toLowerCase()] = value;
  });
  return out;
}

async function readBoundedBody(req: NextRequest): Promise<{ raw?: string; tooLarge?: boolean }> {
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > LIMITS.maxBody) {
    return { tooLarge: true };
  }
  const text = await req.text();
  if (Buffer.byteLength(text, "utf8") > LIMITS.maxBody) {
    return { tooLarge: true };
  }
  return { raw: text };
}

async function dispatch(req: NextRequest): Promise<NextResponse> {
  const headers = headersToRecord(req);
  const body = req.method === "POST" ? await readBoundedBody(req) : { raw: "" };
  const result = await handleSuggest({
    method: req.method,
    headers,
    ip: clientIp(headers, ""),
    rawBody: body.raw ?? null,
    bodyTooLarge: !!body.tooLarge,
  });

  const resHeaders = new Headers();
  for (const [key, value] of Object.entries(result.headers)) {
    resHeaders.set(key, value);
  }
  return new NextResponse(result.body, {
    status: result.status,
    headers: resHeaders,
  });
}

export async function POST(req: NextRequest) {
  return dispatch(req);
}

export async function OPTIONS(req: NextRequest) {
  return dispatch(req);
}

export async function GET(req: NextRequest) {
  return dispatch(req);
}
