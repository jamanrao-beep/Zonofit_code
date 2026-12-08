/**
 * api/suggest.ts — Vercel serverless function: POST /api/suggest
 *
 * This file is only a thin adapter. All the logic is in src/server/suggest-core.ts.
 * (The ".js" in the import below is correct: TypeScript projects that use ES modules write ".js" and
 * the tools find the ".ts" file.)
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleSuggest, clientIp, LIMITS } from '../src/server/suggest-core.js';

/** Read the request body ourselves so we can enforce the size cap before parsing anything. */
function readBody(req: IncomingMessage, max: number): Promise<{ raw?: string; tooLarge?: boolean }> {
  return new Promise((resolve) => {
    let size = 0;
    const chunks: Buffer[] = [];
    let tooLarge = false;
    // Keep at most `max` bytes and drain the rest, so we can still answer "413 too large" cleanly.
    req.on('data', (c: Buffer) => { size += c.length; if (size > max) tooLarge = true; else chunks.push(c); });
    req.on('end', () => resolve(tooLarge ? { tooLarge } : { raw: Buffer.concat(chunks).toString('utf8') }));
    req.on('error', () => resolve({ tooLarge: true }));
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = req.method === 'POST' ? await readBody(req, LIMITS.maxBody) : { raw: '' };
  const out = await handleSuggest({
    method: req.method ?? 'GET',
    headers: req.headers,
    ip: clientIp(req.headers, req.socket?.remoteAddress ?? ''),
    rawBody: body.raw ?? null,
    bodyTooLarge: !!body.tooLarge,
  });
  res.statusCode = out.status;
  for (const [k, v] of Object.entries(out.headers)) res.setHeader(k, v);
  res.end(out.body);
}
