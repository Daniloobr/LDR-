import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

function cookiePair(res) {
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return setCookies.map(c => c.split(';')[0]).join('; ');
}

test('servidor exige login e permite fluxo completo após autenticação', async () => {
  const child = spawn(process.execPath, ['server.js'], {
    env: {
      ...process.env,
      PORT: '0',
      HOST: '127.0.0.1',
      LDR_AUTH_STORE: 'sqlite',
      LDR_DB_PATH: ':memory:',
      LDR_AUTH_DB_PATH: ':memory:',
      GARMIN_API_KEY: '',
      GARMIN_PERSONAL_API_KEY: '',
      ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    const [chunk] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(15000) });
    const port = String(chunk).match(/porta (\d+)/)?.[1];
    assert.ok(port);
    const base = 'http://127.0.0.1:' + port;

    // Sem sessão: página redireciona para /login e API retorna 401.
    const unauthPage = await fetch(base, { redirect: 'manual' });
    assert.equal(unauthPage.status, 302);
    assert.equal(unauthPage.headers.get('location'), '/login');
    assert.equal((await fetch(base + '/api/dados')).status, 401);
    assert.equal((await fetch(base + '/api/status')).status, 401);

    // Cadastro autentica automaticamente.
    const reg = await fetch(base + '/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Atleta Teste',
        email: 'atleta@example.com',
        password: 'Password123',
        confirmPassword: 'Password123'
      })
    });
    assert.equal(reg.status, 201);
    const regBody = await reg.json();
    const cookie = cookiePair(reg);
    const csrf = regBody.csrfToken;
    assert.ok(cookie.includes('ldr_session='));
    assert.ok(csrf);

    const page = await fetch(base, { headers: { Cookie: cookie } });
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes('<title>LDR · Dashboard</title>'));

    const status = await fetch(base + '/api/status', { headers: { Cookie: cookie } });
    assert.equal(status.status, 503);
    assert.match((await status.json()).error, /Garmin/i);

    const save = await fetch(base + '/registros', {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf },
      body: new URLSearchParams({ action: 'day', date: '2020-01-01', sleep: '420' }),
      redirect: 'manual'
    });
    assert.equal(save.status, 303);
    assert.ok((await (await fetch(base + '/registros', { headers: { Cookie: cookie } })).text()).includes('2020-01-01'));

    const invalid = await fetch(base + '/registros', {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf },
      body: new URLSearchParams({ action: 'day', date: '2020-01-01', sleep: '99999' })
    });
    assert.equal(invalid.status, 400);
    assert.match(await invalid.text(), /Medição inválida/);

    const goals = await fetch(base + '/metas', { headers: { Cookie: cookie } });
    assert.equal(goals.status, 200);
    assert.match(goals.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
    assert.match(await goals.text(), /Metas e objetivos/);

    const created = await fetch(base + '/metas', {
      method: 'POST',
      redirect: 'manual',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf },
      body: new URLSearchParams({
        action: 'save', title: 'Sono', metric: 'sleep', sport: 'all',
        direction: 'at_least', target: '420', start: '2025-01-01', end: '2025-01-31'
      })
    });
    assert.equal(created.status, 303);
    assert.match(await (await fetch(base + '/metas', { headers: { Cookie: cookie } })).text(), /Sono/);

    const invalidGoal = await fetch(base + '/metas', {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrf },
      body: new URLSearchParams({ action: 'save', title: 'Inválida', metric: 'sleep', target: '-1' })
    });
    assert.equal(invalidGoal.status, 400);
    const badEditGoal = await fetch(base + '/metas?editar=abc', { headers: { Cookie: cookie } });
    assert.equal(badEditGoal.status, 400);
    assert.match(await badEditGoal.text(), /Meta inválida/);
    const missingEditGoal = await fetch(base + '/metas?editar=999999', { headers: { Cookie: cookie } });
    assert.equal(missingEditGoal.status, 400);
    const missingEditHtml = await missingEditGoal.text();
    assert.match(missingEditHtml, /Meta não encontrada/);
    assert.ok(missingEditHtml.indexOf('class="error"') < missingEditHtml.indexOf('<dialog id="editor"'));

    const dupPayload = JSON.stringify({
      title: 'Meta Duplo Clique', metric: 'sessions', sport: 'running',
      period: 'weekly', direction: 'at_least', target: 3, start: '2025-01-01', end: '2025-01-07'
    });
    const [dc1, dc2] = await Promise.all([
      fetch(base + '/api/goals', {
        method: 'POST',
        headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
        body: dupPayload
      }),
      fetch(base + '/api/goals', {
        method: 'POST',
        headers: { Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' },
        body: dupPayload
      })
    ]);
    assert.equal(dc1.status, 201);
    assert.equal(dc2.status, 201);
    const goalsList = await (await fetch(base + '/api/goals', { headers: { Cookie: cookie } })).json();
    assert.equal(goalsList.filter(g => g.title === 'Meta Duplo Clique').length, 1);

    assert.equal((await fetch(base + '/inexistente', { headers: { Cookie: cookie } })).status, 404);
  } finally {
    child.kill();
  }
});

test('prévia redireciona ao login quando não autenticado', async () => {
  const child = spawn(process.execPath, ['server.js'], {
    env: {
      ...process.env,
      PORT: '0',
      HOST: '127.0.0.1',
      LDR_AUTH_STORE: 'sqlite',
      LDR_DB_PATH: ':memory:',
      LDR_AUTH_DB_PATH: ':memory:',
      GARMIN_API_KEY: '',
      GARMIN_PERSONAL_API_KEY: '',
      ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    const [chunk] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(15000) });
    const port = String(chunk).match(/porta (\d+)/)?.[1];
    assert.ok(port);
    const response = await fetch('http://127.0.0.1:' + port + '/preview', { redirect: 'manual' });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/login');
  } finally {
    child.kill();
  }
});
