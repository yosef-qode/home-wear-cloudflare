// Scheduled job: write a JSON dump of every table to R2 and keep the last N.
// Runs from the cron trigger in wrangler.toml (02:00 UTC daily).
//
// The dump contains the admins table, including password hashes, so the R2 bucket
// must stay private (no public bucket URL, no r2.dev domain).

import { all, run } from './db.js';

export const TABLES = [
  'admins',
  'categories',
  'products',
  'orders',
  'order_items',
  'discount_codes',
  'reviews',
  'messages',
  'subscribers',
  'settings',
];

export async function dumpToR2(env) {
  const now = new Date();
  const stamp = now.toISOString().slice(0, 10);
  const out = { created_at: now.toISOString(), tables: {} };
  for (const t of TABLES) out.tables[t] = await all(env, `SELECT * FROM ${t}`);
  const key = `dumps/${stamp}.json`;
  await env.UPLOADS.put(key, JSON.stringify(out), {
    httpMetadata: { contentType: 'application/json' },
  });

  const keep = Math.max(1, Number(env.DUMP_KEEP || 14));
  const list = await env.UPLOADS.list({ prefix: 'dumps/' });
  const keys = list.objects.map((o) => o.key).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - keep))) await env.UPLOADS.delete(k);

  // housekeeping: drop rate-limit windows older than a day
  await run(env, 'DELETE FROM rate_limits WHERE window_start < ?', Date.now() - 24 * 60 * 60 * 1000);
  return key;
}
