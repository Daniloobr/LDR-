import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import pg from 'pg';
import { openStore } from './store.js';
import { newId } from './crypto-utils.js';

const { Pool } = pg;

const USER_DATA_WRITE_METHODS = [
  'saveSnapshot',
  'saveDay',
  'saveProfile',
  'saveGoal',
  'archiveGoal',
  'achieveGoal',
  'savePr',
  'discardPr',
  'markScanned',
  'saveScan'
];

const USER_DATA_READ_METHODS = [
  'latest',
  'listDays',
  'profile',
  'history',
  'goals',
  'prs',
  'scanned',
  'exportState'
];

export function emptyUserPayload() {
  const s = openStore(':memory:');
  try { return s.exportState(); }
  finally { s.close(); }
}

export function normalizeUserPayload(payload) {
  const base = emptyUserPayload();
  if (!payload || typeof payload !== 'object') return base;
  const out = {};
  for (const key of Object.keys(base)) {
    out[key] = Array.isArray(payload[key]) ? payload[key] : [];
  }
  return out;
}

export function countUserPayload(payload) {
  const p = normalizeUserPayload(payload);
  const latestRow = p.snapshots?.length
    ? [...p.snapshots].sort((a, b) => String(a.at).localeCompare(String(b.at))).at(-1)
    : null;
  let latestSnap = null;
  if (latestRow?.payload) {
    try { latestSnap = JSON.parse(latestRow.payload); } catch {}
  }
  return {
    profile: p.profile.length,
    daily_manual: p.daily_manual.length,
    snapshots: p.snapshots.length,
    garmin_days: p.garmin_days.length,
    garmin_sessions: p.garmin_sessions.length,
    battery_history: p.battery_history.length,
    goals: p.goals.length,
    personal_records: p.personal_records.length,
    pr_scans: p.pr_scans.length,
    latest_days: latestSnap?.days?.length ?? 0,
    latest_sessions: latestSnap?.sessions?.length ?? 0,
    latest_battery: latestSnap?.battery?.length ?? 0
  };
}

function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    name: row.name,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
    emailVerified: Boolean(row.email_verified),
    status: row.status
  };
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    emailVerified: Boolean(user.emailVerified),
    status: user.status
  };
}

function mapSessionRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    tokenHash: row.token_hash,
    csrfToken: row.csrf_token,
    expiresAt: row.expires_at instanceof Date ? row.expires_at.toISOString() : row.expires_at,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    userAgent: row.user_agent || null,
    ip: row.ip || null
  };
}

function mapGarminRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    apiKeyEncrypted: row.api_key_encrypted,
    apiKeyLast4: row.api_key_last4,
    garminUserId: row.garmin_user_id || null,
    connectedAt: row.connected_at instanceof Date ? row.connected_at.toISOString() : row.connected_at,
    lastSyncAt: row.last_sync_at instanceof Date ? row.last_sync_at.toISOString() : (row.last_sync_at || null),
    status: row.status
  };
}

export function publicGarminStatus(cred) {
  if (!cred) {
    return {
      connected: false,
      status: 'disconnected',
      lastSyncAt: null,
      connectedAt: null,
      apiKeyMasked: null
    };
  }
  return {
    connected: cred.status === 'connected',
    status: cred.status,
    lastSyncAt: cred.lastSyncAt || null,
    connectedAt: cred.connectedAt || null,
    apiKeyMasked: cred.apiKeyLast4 ? '****' + cred.apiKeyLast4 : null
  };
}

function createUserStoreCache(adapter) {
  const handles = new Map();
  const queues = new Map();
  const shouldRefresh = () => Boolean(process.env.VERCEL);

  function enqueue(userId, fn) {
    const previous = queues.get(userId) || Promise.resolve();
    const next = previous.then(fn);
    const tail = next.then(() => {}, () => {});
    queues.set(userId, tail);
    tail.then(() => { if (queues.get(userId) === tail) queues.delete(userId); });
    return next;
  }

  async function fetchHandle(userId) {
    const row = await adapter.getUserData(userId);
    const payload = row ? normalizeUserPayload(row.payload) : emptyUserPayload();
    const revision = row ? Number(row.revision) : 0;
    const mirror = openStore(':memory:');
    try { mirror.importState(payload); }
    catch (error) {
      try { mirror.close(); } catch {}
      throw error;
    }
    return { mirror, revision };
  }

  function installHandle(userId, fresh) {
    const previous = handles.get(userId);
    handles.set(userId, fresh);
    if (previous) {
      try { previous.mirror.close(); } catch {}
    }
    return fresh;
  }

  async function ensureHandle(userId, forceRefresh) {
    const existing = handles.get(userId);
    if (existing && !forceRefresh) return existing;
    return installHandle(userId, await fetchHandle(userId));
  }

  function loadHandle(userId, forceRefresh = shouldRefresh()) {
    return enqueue(userId, () => ensureHandle(userId, forceRefresh));
  }

  function evictHandle(userId) {
    const old = handles.get(userId);
    if (old) {
      handles.delete(userId);
      try { old.mirror.close(); } catch {}
    }
  }

  function wrapUserStore(userId) {
    if (!userId || typeof userId !== 'string') throw new Error('userId obrigatório.');

    const api = {
      userId,
      async init() {
        if (handles.has(userId) && !shouldRefresh()) return api;
        await loadHandle(userId, shouldRefresh());
        return api;
      }
    };

    for (const method of USER_DATA_READ_METHODS) {
      api[method] = (...args) => {
        const handle = handles.get(userId);
        if (!handle) {
          const temp = openStore(':memory:');
          try { return temp[method](...args); }
          finally { temp.close(); }
        }
        return handle.mirror[method](...args);
      };
    }

    for (const method of USER_DATA_WRITE_METHODS) {
      api[method] = (...args) => enqueue(userId, async () => {
        const handle = await ensureHandle(userId, shouldRefresh());
        const candidate = openStore(':memory:');
        try {
          candidate.importState(handle.mirror.exportState());
          const result = candidate[method](...args);
          const nextPayload = candidate.exportState();
          const saved = await adapter.saveUserData(userId, nextPayload, handle.revision);
          installHandle(userId, { mirror: candidate, revision: saved.revision });
          return result;
        } catch (error) {
          try { candidate.close(); } catch {}
          throw error;
        }
      });
    }

    api.reload = () => loadHandle(userId, true);

    api.evict = () => enqueue(userId, async () => { evictHandle(userId); });

    return api;
  }

  return {
    async getUserStore(userId) {
      const store = wrapUserStore(userId);
      await store.init();
      return store;
    },
    evictUser(userId) {
      return enqueue(userId, async () => { evictHandle(userId); });
    },
    closeAll() {
      for (const h of handles.values()) {
        try { h.mirror.close(); } catch {}
      }
      handles.clear();
      queues.clear();
    }
  };
}

function attachSharedMethods(adapter, driverName) {
  const storeCache = createUserStoreCache(adapter);
  return {
    driver: driverName,
    ...adapter,
    getUserStore: storeCache.getUserStore,
    evictUser: storeCache.evictUser,
    async close() {
      storeCache.closeAll();
      await adapter.closeRaw();
    }
  };
}

export function openSqliteAuthDb(dbPath = process.env.LDR_AUTH_DB_PATH || process.env.LDR_DB_PATH || './data/ldr-auth.sqlite') {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended'))
    );
    CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      csrf_token TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      user_agent TEXT,
      ip TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions (expires_at);
    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_password_resets_user_id ON password_resets (user_id);
    CREATE TABLE IF NOT EXISTS garmin_credentials (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      api_key_encrypted TEXT NOT NULL,
      api_key_last4 TEXT NOT NULL,
      garmin_user_id TEXT,
      connected_at TEXT NOT NULL,
      last_sync_at TEXT,
      status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'expired', 'revoked'))
    );
    CREATE TABLE IF NOT EXISTS user_data (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      payload TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      event TEXT NOT NULL,
      ip TEXT,
      detail TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_log_user_id ON audit_log (user_id, created_at DESC);
  `);

  const adapter = {
    async healthCheck() {
      db.prepare('SELECT 1 AS ok').get();
      return { ok: true, driver: 'sqlite' };
    },
    async createUser({ id = newId(), email, passwordHash, name, emailVerified = false, status = 'active' }) {
      const now = new Date().toISOString();
      try {
        db.prepare(`
          INSERT INTO users (id, email, password_hash, name, created_at, updated_at, email_verified, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(id, email, passwordHash, name, now, now, emailVerified ? 1 : 0, status);
      } catch (err) {
        if (String(err.message || '').includes('UNIQUE')) {
          const dup = new Error('E-mail já cadastrado.');
          dup.code = 'EMAIL_EXISTS';
          throw dup;
        }
        throw err;
      }
      const empty = JSON.stringify(emptyUserPayload());
      db.prepare('INSERT OR IGNORE INTO user_data (user_id, payload, revision, updated_at) VALUES (?, ?, 0, ?)')
        .run(id, empty, now);
      return mapUserRow(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
    },
    async findUserByEmail(email) {
      return mapUserRow(db.prepare('SELECT * FROM users WHERE email = ?').get(email));
    },
    async findUserById(id) {
      return mapUserRow(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
    },
    async updateUserPassword(userId, passwordHash) {
      const now = new Date().toISOString();
      const res = db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
        .run(passwordHash, now, userId);
      return res.changes > 0;
    },
    async createSession({ userId, tokenHash, csrfToken, expiresAt, userAgent = null, ip = null }) {
      const id = newId();
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO sessions (id, user_id, token_hash, csrf_token, expires_at, created_at, user_agent, ip)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, userId, tokenHash, csrfToken, expiresAt, now, userAgent, ip);
      return mapSessionRow(db.prepare('SELECT * FROM sessions WHERE id = ?').get(id));
    },
    async findSessionByTokenHash(tokenHash) {
      const row = db.prepare(`
        SELECT s.*, u.email AS u_email, u.name AS u_name, u.created_at AS u_created_at,
               u.updated_at AS u_updated_at, u.email_verified AS u_email_verified, u.status AS u_status
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
      `).get(tokenHash);
      if (!row) return null;
      if (Date.parse(row.expires_at) <= Date.now()) {
        db.prepare('DELETE FROM sessions WHERE id = ?').run(row.id);
        return null;
      }
      if (row.u_status !== 'active') return null;
      return {
        session: mapSessionRow(row),
        user: {
          id: row.user_id,
          email: row.u_email,
          name: row.u_name,
          createdAt: row.u_created_at,
          updatedAt: row.u_updated_at,
          emailVerified: Boolean(row.u_email_verified),
          status: row.u_status
        }
      };
    },
    async deleteSessionByTokenHash(tokenHash) {
      const res = db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return res.changes > 0;
    },
    async deleteAllUserSessions(userId) {
      const res = db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
      return res.changes;
    },
    async pruneExpiredSessions() {
      db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
    },
    async createPasswordReset({ userId, tokenHash, expiresAt }) {
      const id = newId();
      const now = new Date().toISOString();
      db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(userId);
      db.prepare(`
        INSERT INTO password_resets (id, user_id, token_hash, expires_at, used_at, created_at)
        VALUES (?, ?, ?, ?, NULL, ?)
      `).run(id, userId, tokenHash, expiresAt, now);
      return { id, userId, expiresAt, createdAt: now };
    },
    async consumePasswordReset(tokenHash) {
      const row = db.prepare('SELECT * FROM password_resets WHERE token_hash = ?').get(tokenHash);
      if (!row || row.used_at || Date.parse(row.expires_at) <= Date.now()) return null;
      const now = new Date().toISOString();
      const res = db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ? AND used_at IS NULL')
        .run(now, row.id);
      if (!res.changes) return null;
      return { id: row.id, userId: row.user_id };
    },
    async upsertGarminCredentials({ userId, apiKeyEncrypted, apiKeyLast4, garminUserId = null, status = 'connected' }) {
      const now = new Date().toISOString();
      const existing = db.prepare('SELECT id FROM garmin_credentials WHERE user_id = ?').get(userId);
      if (existing) {
        db.prepare(`
          UPDATE garmin_credentials
          SET api_key_encrypted = ?, api_key_last4 = ?, garmin_user_id = ?, connected_at = ?, status = ?
          WHERE user_id = ?
        `).run(apiKeyEncrypted, apiKeyLast4, garminUserId, now, status, userId);
      } else {
        db.prepare(`
          INSERT INTO garmin_credentials (id, user_id, api_key_encrypted, api_key_last4, garmin_user_id, connected_at, last_sync_at, status)
          VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
        `).run(newId(), userId, apiKeyEncrypted, apiKeyLast4, garminUserId, now, status);
      }
      return mapGarminRow(db.prepare('SELECT * FROM garmin_credentials WHERE user_id = ?').get(userId));
    },
    async getGarminCredentials(userId) {
      return mapGarminRow(db.prepare('SELECT * FROM garmin_credentials WHERE user_id = ?').get(userId));
    },
    async updateGarminStatus(userId, status, lastSyncAt = undefined) {
      if (lastSyncAt !== undefined) {
        db.prepare('UPDATE garmin_credentials SET status = ?, last_sync_at = ? WHERE user_id = ?')
          .run(status, lastSyncAt, userId);
      } else {
        db.prepare('UPDATE garmin_credentials SET status = ? WHERE user_id = ?')
          .run(status, userId);
      }
      return mapGarminRow(db.prepare('SELECT * FROM garmin_credentials WHERE user_id = ?').get(userId));
    },
    async deleteGarminCredentials(userId) {
      const res = db.prepare('DELETE FROM garmin_credentials WHERE user_id = ?').run(userId);
      return res.changes > 0;
    },
    async getUserData(userId) {
      const row = db.prepare('SELECT user_id, payload, revision, updated_at FROM user_data WHERE user_id = ?').get(userId);
      if (!row) return null;
      return {
        userId: row.user_id,
        payload: normalizeUserPayload(JSON.parse(row.payload)),
        revision: Number(row.revision),
        updatedAt: row.updated_at
      };
    },
    async saveUserData(userId, payload, expectedRevision = null) {
      const now = new Date().toISOString();
      const serialized = JSON.stringify(normalizeUserPayload(payload));
      const existing = db.prepare('SELECT revision FROM user_data WHERE user_id = ?').get(userId);
      if (!existing) {
        db.prepare('INSERT INTO user_data (user_id, payload, revision, updated_at) VALUES (?, ?, 0, ?)')
          .run(userId, serialized, now);
        return { userId, revision: 0, updatedAt: now };
      }
      const nextRev = Number(existing.revision) + 1;
      if (expectedRevision !== null) {
        const res = db.prepare('UPDATE user_data SET payload = ?, revision = ?, updated_at = ? WHERE user_id = ? AND revision = ?')
          .run(serialized, nextRev, now, userId, expectedRevision);
        if (!res.changes) {
          const err = new Error('Conflito de concorrência ao salvar dados do usuário.');
          err.code = 'CONFLICT';
          throw err;
        }
      } else {
        db.prepare('UPDATE user_data SET payload = ?, revision = ?, updated_at = ? WHERE user_id = ?')
          .run(serialized, nextRev, now, userId);
      }
      return { userId, revision: nextRev, updatedAt: now };
    },
    async logAudit({ userId = null, event, ip = null, detail = null }) {
      const id = newId();
      const now = new Date().toISOString();
      db.prepare('INSERT INTO audit_log (id, user_id, event, ip, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, userId, event, ip, detail ? JSON.stringify(detail) : null, now);
      return id;
    },
    async listAuditLogs(userId = null, limit = 50) {
      const rows = userId
        ? db.prepare('SELECT * FROM audit_log WHERE user_id = ? ORDER BY created_at DESC LIMIT ?').all(userId, limit)
        : db.prepare('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ?').all(limit);
      return rows.map(r => ({
        id: r.id,
        userId: r.user_id,
        event: r.event,
        ip: r.ip,
        detail: r.detail ? JSON.parse(r.detail) : null,
        createdAt: r.created_at
      }));
    },
    async closeRaw() {
      db.close();
    }
  };

  return attachSharedMethods(adapter, 'sqlite');
}

export async function openPostgresAuthDb(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('Configure DATABASE_URL para conectar ao PostgreSQL/Supabase.');
  const useSsl = !/localhost|127\.0\.0\.1/.test(connectionString);
  const pool = new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: true } : false,
    max: 10
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.users (
      id uuid PRIMARY KEY,
      email text NOT NULL UNIQUE,
      password_hash text NOT NULL,
      name text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      email_verified boolean NOT NULL DEFAULT false,
      status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended'))
    );
    CREATE TABLE IF NOT EXISTS public.sessions (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      token_hash text NOT NULL UNIQUE,
      csrf_token text NOT NULL,
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      user_agent text,
      ip text
    );
    CREATE TABLE IF NOT EXISTS public.password_resets (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      token_hash text NOT NULL UNIQUE,
      expires_at timestamptz NOT NULL,
      used_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS public.garmin_credentials (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
      api_key_encrypted text NOT NULL,
      api_key_last4 text NOT NULL,
      garmin_user_id text,
      connected_at timestamptz NOT NULL DEFAULT now(),
      last_sync_at timestamptz,
      status text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'expired', 'revoked'))
    );
    CREATE TABLE IF NOT EXISTS public.user_data (
      user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
      payload jsonb NOT NULL,
      revision bigint NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS public.audit_log (
      id uuid PRIMARY KEY,
      user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
      event text NOT NULL,
      ip text,
      detail jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  const adapter = {
    async healthCheck() {
      await pool.query('SELECT 1 AS ok');
      return { ok: true, driver: 'postgres' };
    },
    async createUser({ id = newId(), email, passwordHash, name, emailVerified = false, status = 'active' }) {
      const now = new Date().toISOString();
      let res;
      try {
        res = await pool.query(
          `INSERT INTO public.users (id, email, password_hash, name, created_at, updated_at, email_verified, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
          [id, email, passwordHash, name, now, now, Boolean(emailVerified), status]
        );
      } catch (err) {
        if (err.code === '23505') {
          const dup = new Error('E-mail já cadastrado.');
          dup.code = 'EMAIL_EXISTS';
          throw dup;
        }
        throw err;
      }
      await pool.query(
        `INSERT INTO public.user_data (user_id, payload, revision, updated_at)
         VALUES ($1, $2::jsonb, 0, $3) ON CONFLICT (user_id) DO NOTHING`,
        [id, JSON.stringify(emptyUserPayload()), now]
      );
      return mapUserRow(res.rows[0]);
    },
    async findUserByEmail(email) {
      const res = await pool.query('SELECT * FROM public.users WHERE email = $1', [email]);
      return mapUserRow(res.rows[0]);
    },
    async findUserById(id) {
      const res = await pool.query('SELECT * FROM public.users WHERE id = $1', [id]);
      return mapUserRow(res.rows[0]);
    },
    async updateUserPassword(userId, passwordHash) {
      const res = await pool.query(
        'UPDATE public.users SET password_hash = $1, updated_at = now() WHERE id = $2',
        [passwordHash, userId]
      );
      return res.rowCount > 0;
    },
    async createSession({ userId, tokenHash, csrfToken, expiresAt, userAgent = null, ip = null }) {
      const id = newId();
      const res = await pool.query(
        `INSERT INTO public.sessions (id, user_id, token_hash, csrf_token, expires_at, created_at, user_agent, ip)
         VALUES ($1,$2,$3,$4,$5,now(),$6,$7) RETURNING *`,
        [id, userId, tokenHash, csrfToken, expiresAt, userAgent, ip]
      );
      return mapSessionRow(res.rows[0]);
    },
    async findSessionByTokenHash(tokenHash) {
      const res = await pool.query(
        `SELECT s.*, u.email AS u_email, u.name AS u_name, u.created_at AS u_created_at,
                u.updated_at AS u_updated_at, u.email_verified AS u_email_verified, u.status AS u_status
         FROM public.sessions s
         JOIN public.users u ON u.id = s.user_id
         WHERE s.token_hash = $1`,
        [tokenHash]
      );
      const row = res.rows[0];
      if (!row) return null;
      if (new Date(row.expires_at).getTime() <= Date.now()) {
        await pool.query('DELETE FROM public.sessions WHERE id = $1', [row.id]);
        return null;
      }
      if (row.u_status !== 'active') return null;
      return {
        session: mapSessionRow(row),
        user: {
          id: row.user_id,
          email: row.u_email,
          name: row.u_name,
          createdAt: row.u_created_at instanceof Date ? row.u_created_at.toISOString() : row.u_created_at,
          updatedAt: row.u_updated_at instanceof Date ? row.u_updated_at.toISOString() : row.u_updated_at,
          emailVerified: Boolean(row.u_email_verified),
          status: row.u_status
        }
      };
    },
    async deleteSessionByTokenHash(tokenHash) {
      const res = await pool.query('DELETE FROM public.sessions WHERE token_hash = $1', [tokenHash]);
      return res.rowCount > 0;
    },
    async deleteAllUserSessions(userId) {
      const res = await pool.query('DELETE FROM public.sessions WHERE user_id = $1', [userId]);
      return res.rowCount;
    },
    async pruneExpiredSessions() {
      await pool.query('DELETE FROM public.sessions WHERE expires_at <= now()');
    },
    async createPasswordReset({ userId, tokenHash, expiresAt }) {
      const id = newId();
      await pool.query('DELETE FROM public.password_resets WHERE user_id = $1 AND used_at IS NULL', [userId]);
      const res = await pool.query(
        `INSERT INTO public.password_resets (id, user_id, token_hash, expires_at, used_at, created_at)
         VALUES ($1,$2,$3,$4,NULL,now()) RETURNING id, user_id, expires_at, created_at`,
        [id, userId, tokenHash, expiresAt]
      );
      const r = res.rows[0];
      return {
        id: r.id,
        userId: r.user_id,
        expiresAt: r.expires_at instanceof Date ? r.expires_at.toISOString() : r.expires_at,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at
      };
    },
    async consumePasswordReset(tokenHash) {
      const res = await pool.query(
        `UPDATE public.password_resets
         SET used_at = now()
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
         RETURNING id, user_id`,
        [tokenHash]
      );
      const row = res.rows[0];
      return row ? { id: row.id, userId: row.user_id } : null;
    },
    async upsertGarminCredentials({ userId, apiKeyEncrypted, apiKeyLast4, garminUserId = null, status = 'connected' }) {
      const res = await pool.query(
        `INSERT INTO public.garmin_credentials (id, user_id, api_key_encrypted, api_key_last4, garmin_user_id, connected_at, last_sync_at, status)
         VALUES ($1,$2,$3,$4,$5,now(),NULL,$6)
         ON CONFLICT (user_id) DO UPDATE SET
           api_key_encrypted = EXCLUDED.api_key_encrypted,
           api_key_last4 = EXCLUDED.api_key_last4,
           garmin_user_id = EXCLUDED.garmin_user_id,
           connected_at = now(),
           status = EXCLUDED.status
         RETURNING *`,
        [newId(), userId, apiKeyEncrypted, apiKeyLast4, garminUserId, status]
      );
      return mapGarminRow(res.rows[0]);
    },
    async getGarminCredentials(userId) {
      const res = await pool.query('SELECT * FROM public.garmin_credentials WHERE user_id = $1', [userId]);
      return mapGarminRow(res.rows[0]);
    },
    async updateGarminStatus(userId, status, lastSyncAt = undefined) {
      const res = lastSyncAt !== undefined
        ? await pool.query(
          'UPDATE public.garmin_credentials SET status = $1, last_sync_at = $2 WHERE user_id = $3 RETURNING *',
          [status, lastSyncAt, userId]
        )
        : await pool.query(
          'UPDATE public.garmin_credentials SET status = $1 WHERE user_id = $2 RETURNING *',
          [status, userId]
        );
      return mapGarminRow(res.rows[0]);
    },
    async deleteGarminCredentials(userId) {
      const res = await pool.query('DELETE FROM public.garmin_credentials WHERE user_id = $1', [userId]);
      return res.rowCount > 0;
    },
    async getUserData(userId) {
      const res = await pool.query('SELECT * FROM public.user_data WHERE user_id = $1', [userId]);
      const row = res.rows[0];
      if (!row) return null;
      return {
        userId: row.user_id,
        payload: normalizeUserPayload(row.payload),
        revision: Number(row.revision),
        updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at
      };
    },
    async saveUserData(userId, payload, expectedRevision = null) {
      const now = new Date().toISOString();
      const serialized = JSON.stringify(normalizeUserPayload(payload));
      if (expectedRevision === null) {
        const res = await pool.query(
          `INSERT INTO public.user_data (user_id, payload, revision, updated_at)
           VALUES ($1, $2::jsonb, 0, $3)
           ON CONFLICT (user_id) DO UPDATE SET
             payload = EXCLUDED.payload,
             revision = public.user_data.revision + 1,
             updated_at = EXCLUDED.updated_at
           RETURNING revision, updated_at`,
          [userId, serialized, now]
        );
        return {
          userId,
          revision: Number(res.rows[0].revision),
          updatedAt: res.rows[0].updated_at instanceof Date ? res.rows[0].updated_at.toISOString() : res.rows[0].updated_at
        };
      }
      const existing = await pool.query('SELECT revision FROM public.user_data WHERE user_id = $1', [userId]);
      if (!existing.rows.length) {
        const res = await pool.query(
          'INSERT INTO public.user_data (user_id, payload, revision, updated_at) VALUES ($1,$2::jsonb,0,$3) RETURNING revision, updated_at',
          [userId, serialized, now]
        );
        return { userId, revision: Number(res.rows[0].revision), updatedAt: now };
      }
      const res = await pool.query(
        `UPDATE public.user_data SET payload = $1::jsonb, revision = revision + 1, updated_at = $2
         WHERE user_id = $3 AND revision = $4 RETURNING revision, updated_at`,
        [serialized, now, userId, expectedRevision]
      );
      if (!res.rows.length) {
        const err = new Error('Conflito de concorrência ao salvar dados do usuário.');
        err.code = 'CONFLICT';
        throw err;
      }
      return {
        userId,
        revision: Number(res.rows[0].revision),
        updatedAt: res.rows[0].updated_at instanceof Date ? res.rows[0].updated_at.toISOString() : res.rows[0].updated_at
      };
    },
    async logAudit({ userId = null, event, ip = null, detail = null }) {
      const id = newId();
      await pool.query(
        'INSERT INTO public.audit_log (id, user_id, event, ip, detail, created_at) VALUES ($1,$2,$3,$4,$5::jsonb,now())',
        [id, userId, event, ip, detail ? JSON.stringify(detail) : null]
      );
      return id;
    },
    async listAuditLogs(userId = null, limit = 50) {
      const res = userId
        ? await pool.query('SELECT * FROM public.audit_log WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2', [userId, limit])
        : await pool.query('SELECT * FROM public.audit_log ORDER BY created_at DESC LIMIT $1', [limit]);
      return res.rows.map(r => ({
        id: r.id,
        userId: r.user_id,
        event: r.event,
        ip: r.ip,
        detail: r.detail || null,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at
      }));
    },
    async closeRaw() {
      await pool.end();
    }
  };

  return attachSharedMethods(adapter, 'postgres');
}

export async function openSupabaseRestAuthDb({ url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY } = {}) {
  if (!url || !key) throw new Error('Configure SUPABASE_URL e SUPABASE_SECRET_KEY.');
  const origin = new URL(url).origin;
  async function rest(table, method, query = '', body, prefer) {
    const headers = {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {})
    };
    const response = await fetch(`${origin}/rest/v1/${table}${query}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      if (response.status === 409 && text.includes('23505')) {
        const dup = new Error('E-mail já cadastrado.');
        dup.code = 'EMAIL_EXISTS';
        throw dup;
      }
      const err = new Error(`Supabase indisponível (${response.status}).`);
      err.status = response.status;
      throw err;
    }
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  const adapter = {
    async healthCheck() {
      await rest('users', 'GET', '?select=id&limit=0');
      return { ok: true, driver: 'supabase-rest' };
    },
    async createUser({ id = newId(), email, passwordHash, name, emailVerified = false, status = 'active' }) {
      const now = new Date().toISOString();
      const rows = await rest('users', 'POST', '', {
        id, email, password_hash: passwordHash, name,
        created_at: now, updated_at: now, email_verified: Boolean(emailVerified), status
      }, 'return=representation');
      await rest('user_data', 'POST', '?on_conflict=user_id', {
        user_id: id, payload: emptyUserPayload(), revision: 0, updated_at: now
      }, 'resolution=ignore-duplicates,return=minimal');
      return mapUserRow(rows?.[0]);
    },
    async findUserByEmail(email) {
      const rows = await rest('users', 'GET', `?email=eq.${encodeURIComponent(email)}&limit=1`);
      return mapUserRow(rows?.[0]);
    },
    async findUserById(id) {
      const rows = await rest('users', 'GET', `?id=eq.${encodeURIComponent(id)}&limit=1`);
      return mapUserRow(rows?.[0]);
    },
    async updateUserPassword(userId, passwordHash) {
      const rows = await rest('users', 'PATCH', `?id=eq.${encodeURIComponent(userId)}`, {
        password_hash: passwordHash, updated_at: new Date().toISOString()
      }, 'return=representation');
      return Boolean(rows?.length);
    },
    async createSession({ userId, tokenHash, csrfToken, expiresAt, userAgent = null, ip = null }) {
      const rows = await rest('sessions', 'POST', '', {
        id: newId(), user_id: userId, token_hash: tokenHash, csrf_token: csrfToken,
        expires_at: expiresAt, created_at: new Date().toISOString(), user_agent: userAgent, ip
      }, 'return=representation');
      return mapSessionRow(rows?.[0]);
    },
    async findSessionByTokenHash(tokenHash) {
      const rows = await rest('sessions', 'GET', `?token_hash=eq.${encodeURIComponent(tokenHash)}&limit=1`);
      const sRow = rows?.[0];
      if (!sRow) return null;
      if (Date.parse(sRow.expires_at) <= Date.now()) {
        await rest('sessions', 'DELETE', `?id=eq.${encodeURIComponent(sRow.id)}`);
        return null;
      }
      const user = await adapter.findUserById(sRow.user_id);
      if (!user || user.status !== 'active') return null;
      return { session: mapSessionRow(sRow), user: publicUser(user) };
    },
    async deleteSessionByTokenHash(tokenHash) {
      const rows = await rest('sessions', 'DELETE', `?token_hash=eq.${encodeURIComponent(tokenHash)}`, undefined, 'return=representation');
      return Boolean(rows?.length);
    },
    async deleteAllUserSessions(userId) {
      const rows = await rest('sessions', 'DELETE', `?user_id=eq.${encodeURIComponent(userId)}`, undefined, 'return=representation');
      return rows?.length || 0;
    },
    async pruneExpiredSessions() {
      await rest('sessions', 'DELETE', `?expires_at=lte.${encodeURIComponent(new Date().toISOString())}`);
    },
    async createPasswordReset({ userId, tokenHash, expiresAt }) {
      await rest('password_resets', 'DELETE', `?user_id=eq.${encodeURIComponent(userId)}&used_at=is.null`);
      const rows = await rest('password_resets', 'POST', '', {
        id: newId(), user_id: userId, token_hash: tokenHash, expires_at: expiresAt, used_at: null,
        created_at: new Date().toISOString()
      }, 'return=representation');
      const r = rows?.[0];
      return { id: r.id, userId: r.user_id, expiresAt: r.expires_at, createdAt: r.created_at };
    },
    async consumePasswordReset(tokenHash) {
      const now = new Date().toISOString();
      const rows = await rest(
        'password_resets',
        'PATCH',
        `?token_hash=eq.${encodeURIComponent(tokenHash)}&used_at=is.null&expires_at=gt.${encodeURIComponent(now)}`,
        { used_at: now },
        'return=representation'
      );
      const row = rows?.[0];
      return row ? { id: row.id, userId: row.user_id } : null;
    },
    async upsertGarminCredentials({ userId, apiKeyEncrypted, apiKeyLast4, garminUserId = null, status = 'connected' }) {
      const now = new Date().toISOString();
      const existing = await adapter.getGarminCredentials(userId);
      if (existing) {
        const rows = await rest('garmin_credentials', 'PATCH', `?user_id=eq.${encodeURIComponent(userId)}`, {
          api_key_encrypted: apiKeyEncrypted, api_key_last4: apiKeyLast4, garmin_user_id: garminUserId,
          connected_at: now, status
        }, 'return=representation');
        return mapGarminRow(rows?.[0]);
      }
      const rows = await rest('garmin_credentials', 'POST', '', {
        id: newId(), user_id: userId, api_key_encrypted: apiKeyEncrypted, api_key_last4: apiKeyLast4,
        garmin_user_id: garminUserId, connected_at: now, last_sync_at: null, status
      }, 'return=representation');
      return mapGarminRow(rows?.[0]);
    },
    async getGarminCredentials(userId) {
      const rows = await rest('garmin_credentials', 'GET', `?user_id=eq.${encodeURIComponent(userId)}&limit=1`);
      return mapGarminRow(rows?.[0]);
    },
    async updateGarminStatus(userId, status, lastSyncAt = undefined) {
      const body = lastSyncAt !== undefined ? { status, last_sync_at: lastSyncAt } : { status };
      const rows = await rest('garmin_credentials', 'PATCH', `?user_id=eq.${encodeURIComponent(userId)}`, body, 'return=representation');
      return mapGarminRow(rows?.[0]);
    },
    async deleteGarminCredentials(userId) {
      const rows = await rest('garmin_credentials', 'DELETE', `?user_id=eq.${encodeURIComponent(userId)}`, undefined, 'return=representation');
      return Boolean(rows?.length);
    },
    async getUserData(userId) {
      const rows = await rest('user_data', 'GET', `?user_id=eq.${encodeURIComponent(userId)}&limit=1`);
      const row = rows?.[0];
      if (!row) return null;
      return {
        userId: row.user_id,
        payload: normalizeUserPayload(row.payload),
        revision: Number(row.revision),
        updatedAt: row.updated_at
      };
    },
    async saveUserData(userId, payload, expectedRevision = null) {
      const now = new Date().toISOString();
      const norm = normalizeUserPayload(payload);
      const existing = await adapter.getUserData(userId);
      if (!existing) {
        await rest('user_data', 'POST', '', { user_id: userId, payload: norm, revision: 0, updated_at: now }, 'return=minimal');
        return { userId, revision: 0, updatedAt: now };
      }
      const nextRev = existing.revision + 1;
      const query = expectedRevision !== null
        ? `?user_id=eq.${encodeURIComponent(userId)}&revision=eq.${expectedRevision}`
        : `?user_id=eq.${encodeURIComponent(userId)}`;
      const rows = await rest('user_data', 'PATCH', query, { payload: norm, revision: nextRev, updated_at: now }, 'return=representation');
      if (!rows?.length) {
        const err = new Error('Conflito de concorrência ao salvar dados do usuário.');
        err.code = 'CONFLICT';
        throw err;
      }
      return { userId, revision: Number(rows[0].revision), updatedAt: rows[0].updated_at };
    },
    async logAudit({ userId = null, event, ip = null, detail = null }) {
      const id = newId();
      await rest('audit_log', 'POST', '', {
        id, user_id: userId, event, ip, detail, created_at: new Date().toISOString()
      }, 'return=minimal');
      return id;
    },
    async listAuditLogs(userId = null, limit = 50) {
      const filter = userId ? `user_id=eq.${encodeURIComponent(userId)}&` : '';
      const rows = await rest('audit_log', 'GET', `?${filter}order=created_at.desc&limit=${Math.min(200, Number(limit) || 50)}`);
      return (rows || []).map(r => ({
        id: r.id, userId: r.user_id, event: r.event, ip: r.ip, detail: r.detail, createdAt: r.created_at
      }));
    },
    async closeRaw() {}
  };

  return attachSharedMethods(adapter, 'supabase-rest');
}

export async function openAuthDb(env = process.env) {
  const mode = (env.LDR_AUTH_STORE || env.LDR_STORE || '').toLowerCase();
  if (mode === 'postgres' || (!mode && env.DATABASE_URL)) {
    return openPostgresAuthDb(env.DATABASE_URL);
  }
  if (mode === 'supabase' || (!mode && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)) {
    return openSupabaseRestAuthDb({ url: env.SUPABASE_URL, key: env.SUPABASE_SECRET_KEY });
  }
  if (env.VERCEL || env.NODE_ENV === 'production') {
    throw new Error('Configure SUPABASE_URL e SUPABASE_SECRET_KEY (ou DATABASE_URL) no ambiente de produção.');
  }
  if (mode === 'sqlite' || !mode) {
    return openSqliteAuthDb(env.LDR_AUTH_DB_PATH || (env.LDR_DB_PATH === ':memory:' ? ':memory:' : './data/ldr-auth.sqlite'));
  }
  throw new Error(`LDR_AUTH_STORE inválido: ${mode}. Use sqlite, postgres ou supabase.`);
}
