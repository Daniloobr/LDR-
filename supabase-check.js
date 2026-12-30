import { supabaseConfig } from './supabase-store.js';

// Consulta somente a estrutura da tabela, sem retornar registros.
export async function checkSupabase(config=supabaseConfig(),request=fetch) {
  const response=await request(config.url+'/rest/v1/ldr_state?select=revision&limit=0',{
    headers:{apikey:config.key,Authorization:'Bearer '+config.key},signal:AbortSignal.timeout(15000)
  });
  if(response.ok) return {connected:true,tableAvailable:true};
  if(response.status===404) {
    const body=await response.json().catch(()=>null);
    if(['PGRST205','42P01'].includes(body?.code)) return {connected:true,tableAvailable:false};
  }
  return {connected:false,status:response.status};
}
