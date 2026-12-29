import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { openStore } from '../store.js';
import { transform } from '../transform.js';
const run=promisify(execFile);

test('simulação preserva SQLite e migração fictícia confere todas as coleções',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'ldr-migration-test-'));
  const source=join(dir,'fixture.sqlite');
  const store=openStore(source);
  let expected;
  try {
    store.saveProfile('Atleta fictício');
    store.saveDay({date:'2025-01-01',sleep:420,hrv:45,rest:60});
    store.saveSnapshot(transform({start:'2025-01-01',today:'2025-01-02',zone:'UTC',
      at:'2025-01-02T12:00:00Z',
      sleep:[{calendarDate:'2025-01-01',sleepTimeSeconds:25200}],
      battery:[{bodyBatteryValuesArray:[[1735689600000,50]]}],
      activities:[{activityId:1,startTimeLocal:'2025-01-01 10:00:00',
        activityType:{typeKey:'running'},duration:1800,distance:5000}]}));
    store.saveGoal({title:'Meta fictícia',metric:'distance',sport:'running',direction:'at_least',
      target:10,start:'2025-01-01',end:'2025-01-07'});
    store.savePr({id:'fixture',sport:'running',distanceM:5000,timeSeconds:1500,date:'2025-01-01'});
    store.markScanned(1);
    expected=JSON.parse(JSON.stringify(store.exportState()));
  } finally { store.close(); }
  const original=readFileSync(source);
  let row=null, requests=0;
  const server=createServer(async(req,res)=>{
    requests++;
    res.setHeader('Content-Type','application/json');
    if(req.method==='GET') return res.end(JSON.stringify(row?[row]:[]));
    if(req.method==='POST') {
      let body=''; for await(const chunk of req) body+=chunk;
      row=JSON.parse(body); res.writeHead(201); return res.end();
    }
    res.writeHead(405); res.end();
  });
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  try {
    const env={...process.env,LDR_DB_PATH:source,LDR_ACCOUNT_ID:'',
      SUPABASE_URL:'http://127.0.0.1:'+server.address().port,SUPABASE_SECRET_KEY:'fixture'};
    const args=['scripts/migrate-supabase.js'];
    const dry=await run(process.execPath,args,{env});
    assert.match(dry.stdout,/Nenhum dado enviado/);
    assert.equal(requests,0);
    const actual=await run(process.execPath,[...args,'--execute','--new-account'],{env});
    assert.match(actual.stdout,/Migração conferida/);
    assert.match(row.id,/^user:/);
    assert.deepEqual(row.payload,expected);
    assert.deepEqual(readFileSync(source),original);
    assert.equal(readdirSync(join(dir,'backups')).length,2);
  } finally {
    await new Promise(resolve=>server.close(resolve));
    rmSync(dir,{recursive:true,force:true});
  }
});
