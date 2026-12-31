import test from 'node:test';
import assert from 'node:assert/strict';
import { Encoder, Profile } from '@garmin/fitsdk';
import { fastestDistance, poolDistance, manualPr, bestMarks, marksFromFit } from '../prs.js';
import { parseAdvancedGoal, evaluateGoal, goalWindow } from '../goals-v2.js';
import { openStore } from '../store.js';
import { openSupabaseStore } from '../supabase-store.js';
import { localActivityId, classifySport } from '../transform.js';
import { recalculate } from '../pr-sync.js';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dashboardGoalsPanel } from '../dashboard-goals.js';
import { render } from '../template.js';

test('navegação do painel usa links próprios e mantém metas fora do fluxo inicial',()=>{
  const html=render({}, {goals:[]});
  assert.match(html,/<nav class="ldr-dashboard-nav"/);
  assert.match(html,/href="\/metas"[^>]*aria-label="Metas e objetivos"/);
  assert.match(html,/href="\/recordes"[^>]*aria-label="Recordes"/);
  assert.doesNotMatch(html,/<nav class="ldr-links"/);
  assert.ok(html.indexOf('class="ldr-goals-footer"')>html.indexOf('id="root"'));
  const syncing=render({}, {syncing:true});
  assert.match(syncing,/id="sync-note"/);
  assert.match(syncing,/Atualizar painel/);
  assert.doesNotMatch(syncing,/http-equiv="refresh"/);
});

test('resumo de metas mostra alvo de tempo e estado sem medições',()=>{
  const empty=dashboardGoalsPanel([]);
  assert.match(empty,/Criar primeira meta/);
  const html=dashboardGoalsPanel([{title:'Corrida 5 km',metric:'pr_time',sport:'running',
    prDistance:5000,target:1500,status:'active',endDate:'2026-12-31',
    progress:{value:null,percent:null}}]);
  assert.match(html,/25:00/);
  assert.match(html,/Sem dados para calcular/);
});

test('trecho contínuo, pausas e tiros de piscina',()=>{
  assert.equal(fastestDistance([{t:0,d:0},{t:10,d:100},{t:20,d:250}],150),10);
  assert.equal(fastestDistance([{t:0,d:0},{t:10,d:100},{t:60,d:300}],150),null);
  assert.equal(poolDistance([{lengthType:'active',totalTimerTime:20},{lengthType:'idle',totalTimerTime:10},
    {lengthType:'active',totalTimerTime:22}],50,100),null);
  assert.equal(poolDistance([{lengthType:'active',totalTimerTime:20},{lengthType:'active',totalTimerTime:22}],50,100),42);
  assert.equal(classifySport('street_running'),'running');
  assert.equal(classifySport('cyclocross'),'cycling');
  assert.equal(localActivityId(123),localActivityId(123));
});

test('decodifica FIT sintético apenas no teste',()=>{
  const encoder=new Encoder(), base=new Date('2025-01-01T12:00:00Z');
  encoder.onMesg(Profile.MesgNum.FILE_ID,{manufacturer:'development',type:'activity',timeCreated:base});
  for(let i=0;i<=120;i++) encoder.onMesg(Profile.MesgNum.RECORD,{timestamp:new Date(+base+i*1000),distance:i*10});
  encoder.onMesg(Profile.MesgNum.SESSION,{startTime:base,timestamp:new Date(+base+120000),sport:'running',totalDistance:1200});
  const marks=marksFromFit(encoder.close(),{id:42,sport:'running',date:'2025-01-01'});
  assert.ok(marks.some(p=>p.distanceM===0 && p.maxM===1200));
  assert.equal(marks.find(p=>p.distanceM===1000)?.timeSeconds,100);
});

test('PR manual melhor preservado e baseline da meta',()=>{
  const manual=manualPr(new URLSearchParams({sport:'running',distance:'5000',time:'27:00',date:'2025-01-01'}));
  const faster={...manual,id:'second',timeSeconds:1560};
  assert.equal(bestMarks([manual,faster])[0].timeSeconds,1560);
  const goal=parseAdvancedGoal(new URLSearchParams({title:'5 km',metric:'pr_time',sport:'running',
    prDistance:'5000',target:'1500',start:'2025-01-01',end:'2025-12-31',period:'yearly'}),[manual]);
  assert.equal(goal.baseline,1620);
  const result=evaluateGoal(goal,{days:[],sessions:[]},[faster],'2025-03-01');
  assert.equal(result.currentPr,1560);
  assert.equal(result.progress.percent,50);
});

test('tempo de meta e pace aceitam minutos e segundos',()=>{
  const form=new URLSearchParams({title:'Corrida 5 km',metric:'pr_time',sport:'running',prDistance:'5000',
    targetTime:'25:00',start:'2025-01-01',end:'2025-12-31'});
  assert.equal(parseAdvancedGoal(form).target,1500);
  form.set('metric','pace'); form.set('targetTime','5:00');
  assert.equal(parseAdvancedGoal(form).target,300);
  form.set('targetTime','5:99');
  assert.throws(()=>parseAdvancedGoal(form));
});

test('distância semanal filtra esporte e janela',()=>{
  const goal={metric:'distance',type:'DISTANCE',sport:'running',target:20,direction:'at_least',
    period:'weekly',start:'2025-01-06',end:'2025-01-12'};
  assert.deepEqual(goalWindow(goal,'2025-01-15'),{start:'2025-01-13',end:'2025-01-19'});
  const r=evaluateGoal(goal,{days:[],sessions:[
    {date:'2025-01-14',sport:'running',done:true,r:{distanceKm:7}},
    {date:'2025-01-14',sport:'cycling',done:true,r:{distanceKm:30}},
    {date:'2025-01-10',sport:'running',done:true,r:{distanceKm:10}}
  ]},[],'2025-01-15');
  assert.equal(r.progress.value,7);
});

test('adaptador Supabase simulado persiste e não confirma escrita falha',async()=>{
  const local=openStore(':memory:');
  let remote={revision:0,payload:local.exportState()}, fail=false;
  local.close();
  const client={read:async()=>structuredClone(remote),update:async(revision,payload)=>{
    if(fail || revision!==remote.revision) throw new Error('Falha simulada');
    remote={revision:revision+1,payload:structuredClone(payload)};
  }};
  const store=await openSupabaseStore(client);
  try {
    await store.saveProfile('Teste');
    assert.equal(store.profile(),'Teste');
    fail=true;
    await assert.rejects(store.saveProfile('Outro'));
    assert.equal(store.profile(),'Teste');
  } finally {store.close();}
  const reopened=await openSupabaseStore(client);
  try {assert.equal(reopened.profile(),'Teste');} finally {reopened.close();}
});

test('recálculo FIT é repetível e respeita descarte',async()=>{
  const base=new Date('2025-01-01T12:00:00Z'), encoder=new Encoder();
  encoder.onMesg(Profile.MesgNum.FILE_ID,{manufacturer:'development',type:'activity',timeCreated:base});
  for(let i=0;i<=120;i++) encoder.onMesg(Profile.MesgNum.RECORD,{timestamp:new Date(+base+i*1000),distance:i*10});
  encoder.onMesg(Profile.MesgNum.SESSION,{startTime:base,timestamp:new Date(+base+120000),sport:'running',totalDistance:1200});
  const bytes=encoder.close();
  const date=new Date().toISOString().slice(0,10);
  const original=globalThis.fetch, key=process.env.GARMIN_API_KEY;
  process.env.GARMIN_API_KEY='fixture';
  globalThis.fetch=async input=>{
    const path=new URL(input).pathname;
    if (path.includes('personal-api-key/token')) return new Response('fixture-token');
    if (path.includes('/search/activities')) return Response.json([{activityId:123,startTimeLocal:date+' 12:00:00',activityType:{typeKey:'running'}}]);
    if (path.includes('/download-service/')) return new Response(bytes);
    throw new Error('Rota inesperada.');
  };
  const store=openStore(':memory:');
  try {
    assert.equal((await recalculate(store)).scanned,1);
    const mark=store.prs().find(p=>p.distanceM===1000);
    assert.equal(mark.timeSeconds,100);
    store.discardPr(mark.id);
    assert.equal((await recalculate(store)).skipped,1);
    assert.equal(bestMarks(store.prs()).some(p=>p.distanceM===1000),false);
  } finally {
    store.close(); globalThis.fetch=original;
    if(key===undefined) delete process.env.GARMIN_API_KEY; else process.env.GARMIN_API_KEY=key;
  }
});

test('API cria, edita, arquiva e recupera metas após reinício; erro preserva marcas',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'ldr-api-test-')), path=join(dir,'test.sqlite');
  const authPath=join(dir,'auth.sqlite');
  const encKey='0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  let child;
  async function start() {
    child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'0',HOST:'127.0.0.1',
      LDR_AUTH_STORE:'sqlite',LDR_STORE:'sqlite',LDR_DB_PATH:path,LDR_AUTH_DB_PATH:authPath,
      ENCRYPTION_KEY:encKey,GARMIN_API_KEY:'',GARMIN_PERSONAL_API_KEY:''},stdio:['ignore','pipe','pipe']});
    const [chunk]=await once(child.stdout,'data',{signal:AbortSignal.timeout(15000)});
    return 'http://127.0.0.1:'+String(chunk).match(/porta (\d+)/)[1];
  }
  async function stop() { if(child && child.exitCode===null) {const exit=once(child,'exit'); child.kill(); await exit;} }
  const cookiesOf=res=>(res.headers.getSetCookie?.() || []).map(c=>c.split(';')[0]).join('; ');
  try {
    let base=await start();
    const health=await (await fetch(base+'/health')).json();
    assert.equal(health.status,'ok'); assert.equal(health.db,'ok');
    const reg=await fetch(base+'/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:'Mission User',email:'mission@example.com',password:'StrongPass1',confirmPassword:'StrongPass1'})});
    assert.equal(reg.status,201);
    let cookie=cookiesOf(reg), csrf=(await reg.json()).csrfToken;
    const post=(url,obj)=>fetch(base+url,{method:'POST',headers:{Cookie:cookie,'X-CSRF-Token':csrf},
      body:new URLSearchParams(obj),redirect:'manual'});
    const created=await fetch(base+'/api/goals',{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf},
      body:JSON.stringify({title:'Corrida',metric:'distance',sport:'running',target:20,direction:'at_least',
        period:'weekly',startDate:'2025-01-01',endDate:'2025-01-07'})});
    assert.equal(created.status,201);
    const {id}=await created.json();
    assert.equal((await fetch(base+'/api/goals/'+id,{method:'PATCH',headers:{'Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf},
      body:JSON.stringify({target:25})})).status,200);
    assert.equal((await fetch(base+'/api/goals/'+id,{method:'DELETE',headers:{Cookie:cookie,'X-CSRF-Token':csrf}})).status,200);
    assert.equal((await post('/recordes',{action:'save',sport:'running',distance:'5000',time:'25:00',date:'2025-01-01'})).status,303);
    const invalid=await post('/recordes',{action:'save',sport:'running',distance:'5000',time:'erro',date:'2025-01-01'});
    assert.equal(invalid.status,400);
    assert.match(await invalid.text(),/25:00/);
    await stop(); base=await start();
    const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email:'mission@example.com',password:'StrongPass1'})});
    assert.equal(login.status,200);
    cookie=cookiesOf(login); csrf=(await login.json()).csrfToken;
    const goals=await (await fetch(base+'/api/goals',{headers:{Cookie:cookie}})).json();
    assert.equal(goals[0].target,25); assert.equal(goals[0].status,'archived');
    assert.equal((await (await fetch(base+'/api/prs',{headers:{Cookie:cookie}})).json()).best[0].timeSeconds,1500);
  } finally {await stop(); rmSync(dir,{recursive:true,force:true});}
});
