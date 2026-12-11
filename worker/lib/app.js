// Shared pieces: constants, value coercion, settings, auth middleware, rate limits.

import { HttpError } from './http.js';
import { one } from './db.js';
import { signToken, verifyToken } from './crypto.js';
import { TEXT_DEFAULTS, TEXT_KEYS } from './texts.js';

export const LANGS = ['ar', 'en']; // Arabic (RTL) is the base and default; English is second
export const PAYMENT_METHODS = ['cod', 'instapay']; // cash on delivery, InstaPay. No card gateway.
export const ROLES = ['owner', 'manager', 'viewer'];
export const RANK = { viewer: 1, manager: 2, owner: 3 };
export const ORDER_STATUS = ['pending', 'shipped', 'delivered', 'canceled'];
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const SETTING_DEFAULTS = {
  store_name: 'Sarah New Fashion',
  store_name_ar: 'سارة نيو فاشون',
  announcement_bar_text: '',
  announcement_bar_text_en: '',
  default_language: 'ar',
  whatsapp_number: '',
  instapay_number: '',
  instagram_url: '',
  facebook_url: '',
  tiktok_url: '',
  flat_shipping_fee: 50,
  free_shipping_threshold: 1000,
  announcement_on: 1,
  free_shipping_line_on: 1,
};

export const TEXT_LIMITS = {
  store_name: 120,
  store_name_ar: 120,
  announcement_bar_text: 300,
  announcement_bar_text_en: 300,
  whatsapp_number: 20,
  instapay_number: 60,
  instagram_url: 300,
  facebook_url: 300,
  tiktok_url: 300,
};

export const str = (v, max) => String(v ?? '').trim().slice(0, max);
export const int = (v, d = 0) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};
export const num = (v, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
export const parseJson = (v) => {
  if (typeof v !== 'string') return v || {};
  try {
    return JSON.parse(v) || {};
  } catch {
    return {};
  }
};
export const cleanUrl = (v) => {
  const s = str(v, 300);
  return s && !/^https?:\/\//i.test(s) ? '' : s;
};

export async function getStore(env) {
  const row = await one(env, "SELECT v FROM settings WHERE k='store'");
  return { ...SETTING_DEFAULTS, ...(row ? parseJson(row.v) : {}) };
}

// Every storefront string the admin panel can edit: defaults from worker/lib/texts.js,
// with the stored overrides in the settings row k='texts' applied on top.
export async function getTexts(env) {
  const row = await one(env, "SELECT v FROM settings WHERE k='texts'");
  const ov = row ? parseJson(row.v) : {};
  const out = { ar: {}, en: {} };
  for (const l of ['ar', 'en']) {
    for (const k of TEXT_KEYS) {
      const o = ov[l] && typeof ov[l][k] === 'string' ? ov[l][k].trim() : '';
      out[l][k] = o || TEXT_DEFAULTS[l][k];
    }
  }
  return out;
}

// Keeps only known keys and reasonable lengths, and drops empty values (which fall back
// to the default). The API also reports which keys still differ from the default.
export function cleanTexts(input) {
  const out = { ar: {}, en: {} };
  for (const l of ['ar', 'en']) {
    const src = input && input[l];
    if (!src || typeof src !== 'object') continue;
    for (const k of TEXT_KEYS) {
      if (!(k in src)) continue;
      const v = str(src[k], 300);
      if (v) out[l][k] = v;
    }
  }
  return out;
}

export const shippingFor = (cfg, subtotal) =>
  subtotal >= num(cfg.free_shipping_threshold, 1000) ? 0 : num(cfg.flat_shipping_fee, 50);

export function secret(env) {
  const s = env.JWT_SECRET;
  if (!s || String(s).length < 24) throw new HttpError(500, 'server_error');
  return s;
}

export const sessionTtlSeconds = (env) => Math.max(1, Number(env.ADMIN_SESSION_TTL_DAYS || 30)) * 86400;

export const signAdmin = (env, a) => signToken({ sub: a.id, v: a.token_version }, secret(env), sessionTtlSeconds(env));

export const productFields = (b) => [
  str(b.name, 200),
  str(b.name_en, 200) || null,
  str(b.description, 5000) || null,
  str(b.description_en, 5000) || null,
  str(b.category, 100),
  Math.max(num(b.price), 0),
  Math.min(Math.max(int(b.sale_pct), 0), 90),
  str(b.size, 60) || null,
  Math.max(int(b.stock), 0),
  str(b.img, 500) || null,
  b.active === false || b.active === 0 ? 0 : 1,
];

// Loads the admin from D1 on every request, so deactivating an account, changing its
// level or changing its password takes effect immediately (same rule as the Node version).
export async function requireAdmin(ctx) {
  const h = ctx.request.headers.get('Authorization') || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!t) throw new HttpError(401, 'unauthorized');
  const payload = await verifyToken(t, secret(ctx.env));
  if (!payload) throw new HttpError(401, 'unauthorized');
  const a = await one(
    ctx.env,
    'SELECT id,email,name,role,active,token_version FROM admins WHERE id=?',
    payload.sub
  );
  if (!a || !a.active || a.token_version !== payload.v) throw new HttpError(401, 'unauthorized');
  ctx.admin = a;
}

export function needRole(ctx, min) {
  if (!(RANK[ctx.admin.role] >= RANK[min])) throw new HttpError(403, 'forbidden');
}

// Fixed-window counter in D1. One row per (route bucket + IP + window).
export async function rateLimit(env, bucket, ip, limit, windowMs) {
  const ws = Date.now() - (Date.now() % windowMs);
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start = ? THEN rate_limits.count + 1 ELSE 1 END,
       window_start = CASE WHEN rate_limits.window_start = ? THEN rate_limits.window_start ELSE ? END
     RETURNING count`
  )
    .bind(`${bucket}:${ip}`, ws, ws, ws, ws)
    .first();
  if (row && Number(row.count) > limit) throw new HttpError(429, 'too_many_requests');
}
