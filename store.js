import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { validate } from './schema.js';

export function openStore(path = process.env.LDR_DB_PATH || './data/ldr.sqlite') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS profile (
      id INTEGER PRIMARY KEY CHECK (id = 1), nickname TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS daily_manual (
      date TEXT PRIMARY KEY, sleep REAL, hrv REAL, rest REAL
    );
    CREATE TABLE IF NOT EXISTS snapshots (
      at TEXT PRIMARY KEY, payload TEXT NOT NULL
    );
  `);
  const saveSnapshot = db.prepare('INSERT OR REPLACE INTO snapshots (at, payload) VALUES (?, ?)');
  const prune = db.prepare('DELETE FROM snapshots WHERE at NOT IN (SELECT at FROM snapshots ORDER BY at DESC LIMIT 30)');
  const latest = db.prepare('SELECT payload FROM snapshots ORDER BY at DESC LIMIT 1');
  const list = db.prepare('SELECT date, sleep, hrv, rest FROM daily_manual ORDER BY date');
  const saveDay = db.prepare(`INSERT INTO daily_manual (date, sleep, hrv, rest) VALUES (?, ?, ?, ?)
    ON CONFLICT(date) DO UPDATE SET sleep=excluded.sleep, hrv=excluded.hrv, rest=excluded.rest`);
  const saveProfile = db.prepare('INSERT OR REPLACE INTO profile (id, nickname) VALUES (1, ?)');
  return {
    saveSnapshot(value) {
      validate(value);
      db.exec('BEGIN');
      try { saveSnapshot.run(value.at, JSON.stringify(value)); prune.run(); db.exec('COMMIT'); }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    latest() { const row = latest.get(); return row ? JSON.parse(row.payload) : null; },
    listDays() { return list.all().map(row => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null))); },
    saveDay(day) { saveDay.run(day.date, day.sleep ?? null, day.hrv ?? null, day.rest ?? null); },
    profile() { return db.prepare('SELECT nickname FROM profile WHERE id = 1').get()?.nickname || ''; },
    saveProfile(name) { saveProfile.run(name); },
    close() { db.close(); }
  };
}

export function addManualDays(data, manual) {
  const result = structuredClone(data);
  const byDate = new Map(result.days.map(day => [day.date, day]));
  let used = 0;
  for (const entry of manual) {
    const day = byDate.get(entry.date);
    if (!day) continue;
    let changed = false;
    for (const field of ['sleep', 'hrv', 'rest']) {
      if (day[field] == null && Number.isFinite(entry[field])) {
        day[field] = entry[field]; changed = true;
      }
    }
    if (changed) used++;
  }
  validate(result);
  return { data: result, used };
}
