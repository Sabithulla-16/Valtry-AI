import { DatabaseSync } from 'node:sqlite';
import { mkdir, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import * as migration001 from './migrations/001-initial-schema.js';

let dbInstance = null;
let currentDbPath = null;

const migrations = [migration001];

export function getDatabasePath() {
  return process.env.SQLITE_DB_PATH
    ? path.resolve(process.env.SQLITE_DB_PATH)
    : path.resolve(process.cwd(), 'data', 'valtry.db');
}

let initPromise = null;

export async function initializeDatabase(customPath) {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const dbPath = customPath || getDatabasePath();
    currentDbPath = dbPath;
    if (dbPath !== ':memory:') {
      await mkdir(path.dirname(dbPath), { recursive: true });
    }

    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA busy_timeout = 5000;');

    // Run migrations
    db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = db.prepare('SELECT version FROM schema_migrations ORDER BY version ASC').all();
    const appliedVersions = new Set(appliedRows.map((r) => r.version));

    for (const mig of migrations) {
      if (!appliedVersions.has(mig.version)) {
        db.exec('BEGIN TRANSACTION;');
        try {
          mig.up(db);
          const insertMig = db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)');
          insertMig.run(mig.version, mig.name, new Date().toISOString());
          db.exec('COMMIT;');
        } catch (err) {
          db.exec('ROLLBACK;');
          throw new Error(`Migration ${mig.name} failed: ${err.message}`);
        }
      }
    }

    dbInstance = db;
    return dbInstance;
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}

export function getDatabase() {
  if (!dbInstance) {
    throw new Error('Database is not initialized. Call initializeDatabase() first.');
  }
  return dbInstance;
}

export function queryOne(sql, params = []) {
  const db = getDatabase();
  const stmt = db.prepare(sql);
  return stmt.get(...params) || null;
}

export function queryAll(sql, params = []) {
  const db = getDatabase();
  const stmt = db.prepare(sql);
  return stmt.all(...params);
}

export function execute(sql, params = []) {
  const db = getDatabase();
  const stmt = db.prepare(sql);
  return stmt.run(...params);
}

export function transaction(fn) {
  const db = getDatabase();
  db.exec('BEGIN TRANSACTION;');
  try {
    const result = fn(db);
    if (result && typeof result.then === 'function') {
      throw new Error('SQLite transactions must be synchronous; async callbacks returning a Promise are not supported');
    }
    db.exec('COMMIT;');
    return result;
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}

export async function backupDatabase(targetPath) {
  const dbPath = currentDbPath || getDatabasePath();
  if (dbPath === ':memory:') {
    throw new Error('Cannot backup in-memory database to file directly');
  }
  const resolvedDbPath = path.resolve(dbPath);
  const dest = path.resolve(targetPath || path.resolve(process.cwd(), 'data', `valtry-backup-${Date.now()}.db`));
  if (dest === resolvedDbPath) {
    throw new Error('Target backup destination cannot alias the active database path');
  }

  await mkdir(path.dirname(dest), { recursive: true });
  const tmpDest = `${dest}.tmp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const db = getDatabase();

  try {
    db.prepare('VACUUM INTO ?').run(tmpDest);
    try {
      await unlink(dest);
    } catch {
      // ignore if dest does not exist yet
    }
    await rename(tmpDest, dest);
    return dest;
  } catch (err) {
    try {
      await unlink(tmpDest);
    } catch {
      // ignore
    }
    throw err;
  }
}

export function closeDatabase() {
  initPromise = null;
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore if already closed
    }
    dbInstance = null;
  }
}
