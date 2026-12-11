import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { clientIp, handleSuggest, LIMITS, type Env } from "../../../../web/src/server/suggest-core";

export const runtime = "nodejs";

const CANONICAL_ORIGINS = ["https://zonofit.com", "https://www.zonofit.com"];
const DEV_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:3001",
  "http://localhost:5173",
];

function buildAllowedOrigins(): string[] {
  const configured = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  const siteOrigins: string[] = [];
  for (const candidate of [process.env.SITE_URL, process.env.NEXT_PUBLIC_SITE_URL]) {
    if (!candidate) continue;
    try {
      siteOrigins.push(new URL(candidate).origin);
    } catch {
      /* ignore malformed optional site URL */
    }
  }

  const defaults =
    process.env.NODE_ENV === "production"
      ? CANONICAL_ORIGINS
      : [...CANONICAL_ORIGINS, ...DEV_ORIGINS];

  return Array.from(new Set([...configured, ...siteOrigins, ...defaults]));
}

function buildSuggestEnv(): Env {
  const apiBase = (
    process.env.ZONOFIT_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "https://api.zonofit.com"
  ).replace(/\/+$/, "");

  return {
    ...process.env,
    ALLOWED_ORIGINS: buildAllowedOrigins().join(","),
    SUGGEST_API_URL: (process.env.SUGGEST_API_URL ?? "").trim() || `${apiBase}/api/feedback/gym-suggestion`,
  };
}

function headersToRecord(req: NextRequest): Record<string, string | string[] | undefined> {
  const out: Record<string, string | string[] | undefined> = {};
  req.headers.forEach((value, key) => {
    out[key.toLowerCase()] = value;
  });
  return out;
}

function resolveSameOriginWebviewHeader(
  headers: Record<string, string | string[] | undefined>,
  allowedOrigins: string[]
): void {
  const existingOrigin = typeof headers.origin === "string" ? headers.origin.trim() : "";
  if (existingOrigin && existingOrigin !== "null") return;
  if (headers["sec-fetch-site"] !== "same-origin") return;
  const referer = typeof headers.referer === "string" ? headers.referer : "";
  if (!referer) return;
  try {
    const refererOrigin = new URL(referer).origin;
    if (allowedOrigins.includes(refererOrigin)) {
      headers.origin = refererOrigin;
    }
  } catch {
    /* ignore invalid referer */
  }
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
  const env = buildSuggestEnv();
  const allowedOrigins = (env.ALLOWED_ORIGINS ?? "").split(",").filter(Boolean);
  resolveSameOriginWebviewHeader(headers, allowedOrigins);

  const body = req.method === "POST" ? await readBoundedBody(req) : { raw: "" };
  const result = await handleSuggest(
    {
      method: req.method,
      headers,
      ip: clientIp(headers, ""),
      rawBody: body.raw ?? null,
      bodyTooLarge: !!body.tooLarge,
    },
    env
  );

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
