import { createServer } from 'node:http';
import { fetchData, connectionStatus, hasGarminKey } from './garmin.js';
import { render } from './template.js';
import { validate } from './schema.js';
import { datesBetween, localDate, shiftDate } from './transform.js';
import { openStore, addManualDays } from './store.js';
import { recordsPage } from './records-page.js';
import { goalsPage } from './goals-page.js';
import { parseGoal } from './goals.js';
import { readFileSync } from 'node:fs';
const port = Number(process.env.PORT || 3000);
const period = Number(process.env.PERIOD_DAYS || 30);
function previewData() {
  const zone = process.env.GARMIN_ZONE || 'America/Sao_Paulo';
  const now = new Date();
  const today = localDate(now, zone);
  const preview = {
    at: now.toISOString(), zone, today,
    days: datesBetween(shiftDate(today, -29), today).map(date => ({ date })),
    sessions: [], source: [{ provider: 'garmin', status: 'disconnected' }],
    battery: [], muscles: {}, extraMcp: { records: {}, sensors: {} }
  };
  validate(preview);
  return preview;
}
let cache, pending;
let database;
const store = () => database ??= openStore();
const todayLocal = () => localDate(new Date(), process.env.GARMIN_ZONE || 'America/Sao_Paulo');
function goalId(value) {
  if (!/^[1-9]\d*$/.test(value || '') || !Number.isSafeInteger(Number(value))) throw new Error('Meta inválida.');
  return Number(value);
}
async function data() {
  if (cache && Date.now() - cache.time < 1800000) return cache.value;
  if (!pending) pending = fetchData(period).then(value => {
    validate(value);
    if (Buffer.byteLength(JSON.stringify(value)) > 16 * 1024 * 1024) throw new Error('Limite de dados excedido.');
    store().saveSnapshot(value);
    cache = { time: Date.now(), value }; return value;
  }).finally(() => { pending = undefined; });
  try { return await pending; }
  catch (error) {
    const saved = store().latest();
    if (!saved) throw error;
    saved.source = saved.source.map(s => ({ ...s, status: 'disconnected' }));
    return saved;
  }
}
async function dashboardData() {
  const base = hasGarminKey() ? await data() : store().latest() || previewData();
  return addManualDays(base, store().listDays());
}
async function formBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk.toString('utf8');
    if (Buffer.byteLength(body) > 4096) throw new Error('Formulário muito grande.');
  }
  return new URLSearchParams(body);
}
function parseDay(form) {
  const date = form.get('date') || '';
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date || date > todayLocal()) throw new Error('Data inválida.');
  const day = { date };
  for (const [key, max] of Object.entries({ sleep: 1440, hrv: 500, rest: 250 })) {
    const raw = form.get(key);
    if (raw == null || raw.trim() === '') continue;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > max) throw new Error('Medição inválida.');
    day[key] = value;
  }
  if (Object.keys(day).length === 1) throw new Error('Informe ao menos uma medição.');
  return day;
}
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const path = new URL(req.url, 'http://localhost').pathname;
  const json = (status, value) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(value));
  };
  try {
    if (path === '/metas' && req.method === 'POST') {
      let form;
      try {
        form = await formBody(req);
        const action = form.get('action');
        if (action === 'save') store().saveGoal(parseGoal(form), form.get('id') ? goalId(form.get('id')) : undefined);
        else if (action === 'archive' || action === 'restore') store().archiveGoal(goalId(form.get('id')), action === 'archive');
        else throw new Error('Ação inválida.');
        res.writeHead(303, { Location: '/metas' });
        return res.end();
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(goalsPage(store(), todayLocal(), { error: error.message, form: form?.get('action') === 'save' ? form : undefined }));
      }
    }
    if (path === '/registros' && req.method === 'POST') {
      try {
        const form = await formBody(req);
        if (form.get('action') === 'profile') {
          const name = (form.get('nickname') || '').trim();
          if (!name || name.length > 60) throw new Error('Apelido inválido.');
          store().saveProfile(name);
        } else if (form.get('action') === 'day') store().saveDay(parseDay(form));
        else throw new Error('Ação inválida.');
        res.writeHead(303, { Location: '/registros' });
        return res.end();
      } catch (error) { return json(400, { error: error.message }); }
    }
    if (req.method !== 'GET') return json(405, { error: 'Método não permitido.' });
    if (path === '/assets/ldr-logo.svg') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      return res.end(readFileSync(new URL('./assets/ldr-logo.svg', import.meta.url)));
    }
    if (path === '/registros') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(recordsPage(store().profile(), store().listDays(), todayLocal()));
    }
    if (path === '/metas') {
      const edit = new URL(req.url, 'http://localhost').searchParams.get('editar');
      const editId = edit ? goalId(edit) : undefined;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(goalsPage(store(), todayLocal(), { editId }));
    }
    if (path === '/preview' && hasGarminKey()) {
      res.writeHead(302, { Location: '/' });
      return res.end();
    }
    if (path === '/preview') {
      const combined = addManualDays(previewData(), store().listDays());
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(render(combined.data, { manual: combined.used > 0 }));
    }
    if (path === '/api/status') return json(200, await connectionStatus());
    if (path === '/api/dados') return json(200, (await dashboardData()).data);
    if (path === '/') {
      const combined = await dashboardData();
      const html = render(combined.data, { manual: combined.used > 0 });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html);
    }
    return json(404, { error: 'Página não encontrada.' });
  } catch (error) {
    return json(503, { error: error.message.startsWith('Configure ') ? error.message : 'Não foi possível obter os dados da Garmin.' });
  }
});
// Acesso local enquanto não houver uma camada de acesso externa configurada.
const host = process.env.HOST || '127.0.0.1';
server.listen(port, host, () => console.log('LDR disponível na porta ' + server.address().port));
