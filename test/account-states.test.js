import test from 'node:test';
import assert from 'node:assert/strict';
import { accountStateId, remoteClient, openSupabaseStore } from '../supabase-store.js';
import { openStore } from '../store.js';

test('estados de contas mantêm coleções independentes no adaptador',async()=>{
  const rows=new Map();
  const request=async(url,options)=>{
    const parsed=new URL(url), filter=parsed.searchParams.get('id');
    const id=filter?.slice(3);
    if(options.method==='GET') return Response.json(rows.has(id)?[rows.get(id)]:[]);
    const body=JSON.parse(options.body);
    if(options.method==='POST') {
      if(!rows.has(body.id)) rows.set(body.id,body);
      return new Response(null,{status:201});
    }
    if(options.method==='PATCH') {
      const row=rows.get(id);
      if(!row || row.revision!==body.revision-1) return Response.json([]);
      rows.set(id,{...row,...body});
      return Response.json([rows.get(id)]);
    }
    throw new Error('Método inesperado.');
  };
  const config={url:'https://example.invalid',key:'fixture'};
  const first=remoteClient(config,request,'11111111-1111-4111-8111-111111111111');
  const second=remoteClient(config,request,'22222222-2222-4222-8222-222222222222');
  const empty=openStore(':memory:');
  let payload;
  try { payload=empty.exportState(); } finally { empty.close(); }
  await first.create(payload);
  await second.create(payload);
  const a=await openSupabaseStore(first), b=await openSupabaseStore(second);
  try {
    await a.saveProfile('Conta A');
    await b.saveProfile('Conta B');
    assert.equal(a.profile(),'Conta A');
    assert.equal(b.profile(),'Conta B');
    const reopened=await openSupabaseStore(first);
    try { assert.equal(reopened.profile(),'Conta A'); } finally { reopened.close(); }
  } finally { a.close(); b.close(); }
  assert.equal(accountStateId(), 'personal');
  assert.throws(()=>accountStateId('invalido'));
});

test('estado incompleto não é aberto para gravação',async()=>{
  await assert.rejects(()=>openSupabaseStore({read:async()=>({revision:0,payload:{goals:[]}})}),
    /Estado do banco incompatível/);
});
