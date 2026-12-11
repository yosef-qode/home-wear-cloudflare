// Thin D1 helpers. D1 speaks SQLite, so the MySQL `?` placeholders carry over.

export async function all(env, sql, ...params) {
  const res = await env.DB.prepare(sql).bind(...params).all();
  return res.results || [];
}

export async function one(env, sql, ...params) {
  return await env.DB.prepare(sql).bind(...params).first();
}

export async function run(env, sql, ...params) {
  return await env.DB.prepare(sql).bind(...params).run();
}

export const placeholders = (n) => Array.from({ length: n }, () => '?').join(',');
