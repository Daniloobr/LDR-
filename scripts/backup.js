import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const source = process.env.LDR_DB_PATH || './data/ldr.sqlite';
if (source === ':memory:' || !existsSync(source)) {
  console.error('Banco local não encontrado. Inicie o LDR primeiro.');
  process.exit(1);
}
const directory = join(dirname(resolve(source)), 'backups');
mkdirSync(directory, { recursive: true });
const destination = join(directory, 'ldr-' + new Date().toISOString().replace(/[:.]/g, '-') + '.sqlite');
const db = new DatabaseSync(source);
try {
  db.prepare('VACUUM INTO ?').run(destination);
  console.log('Cópia criada em ' + destination);
} finally { db.close(); }
