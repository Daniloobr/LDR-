import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

test('servidor abre LDR sem chave e informa conexão ausente', async () => {
  const child = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', LDR_DB_PATH: ':memory:', GARMIN_API_KEY: '', GARMIN_PERSONAL_API_KEY: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    const [chunk] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(15000) });
    const port = String(chunk).match(/porta (\d+)/)?.[1];
    assert.ok(port);
    const base = 'http://127.0.0.1:' + port;
    const page = await fetch(base);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes('<title>LDR · Dashboard</title>'));
    const status = await fetch(base + '/api/status');
    assert.equal(status.status, 503);
    assert.match((await status.json()).error, /GARMIN_PERSONAL_API_KEY/);
    const save = await fetch(base + '/registros', {
      method: 'POST', body: new URLSearchParams({ action: 'day', date: '2020-01-01', sleep: '420' }),
      redirect: 'manual'
    });
    assert.equal(save.status, 303);
    assert.ok((await (await fetch(base + '/registros')).text()).includes('2020-01-01'));
    const invalid = await fetch(base + '/registros', {
      method: 'POST', body: new URLSearchParams({ action: 'day', date: '2020-01-01', sleep: '99999' })
    });
    assert.equal(invalid.status, 400);
    const goals = await fetch(base + '/metas');
    assert.equal(goals.status, 200);
    assert.match(await goals.text(), /Metas e objetivos/);
    const created = await fetch(base + '/metas', {
      method: 'POST', redirect: 'manual',
      body: new URLSearchParams({ action:'save', title:'Sono', metric:'sleep', sport:'all',
        direction:'at_least', target:'420', start:'2025-01-01', end:'2025-01-31' })
    });
    assert.equal(created.status, 303);
    assert.match(await (await fetch(base + '/metas')).text(), /Sono/);
    const invalidGoal = await fetch(base + '/metas', {
      method:'POST', body:new URLSearchParams({action:'save',title:'Inválida',metric:'sleep',target:'-1'})
    });
    assert.equal(invalidGoal.status, 400);
    assert.equal((await fetch(base + '/inexistente')).status, 404);
  } finally {
    child.kill();
  }
});

test('prévia redireciona ao painel conectado quando há configuração', async () => {
  const child = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', LDR_DB_PATH: ':memory:', GARMIN_API_KEY: 'test-fixture', GARMIN_PERSONAL_API_KEY: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    const [chunk] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(15000) });
    const port = String(chunk).match(/porta (\d+)/)?.[1];
    assert.ok(port);
    const response = await fetch('http://127.0.0.1:' + port + '/preview', { redirect: 'manual' });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/');
  } finally {
    child.kill();
  }
});
