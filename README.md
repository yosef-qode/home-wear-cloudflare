# Sarah New Fashion: store API on Cloudflare

The home-wear store backend, ported from Node.js + Express + MySQL (`home-wear-backend`)
to **Cloudflare Workers + D1 + R2**. Same API paths, same request and response shapes, same
admin pages and the same permission levels, so the admin panel in `public/` works unchanged.

Status: runs and passes the full API test suite locally (`wrangler dev`). Not deployed yet;
the first deploy needs the three ids/secrets below.

## Layout

```
worker/index.js          Worker entry: router, /uploads/ image serving, static admin pages, cron
worker/routes/public.js  storefront API (products, categories, settings, orders, messages, ...)
worker/routes/admin.js   admin API (login, products, orders, settings, accounts, uploads)
worker/lib/app.js        constants, settings, auth middleware, D1 rate limiter
worker/lib/crypto.js     PBKDF2 passwords + HS256 session tokens (WebCrypto, no Node modules)
worker/lib/db.js         D1 query helpers
worker/lib/backup.js     daily dump to R2
db/schema.sql            D1 (SQLite) schema
db/seed.sql              demo products, codes, reviews, settings
scripts/create-admin.mjs creates the first owner (writes the hash locally, applies SQL)
public/                  admin pages: login.html, admin-settings.html, admin-accounts.html
wrangler.toml            bindings, cron trigger, vars
```

The admin pages are served by the Worker at the same origin as the API, because they call
`location.origin + "/api/admin"`. The public storefront is static and belongs on Cloudflare
Pages (see below); it is a separate repo (`home-wear-demo`) and is not duplicated here.

## Deploy

1. Install and sign in (the account that owns the Cloudflare zone):

   ```
   npm install
   npx wrangler login
   ```

2. Create the database and put its id in `wrangler.toml`:

   ```
   npx wrangler d1 create sarah-store
   ```

   Copy `database_id` from the output into `[[d1_databases]]`. (The all-zero id in the
   file only works for local dev.)

3. Create the tables, then the demo data:

   ```
   npm run db:schema
   npm run db:seed      # optional: demo products/codes/reviews, skipped on a real catalogue
   ```

4. Create the image bucket:

   ```
   npx wrangler r2 bucket create sarah-store-uploads
   ```

   Keep it private: no public bucket URL and no r2.dev domain. Product images are served
   through the Worker at `/uploads/...`, and the daily dump lives in the same bucket.

5. Set the session secret (48+ random bytes; never commit it):

   ```
   npx wrangler secret put JWT_SECRET
   ```

6. Fill in `[vars]` in `wrangler.toml`:
   - `CORS_ORIGINS`: the storefront origins allowed to call the API from a browser, comma
     separated, e.g. `https://sarah-store.pages.dev,https://sarah-domain.com`. Empty means
     no CORS headers (same-origin only, which is enough while only the admin pages call it).
   - `PUBLIC_BASE_URL`: this Worker's public origin, e.g. `https://sarah-store.<account>.workers.dev`,
     so uploads return absolute image URLs. Empty returns `/uploads/...`.
   - `ADMIN_SESSION_TTL_DAYS` (default 30) and `DUMP_KEEP` (default 14).

7. Deploy:

   ```
   npm run deploy
   ```

   Note the printed URL, put it in `PUBLIC_BASE_URL` and redeploy if you need absolute URLs.

8. Create the owner login (the password never reaches the Worker):

   ```
   node scripts/create-admin.mjs --email owner@example.com --password 'at-least-10-chars'
   ```

9. Smoke test:

   ```
   curl https://<worker-url>/api/health
   curl https://<worker-url>/api/products
   curl -X POST https://<worker-url>/api/admin/login -H "Content-Type: application/json" \
     -d '{"email":"owner@example.com","password":"..."}'
   ```

   Then open `https://<worker-url>/login.html` and sign in.

10. Optional: `npx wrangler deploy --domain store-api.your-domain.com` for a custom domain
    (the zone must be on the same Cloudflare account).

`npm run check` runs `wrangler deploy --dry-run` and bundles without uploading, to catch a
broken build before deploying.

## Storefront on Cloudflare Pages

The storefront is static files, so it goes on Pages, which does not charge for requests:

1. Pages > Create project > connect the `home-wear-demo` repo, framework preset **None**,
   build command empty, output directory `/` (the repo root).
2. It gets `https://<project>.pages.dev` and can take the custom domain.
3. Point the storefront's API calls at this Worker (an `API_BASE` constant, e.g.
   `https://sarah-store.<account>.workers.dev`), and add the Pages origin to `CORS_ORIGINS`.

Today the demo storefront still reads and writes `localStorage` and does not call this API.
Wiring it (replacing the load/save in its `app.js`) is separate work; until then the Pages
site works exactly as it does now, and the Worker only serves the API and the admin pages.

## What changed from the MySQL version

| MySQL / Node | Here |
|---|---|
| `mysql2` pool, `?` placeholders | D1 (`env.DB`), same `?` placeholders |
| `AUTO_INCREMENT`, `ENUM`, `DECIMAL` | `INTEGER PRIMARY KEY AUTOINCREMENT`, `TEXT` + `CHECK`, `REAL` |
| `TIMESTAMP` columns | `TEXT`, ISO-8601 UTC (`strftime`) |
| `JSON` columns | `TEXT` holding the JSON document |
| `beginTransaction` / `FOR UPDATE` | no interactive transactions in D1: the write side of an order is one `DB.batch()` (atomic), and `products.stock` has `CHECK (stock >= 0)`, so an oversell fails the batch and nothing is written |
| `express-rate-limit` (per-process memory) | fixed-window counters in the `rate_limits` table (global, same limits: 30 posts / 15 min, 10 logins / 15 min) |
| `jsonwebtoken` HS256 | HS256 in `worker/lib/crypto.js`, same `{sub, v, exp}` payload, so admin tokens behave the same |
| `bcryptjs` | PBKDF2-SHA256, 210,000 iterations (WebCrypto). **A bcrypt hash cannot be verified on Workers**: recreate admins with `scripts/create-admin.mjs` and set a new password |
| `helmet` | the headers that matter are set in `worker/lib/http.js` |
| `express.static` | Workers Assets (`public/`), plus `public/_headers` for the `noindex` on admin pages |
| no upload endpoint | `POST /api/admin/uploads` stores an image in R2 and returns `{url}` for `product.img` |

Money is `REAL` (SQLite has no fixed-point decimal). Every calculation still rounds to two
decimals and the server recomputes all prices from the database, so totals stay exact for
normal prices; if you ever need accounting-grade decimals, store piasters as integers.

Two deliberate behaviour improvements:

- Stock is enforced per product across duplicate cart lines (the MySQL version could push
  stock negative if the same product appeared twice).
- Un-canceling an order can no longer take stock below zero.

## API

Same as `home-wear-backend`, plus uploads. Public: `GET /api/health`, `/api/products`,
`/api/categories`, `/api/settings`, `/api/reviews`; `POST /api/code/check`, `/api/orders`,
`/api/messages`, `/api/subscribe`, `/api/reviews`.

Admin (`Authorization: Bearer <token>` from `POST /api/admin/login`): stats, products,
categories, orders and status, reviews, messages, subscribers, codes, settings, countdown,
own email/password, and owner-only admin accounts. New: `POST /api/admin/uploads`
(multipart field `file`, or the raw image body; JPEG/PNG/WebP/GIF, 5 MB max) returns
`{key, url, size, content_type}`; `GET /uploads/<key>` serves the image with a one-year
cache header. Reads need the viewer level, writes need manager, admin accounts need owner.

## Backups

- Cron trigger `0 2 * * *` (02:00 UTC) writes every table as JSON to
  `dumps/YYYY-MM-DD.json` in the R2 bucket and keeps the last `DUMP_KEEP` dumps.
- `npm run db:export` runs `wrangler d1 export`, the full-fidelity SQL export, when you need
  a restorable copy off Cloudflare.
- The JSON dump includes the `admins` table with password hashes: keep the bucket private.

## Limits and cost

Free plan: 100,000 Worker requests per day, D1 with 500 MB of storage and 5 million rows read
per day, R2 with 10 GB of storage and free downloads. Static storefront pages on Pages are
not counted. Pages served by the Worker (the admin panel) and `/uploads/` images do count as
Worker requests, which is fine at shop scale: 500 visitors a day at 5 API calls each is
2,500 requests. Paid Workers starts at $5/month if traffic outgrows it.

## Local development

```
npm install
npm run db:schema:local
npm run db:seed:local
node scripts/create-admin.mjs --email owner@test.local --password 'testpassword123' --local
echo 'JWT_SECRET=local-dev-secret-0123456789abcdef0123456789' > .dev.vars
npm run dev          # http://localhost:8787
```

`wrangler dev --test-scheduled` plus `curl "http://localhost:8787/__scheduled?cron=0+2+*+*+*"`
fires the daily dump locally. `.dev.vars` and `.wrangler/` are gitignored.
