// Small HTTP helpers: JSON responses, CORS, security headers, body parsing.

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS, ...headers },
  });
}

// Same rule as the Express version: an empty CORS_ORIGINS list sends no CORS headers
// (same-origin only); otherwise only the listed origins are allowed.
export function corsFor(env, request) {
  const list = String(env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const origin = request.headers.get('Origin');
  if (!origin || !list.length || !list.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function preflight(cors) {
  return new Response(null, { status: 204, headers: { ...SECURITY_HEADERS, ...cors } });
}

export function withHeaders(res, extra) {
  if (!Object.keys(extra).length) return res;
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(extra)) out.headers.set(k, v);
  return out;
}

export async function readJson(request, limit = 100 * 1024) {
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len && len > limit) throw new HttpError(413, 'payload_too_large');
  const text = await request.text();
  if (text.length > limit) throw new HttpError(413, 'payload_too_large');
  if (!text) return {};
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? v : {};
  } catch {
    throw new HttpError(400, 'bad_json');
  }
}

export function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
}
