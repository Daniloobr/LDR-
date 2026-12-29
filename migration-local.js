import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { openStore } from './store.js';

export function prepareLocalMigration(source) {
  if (source===':memory:' || !existsSync(source)) throw new Error('Banco SQLite não encontrado.');
  const directory=join(dirname(resolve(source)),'backups');
  mkdirSync(directory,{recursive:true});
  const backup=join(directory,'pre-migracao-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID()+'.sqlite');
  const original=new DatabaseSync(source,{readOnly:true});
  try { original.prepare('VACUUM INTO ?').run(backup); } finally { original.close(); }
  // Atualizações de estrutura são aplicadas somente à cópia de trabalho.
  const temporary=mkdtempSync(join(tmpdir(),'ldr-migration-'));
  try {
    const working=join(temporary,'working.sqlite');
    copyFileSync(backup,working);
    const store=openStore(working);
    try { return {backup,payload:store.exportState()}; } finally { store.close(); }
  } finally { rmSync(temporary,{recursive:true,force:true}); }
}
