/**
 * netlify/functions/suggest.ts — Netlify function: POST /api/suggest
 * (netlify.toml redirects /api/suggest → /.netlify/functions/suggest)
 *
 * Thin adapter around src/server/suggest-core.ts, the same logic the Vercel function uses.
 */
import { handleSuggest, clientIp } from '../../src/server/suggest-core.js';

/** The few fields of Netlify's event that we use. */
interface NetlifyEvent {
  httpMethod: string;
  headers?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
}

export const handler = async (event: NetlifyEvent): Promise<{ statusCode: number; headers: Record<string, string>; body: string }> => {
  const raw = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString('utf8') : (event.body ?? '');
  const headers = event.headers ?? {};
  const out = await handleSuggest({ method: event.httpMethod, headers, ip: clientIp(headers), rawBody: raw });
  return { statusCode: out.status, headers: out.headers, body: out.body };
};
