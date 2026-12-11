#!/usr/bin/env node
// Creates the first owner (or resets an existing admin's password and makes it an owner).
// Generates the PBKDF2 hash with the same parameters as worker/lib/crypto.js, then
// applies the SQL with wrangler, so the password never goes through the Worker.
//
//   node scripts/create-admin.mjs --email owner@example.com --password 'at-least-10-chars'
//   node scripts/create-admin.mjs --email owner@example.com --password '...' --local
//
// Remote needs `wrangler login` (or CLOUDFLARE_API_TOKEN) and the D1 id in wrangler.toml.

import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const arg = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const email = String(arg('email') || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = String(arg('password') || process.env.ADMIN_PASSWORD || '');
const name = String(arg('name') || process.env.ADMIN_NAME || 'Owner').slice(0, 120);
const local = argv.includes('--local');

if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Set --email (or ADMIN_EMAIL) to a valid address.');
  process.exit(1);
}
if (password.length < 10) {
  console.error('Set --password (or ADMIN_PASSWORD) to at least 10 characters.');
  process.exit(1);
}

const ITERATIONS = 210000;
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
const bits = new Uint8Array(
  await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256)
);
const hash = `pbkdf2$${ITERATIONS}$${Buffer.from(salt).toString('base64')}$${Buffer.from(bits).toString('base64')}`;

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const sql = `INSERT INTO admins (email,name,password_hash,role,active) VALUES (${q(email)},${q(name)},${q(hash)},'owner',1)
ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash, role='owner', active=1, token_version=admins.token_version+1;
`;

const dir = mkdtempSync(join(tmpdir(), 'admin-'));
const file = join(dir, 'admin.sql');
writeFileSync(file, sql, { mode: 0o600 });

const args = ['wrangler', 'd1', 'execute', 'sarah-store', '--file', file, local ? '--local' : '--remote'];
console.log(`Applying ${local ? 'local' : 'remote'} owner: ${email}`);
execFileSync('npx', args, { stdio: 'inherit' });
console.log('Owner saved. Sign in at /login.html with that email and password.');
