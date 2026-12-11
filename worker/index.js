// Worker entry: API router, R2 image serving, static admin pages, daily dump.
//
// Layout: the API and the admin pages live on the Worker (the admin pages call
// location.origin + "/api/admin", so they must share the API origin). The public
// storefront is static and belongs on Cloudflare Pages, pointing at this Worker;
// see README "Storefront on Cloudflare Pages".

import { HttpError, json, corsFor, preflight, withHeaders, SECURITY_HEADERS } from './lib/http.js';
import { requireAdmin, needRole } from './lib/app.js';
import { publicRoutes } from './routes/public.js';
import { adminRoutes } from './routes/admin.js';
import { dumpToR2 } from './lib/backup.js';

const ROUTES = [
  ...publicRoutes.map(([method, path, handler]) => ({ method, path, auth: 'none', handler })),
  ...adminRoutes,
].map((r) => ({ ...r, parts: r.path.split('/').filter(Boolean) }));

function match(parts, segs) {
  if (segs.length !== parts.length) return null;
  const params = {};
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.startsWith(':')) {
      try {
        params[p.slice(1)] = decodeURIComponent(segs[i]);
      } catch {
        return null;
      }
    } else if (p !== segs[i]) {
      return null;
    }
  }
  return params;
}

async function serveUpload(request, env, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') throw new HttpError(405, 'method_not_allowed');
  let key;
  try {
    key = decodeURIComponent(url.pathname.slice('/uploads/'.length));
  } catch {
    throw new HttpError(404, 'not_found');
  }
  if (!key || key.includes('..')) throw new HttpError(404, 'not_found');
  const obj = await env.UPLOADS.get(key);
  if (!obj) throw new HttpError(404, 'not_found');
  const etag = obj.httpEtag;
  const headers = {
    'Content-Type': obj.httpMetadata?.contentType || 'application/octet-stream',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  };
  if (etag) headers.ETag = etag;
  if (etag && request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers });
  return new Response(obj.body, { headers });
}

async function api(request, env, url) {
  const segs = url.pathname.split('/').filter(Boolean);
  for (const r of ROUTES) {
    if (r.method !== request.method) continue;
    const params = match(r.parts, segs);
    if (!params) continue;
    const ctx = { request, env, url, params, admin: null };
    if (r.auth !== 'none') {
      await requireAdmin(ctx);
      if (r.auth === 'owner') needRole(ctx, 'owner');
      if (r.auth === 'byMethod') needRole(ctx, request.method === 'GET' || request.method === 'HEAD' ? 'viewer' : 'manager');
    }
    return await r.handler(ctx);
  }
  throw new HttpError(404, 'not_found');
}

async function handle(request, env, url) {
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return api(request, env, url);
  if (url.pathname.startsWith('/uploads/')) return serveUpload(request, env, url);
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cors = corsFor(env, request);
    if (request.method === 'OPTIONS') return preflight(cors);
    try {
      const res = await handle(request, env, url);
      return withHeaders(res, { ...SECURITY_HEADERS, ...cors });
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e && e.stack ? e.stack : e);
      const message = status === 500 ? 'server_error' : e.message;
      return json({ error: message }, status, cors);
    }
  },

  // cron trigger from wrangler.toml: 0 2 * * * (02:00 UTC)
  async scheduled(event, env, ctx) {
    ctx.waitUntil(dumpToR2(env));
  },
};
