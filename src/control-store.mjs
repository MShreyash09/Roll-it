import { existsSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const commandsByState = new Map([
  ['running', new Map([['pause', 'pausing'], ['stop', 'stopping']])],
  ['pausing', new Map([['stop', 'stopping']])],
  ['paused', new Map([['resume', 'resuming'], ['stop', 'stopping']])],
  ['resuming', new Map([['stop', 'stopping']])],
  ['retryable', new Map([['stop', 'stopping'], ['retry', 'retrying']])],
]);

function withDatabase(dir, options, work) {
  const path = join(dir, 'controls.sqlite');
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (stat ? !stat.isFile() : !options.create) throw Error('Missing or invalid control store')

  const db = new DatabaseSync(path, { readOnly: options.readOnly ?? false });
  try {
    db.exec('PRAGMA busy_timeout = 1500');
    db.exec(options.readOnly ? 'BEGIN' : 'BEGIN IMMEDIATE');
    try {
      const result = work(db);
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
}

function current(db) {
  return db.prepare(`
    SELECT runner_id AS runnerId, version, state, retry_consumed AS retryConsumed
    FROM controls WHERE id = 1
  `).get();
}

function record(db, state, actor, action, consumeRetry = false) {
  db.prepare(`
    UPDATE controls
    SET state = ?, version = version + 1, retry_consumed = MAX(retry_consumed, ?)
    WHERE id = 1
  `).run(state, Number(consumeRetry));
  db.prepare('INSERT INTO events (at, actor, action) VALUES (?, ?, ?)')
    .run(new Date().toISOString(), actor, action);
}

export function createControls(dir, runnerId) {
  if (typeof runnerId !== 'string' || !runnerId) throw new TypeError('Invalid runner ID');
  withDatabase(dir, { create: true }, (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS controls (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        runner_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        state TEXT NOT NULL,
        retry_consumed INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY,
        at TEXT NOT NULL,
        actor TEXT NOT NULL,
        action TEXT NOT NULL
      );
    `);
    db.prepare(`
      INSERT INTO controls (id, runner_id, version, state)
      VALUES (1, ?, 0, 'running')
      ON CONFLICT (id) DO UPDATE SET
        runner_id = excluded.runner_id, version = 0, state = 'running'
      WHERE controls.runner_id <> excluded.runner_id
    `).run(runnerId);
    record(db, "paused", "Omega", "awaiting resume");
  });
}

export function inspectControls(dir) {
  return withDatabase(dir, { readOnly: true }, (db) => {
    const { runnerId, version, state, retryConsumed } = current(db);
    const actions = [...(commandsByState.get(state)?.keys() ?? [])]
      .filter((action) => action !== 'retry' || !retryConsumed);
    const events = db.prepare('SELECT at, actor, action FROM events ORDER BY id DESC LIMIT 12')
      .all()
      .map(({ at, actor, action }) => ({ at, actor, action }));
    return { runnerId, version, state, actions, events, retryConsumed: Boolean(retryConsumed) };
  });
}

export function command(dir, runnerId, version, action, actor) {
  if (typeof actor !== 'string') throw new TypeError('Invalid actor');
  withDatabase(dir, {}, (db) => {
    const row = current(db);
    if (row.runnerId !== runnerId || !Number.isSafeInteger(version) || row.version !== version) {
      throw new Error('Control conflict: runner ID or version does not match');
    }
    const next = commandsByState.get(row.state)?.get(action);
    if (!next || (action === 'retry' && row.retryConsumed)) {
      throw new Error('Control conflict: action is not allowed');
    }
    record(db, next, actor, action, action === 'retry');
  });
}

function canTransition(from, to) {
  if (from === to || from === 'ended') return false;
  switch (to) {
    case 'paused':
      return from === 'pausing';
    case 'running':
      return from === 'resuming' || from === 'retrying';
    case 'retryable':
      return from === 'running';
    case 'finalizing': return from === 'running';
    case 'ended':
      return true;
    default:
      return false;
  }
}

export function transition(dir, runnerId, from, to) {
  if (!canTransition(from, to) || !existsSync(join(dir, 'controls.sqlite'))) return false;
  return withDatabase(dir, {}, (db) => {
    const row = current(db);
    if (row.runnerId !== runnerId || row.state !== from) return false;
    record(db, to, 'Omega', to);
    return true;
  });
}
