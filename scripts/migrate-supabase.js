import { randomUUID } from 'node:crypto';
import { prepareLocalMigration } from '../migration-local.js';
import { remoteClient } from '../supabase-store.js';
import { openStore } from '../store.js';

const canonical=x=>Array.isArray(x)?x.map(canonical):x && typeof x==='object'?
  Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
try {
  const source=process.env.LDR_DB_PATH || './data/ldr.sqlite';
  const {backup,payload}=prepareLocalMigration(source);
  const check=openStore(':memory:');
  try {
    check.importState(payload);
    if (!equal(check.exportState(),payload)) throw new Error('Migração local inconsistente.');
  } finally { check.close(); }
  const counts=Object.fromEntries(Object.entries(payload).map(([k,v])=>[k,v.length]));
  console.log('Cópia local validada. Backup: '+backup);
  console.log(JSON.stringify(counts,null,2));
  if (!process.argv.includes('--execute')) {
    console.log('Simulação concluída. Nenhum dado enviado ao Supabase.');
  } else {
    const newAccount=process.argv.includes('--new-account') ? randomUUID() : undefined;
    const client=remoteClient(undefined,fetch,newAccount);
    const existing=await client.read();
    if (existing && !equal(existing.payload,payload)) throw new Error('Supabase já contém dados diferentes. Migração interrompida.');
    if (!existing) await client.create(payload);
    const verified=await client.read();
    if (!verified || !equal(verified.payload,payload)) throw new Error('Migração remota não conferida.');
    console.log('Migração conferida.');
    if (newAccount) console.log('Identificador da nova conta: '+newAccount);
  }
} catch(error) {
  console.error(/^(Banco |Supabase |Configure |Migração )/.test(error.message) ? error.message : 'Migração não concluída.');
  process.exitCode=1;
}
