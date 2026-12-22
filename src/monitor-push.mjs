import { ECDH } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as webPush from 'web-push';

const origins = new Set([
  'https://web.push.apple.com',
  'https://fcm.googleapis.com',
  'https://updates.push.services.mozilla.com',
]);

function validate(input) {
  try {
    const { endpoint, keys: { auth, p256dh }, expirationTime = null } = input;
    const url = new URL(endpoint);
    if (!origins.has(url.origin) || url.href !== endpoint || url.username || url.password ||
        url.hash || url.pathname === '/' || endpoint.length > 4096 ||
        (expirationTime !== null && !(Number.isSafeInteger(expirationTime) && expirationTime > Date.now()))) throw Error();
    for (const [value, size] of [[auth, 16], [p256dh, 65]]) {
      if (typeof value !== 'string' || value.length > 90) throw Error();
      const bytes = Buffer.from(value, 'base64url');
      if (bytes.length !== size || bytes.toString('base64url') !== value) throw Error();
    }
    const point = Buffer.from(p256dh, 'base64url');
    if (point[0] !== 4) throw Error();
    ECDH.convertKey(point, 'prime256v1');
    return { endpoint, keys: { auth, p256dh }, expirationTime };
  } catch {
    throw Error('Invalid push subscription');
  }
}

export function createPush(dir, subject, send = webPush.sendNotification.bind(webPush)) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, 'push.sqlite');
  function transaction(work) {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat && !stat.isFile()) throw Error('Invalid push store');
    const db = new DatabaseSync(path);
    try {
      if (!stat) chmodSync(path, 0o600);
      db.exec('PRAGMA busy_timeout = 1500; BEGIN IMMEDIATE');
      const result = work(db);
      db.exec('COMMIT');
      return result;
    } finally {
      db.close();
    }
  }

  const keys = transaction(db => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS vapid(publicKey TEXT, privateKey TEXT);
      CREATE TABLE IF NOT EXISTS devices(
        id TEXT PRIMARY KEY, endpoint TEXT UNIQUE, subscription TEXT, expires INTEGER
      );
      CREATE TABLE IF NOT EXISTS deliveries(
        id TEXT REFERENCES devices(id) ON DELETE CASCADE, event TEXT, PRIMARY KEY(id,event)
      );
    `);
    const existing = db.prepare('SELECT * FROM vapid').get();
    if (existing) return existing;
    const pair = webPush.generateVAPIDKeys();
    db.prepare('INSERT INTO vapid VALUES (?,?)').run(pair.publicKey, pair.privateKey);
    return pair;
  });

  return {
    publicKey: keys.publicKey,
    subscribe(id, input) {
      const subscription = validate(input);
      transaction(db => {
        db.prepare('DELETE FROM devices WHERE endpoint = ? AND id <> ?').run(subscription.endpoint, id);
        db.prepare(`INSERT INTO devices VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET
          endpoint=excluded.endpoint, subscription=excluded.subscription, expires=excluded.expires`)
          .run(id, subscription.endpoint, JSON.stringify(subscription), subscription.expirationTime);
      });
    },
    subscribed(id) {
      return transaction(db => Boolean(db.prepare(
        'SELECT 1 FROM devices WHERE id = ? AND (expires IS NULL OR expires > ?)'
      ).get(id, Date.now())));
    },
    unsubscribe(id) {
      transaction(db => db.prepare('DELETE FROM devices WHERE id = ?').run(id));
    },
    async notify(eventId, message, activeIds) {
      const active = new Set(activeIds);
      const pending = transaction(db => {
        db.prepare('DELETE FROM devices WHERE expires <= ?').run(Date.now());
        const remove = db.prepare('DELETE FROM devices WHERE id = ?');
        const claim = db.prepare('INSERT OR IGNORE INTO deliveries VALUES (?,?)');
        return db.prepare('SELECT id, subscription FROM devices').all().filter(({ id }) => {
          if (!active.has(id)) {
            remove.run(id);
            return false;
          }
          return claim.run(id, eventId).changes > 0;
        });
      });
      await Promise.all(pending.map(async ({ id, subscription }) => {
        let status;
        try {
          const result = await send(validate(JSON.parse(subscription)), message, {
            vapidDetails: { subject, ...keys }, TTL: 300, timeout: 10000,
          });
          status = result?.statusCode ?? 201;
        } catch (error) {
          status = error?.statusCode ?? 0;
        }
        if (status >= 200 && status < 300) return;
        transaction(db => {
          if (status === 404 || status === 410) {
            db.prepare('DELETE FROM devices WHERE id = ? AND subscription = ?').run(id, subscription);
          } else {
            db.prepare('DELETE FROM deliveries WHERE id = ? AND event = ?').run(id, eventId);
          }
        });
      }));
    },
  };
}
