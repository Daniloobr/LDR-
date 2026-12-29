import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSupabase } from '../supabase-check.js';

test('verificação consulta zero registros e interpreta respostas',async()=>{
  const config={url:'http://127.0.0.1',key:'fixture'};
  const result=await checkSupabase(config,async url=>{
    const parsed=new URL(url);
    assert.equal(parsed.searchParams.get('limit'),'0');
    assert.equal(parsed.searchParams.get('select'),'revision');
    return Response.json([]);
  });
  assert.deepEqual(result,{connected:true,tableAvailable:true});
  assert.deepEqual(await checkSupabase(config,async()=>Response.json({code:'PGRST205'},{status:404})),
    {connected:true,tableAvailable:false});
  assert.deepEqual(await checkSupabase(config,async()=>new Response(null,{status:404})),
    {connected:false,status:404});
  assert.deepEqual(await checkSupabase(config,async()=>new Response(null,{status:401})),
    {connected:false,status:401});
});
