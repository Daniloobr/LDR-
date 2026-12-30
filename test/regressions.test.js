import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../store.js';
import { transform, localDate, shiftDate } from '../transform.js';
import { manualPr } from '../prs.js';
import { prsPage } from '../prs-page.js';
import { goalsPage } from '../goals-page.js';
import { dashboardGoalsPanel } from '../dashboard-goals.js';
import { parseAdvancedGoal, evaluateGoal } from '../goals-v2.js';
import { remoteClient } from '../supabase-store.js';
import { openSqliteAuthDb } from '../auth-db.js';

test('filtro de distância restringe histórico, estatísticas e melhores marcas', () => {
  const store = openStore(':memory:');
  try {
    for (const fields of [
      { sport: 'running', distance: '5000', time: '25:00', date: '2025-02-01' },
      { sport: 'running', distance: '5000', time: '24:00', date: '2025-02-10' },
      { sport: 'running', distance: '10000', time: '55:00', date: '2025-02-15' },
      { sport: 'cycling', distance: '10000', time: '20:00', date: '2025-02-20' }
    ]) store.savePr(manualPr(new URLSearchParams(fields)));
    const html = prsPage(store, '2025-03-01', { sport: 'running', distance: 5000, months: 'all' });
    assert.match(html, /24:00/);
    assert.match(html, /10\/02\/2025/);
    assert.doesNotMatch(html, /55:00/);
    assert.doesNotMatch(html, /15\/02\/2025/);
  } finally { store.close(); }
});

test('filtro de meses não transborda para o mês seguinte em dias 29 a 31', () => {
  const store = openStore(':memory:');
  try {
    store.savePr(manualPr(new URLSearchParams({ sport: 'running', distance: '5000', time: '23:00', date: '2025-02-27' })));
    store.savePr(manualPr(new URLSearchParams({ sport: 'running', distance: '5000', time: '22:00', date: '2025-02-28' })));
    store.savePr(manualPr(new URLSearchParams({ sport: 'running', distance: '5000', time: '21:00', date: '2025-03-01' })));
    const html = prsPage(store, '2025-05-31', { sport: 'running', distance: 5000, months: '3' });
    assert.match(html, /28\/02\/2025/);
    assert.doesNotMatch(html, /27\/02\/2025/);
  } finally { store.close(); }
});

test('pace de metas usa formato de tempo e erros ficam visíveis fora do diálogo', () => {
  const store = openStore(':memory:');
  try {
    const goal = parseAdvancedGoal(new URLSearchParams({
      title: 'Ritmo', metric: 'pace', sport: 'running', direction: 'at_most', period: 'custom',
      targetTime: '5:00', start: '2025-01-01', end: '2025-01-31'
    }));
    store.saveGoal(goal);
    const html = goalsPage(store, '2025-01-15');
    assert.match(html, /5:00\/km/);
    assert.doesNotMatch(html, /300 s\/km/);

    const dash = dashboardGoalsPanel([{
      title: 'Ritmo', metric: 'pace', sport: 'swimming', target: 105, direction: 'at_most',
      status: 'active', endDate: '2025-01-31', progress: { value: 100, percent: 100 }
    }]);
    assert.match(dash, /1:45\/100 m/);
    assert.match(dash, /1:40\/100 m/);
    assert.doesNotMatch(dash, /105 s/);

    const closed = goalsPage(store, '2025-01-15', { error: 'Meta não encontrada.' });
    assert.doesNotMatch(closed, /<dialog[^>]*data-open/);
    const errorIndex = closed.indexOf('class="error"');
    assert.ok(errorIndex > 0 && errorIndex < closed.indexOf('<dialog'));

    const opened = goalsPage(store, '2025-01-15', {
      error: 'Informe um alvo positivo válido.',
      form: new URLSearchParams({ title: 'x', metric: 'sleep', sport: 'all', direction: 'at_least',
        period: 'custom', start: '2025-01-01', end: '2025-01-31', target: '420' })
    });
    assert.match(opened, /<dialog[^>]*data-open/);
    assert.equal((opened.match(/class="error"/g) || []).length, 1);
  } finally { store.close(); }
});

test('snapshot com lista de sessões vazia limpa sessões antigas do intervalo', () => {
  const store = openStore(':memory:');
  try {
    const base = { start: '2025-01-01', today: '2025-01-02', zone: 'UTC' };
    store.saveSnapshot(transform({ ...base, at: '2025-01-02T12:00:00Z',
      activities: [{ activityId: 1, activityType: { typeKey: 'running' },
        startTimeLocal: '2025-01-01 12:00:00', duration: 1800, distance: 5000 }] }));
    assert.equal(store.history('2025-01-01', '2025-01-02').sessions.length, 1);
    store.saveSnapshot(transform({ ...base, at: '2025-01-02T13:00:00Z' }));
    assert.equal(store.history('2025-01-01', '2025-01-02').sessions.length, 0);
  } finally { store.close(); }
});

test('cliente Supabase legitado envia apikey e Authorization', async () => {
  const calls = [];
  const client = remoteClient({ url: 'https://example.supabase.co', key: 'fixture-key' }, async (url, init) => {
    calls.push({ url, init });
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }, '');
  await client.read();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.headers.apikey, 'fixture-key');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer fixture-key');
});

test('recarga forçada no Vercel não zera leituras durante a atualização', async () => {
  const authDb = openSqliteAuthDb(':memory:');
  const previousVercel = process.env.VERCEL;
  const goal = () => parseAdvancedGoal(new URLSearchParams({
    title: 'Sessões semanais', metric: 'sessions', sport: 'running', direction: 'at_least',
    period: 'custom', target: '2', start: '2025-01-01', end: '2025-01-31'
  }));
  try {
    delete process.env.VERCEL;
    const user = await authDb.createUser({ email: 'cache@example.com', passwordHash: 'hash', name: 'Cache' });
    const store = await authDb.getUserStore(user.id);
    await store.saveGoal(goal());
    process.env.VERCEL = '1';
    const refresh = authDb.getUserStore(user.id);
    assert.equal(store.goals().length, 1);
    const writing = store.saveGoal({ ...goal(), title: 'Outra meta' });
    const fresh = await refresh;
    await writing;
    assert.equal(fresh.goals().length, 2);
    assert.equal((await authDb.getUserStore(user.id)).goals().length, 2);
  } finally {
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
    await authDb.close();
  }
});

test('meta recorrente atingida não reaparece atingida após edição ou arquivamento em outro período', () => {
  const directory = mkdtempSync(join(tmpdir(), 'ldr-goal-achieved-'));
  const path = join(directory, 'test.sqlite');
  const today = localDate(new Date(), 'UTC');
  const old = shiftDate(today, -30);
  let store = openStore(path);
  try {
    const goal = parseAdvancedGoal(new URLSearchParams({
      title: 'Sessões semanais', metric: 'sessions', sport: 'running', direction: 'at_least',
      period: 'weekly', target: '1', start: shiftDate(today, -60), end: shiftDate(today, -54)
    }));
    const id = store.saveGoal(goal);
    store.achieveGoal(id);
    store.close();
    const db = new DatabaseSync(path);
    db.prepare('UPDATE goals SET achieved_at=?, updated_at=? WHERE id=?')
      .run(old + 'T12:00:00.000Z', old + 'T12:00:00.000Z', id);
    db.close();
    store = openStore(path);
    store.archiveGoal(id, true);
    store.archiveGoal(id, false);
    const restored = store.goals().find(g => g.id === id);
    assert.equal(restored.achievedAt, old + 'T12:00:00.000Z');
    assert.ok(restored.updatedAt > restored.achievedAt);
    store.saveGoal({ ...restored, target: 2 }, id);
    const edited = store.goals().find(g => g.id === id);
    assert.equal(edited.achievedAt, old + 'T12:00:00.000Z');
    assert.equal(evaluateGoal(edited, { days: [], sessions: [] }, [], today).status, 'active');
  } finally {
    try { store.close(); } catch {}
    rmSync(directory, { recursive: true, force: true });
  }
});
