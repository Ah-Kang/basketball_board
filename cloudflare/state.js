import { createHash } from 'node:crypto';

export function sessionStore(db, namespace, now = Date.now) {
  const hash = token => createHash('sha256').update(token).digest('hex');
  return {
    async get(token) {
      if (typeof token !== 'string' || token.length > 128) return null;
      const row = await db.prepare('SELECT value FROM sessions WHERE namespace=? AND token_hash=? AND expires>?').bind(namespace, hash(token), now()).first();
      if (!row) return null;
      const value = JSON.parse(row.value);
      if (Array.isArray(value.seen)) value.seen = new Set(value.seen);
      return value;
    },
    async set(token, value) {
      const json = JSON.stringify(value, (_, item) => item instanceof Set ? [...item] : item);
      await db.prepare('INSERT INTO sessions(namespace,token_hash,value,expires) VALUES(?,?,?,?) ON CONFLICT(namespace,token_hash) DO UPDATE SET value=excluded.value,expires=excluded.expires').bind(namespace, hash(token), json, value.expires).run();
    },
    async delete(token) {
      await db.prepare('DELETE FROM sessions WHERE namespace=? AND token_hash=?').bind(namespace, hash(token)).run();
    },
    async prune() { await db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now()).run(); },
    async count() { return (await db.prepare('SELECT count(*) AS total FROM sessions WHERE namespace=? AND expires>?').bind(namespace, now()).first()).total; }
  };
}

export async function consumeRate(db, scope, limit, now = Date.now()) {
  const bucket = `${scope}:${Math.floor(now / 60000)}`;
  const row = await db.prepare('INSERT INTO rate_limits(bucket,count,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count').bind(bucket, now + 120000).first();
  return row.count <= limit;
}
