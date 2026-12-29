import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { prepareLocalMigration } from '../migration-local.js';
import { openAuthDb, countUserPayload, emptyUserPayload, normalizeUserPayload } from '../auth-db.js';
import { encryptSecret, hashPassword, maskSecret } from '../crypto-utils.js';
import { normalizeEmail, isValidEmail, validatePasswordStrength, sanitizeName } from '../security.js';
import { validate } from '../schema.js';
import { openStore } from '../store.js';

const canonical = x => Array.isArray(x)
  ? x.map(canonical)
  : (x && typeof x === 'object'
    ? Object.fromEntries(Object.keys(x).sort().map(k => [k, canonical(x[k])]))
    : x);
const equal = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

async function promptValue(question, fallback = '') {
  if (!stdin.isTTY) return fallback;
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    const answer = (await rl.question(question)).trim();
    return answer || fallback;
  } finally {
    rl.close();
  }
}

function loadLegacyPayload({ sqlitePath, jsonPath }) {
  if (sqlitePath && existsSync(sqlitePath)) {
    const { backup, payload } = prepareLocalMigration(sqlitePath);
    return { source: 'sqlite', path: sqlitePath, backup, payload: normalizeUserPayload(payload) };
  }
  if (jsonPath && existsSync(jsonPath)) {
    const parsed = JSON.parse(readFileSync(jsonPath, 'utf8'));
    validate(parsed);
    const mem = openStore(':memory:');
    try {
      mem.saveSnapshot(parsed);
      return { source: 'dados.json', path: jsonPath, backup: null, payload: normalizeUserPayload(mem.exportState()) };
    } finally { mem.close(); }
  }
  return { source: 'empty', path: null, backup: null, payload: emptyUserPayload() };
}

function backupAuthDbIfSqlite(authDbPath) {
  if (!authDbPath || authDbPath === ':memory:' || !existsSync(authDbPath)) return null;
  const dir = join(dirname(resolve(authDbPath)), 'backups');
  mkdirSync(dir, { recursive: true });
  const target = join(dir, 'pre-auth-migracao-' + new Date().toISOString().replace(/[:.]/g, '-') + '.sqlite');
  const db = new DatabaseSync(authDbPath, { readOnly: true });
  try { db.prepare('VACUUM INTO ?').run(target); }
  finally { db.close(); }
  return target;
}

export async function runMigration(options = {}) {
  const env = options.env || process.env;
  const dryRun = Boolean(options.dryRun);
  const sqlitePath = options.sqlitePath ?? (env.LDR_LEGACY_DB_PATH || env.LDR_DB_PATH || './data/ldr.sqlite');
  const jsonPath = options.jsonPath ?? (env.LDR_LEGACY_JSON_PATH || './dados.json');
  const garminKey = (options.garminKey ?? (env.GARMIN_API_KEY || env.GARMIN_PERSONAL_API_KEY || '')).trim();

  const legacy = loadLegacyPayload({ sqlitePath, jsonPath });
  const sourceCounts = countUserPayload(legacy.payload);

  if (dryRun) {
    return {
      dryRun: true,
      source: legacy.source,
      backup: legacy.backup,
      counts: sourceCounts,
      hasGarminKey: Boolean(garminKey)
    };
  }

  let adminEmail = normalizeEmail(options.adminEmail ?? env.ADMIN_EMAIL ?? '');
  let adminPassword = options.adminPassword ?? env.ADMIN_PASSWORD ?? '';
  let adminName = sanitizeName(options.adminName ?? env.ADMIN_NAME ?? 'Administrador');

  if (!adminEmail) adminEmail = normalizeEmail(await promptValue('E-mail do administrador: '));
  if (!adminPassword) adminPassword = await promptValue('Senha do administrador (mín. 8 chars, letra + número): ');
  if (!adminName) adminName = 'Administrador';

  if (!isValidEmail(adminEmail)) throw new Error('ADMIN_EMAIL inválido.');
  const pwErr = validatePasswordStrength(adminPassword);
  if (pwErr) throw new Error('ADMIN_PASSWORD inválida: ' + pwErr);

  const authStoreMode = (env.LDR_AUTH_STORE || env.LDR_STORE || '').toLowerCase();
  const authBackup = (!authStoreMode || authStoreMode === 'sqlite')
    ? backupAuthDbIfSqlite(env.LDR_AUTH_DB_PATH || './data/ldr-auth.sqlite')
    : null;

  const authDb = options.authDb || await openAuthDb(env);
  const shouldClose = !options.authDb;

  try {
    let admin = await authDb.findUserByEmail(adminEmail);
    let adminCreated = false;
    if (!admin) {
      const passwordHash = await hashPassword(adminPassword);
      admin = await authDb.createUser({
        email: adminEmail,
        passwordHash,
        name: adminName,
        emailVerified: true,
        status: 'active'
      });
      adminCreated = true;
    }

    let garminMigrated = false;
    if (garminKey) {
      const existingCred = await authDb.getGarminCredentials(admin.id);
      if (!existingCred || options.updateGarmin) {
        const encrypted = encryptSecret(garminKey, env);
        await authDb.upsertGarminCredentials({
          userId: admin.id,
          apiKeyEncrypted: encrypted,
          apiKeyLast4: garminKey.slice(-4),
          garminUserId: null,
          status: 'connected'
        });
        garminMigrated = true;
      }
    }

    const currentData = await authDb.getUserData(admin.id);
    const currentCounts = currentData ? countUserPayload(currentData.payload) : null;
    const isCurrentEmpty = !currentData || Object.values(currentCounts).every(v => v === 0);

    let dataStatus = 'unchanged';
    if (legacy.source !== 'empty') {
      if (isCurrentEmpty) {
        await authDb.saveUserData(admin.id, legacy.payload);
        dataStatus = 'migrated';
      } else if (equal(currentData.payload, legacy.payload)) {
        dataStatus = 'already_migrated';
      } else if (options.force) {
        await authDb.saveUserData(admin.id, legacy.payload);
        dataStatus = 'overwritten';
      } else {
        throw new Error('O usuário admin já possui dados diferentes dos dados legados. Use --force para sobrescrever.');
      }
    }

    const verified = await authDb.getUserData(admin.id);
    const targetCounts = countUserPayload(verified?.payload || emptyUserPayload());

    if (legacy.source !== 'empty' && dataStatus !== 'unchanged') {
      for (const field of ['garmin_days', 'garmin_sessions', 'battery_history', 'goals', 'snapshots', 'daily_manual', 'personal_records', 'pr_scans', 'latest_days', 'latest_sessions', 'latest_battery']) {
        if (targetCounts[field] !== sourceCounts[field]) {
          throw new Error(`Validação falhou na contagem de ${field}: origem=${sourceCounts[field]}, destino=${targetCounts[field]}.`);
        }
      }
    }

    await authDb.logAudit({
      userId: admin.id,
      event: 'migration_completed',
      ip: 'cli',
      detail: {
        source: legacy.source,
        dataStatus,
        adminCreated,
        garminMigrated,
        garminMasked: garminKey ? maskSecret(garminKey) : null,
        counts: targetCounts
      }
    });

    return {
      dryRun: false,
      source: legacy.source,
      backup: legacy.backup,
      authBackup,
      adminId: admin.id,
      adminEmail: admin.email,
      adminCreated,
      garminMigrated,
      garminMasked: garminKey ? maskSecret(garminKey) : null,
      dataStatus,
      sourceCounts,
      targetCounts
    };
  } finally {
    if (shouldClose) await authDb.close();
  }
}

const isCli = import.meta.url === `file://${resolve(process.argv[1] || '').replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('scripts/migrate.js') || process.argv[1]?.endsWith('scripts\\migrate.js');

if (isCli) {
  const args = new Set(process.argv.slice(2));
  try {
    const result = await runMigration({
      dryRun: args.has('--dry-run'),
      force: args.has('--force'),
      updateGarmin: args.has('--update-garmin')
    });
    console.log(JSON.stringify(result, null, 2));
  } catch (err) {
    console.error('Erro na migração:', err.message);
    process.exitCode = 1;
  }
}
