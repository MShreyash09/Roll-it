import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, lstatSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const name = '__Host-roll';
const maxAge = 604800;
const flags = '; Secure; HttpOnly; SameSite=Strict; Path=/';
const clearCookie = `${name}=${flags}; Max-Age=0`;
const digest = token => createHash('sha256').update(token).digest();
const asDevice = ({ id, role, expires }) =>
  ({ id, role, expires: new Date(expires).toISOString() });



export function devices(dir) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'devices.sqlite');

  function withDb(run) {
    const stat = lstatSync(path, {throwIfNoEntry:false})
    if (stat && !stat.isFile()) throw Error('Invalid device store')
    const db = new DatabaseSync(path);
    try {
      if (!stat) chmodSync(path, 0o600)
      db.exec('PRAGMA busy_timeout = 5000');
      return run(db);
    } finally {
      db.close();
    }
  }

  withDb(db => db.exec(`
    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY NOT NULL,
      digest BLOB UNIQUE NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('viewer', 'operator')),
      expires INTEGER NOT NULL
    )
  `));

  return {
    pair(role) {
      if (role !== 'viewer' && role !== 'operator') throw new TypeError('Invalid role');
      const token = randomBytes(32).toString('base64url');
      const id = randomUUID();
      withDb(db => db.prepare(
        'INSERT INTO devices (id, digest, role, expires) VALUES (?, ?, ?, ?)'
      ).run(id, digest(token), role, Date.now() + maxAge * 1000));
      return { cookie: `${name}=${token}${flags}; Max-Age=${maxAge}`, id };
    },

    lookup(cookieHeader) {
      if (typeof cookieHeader !== 'string') return undefined;
      let token;
      for (const part of cookieHeader.split(';')) {
        const field = part.trim()
        if (!field.startsWith(name + '=')) continue
        if (token !== undefined) return undefined
        token = field.slice(name.length + 1)
      }
      if (token === undefined || !/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(token)) {
        return undefined;
      }
      const row = withDb(db => db.prepare(
        'SELECT id, role, expires FROM devices WHERE digest = ? AND expires > ?'
      ).get(digest(token), Date.now()));
      return row ? asDevice(row) : undefined;
    },

    revoke(id) {
      withDb(db => db.prepare('DELETE FROM devices WHERE id = ?').run(id));
    },

    list() {
      return withDb(db => db.prepare(
        'SELECT id, role, expires FROM devices WHERE expires > ? ORDER BY expires, id'
      ).all(Date.now()).map(row => asDevice(row)));
    },

    clearCookie,
  };
}
