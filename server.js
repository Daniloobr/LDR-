import { createServer } from 'node:http';
import { fetchData, connectionStatus, hasGarminKey } from './garmin.js';
import { render } from './template.js';
import { validate } from './schema.js';
import { datesBetween, localDate, shiftDate } from './transform.js';
import { openStore, addManualDays } from './store.js';
import { recordsPage } from './records-page.js';
import { goalsPage } from './goals-page.js';
import { parseAdvancedGoal, goalResults } from './goals-v2.js';
import { manualPr, bestMarks } from './prs.js';
import { prsPage } from './prs-page.js';
import { recalculate } from './pr-sync.js';
import { openSupabaseStore } from './supabase-store.js';
import { loginPage } from './login-page.js';
import { readFileSync } from 'node:fs';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
const compress=promisify(gzip);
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
const database = process.env.LDR_STORE === 'supabase' ? await openSupabaseStore() : openStore();
const store = () => database;
let syncState='idle';
const todayLocal = () => localDate(new Date(), process.env.GARMIN_ZONE || 'America/Sao_Paulo');
function goalId(value) {
  if (!/^[1-9]\d*$/.test(value || '') || !Number.isSafeInteger(Number(value))) throw new Error('Meta inválida.');
  return Number(value);
}
async function data() {
  if (cache && Date.now() - cache.time < 1800000) return cache.value;
  if (!pending) pending = fetchData(period).then(async value => {
    validate(value);
    if (Buffer.byteLength(JSON.stringify(value)) > 16 * 1024 * 1024) throw new Error('Limite de dados excedido.');
    await store().saveSnapshot(value);
    syncState='ready';
    recalculate(store()).catch(()=>{});
    cache = { time: Date.now(), value }; return value;
  }).catch(error=>{ syncState='error'; throw error; }).finally(() => { pending = undefined; });
  try { return await pending; }
  catch (error) {
    const saved = store().latest();
    if (!saved) throw error;
    saved.source = saved.source.map(s => ({ ...s, status: 'disconnected' }));
    return saved;
  }
}
function startSync() {
  if (!hasGarminKey()) return false;
  if (cache && Date.now()-cache.time<1800000) return false;
  if (syncState==='error') return false;
  if (!pending) { syncState='syncing'; data().catch(()=>{}); }
  return true;
}
async function htmlResponse(req,res,html) {
  res.setHeader('Vary','Accept-Encoding');
  const zipped=/\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const body=zipped?await compress(html):html;
  if (zipped) res.setHeader('Content-Encoding','gzip');
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
  res.end(body);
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
  if ((req.headers['content-type'] || '').includes('application/json')) {
    const value=JSON.parse(body || '{}');
    return new URLSearchParams(Object.entries(value).map(([k,v])=>[k,String(v ?? '')]));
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
    if (req.method === 'GET' && path === '/health') return json(200, { status: 'ok' });
    if (path.startsWith('/api/goals')) {
      if (req.method==='GET' && (path==='/api/goals' || path==='/api/goals/progress')) {
        if (hasGarminKey()) { try { await data(); } catch {} }
        return json(200,goalResults(store(),todayLocal()));
      }
      if (req.method==='POST' && path==='/api/goals') {
        try {
          const goal=parseAdvancedGoal(await formBody(req),store().prs());
          return json(201,{id:await store().saveGoal(goal)});
        } catch(error) { return json(400,{error:error.message}); }
      }
      const match=path.match(/^\/api\/goals\/([1-9]\d*)$/);
      if (match && ['PATCH','DELETE'].includes(req.method)) {
        try {
          const id=goalId(match[1]), previous=store().goals().find(g=>g.id===id);
          if (!previous) return json(404,{error:'Meta não encontrada.'});
          if (req.method==='DELETE') await store().archiveGoal(id,true);
          else {
            const form=new URLSearchParams(Object.entries(previous).map(([k,v])=>[k,String(v ?? '')]));
            for (const [k,v] of await formBody(req)) form.set(({startDate:'start',endDate:'end'})[k] || k,v);
            await store().saveGoal(parseAdvancedGoal(form,store().prs(),previous),id);
          }
          return json(200,{ok:true});
        } catch(error) { return json(400,{error:error.message}); }
      }
    }
    if (path==='/api/prs' && req.method==='GET') return json(200,{marks:store().prs(),best:bestMarks(store().prs())});
    if (path==='/api/prs/recalculate' && req.method==='POST') {
      try { return json(200,await recalculate(store())); }
      catch { return json(503,{error:'Não foi possível consultar as atividades Garmin.'}); }
    }
    if (path==='/recordes' && req.method==='POST') {
      let form;
      try {
        form=await formBody(req);
        if (form.get('action')==='save') {
          const mark=manualPr(form);
          if (mark.date>todayLocal()) throw new Error('A data não pode estar no futuro.');
          await store().savePr(mark);
        } else if (form.get('action')==='discard') await store().discardPr(form.get('id'));
        else if (form.get('action')==='recalculate') {
          const result=await recalculate(store());
          return res.end(prsPage(store(),todayLocal(),{notice:'Recálculo concluído. '+result.scanned+' atividades processadas e '+result.failed+' indisponíveis.'}));
        } else throw new Error('Ação inválida.');
        res.writeHead(303,{Location:'/recordes'}); return res.end();
      } catch(error) {
        res.writeHead(400,{'Content-Type':'text/html; charset=utf-8'});
        return res.end(prsPage(store(),todayLocal(),{error:error.message,form}));
      }
    }
    if (path === '/metas' && req.method === 'POST') {
      let form;
      try {
        form = await formBody(req);
        const action = form.get('action');
        if (action === 'save') {
          const id=form.get('id') ? goalId(form.get('id')) : undefined;
          const previous=id ? store().goals().find(g=>g.id===id) : undefined;
          await store().saveGoal(parseAdvancedGoal(form,store().prs(),previous),id);
        }
        else if (action === 'archive' || action === 'restore') await store().archiveGoal(goalId(form.get('id')), action === 'archive');
        else if (action === 'achieve') await store().achieveGoal(goalId(form.get('id')));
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
          await store().saveProfile(name);
        } else if (form.get('action') === 'day') await store().saveDay(parseDay(form));
        else throw new Error('Ação inválida.');
        res.writeHead(303, { Location: '/registros' });
        return res.end();
      } catch (error) { return json(400, { error: error.message }); }
    }
    if (req.method !== 'GET') return json(405, { error: 'Método não permitido.' });
    if (path==='/login') {
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      return res.end(loginPage());
    }
    if (path==='/assets/endurance-hero.svg') {
      res.writeHead(200,{'Content-Type':'image/svg+xml'});
      return res.end(readFileSync(new URL('./assets/endurance-hero.svg',import.meta.url)));
    }
    if (path === '/assets/ldr-logo.svg') {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      return res.end(readFileSync(new URL('./assets/ldr-logo.svg', import.meta.url)));
    }
    if (path === '/registros') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(recordsPage(store().profile(), store().listDays(), todayLocal()));
    }
    if (path === '/metas') {
      if (hasGarminKey()) { try { await data(); } catch {} }
      const query=new URL(req.url,'http://localhost').searchParams;
      const edit = query.get('editar');
      const editId = edit ? goalId(edit) : undefined;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(goalsPage(store(), todayLocal(), { editId,suggest:query.has('sugestao') }));
    }
    if (path==='/recordes') {
      const q=new URL(req.url,'http://localhost').searchParams;
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      return res.end(prsPage(store(),todayLocal(),{sport:q.get('sport') || 'running',
        distance:q.has('distance') ? Number(q.get('distance')) : 5000,months:q.get('months') || 'all'}));
    }
    if (path==='/api/sync-status') return json(200,{status:syncState});
    if (path === '/preview' && hasGarminKey()) {
      res.writeHead(302, { Location: '/' });
      return res.end();
    }
    if (path === '/preview') {
      const combined = addManualDays(previewData(), store().listDays());
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(render(combined.data, { manual: combined.used > 0 }));
    }
    if (path === '/api/status') {
      try { return json(200,await connectionStatus()); }
      catch(error) { return json(503,{error:error.message.startsWith('Configure ') ? error.message : 'Garmin indisponível.'}); }
    }
    if (path === '/api/dados') return json(200, (await dashboardData()).data);
    if (path === '/') {
      if (new URL(req.url,'http://localhost').searchParams.get('sync')==='retry' && syncState==='error') syncState='idle';
      const syncing=startSync();
      const combined=addManualDays(store().latest() || previewData(),store().listDays());
      return await htmlResponse(req,res,render(combined.data,{manual:combined.used>0,syncing,syncError:syncState==='error',
        goals:goalResults(store(),todayLocal())}));
    }
    return json(404, { error: 'Página não encontrada.' });
  } catch (error) {
    return json(500, { error: error.message.startsWith('Configure ') ? error.message : 'Não foi possível concluir a operação.' });
  }
});
// Acesso local enquanto não houver uma camada de acesso externa configurada.
const host = process.env.HOST || '127.0.0.1';
server.listen(port, host, () => console.log('LDR disponível na porta ' + server.address().port));
