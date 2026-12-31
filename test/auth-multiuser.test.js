import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { encryptSecret, decryptSecret, maskSecret } from '../crypto-utils.js';
import { openSqliteAuthDb, countUserPayload } from '../auth-db.js';
import { openStore } from '../store.js';
import { runMigration } from '../scripts/migrate.js';
import { localDate } from '../transform.js';

const TEST_ENC_KEY = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

function cookieHeader(res) {
  return (res.headers.getSetCookie?.() || []).map(c => c.split(';')[0]).join('; ');
}

function waitForServerPort(child, getLogs, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let output = '';
    const finish = (error, port) => {
      clearTimeout(timer);
      child.stdout.off('data', onData);
      child.off('error', onError);
      child.off('exit', onExit);
      error ? reject(error) : resolve(port);
    };
    const onData = chunk => {
      output += chunk.toString();
      const port = output.match(/porta (\d+)/i)?.[1];
      if (port) finish(null, port);
    };
    const onError = error => finish(error);
    const onExit = (code, signal) => finish(new Error(
      `Servidor de teste encerrou antes de ficar pronto (code=${code}, signal=${signal}).\\n${getLogs()}`
    ));
    const timer = setTimeout(() => finish(new Error(
      `Servidor de teste não ficou pronto em ${timeoutMs} ms.\\n${getLogs()}`
    )), timeoutMs);
    child.stdout.on('data', onData);
    child.once('error', onError);
    child.once('exit', onExit);
  });
}

test('AES-256-GCM criptografa, descriptografa, mascara e rejeita adulteração', () => {
  const env = { ENCRYPTION_KEY: TEST_ENC_KEY };
  const secret = 'garmin-personal-api-key-99887766';
  const encrypted = encryptSecret(secret, env);
  assert.notEqual(encrypted, secret);
  assert.ok(!encrypted.includes(secret));
  assert.equal(decryptSecret(encrypted, env), secret);
  assert.equal(maskSecret(secret), '****7766');

  const tampered = encrypted.slice(0, -2) + (encrypted.endsWith('A') ? 'B' : 'A');
  assert.throws(() => decryptSecret(tampered, env));
  assert.throws(() => decryptSecret(encrypted, { ENCRYPTION_KEY: 'b'.repeat(64) }));
});

test('T1–T4, T6, T9: cadastro, login, rate limit, sessão, reset, isolamento de 2 contas e segurança', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ldr-multi-'));
  const authDbPath = join(dir, 'auth.sqlite');
  let logs = '';
  const child = spawn(process.execPath, ['server.js'], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: '0',
      HOST: '127.0.0.1',
      LDR_AUTH_STORE: 'sqlite',
      LDR_AUTH_DB_PATH: authDbPath,
      ENCRYPTION_KEY: TEST_ENC_KEY,
      LDR_DEV_RESET_TOKEN: 'true',
      GARMIN_API_KEY: '',
      GARMIN_PERSONAL_API_KEY: ''
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', d => { logs += d.toString(); });
  child.stderr.on('data', d => { logs += d.toString(); });

  try {
    const port = await waitForServerPort(child, () => logs);
    const base = 'http://127.0.0.1:' + port;

    // T9: Healthcheck e headers de segurança
    const healthRes = await fetch(base + '/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(healthRes.headers.get('referrer-policy'), 'same-origin');
    assert.equal((await healthRes.json()).db, 'ok');

    // T1: Cadastro válido -> 201; duplicado -> 409; senha fraca -> 400
    const weak = await fetch(base + '/api/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Fraca', email: 'fraca@example.com', password: 'abc', confirmPassword: 'abc' })
    });
    assert.equal(weak.status, 400);

    const regA = await fetch(base + '/api/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Conta A', email: 'CONTAA@EXAMPLE.COM', password: 'PasswordA1', confirmPassword: 'PasswordA1' })
    });
    assert.equal(regA.status, 201);
    const bodyA = await regA.json();
    assert.equal(bodyA.user.email, 'contaa@example.com');
    assert.equal(bodyA.user.passwordHash, undefined);
    assert.equal(bodyA.emailVerification, 'pending');
    const cookieA = cookieHeader(regA);
    const csrfA = bodyA.csrfToken;
    const setCookieA = (regA.headers.getSetCookie?.() || []).join('\n');
    assert.match(setCookieA, /HttpOnly/i);
    assert.match(setCookieA, /SameSite=Lax/i);

    const dup = await fetch(base + '/api/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Dup', email: 'contaa@example.com', password: 'PasswordA1', confirmPassword: 'PasswordA1' })
    });
    assert.equal(dup.status, 409);

    // T1: Conta B
    const regB = await fetch(base + '/api/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Conta B', email: 'contab@example.com', password: 'PasswordB2', confirmPassword: 'PasswordB2' })
    });
    assert.equal(regB.status, 201);
    const bodyB = await regB.json();
    const cookieB = cookieHeader(regB);
    const csrfB = bodyB.csrfToken;

    // T3: /api/auth/me com e sem cookie
    assert.equal((await fetch(base + '/api/auth/me')).status, 401);
    const meA = await fetch(base + '/api/auth/me', { headers: { Cookie: cookieA } });
    assert.equal(meA.status, 200);
    const meABody = await meA.json();
    assert.equal(meABody.user.id, bodyA.user.id);
    assert.equal(meABody.user.passwordHash, undefined);

    // T6: Isolamento de dados, metas, PRs e tentativa de forjar userId
    const goalA = await fetch(base + '/api/goals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA, 'X-CSRF-Token': csrfA },
      body: JSON.stringify({
        userId: bodyB.user.id, // tentativa de forjar userId de B!
        title: 'Meta Privada A', metric: 'distance', sport: 'running',
        target: 50, direction: 'at_least', period: 'weekly',
        startDate: '2025-01-01', endDate: '2025-01-07'
      })
    });
    assert.equal(goalA.status, 201);
    const { id: goalAId } = await goalA.json();

    const goalsA = await (await fetch(base + '/api/goals', { headers: { Cookie: cookieA } })).json();
    const goalsB = await (await fetch(base + '/api/goals', { headers: { Cookie: cookieB } })).json();
    assert.equal(goalsA.length, 1);
    assert.equal(goalsA[0].title, 'Meta Privada A');
    assert.equal(goalsB.length, 0);

    // B tenta apagar meta de A -> 404
    const crossDelete = await fetch(base + '/api/goals/' + goalAId, {
      method: 'DELETE',
      headers: { Cookie: cookieB, 'X-CSRF-Token': csrfB }
    });
    assert.equal(crossDelete.status, 404);

    // A tenta acessar /api/dados?userId=<B> -> 403
    assert.equal((await fetch(base + '/api/dados?userId=' + bodyB.user.id, { headers: { Cookie: cookieA } })).status, 403);
    assert.equal((await fetch(base + '/api/users/' + bodyB.user.id + '/dados', { headers: { Cookie: cookieA } })).status, 403);

    // T9: SQL injection tentativa em login e registro manual
    const sqli = await fetch(base + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: "' OR '1'='1", password: "' OR '1'='1" })
    });
    assert.equal(sqli.status, 401);
    assert.equal((await sqli.json()).error, 'E-mail ou senha inválidos.');

    // T9: CSRF obrigatório em mutação autenticada
    assert.equal((await fetch(base + '/api/goals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ title: 'Sem CSRF', metric: 'distance', sport: 'running', target: 10, direction: 'at_least' })
    })).status, 403);

    // T3: Logout de A não afeta B
    const logoutA = await fetch(base + '/api/auth/logout', {
      method: 'POST', headers: { Cookie: cookieA, 'X-CSRF-Token': csrfA }
    });
    assert.equal(logoutA.status, 200);
    assert.equal((await fetch(base + '/api/auth/me', { headers: { Cookie: cookieA } })).status, 401);
    assert.equal((await fetch(base + '/api/auth/me', { headers: { Cookie: cookieB } })).status, 200);

    // T2: Login errado 5x -> 6ª tentativa bloqueada (429), mensagem genérica
    for (let i = 0; i < 5; i++) {
      const bad = await fetch(base + '/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'contaa@example.com', password: 'WrongPassword9' })
      });
      assert.equal(bad.status, 401);
      assert.equal((await bad.json()).error, 'E-mail ou senha inválidos.');
    }
    const blocked = await fetch(base + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'contaa@example.com', password: 'PasswordA1' })
    });
    assert.equal(blocked.status, 429);

    // T4: Recuperação de senha completa (fluxo B)
    const forgot = await fetch(base + '/api/auth/forgot', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'contab@example.com' })
    });
    assert.equal(forgot.status, 200);
    const { devResetToken } = await forgot.json();
    assert.ok(devResetToken);

    const reset = await fetch(base + '/api/auth/reset', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: devResetToken, password: 'NewPasswordB9', confirmPassword: 'NewPasswordB9' })
    });
    assert.equal(reset.status, 200);

    // Sessão antiga de B foi revogada após reset
    assert.equal((await fetch(base + '/api/auth/me', { headers: { Cookie: cookieB } })).status, 401);

    // Reutilizar token de reset falha
    const reuse = await fetch(base + '/api/auth/reset', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: devResetToken, password: 'AnotherPass1', confirmPassword: 'AnotherPass1' })
    });
    assert.equal(reuse.status, 400);

    // Login com nova senha funciona
    const reloginB = await fetch(base + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'contab@example.com', password: 'NewPasswordB9' })
    });
    assert.equal(reloginB.status, 200);

    // T9: nenhuma senha nos logs
    assert.ok(!logs.includes('PasswordA1'));
    assert.ok(!logs.includes('PasswordB2'));
    assert.ok(!logs.includes('NewPasswordB9'));
  } finally {
    if (child.exitCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('T5 e T8: Garmin individual por usuário, criptografia, sync isolado e desconexão', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ldr-garmin-multi-'));
  const authDbPath = join(dir, 'auth.sqlite');
  const mockPath = join(dir, 'mock-garmin.mjs');
  const today = localDate(new Date(), 'UTC');

  // Preload mock fetch para simular duas contas Garmin distintas no processo filho.
  writeFileSync(mockPath, `
    const today = ${JSON.stringify(today)};
    const orig = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = input instanceof URL ? input.href : (typeof input === 'string' ? input : input.url);
      if (!url || !url.includes('personal.connectapi.garmin.com')) return orig(input, init);
      const auth = init?.headers?.Authorization || init?.headers?.authorization || '';
      if (url.includes('personal-api-key/token')) {
        if (auth.includes('VALID-KEY-ALICE-1111')) return new Response('token-alice');
        if (auth.includes('VALID-KEY-BOB-2222')) return new Response('token-bob');
        return new Response('unauthorized', { status: 401 });
      }
      const isAlice = auth.includes('token-alice');
      if (url.includes('userprofile/settings')) return Response.json({ profileId: isAlice ? 111 : 222, timeZone: { timeZoneId: 'UTC' } });
      if (url.includes('dailySleepSummaries')) return Response.json([{ calendarDate: today, sleepTimeSeconds: isAlice ? 28800 : 21600 }]);
      if (url.includes('/hrv/daily/')) return Response.json({ hrvSummaries: [{ calendarDate: today, lastNightAvg: isAlice ? 68 : 41 }] });
      if (url.includes('/v2/dailysummaries')) return Response.json({ data: [{ calendarDate: today, restingHeartRate: isAlice ? 48 : 62 }] });
      if (url.includes('/bodyBattery/')) return Response.json([{ bodyBatteryValuesArray: [[Date.now(), isAlice ? 90 : 50]] }]);
      if (url.includes('/search/activities')) return Response.json([{
        activityId: isAlice ? 1001 : 2002, startTimeLocal: today + ' 08:00:00',
        activityType: { typeKey: 'running' }, duration: 1800, distance: isAlice ? 10000 : 5000
      }]);
      if (url.includes('/activity/')) return Response.json({ summaryDTO: { calories: isAlice ? 600 : 300 } });
      if (url.includes('/download-service/')) return new Response(null, { status: 404 });
      return new Response('not found', { status: 404 });
    };
  `);

  const child = spawn(process.execPath, ['--import', pathToFileURL(mockPath).href, 'server.js'], {
    env: {
      ...process.env,
      PORT: '0',
      HOST: '127.0.0.1',
      LDR_AUTH_STORE: 'sqlite',
      LDR_AUTH_DB_PATH: authDbPath,
      ENCRYPTION_KEY: TEST_ENC_KEY,
      GARMIN_ZONE: 'UTC',
      GARMIN_API_KEY: '',
      GARMIN_PERSONAL_API_KEY: ''
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let logs = '';
  child.stdout.on('data', d => { logs += d.toString(); });
  child.stderr.on('data', d => { logs += d.toString(); });

  try {
    const port = await waitForServerPort(child, () => logs);
    const base = 'http://127.0.0.1:' + port;

    const reg = async (name, email) => {
      const r = await fetch(base + '/api/auth/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password: 'Password123', confirmPassword: 'Password123' })
      });
      assert.equal(r.status, 201);
      const b = await r.json();
      return { cookie: cookieHeader(r), csrf: b.csrfToken };
    };
    const alice = await reg('Alice', 'alice@example.com');
    const bob = await reg('Bob', 'bob@example.com');

    // Chave inválida -> 401
    const badKey = await fetch(base + '/api/garmin/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie, 'X-CSRF-Token': alice.csrf },
      body: JSON.stringify({ apiKey: 'INVALID-KEY-0000' })
    });
    assert.equal(badKey.status, 401);

    // Conectar Alice e Bob com chaves distintas
    const connA = await fetch(base + '/api/garmin/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie, 'X-CSRF-Token': alice.csrf },
      body: JSON.stringify({ apiKey: 'VALID-KEY-ALICE-1111' })
    });
    assert.equal(connA.status, 200);
    const connABody = await connA.json();
    assert.equal(connABody.apiKeyMasked, '****1111');
    assert.ok(!JSON.stringify(connABody).includes('VALID-KEY-ALICE-1111'));

    const connB = await fetch(base + '/api/garmin/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: bob.cookie, 'X-CSRF-Token': bob.csrf },
      body: JSON.stringify({ apiKey: 'VALID-KEY-BOB-2222' })
    });
    assert.equal(connB.status, 200);
    assert.equal((await connB.json()).apiKeyMasked, '****2222');

    // Sync isolado
    const syncA = await fetch(base + '/api/garmin/sync', {
      method: 'POST', headers: { Cookie: alice.cookie, 'X-CSRF-Token': alice.csrf }
    });
    assert.equal(syncA.status, 200);

    const syncB = await fetch(base + '/api/garmin/sync', {
      method: 'POST', headers: { Cookie: bob.cookie, 'X-CSRF-Token': bob.csrf }
    });
    assert.equal(syncB.status, 200);

    const dataA = await (await fetch(base + '/api/dados', { headers: { Cookie: alice.cookie } })).json();
    const dataB = await (await fetch(base + '/api/dados', { headers: { Cookie: bob.cookie } })).json();
    assert.equal(dataA.days.at(-1).hrv, 68);
    assert.equal(dataB.days.at(-1).hrv, 41);
    assert.equal(dataA.sessions[0].r.distanceKm, 10);
    assert.equal(dataB.sessions[0].r.distanceKm, 5);

    // Chave em texto puro nunca aparece em logs
    assert.ok(!logs.includes('VALID-KEY-ALICE-1111'));
    assert.ok(!logs.includes('VALID-KEY-BOB-2222'));

    // Desconectar Alice remove credencial e não afeta Bob
    const discA = await fetch(base + '/api/garmin/connect', {
      method: 'DELETE', headers: { Cookie: alice.cookie, 'X-CSRF-Token': alice.csrf }
    });
    assert.equal(discA.status, 200);
    assert.equal((await (await fetch(base + '/api/garmin/status', { headers: { Cookie: alice.cookie } })).json()).status, 'disconnected');
    assert.equal((await (await fetch(base + '/api/garmin/status', { headers: { Cookie: bob.cookie } })).json()).status, 'connected');

    // Apagar também dados ao desconectar Bob
    const discB = await fetch(base + '/api/garmin/connect?deleteData=true', {
      method: 'DELETE', headers: { Cookie: bob.cookie, 'X-CSRF-Token': bob.csrf }
    });
    assert.equal(discB.status, 200);
    assert.equal((await discB.json()).dataDeleted, true);
    const emptyB = await (await fetch(base + '/api/dados', { headers: { Cookie: bob.cookie } })).json();
    assert.equal(emptyB.sessions.length, 0);

    // Chave revogada posteriormente no Garmin marca status = expired
    const connAliceAgain = await fetch(base + '/api/garmin/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie, 'X-CSRF-Token': alice.csrf },
      body: JSON.stringify({ apiKey: 'VALID-KEY-ALICE-1111' })
    });
    assert.equal(connAliceAgain.status, 200);
    const db = openSqliteAuthDb(authDbPath);
    const aliceUser = await db.findUserByEmail('alice@example.com');
    await db.upsertGarminCredentials({
      userId: aliceUser.id,
      apiKeyEncrypted: encryptSecret('REVOKED-KEY-9999', { ENCRYPTION_KEY: TEST_ENC_KEY }),
      apiKeyLast4: '9999',
      status: 'connected'
    });
    await db.close();
    const expiredSync = await fetch(base + '/api/garmin/sync', {
      method: 'POST', headers: { Cookie: alice.cookie, 'X-CSRF-Token': alice.csrf }
    });
    assert.equal(expiredSync.status, 401);
    assert.equal((await (await fetch(base + '/api/garmin/status', { headers: { Cookie: alice.cookie } })).json()).status, 'expired');

    const revokedDb = openSqliteAuthDb(authDbPath);
    const aliceRevoked = await revokedDb.findUserByEmail('alice@example.com');
    await revokedDb.updateGarminStatus(aliceRevoked.id, 'revoked');
    await revokedDb.close();
    const revokedStatus = await fetch(base + '/api/status', { headers: { Cookie: alice.cookie } });
    assert.equal(revokedStatus.status, 401);
    const revokedBody = await revokedStatus.json();
    assert.equal(revokedBody.status, 'revoked');
    assert.match(revokedBody.error, /Reconecte/);
  } finally {
    if (child.exitCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('T7: migração preserva dados, criptografa Garmin key e é idempotente', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ldr-mig-'));
  const legacyPath = join(dir, 'legacy.sqlite');
  const authPath = join(dir, 'auth.sqlite');
  const env = { ENCRYPTION_KEY: TEST_ENC_KEY, LDR_AUTH_STORE: 'sqlite', LDR_AUTH_DB_PATH: authPath };

  const legacy = openStore(legacyPath);
  const today = localDate(new Date(), 'UTC');
  legacy.saveSnapshot({
    at: new Date().toISOString(), zone: 'UTC', today,
    days: [{ date: today, sleep: 450, hrv: 60, rest: 50 }],
    sessions: [{ id: 1, date: today, sport: 'running', title: 'Corrida', done: true, r: { distanceKm: 8, durationMinutes: 40 } }],
    source: [{ provider: 'garmin', status: 'connected' }],
    battery: [{ observedAt: new Date().toISOString(), measurement: 75 }],
    muscles: {}, extraMcp: { records: {}, sensors: {} }
  });
  legacy.saveGoal({ title: 'Meta Legacy', metric: 'distance', sport: 'running', direction: 'at_least', target: 20, start: today, end: today });
  legacy.close();

  try {
    const first = await runMigration({
      env,
      sqlitePath: legacyPath,
      adminEmail: 'admin@example.com',
      adminPassword: 'AdminPassword123',
      adminName: 'Admin',
      garminKey: 'MIGRATED-GARMIN-KEY-4321'
    });
    assert.equal(first.adminCreated, true);
    assert.equal(first.garminMigrated, true);
    assert.equal(first.dataStatus, 'migrated');
    assert.equal(first.targetCounts.latest_days, 1);
    assert.equal(first.targetCounts.latest_sessions, 1);
    assert.equal(first.targetCounts.latest_battery, 1);
    assert.equal(first.targetCounts.goals, 1);
    assert.equal(first.garminMasked, '****4321');
    assert.ok(first.backup);

    // Rodar segunda vez não duplica nem falha
    const second = await runMigration({
      env,
      sqlitePath: legacyPath,
      adminEmail: 'admin@example.com',
      adminPassword: 'AdminPassword123',
      adminName: 'Admin',
      garminKey: 'MIGRATED-GARMIN-KEY-4321'
    });
    assert.equal(second.adminCreated, false);
    assert.equal(second.dataStatus, 'already_migrated');
    assert.deepEqual(second.targetCounts, first.targetCounts);

    // Verifica que chave Garmin está criptografada no banco
    const db = openSqliteAuthDb(authPath);
    const admin = await db.findUserByEmail('admin@example.com');
    const cred = await db.getGarminCredentials(admin.id);
    assert.ok(!cred.apiKeyEncrypted.includes('MIGRATED-GARMIN-KEY-4321'));
    assert.equal(decryptSecret(cred.apiKeyEncrypted, env), 'MIGRATED-GARMIN-KEY-4321');
    const stored = await db.getUserData(admin.id);
    assert.equal(countUserPayload(stored.payload).goals, 1);
    await db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
