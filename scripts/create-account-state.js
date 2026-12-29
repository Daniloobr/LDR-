import { randomUUID } from 'node:crypto';
import { openStore } from '../store.js';
import { remoteClient, supabaseConfig } from '../supabase-store.js';

// Cria somente o estado de dados. O identificador não é uma credencial de acesso.
try {
  const config=supabaseConfig();
  const accountId=randomUUID();
  const store=openStore(':memory:');
  let payload;
  try { payload=store.exportState(); } finally { store.close(); }
  const client=remoteClient(config,fetch,accountId);
  await client.create(payload);
  const saved=await client.read();
  if (!saved) throw new Error('Falha ao confirmar o cadastro.');
  console.log('Estado de conta criado. Identificador: '+accountId);
} catch(error) {
  console.error(error.message.startsWith('Configure ') ? error.message : 'Não foi possível criar o estado da conta.');
  process.exitCode=1;
}
