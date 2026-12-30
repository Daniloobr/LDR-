import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { validate } from './schema.js';
import { localDate } from './transform.js';

export function openStore(path = process.env.LDR_DB_PATH || './data/ldr.sqlite') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY CHECK (id = 1), nickname TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS daily_manual (date TEXT PRIMARY KEY, sleep REAL, hrv REAL, rest REAL);
    CREATE TABLE IF NOT EXISTS snapshots (at TEXT PRIMARY KEY, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS garmin_days (
      date TEXT PRIMARY KEY, sleep REAL, hrv REAL, rest REAL, ready REAL, strain REAL, synced_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS garmin_sessions (
      date TEXT NOT NULL, ordinal INTEGER NOT NULL, sport TEXT NOT NULL, payload TEXT NOT NULL,
      PRIMARY KEY (date, ordinal)
    );
    CREATE TABLE IF NOT EXISTS battery_history (observed_at TEXT PRIMARY KEY, measurement REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, metric TEXT NOT NULL,
      sport TEXT NOT NULL, direction TEXT NOT NULL, target REAL NOT NULL,
      start_date TEXT NOT NULL, end_date TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, achieved_at TEXT
    );
    CREATE TABLE IF NOT EXISTS personal_records (id TEXT PRIMARY KEY, payload TEXT NOT NULL, discarded INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS pr_scans (activity_id INTEGER PRIMARY KEY, scanned_at TEXT NOT NULL);
  `);
  const goalColumns = new Set(db.prepare('PRAGMA table_info(goals)').all().map(c => c.name));
  for (const [name, definition] of Object.entries({
    type:"TEXT NOT NULL DEFAULT 'HEALTH'", period:"TEXT NOT NULL DEFAULT 'custom'",
    baseline:'REAL', status_override:'TEXT', updated_at:'TEXT', pr_distance:'REAL', achieved_at:'TEXT'
  })) if (!goalColumns.has(name)) db.exec('ALTER TABLE goals ADD COLUMN ' + name + ' ' + definition);
  if (!goalColumns.has('type')) db.exec(`UPDATE goals SET type=CASE metric
    WHEN 'distance' THEN 'DISTANCE' WHEN 'sessions' THEN 'FREQUENCY'
    WHEN 'minutes' THEN 'DURATION' ELSE 'HEALTH' END`);
  const saveSnapshot = db.prepare('INSERT OR REPLACE INTO snapshots (at, payload) VALUES (?, ?)');
  const prune = db.prepare('DELETE FROM snapshots WHERE at NOT IN (SELECT at FROM snapshots ORDER BY at DESC LIMIT 30)');
  const latest = db.prepare('SELECT payload FROM snapshots ORDER BY at DESC LIMIT 1');
  const list = db.prepare('SELECT date, sleep, hrv, rest FROM daily_manual ORDER BY date');
  const saveDay = db.prepare(`INSERT INTO daily_manual (date, sleep, hrv, rest) VALUES (?, ?, ?, ?)
    ON CONFLICT(date) DO UPDATE SET sleep=excluded.sleep, hrv=excluded.hrv, rest=excluded.rest`);
  const saveProfile = db.prepare('INSERT OR REPLACE INTO profile (id, nickname) VALUES (1, ?)');
  const upsertDay = db.prepare(`INSERT INTO garmin_days (date,sleep,hrv,rest,ready,strain,synced_at)
    VALUES (?,?,?,?,?,?,?) ON CONFLICT(date) DO UPDATE SET
    sleep=coalesce(excluded.sleep,garmin_days.sleep), hrv=coalesce(excluded.hrv,garmin_days.hrv),
    rest=coalesce(excluded.rest,garmin_days.rest), ready=coalesce(excluded.ready,garmin_days.ready),
    strain=coalesce(excluded.strain,garmin_days.strain), synced_at=excluded.synced_at`);
  const removeSessions = db.prepare('DELETE FROM garmin_sessions WHERE date BETWEEN ? AND ?');
  const insertSession = db.prepare('INSERT INTO garmin_sessions (date,ordinal,sport,payload) VALUES (?,?,?,?)');
  const upsertBattery = db.prepare(`INSERT INTO battery_history VALUES (?,?)
    ON CONFLICT(observed_at) DO UPDATE SET measurement=excluded.measurement`);
  function ingest(value) {
    for (const d of value.days) upsertDay.run(d.date, d.sleep ?? null, d.hrv ?? null, d.rest ?? null,
      d.ready ?? null, d.strain ?? null, value.at);
    // Uma lista recebida substitui as sessões do intervalo para evitar duplicatas.
    if (value.days.length) {
      removeSessions.run(value.days[0].date, value.today);
      const counts = new Map();
      for (const s of value.sessions) {
        const ordinal = counts.get(s.date) || 0;
        insertSession.run(s.date, ordinal, s.sport, JSON.stringify(s));
        counts.set(s.date, ordinal + 1);
      }
    }
    for (const b of value.battery) upsertBattery.run(b.observedAt, b.measurement);
  }
  function transaction(fn) {
    db.exec('BEGIN');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  // Migração aditiva: recupera o histórico dos snapshots existentes uma única vez.
  if (db.prepare('PRAGMA user_version').get().user_version < 1) {
    transaction(() => {
      for (const row of db.prepare('SELECT payload FROM snapshots ORDER BY at').all()) {
        const value = JSON.parse(row.payload);
        validate(value);
        ingest(value);
      }
      db.exec('PRAGMA user_version = 1');
    });
  }
  const goalSelect = `SELECT id,title,metric,sport,direction,target,start_date AS start,
    end_date AS end,archived,created_at AS createdAt,type,period,baseline,status_override AS statusOverride,
    coalesce(updated_at,created_at) AS updatedAt,coalesce(achieved_at,updated_at,created_at) AS achievedAt,
    pr_distance AS prDistance FROM goals`;
  const goalValues = g => [g.title,g.metric,g.sport,g.direction,g.target,g.start,g.end];
  const historyDays = db.prepare(`WITH dates AS (
    SELECT date FROM garmin_days WHERE date BETWEEN ? AND ?
    UNION SELECT date FROM daily_manual WHERE date BETWEEN ? AND ?
  ) SELECT dates.date, coalesce(g.sleep,m.sleep) AS sleep, coalesce(g.hrv,m.hrv) AS hrv,
    coalesce(g.rest,m.rest) AS rest FROM dates LEFT JOIN garmin_days g USING(date)
    LEFT JOIN daily_manual m USING(date) ORDER BY dates.date`);
  const historySessions = db.prepare('SELECT payload FROM garmin_sessions WHERE date BETWEEN ? AND ? ORDER BY date,ordinal');
  const collections=['profile','daily_manual','snapshots','garmin_days','garmin_sessions','battery_history',
    'goals','personal_records','pr_scans'];
  return {
    exportState() {
      return Object.fromEntries(collections.map(table=>[table,db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
    },
    importState(state) {
      if (path !== ':memory:') throw new Error('Importação permitida apenas em memória.');
      transaction(()=>{
        for (const table of collections) {
          const columns=db.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name);
          const insert=db.prepare('INSERT INTO '+table+' ('+columns.join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')');
          for (const row of state[table] || []) insert.run(...columns.map(c=>row[c] ?? null));
        }
      });
    },
    saveSnapshot(value) {
      validate(value);
      transaction(() => { saveSnapshot.run(value.at, JSON.stringify(value)); ingest(value); prune.run(); });
    },
    latest() { const row = latest.get(); return row ? JSON.parse(row.payload) : null; },
    listDays() { return list.all().map(row => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null))); },
    saveDay(day) { saveDay.run(day.date, day.sleep ?? null, day.hrv ?? null, day.rest ?? null); },
    profile() { return db.prepare('SELECT nickname FROM profile WHERE id = 1').get()?.nickname || ''; },
    saveProfile(name) { saveProfile.run(name); },
    history(start, end) {
      return { days: historyDays.all(start,end,start,end),
        sessions: historySessions.all(start,end).map(row => JSON.parse(row.payload)) };
    },
    goals() { return db.prepare(goalSelect + ' ORDER BY archived, end_date, id').all(); },
    saveGoal(goal, id) {
      const type=goal.type || ({distance:'DISTANCE',sessions:'FREQUENCY',minutes:'DURATION'}[goal.metric] || 'HEALTH');
      const now=new Date().toISOString();
      if (id == null) return Number(db.prepare(`INSERT INTO goals
        (title,metric,sport,direction,target,start_date,end_date,created_at,type,period,baseline,updated_at,pr_distance)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(...goalValues(goal),now,type,goal.period || 'custom',goal.baseline ?? null,now,goal.prDistance ?? null).lastInsertRowid);
      const result = db.prepare(`UPDATE goals SET title=?,metric=?,sport=?,direction=?,target=?,
        start_date=?,end_date=?,type=?,period=?,baseline=?,updated_at=?,pr_distance=? WHERE id=? AND archived=0`)
        .run(...goalValues(goal),type,goal.period || 'custom',goal.baseline ?? null,now,goal.prDistance ?? null,id);
      if (!result.changes) throw new Error('Meta ativa não encontrada.');
      return id;
    },
    archiveGoal(id, archived) {
      const result = db.prepare('UPDATE goals SET archived=?,updated_at=? WHERE id=?').run(archived ? 1 : 0,new Date().toISOString(),id);
      if (!result.changes) throw new Error('Meta não encontrada.');
    },
    achieveGoal(id) {
      const now=new Date().toISOString();
      const result=db.prepare("UPDATE goals SET status_override='achieved',achieved_at=?,updated_at=? WHERE id=? AND archived=0")
        .run(now,now,id);
      if (!result.changes) throw new Error('Meta não encontrada.');
    },
    prs() { return db.prepare('SELECT payload,discarded FROM personal_records').all()
      .map(r=>({...JSON.parse(r.payload),discarded:Boolean(r.discarded)})); },
    savePr(mark) {
      db.prepare(`INSERT INTO personal_records(id,payload,discarded) VALUES (?,?,?)
        ON CONFLICT(id) DO UPDATE SET payload=excluded.payload`)
        .run(mark.id,JSON.stringify(mark),mark.discarded ? 1 : 0);
    },
    discardPr(id) {
      const result=db.prepare('UPDATE personal_records SET discarded=1 WHERE id=?').run(id);
      if (!result.changes) throw new Error('Marca não encontrada.');
    },
    scanned(id) { return Boolean(db.prepare('SELECT 1 FROM pr_scans WHERE activity_id=?').get(id)); },
    markScanned(id) { db.prepare('INSERT OR REPLACE INTO pr_scans VALUES (?,?)').run(id,new Date().toISOString()); },
    saveScan(id,marks) {
      transaction(()=>{
        const save=db.prepare(`INSERT INTO personal_records(id,payload,discarded) VALUES (?,?,0)
          ON CONFLICT(id) DO UPDATE SET payload=excluded.payload`);
        for (const mark of marks) save.run(mark.id,JSON.stringify(mark));
        db.prepare('INSERT OR REPLACE INTO pr_scans VALUES (?,?)').run(id,new Date().toISOString());
      });
    },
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
