import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openStore } from '../store.js';
import { remoteClient } from '../supabase-store.js';

const source=process.env.LDR_DB_PATH || './data/ldr.sqlite';
try {
  if (source === ':memory:' || !existsSync(source)) throw new Error('Banco SQLite não encontrado.');
  const directory=join(dirname(resolve(source)),'backups');
  mkdirSync(directory,{recursive:true});
  const backup=join(directory,'pre-migracao-'+new Date().toISOString().replace(/[:.]/g,'-')+'.sqlite');
  const db=new DatabaseSync(source);
  try { db.prepare('VACUUM INTO ?').run(backup); } finally { db.close(); }
  const store=openStore(source);
  let payload;
  try { payload=store.exportState(); } finally { store.close(); }
  const newAccount=process.argv.includes('--new-account') ? randomUUID() : undefined;
  const client=remoteClient(undefined,fetch,newAccount);
  const canonical=x=>Array.isArray(x)?x.map(canonical):x && typeof x==='object'?
    Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
  const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
  const existing=await client.read();
  if (existing && !equal(existing.payload,payload)) throw new Error('Supabase já contém dados diferentes. Migração interrompida.');
  if (!existing) await client.create(payload);
  const verified=await client.read();
  if (!verified || !equal(verified.payload,payload)) throw new Error('Conferência da migração falhou.');
  console.log('Migração conferida. Backup local criado.');
  if (newAccount) console.log('Identificador da nova conta: '+newAccount);
  console.log(JSON.stringify(Object.fromEntries(Object.entries(payload).map(([k,v])=>[k,v.length])),null,2));
} catch(error) {
  console.error(error.message.startsWith('Banco ') || error.message.startsWith('Supabase ') ||
    error.message.startsWith('Configure ') || error.message.startsWith('Migração ') ? error.message : 'Migração não concluída.');
  process.exitCode=1;
}
