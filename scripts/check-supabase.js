import { checkSupabase } from '../supabase-check.js';
try {
  const result=await checkSupabase();
  if(!result.connected) {
    console.error('Conexão não confirmada (HTTP '+result.status+').');
    process.exitCode=1;
  } else if(!result.tableAvailable) {
    console.log('Projeto respondeu. A tabela ldr_state ainda não está disponível.');
    process.exitCode=1;
  } else console.log('Conexão confirmada. Tabela disponível. Nenhum registro consultado.');
} catch(error) {
  console.error(error.message.startsWith('Configure ')?error.message:'Não foi possível confirmar a conexão.');
  process.exitCode=1;
}
