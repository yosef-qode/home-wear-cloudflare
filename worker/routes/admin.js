// Admin API: same paths, permissions and error codes as the Express version.
// Every route below is authenticated; auth: 'owner' is owner-only, 'byMethod' means
// reads need viewer and writes need manager (the level rule from the Node version).

import { HttpError, json, readJson, clientIp } from '../lib/http.js';
import { TEXT_KEYS, TEXT_DEFAULTS } from '../lib/texts.js';
import { all, one, run } from '../lib/db.js';
import { hashPassword, verifyPassword } from '../lib/crypto.js';
import {
  LANGS,
  ROLES,
  ORDER_STATUS,
  EMAIL_RE,
  TEXT_LIMITS,
  getStore,
  getTexts,
  cleanTexts,
  cleanUrl,
  str,
  int,
  productFields,
  signAdmin,
  rateLimit,
} from '../lib/app.js';

const routes = [];

const route = (method, path, auth, handler) => routes.push({ method, path, auth, handler });
const body = (ctx) => readJson(ctx.request);
const idOf = (ctx) => int(ctx.params.id);

// ---------- login ----------
route('POST', '/api/admin/login', 'none', async (ctx) => {
  await rateLimit(ctx.env, 'login', clientIp(ctx.request), 10, 15 * 60 * 1000);
  const b = await body(ctx);
  const a = await one(
    ctx.env,
    'SELECT id,email,name,role,active,token_version,password_hash FROM admins WHERE email=?',
    str(b.email, 190).toLowerCase()
  );
  const ok = a && a.active && (await verifyPassword(String(b.password || ''), a.password_hash));
  if (!ok) throw new HttpError(401, 'bad_credentials');
  return json({
    token: await signAdmin(ctx.env, a),
    admin: { id: a.id, email: a.email, name: a.name, role: a.role },
  });
});

// ---------- own account (any level) ----------
route('GET', '/api/admin/me', 'admin', async (ctx) =>
  json({ id: ctx.admin.id, email: ctx.admin.email, name: ctx.admin.name, role: ctx.admin.role })
);

async function checkOwnPassword(ctx, b) {
  const a = await one(ctx.env, 'SELECT password_hash FROM admins WHERE id=?', ctx.admin.id);
  if (!a || !(await verifyPassword(String(b.current_password || ''), a.password_hash))) {
    throw new HttpError(401, 'bad_credentials');
  }
}

route('PATCH', '/api/admin/me', 'admin', async (ctx) => {
  const b = await body(ctx);
  await checkOwnPassword(ctx, b);
  const sets = [];
  const vals = [];
  if ('email' in b) {
    const email = str(b.email, 190).toLowerCase();
    if (!EMAIL_RE.test(email)) throw new HttpError(400, 'bad_email');
    const dup = await one(ctx.env, 'SELECT id FROM admins WHERE email=? AND id<>?', email, ctx.admin.id);
    if (dup) throw new HttpError(409, 'email_taken');
    sets.push('email=?');
    vals.push(email);
  }
  if ('name' in b) {
    sets.push('name=?');
    vals.push(str(b.name, 120));
  }
  if (!sets.length) throw new HttpError(400, 'nothing_to_update');
  await run(ctx.env, `UPDATE admins SET ${sets.join(',')} WHERE id=?`, ...vals, ctx.admin.id);
  return json({ ok: true });
});

route('POST', '/api/admin/me/password', 'admin', async (ctx) => {
  const b = await body(ctx);
  const np = String(b.new_password || '');
  if (np.length < 10) throw new HttpError(400, 'password_too_short');
  await checkOwnPassword(ctx, b);
  await run(
    ctx.env,
    'UPDATE admins SET password_hash=?, token_version=token_version+1 WHERE id=?',
    await hashPassword(np),
    ctx.admin.id
  );
  const a = await one(ctx.env, 'SELECT id,token_version FROM admins WHERE id=?', ctx.admin.id);
  return json({ ok: true, token: await signAdmin(ctx.env, a) });
});

// ---------- admin accounts (owner only) ----------
const ownersLeft = async (ctx, exceptId) =>
  Number(
    (
      await one(ctx.env, "SELECT COUNT(*) n FROM admins WHERE role='owner' AND active=1 AND id<>?", exceptId)
    ).n
  );

route('GET', '/api/admin/admins', 'owner', async (ctx) =>
  json(await all(ctx.env, 'SELECT id,email,name,role,active,created_at FROM admins ORDER BY id'))
);

route('POST', '/api/admin/admins', 'owner', async (ctx) => {
  const b = await body(ctx);
  const email = str(b.email, 190).toLowerCase();
  const role = str(b.role, 20);
  const pw = String(b.password || '');
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'bad_email');
  if (!ROLES.includes(role)) throw new HttpError(400, 'bad_role');
  if (pw.length < 10) throw new HttpError(400, 'password_too_short');
  if (await one(ctx.env, 'SELECT id FROM admins WHERE email=?', email)) throw new HttpError(409, 'email_taken');
  const r = await run(
    ctx.env,
    'INSERT INTO admins (email,name,password_hash,role) VALUES (?,?,?,?)',
    email,
    str(b.name, 120),
    await hashPassword(pw),
    role
  );
  return json({ id: r.meta.last_row_id }, 201);
});

route('PATCH', '/api/admin/admins/:id', 'owner', async (ctx) => {
  const id = idOf(ctx);
  const b = await body(ctx);
  const t = await one(ctx.env, 'SELECT id,role,active FROM admins WHERE id=?', id);
  if (!t) throw new HttpError(404, 'not_found');
  const newRole = 'role' in b ? str(b.role, 20) : t.role;
  const newActive = 'active' in b ? (b.active ? 1 : 0) : t.active;
  if (!ROLES.includes(newRole)) throw new HttpError(400, 'bad_role');
  if (id === ctx.admin.id && (newRole !== 'owner' || !newActive)) throw new HttpError(400, 'cannot_demote_or_deactivate_self');
  if (t.role === 'owner' && t.active && (newRole !== 'owner' || !newActive) && !(await ownersLeft(ctx, id))) {
    throw new HttpError(400, 'last_owner');
  }
  const sets = ['role=?', 'active=?'];
  const vals = [newRole, newActive];
  if ('email' in b) {
    const email = str(b.email, 190).toLowerCase();
    if (!EMAIL_RE.test(email)) throw new HttpError(400, 'bad_email');
    const dup = await one(ctx.env, 'SELECT id FROM admins WHERE email=? AND id<>?', email, id);
    if (dup) throw new HttpError(409, 'email_taken');
    sets.push('email=?');
    vals.push(email);
  }
  if ('name' in b) {
    sets.push('name=?');
    vals.push(str(b.name, 120));
  }
  if (b.password) {
    if (String(b.password).length < 10) throw new HttpError(400, 'password_too_short');
    sets.push('password_hash=?');
    vals.push(await hashPassword(String(b.password)));
  }
  // any change of level, status or password signs that admin out of existing sessions
  if (newRole !== t.role || newActive !== t.active || b.password) sets.push('token_version=token_version+1');
  await run(ctx.env, `UPDATE admins SET ${sets.join(',')} WHERE id=?`, ...vals, id);
  return json({ ok: true });
});

// ---------- stats ----------
route('GET', '/api/admin/stats', 'byMethod', async (ctx) => {
  const o = await one(
    ctx.env,
    "SELECT COUNT(*) orders, COALESCE(SUM(CASE WHEN status<>'canceled' THEN total END),0) revenue, SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) pending FROM orders"
  );
  const p = await one(
    ctx.env,
    'SELECT COUNT(*) products, SUM(CASE WHEN stock=0 THEN 1 ELSE 0 END) out_of_stock, SUM(CASE WHEN stock>0 AND stock<=3 THEN 1 ELSE 0 END) low FROM products WHERE active=1'
  );
  const m = await one(ctx.env, 'SELECT SUM(CASE WHEN is_read=0 THEN 1 ELSE 0 END) unread FROM messages');
  return json({ ...o, ...p, unread_messages: m.unread || 0 });
});

// ---------- products ----------
route('GET', '/api/admin/products', 'byMethod', async (ctx) =>
  json(await all(ctx.env, 'SELECT * FROM products ORDER BY id'))
);

route('POST', '/api/admin/products', 'byMethod', async (ctx) => {
  const f = productFields(await body(ctx));
  if (!f[0] || !f[4] || f[5] <= 0) throw new HttpError(400, 'name_category_price_required');
  const r = await run(
    ctx.env,
    'INSERT INTO products (name,name_en,description,description_en,category,price,sale_pct,size,stock,img,active) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    ...f
  );
  return json({ id: r.meta.last_row_id }, 201);
});

route('PUT', '/api/admin/products/:id', 'byMethod', async (ctx) => {
  const f = productFields(await body(ctx));
  await run(
    ctx.env,
    'UPDATE products SET name=?,name_en=?,description=?,description_en=?,category=?,price=?,sale_pct=?,size=?,stock=?,img=?,active=? WHERE id=?',
    ...f,
    idOf(ctx)
  );
  return json({ ok: true });
});

route('DELETE', '/api/admin/products/:id', 'byMethod', async (ctx) => {
  await run(ctx.env, 'UPDATE products SET active=0 WHERE id=?', idOf(ctx)); // soft delete keeps order history
  return json({ ok: true });
});

// ---------- categories ----------
route('GET', '/api/admin/categories', 'byMethod', async (ctx) =>
  json(await all(ctx.env, 'SELECT * FROM categories ORDER BY sort_order,id'))
);

route('POST', '/api/admin/categories', 'byMethod', async (ctx) => {
  const b = await body(ctx);
  const name = str(b.name, 100);
  if (!name) throw new HttpError(400, 'required');
  await run(
    ctx.env,
    'INSERT INTO categories (name,name_en,sort_order) VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET name_en=excluded.name_en, sort_order=excluded.sort_order',
    name,
    str(b.name_en, 100) || null,
    int(b.sort_order)
  );
  return json({ ok: true }, 201);
});

route('PATCH', '/api/admin/categories/:id', 'byMethod', async (ctx) => {
  const b = await body(ctx);
  const sets = [];
  const vals = [];
  if ('name_en' in b) {
    sets.push('name_en=?');
    vals.push(str(b.name_en, 100) || null);
  }
  if ('sort_order' in b) {
    sets.push('sort_order=?');
    vals.push(int(b.sort_order));
  }
  if (!sets.length) throw new HttpError(400, 'nothing_to_update');
  await run(ctx.env, `UPDATE categories SET ${sets.join(',')} WHERE id=?`, ...vals, idOf(ctx));
  return json({ ok: true });
});

route('DELETE', '/api/admin/categories/:id', 'byMethod', async (ctx) => {
  await run(ctx.env, 'DELETE FROM categories WHERE id=?', idOf(ctx));
  return json({ ok: true });
});

// ---------- orders ----------
route('GET', '/api/admin/orders', 'byMethod', async (ctx) => {
  const orders = await all(ctx.env, 'SELECT * FROM orders ORDER BY id DESC LIMIT 500');
  const items = await all(
    ctx.env,
    'SELECT order_id,name,unit_price,qty FROM order_items WHERE order_id IN (SELECT id FROM (SELECT id FROM orders ORDER BY id DESC LIMIT 500))'
  );
  const by = {};
  for (const i of items) (by[i.order_id] ||= []).push(i);
  return json(orders.map((o) => ({ ...o, items: by[o.id] || [] })));
});

// Cancel returns the stock; un-canceling takes it back. Both run in one batch with the
// status change, and stock can never go below zero (CHECK on products.stock).
route('PATCH', '/api/admin/orders/:id', 'byMethod', async (ctx) => {
  const id = idOf(ctx);
  const b = await body(ctx);
  const st = str(b.status, 20);
  if (!ORDER_STATUS.includes(st)) throw new HttpError(400, 'bad_status');
  const o = await one(ctx.env, 'SELECT status FROM orders WHERE id=?', id);
  if (!o) throw new HttpError(404, 'not_found');

  const stmts = [];
  const itemsOf = 'SELECT product_id FROM order_items WHERE order_id = ? AND product_id IS NOT NULL';
  if (st === 'canceled' && o.status !== 'canceled') {
    stmts.push(
      ctx.env.DB.prepare(
        `UPDATE products SET stock = stock + (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE order_id = ? AND product_id = products.id)
         WHERE id IN (${itemsOf})`
      ).bind(id, id)
    );
  }
  if (o.status === 'canceled' && st !== 'canceled') {
    stmts.push(
      ctx.env.DB.prepare(
        `UPDATE products SET stock = MAX(0, stock - (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE order_id = ? AND product_id = products.id))
         WHERE id IN (${itemsOf})`
      ).bind(id, id)
    );
  }
  stmts.push(ctx.env.DB.prepare('UPDATE orders SET status=? WHERE id=?').bind(st, id));
  await ctx.env.DB.batch(stmts);
  return json({ ok: true });
});

// ---------- simple tables: reviews, messages, subscribers, discount codes ----------
function simple(path, table, cols) {
  route('GET', path, 'byMethod', async (ctx) => json(await all(ctx.env, `SELECT * FROM ${table} ORDER BY id DESC`)));
  route('DELETE', `${path}/:id`, 'byMethod', async (ctx) => {
    await run(ctx.env, `DELETE FROM ${table} WHERE id=?`, idOf(ctx));
    return json({ ok: true });
  });
  if (!cols) return;
  route('PATCH', `${path}/:id`, 'byMethod', async (ctx) => {
    const b = await body(ctx);
    const sets = [];
    const vals = [];
    for (const [c, conv] of Object.entries(cols)) {
      if (c in b) {
        sets.push(`${c}=?`);
        vals.push(conv(b[c]));
      }
    }
    if (!sets.length) throw new HttpError(400, 'nothing_to_update');
    await run(ctx.env, `UPDATE ${table} SET ${sets.join(',')} WHERE id=?`, ...vals, idOf(ctx));
    return json({ ok: true });
  });
}

simple('/api/admin/reviews', 'reviews', { shown: (v) => (v ? 1 : 0) });
simple('/api/admin/messages', 'messages', { is_read: (v) => (v ? 1 : 0) });
simple('/api/admin/subscribers', 'subscribers');
simple('/api/admin/codes', 'discount_codes', { active: (v) => (v ? 1 : 0), pct: (v) => Math.min(Math.max(int(v), 1), 90) });

route('POST', '/api/admin/codes', 'byMethod', async (ctx) => {
  const b = await body(ctx);
  const code = str(b.code, 40).toUpperCase();
  const pct = Math.min(Math.max(int(b.pct), 1), 90);
  if (!code) throw new HttpError(400, 'required');
  await run(
    ctx.env,
    'INSERT INTO discount_codes (code,pct,active) VALUES (?,?,1) ON CONFLICT(code) DO UPDATE SET pct=excluded.pct',
    code,
    pct
  );
  return json({ ok: true }, 201);
});

// ---------- store settings ----------
route('GET', '/api/admin/settings', 'byMethod', async (ctx) => json(await getStore(ctx.env)));

route('PUT', '/api/admin/settings', 'byMethod', async (ctx) => {
  const b = await body(ctx);
  const out = { ...(await getStore(ctx.env)) };
  for (const [k, max] of Object.entries(TEXT_LIMITS)) if (k in b) out[k] = str(b[k], max);
  for (const k of ['instagram_url', 'facebook_url', 'tiktok_url']) if (k in b) out[k] = cleanUrl(b[k]);
  for (const k of ['announcement_on', 'free_shipping_line_on']) if (k in b) out[k] = b[k] ? 1 : 0;
  if ('whatsapp_number' in b) out.whatsapp_number = out.whatsapp_number.replace(/\D/g, ''); // international, digits only
  if ('default_language' in b) {
    if (!LANGS.includes(b.default_language)) throw new HttpError(400, 'default_language_invalid');
    out.default_language = b.default_language;
  }
  if (!out.store_name) throw new HttpError(400, 'store_name_required');
  for (const k of ['flat_shipping_fee', 'free_shipping_threshold']) {
    if (k in b) {
      const n = Number(b[k]);
      if (!Number.isFinite(n) || n < 0) throw new HttpError(400, k + '_invalid');
      out[k] = n;
    }
  }
  await run(
    ctx.env,
    "INSERT INTO settings (k,v) VALUES ('store',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v",
    JSON.stringify(out)
  );
  return json(out);
});

route('PUT', '/api/admin/settings/countdown', 'byMethod', async (ctx) => {
  const b = await body(ctx);
  const v = { on: !!b.on, end: str(b.end, 40), ar: str(b.ar, 200), en: str(b.en, 200) };
  await run(
    ctx.env,
    "INSERT INTO settings (k,v) VALUES ('countdown',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v",
    JSON.stringify(v)
  );
  return json(v);
});

// ---------- site texts ----------
// Every storefront string, both languages, with the defaults the Worker ships.
route('GET', '/api/admin/texts', 'byMethod', async (ctx) =>
  json({ keys: TEXT_KEYS, defaults: TEXT_DEFAULTS, texts: await getTexts(ctx.env) })
);

route('PUT', '/api/admin/texts', 'byMethod', async (ctx) => {
  const b = await body(ctx);
  const clean = cleanTexts(b);
  await run(
    ctx.env,
    "INSERT INTO settings (k,v) VALUES ('texts',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v",
    JSON.stringify(clean)
  );
  return json({ ok: true, texts: await getTexts(ctx.env) });
});

// ---------- image uploads to R2 ----------
// The MySQL version stored product images as a URL string with no upload endpoint.
// Here the admin panel can post an image and put the returned url in product.img.
const MAX_UPLOAD = 5 * 1024 * 1024;
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

route('POST', '/api/admin/uploads', 'byMethod', async (ctx) => {
  const ct = (ctx.request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  let bytes;
  let contentType;
  let filename = '';
  if (ct === 'multipart/form-data') {
    const form = await ctx.request.formData();
    const f = form.get('file');
    if (!f || typeof f.arrayBuffer !== 'function') throw new HttpError(400, 'file_required');
    contentType = String(f.type || '').toLowerCase();
    if (!IMAGE_TYPES[contentType]) throw new HttpError(415, 'unsupported_type');
    if (f.size > MAX_UPLOAD) throw new HttpError(413, 'too_large');
    bytes = await f.arrayBuffer();
    filename = f.name || '';
  } else {
    if (!IMAGE_TYPES[ct]) throw new HttpError(415, 'unsupported_type');
    bytes = await ctx.request.arrayBuffer();
    if (bytes.byteLength > MAX_UPLOAD) throw new HttpError(413, 'too_large');
    contentType = ct;
  }
  const key = `products/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID().replace(/-/g, '')}.${IMAGE_TYPES[contentType]}`;
  await ctx.env.UPLOADS.put(key, bytes, { httpMetadata: { contentType } });
  const base = String(ctx.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '');
  return json({ key, url: `${base}/uploads/${key}`, size: bytes.byteLength, content_type: contentType, filename }, 201);
});

export const adminRoutes = routes;
