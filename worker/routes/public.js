// Public storefront API: same paths, bodies and error codes as the Express version.

import { HttpError, json, readJson, clientIp } from '../lib/http.js';
import { all, one, run, placeholders } from '../lib/db.js';
import {
  LANGS,
  PAYMENT_METHODS,
  SETTING_DEFAULTS,
  getStore,
  getTexts,
  shippingFor,
  str,
  int,
  parseJson,
} from '../lib/app.js';

const POST_LIMIT = { limit: 30, windowMs: 15 * 60 * 1000 };

export const publicRoutes = [
  ['GET', '/api/health', health],
  ['GET', '/api/products', products],
  ['GET', '/api/categories', categories],
  ['GET', '/api/settings', settings],
  ['GET', '/api/reviews', reviews],
  ['POST', '/api/code/check', checkCode],
  ['POST', '/api/orders', createOrder],
  ['POST', '/api/messages', createMessage],
  ['POST', '/api/subscribe', subscribe],
  ['POST', '/api/reviews', createReview],
];

async function health(ctx) {
  await one(ctx.env, 'SELECT 1 AS ok');
  return json({ ok: true });
}

async function products(ctx) {
  const rows = await all(
    ctx.env,
    'SELECT id,name,name_en,description,description_en,category,price,sale_pct,size,stock,img FROM products WHERE active=1 ORDER BY id'
  );
  return json(rows);
}

async function categories(ctx) {
  const rows = await all(ctx.env, 'SELECT id,name,name_en FROM categories ORDER BY sort_order,id');
  return json(rows); // products refer to a category by its Arabic name
}

async function settings(ctx) {
  const rows = await all(ctx.env, "SELECT v FROM settings WHERE k='countdown'");
  const store = await getStore(ctx.env);
  return json({
    languages: LANGS,
    texts: await getTexts(ctx.env),
    dir: { ar: 'rtl', en: 'ltr' },
    payment_methods: PAYMENT_METHODS,
    store,
    countdown: rows.length ? parseJson(rows[0].v) : { on: false, end: '', ar: '', en: '' },
  });
}

async function reviews(ctx) {
  const rows = await all(ctx.env, 'SELECT name,stars,text FROM reviews WHERE shown=1 ORDER BY id DESC');
  return json(rows);
}

async function checkCode(ctx) {
  await rateLimit(ctx, 'code');
  const body = await readJson(ctx.request);
  const code = await one(ctx.env, 'SELECT code,pct FROM discount_codes WHERE code=? AND active=1', str(body.code, 40).toUpperCase());
  if (!code) throw new HttpError(404, 'invalid_code');
  return json(code);
}

async function rateLimit(ctx, bucket) {
  const { rateLimit } = await import('../lib/app.js');
  await rateLimit(ctx.env, `post-${bucket}`, clientIp(ctx.request), POST_LIMIT.limit, POST_LIMIT.windowMs);
}

// Prices are always recomputed on the server from the database; client prices are ignored.
// D1 has no interactive transactions, so the whole write side of an order is one atomic
// batch: insert order -> insert items -> decrement stock. products.stock has
// CHECK (stock >= 0), so if another order took the stock first the batch fails and
// nothing is written.
async function createOrder(ctx) {
  await rateLimit(ctx, 'order');
  const b = await readJson(ctx.request);
  const name = str(b.name, 120);
  const phone = str(b.phone, 30);
  const city = str(b.city, 100);
  if (!name || !/^[0-9+\s-]{8,20}$/.test(phone) || !city) throw new HttpError(400, 'name_phone_city_required');

  const payment_method = str(b.payment_method, 20).toLowerCase();
  if (!PAYMENT_METHODS.includes(payment_method)) throw new HttpError(400, 'payment_method_invalid');

  const items = Array.isArray(b.items) ? b.items.slice(0, 50) : [];
  if (!items.length) throw new HttpError(400, 'empty_cart');

  const ids = [...new Set(items.map((it) => int(it.id)).filter((n) => n > 0))];
  if (!ids.length) throw new HttpError(400, 'product_not_found');
  const rows = await all(
    ctx.env,
    `SELECT id,name,price,sale_pct,stock FROM products WHERE active=1 AND id IN (${placeholders(ids.length)})`,
    ...ids
  );
  const byId = new Map(rows.map((r) => [r.id, r]));

  let subtotal = 0;
  const lines = [];
  for (const it of items) {
    const qty = Math.min(Math.max(int(it.qty, 1), 1), 20);
    const p = byId.get(int(it.id));
    if (!p) throw new HttpError(400, 'product_not_found');
    if (p.stock < qty) throw new HttpError(409, 'out_of_stock:' + p.id);
    const unit = Math.round(p.price * (1 - p.sale_pct / 100) * 100) / 100;
    subtotal += unit * qty;
    lines.push({ p, qty, unit });
  }

  let discount = 0;
  let code = null;
  if (b.code) {
    const c = await one(ctx.env, 'SELECT code,pct FROM discount_codes WHERE code=? AND active=1', str(b.code, 40).toUpperCase());
    if (c) {
      code = c.code;
      discount = Math.round(subtotal * c.pct) / 100;
    }
  }

  const cfg = await getStore(ctx.env);
  const shipping = shippingFor(cfg, subtotal); // free at or above the threshold, on the item subtotal
  const total = Math.round((subtotal - discount + shipping) * 100) / 100;

  const stmts = [
    ctx.env.DB.prepare(
      'INSERT INTO orders (customer_name,phone,city,address,notes,subtotal,discount,shipping,total,code,payment_method) VALUES (?,?,?,?,?,?,?,?,?,?,?)'
    ).bind(
      name,
      phone,
      city,
      str(b.address, 400) || null,
      str(b.notes, 500) || null,
      subtotal,
      discount,
      shipping,
      total,
      code,
      payment_method
    ),
  ];
  for (const l of lines) {
    stmts.push(
      ctx.env.DB.prepare(
        'INSERT INTO order_items (order_id,product_id,name,unit_price,qty) SELECT (SELECT MAX(id) FROM orders),?,?,?,?'
      ).bind(l.p.id, l.p.name, l.unit, l.qty)
    );
  }
  for (const l of lines) {
    stmts.push(ctx.env.DB.prepare('UPDATE products SET stock = stock - ? WHERE id = ?').bind(l.qty, l.p.id));
  }
  stmts.push(ctx.env.DB.prepare('SELECT MAX(id) AS id FROM orders'));

  let results;
  try {
    results = await ctx.env.DB.batch(stmts);
  } catch (e) {
    const after = await all(
      ctx.env,
      `SELECT id,stock FROM products WHERE id IN (${placeholders(ids.length)})`,
      ...ids
    );
    const short = after.find((r) => {
      const l = lines.find((x) => x.p.id === r.id);
      return l && r.stock < l.qty;
    });
    if (short) throw new HttpError(409, 'out_of_stock:' + short.id);
    throw e;
  }
  const id = results[results.length - 1].results[0].id;

  const out = { id, subtotal, discount, shipping, total, payment_method };
  // customer transfers, then sends the screenshot on WhatsApp to the settings number
  if (payment_method === 'instapay') {
    out.instapay = { instapay_number: cfg.instapay_number, whatsapp_number: cfg.whatsapp_number, amount: total };
  }
  return json(out, 201);
}

async function createMessage(ctx) {
  await rateLimit(ctx, 'message');
  const b = await readJson(ctx.request);
  const name = str(b.name, 120);
  const text = str(b.text, 2000);
  if (!name || !text) throw new HttpError(400, 'required');
  const r = await run(ctx.env, 'INSERT INTO messages (name,contact,text) VALUES (?,?,?)', name, str(b.contact, 120) || null, text);
  return json({ id: r.meta.last_row_id }, 201);
}

async function subscribe(ctx) {
  await rateLimit(ctx, 'subscribe');
  const b = await readJson(ctx.request);
  const email = str(b.email, 190).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'bad_email');
  await run(ctx.env, 'INSERT INTO subscribers (email) VALUES (?) ON CONFLICT(email) DO NOTHING', email);
  return json({ ok: true }, 201);
}

async function createReview(ctx) {
  await rateLimit(ctx, 'review');
  const b = await readJson(ctx.request);
  const name = str(b.name, 120);
  const text = str(b.text, 1000);
  const stars = Math.min(Math.max(int(b.stars, 5), 1), 5);
  if (!name || !text) throw new HttpError(400, 'required');
  await run(ctx.env, 'INSERT INTO reviews (name,stars,text,shown) VALUES (?,?,?,0)', name, stars, text); // hidden until approved
  return json({ ok: true }, 201);
}
