import { openStore } from './store.js';

const writes = new Set(['saveSnapshot','saveDay','saveProfile','saveGoal','archiveGoal','achieveGoal','savePr','discardPr','markScanned','saveScan']);
export function supabaseConfig(env=process.env) {
  const url=env.SUPABASE_URL?.trim(), key=env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key) throw new Error('Configure SUPABASE_URL e SUPABASE_SECRET_KEY.');
  const parsed=new URL(url);
  if (parsed.protocol !== 'https:' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost')
    throw new Error('URL do Supabase inválida.');
  return {url:parsed.origin,key};
}
export function accountStateId(accountId) {
  if (!accountId) return 'personal';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accountId))
    throw new Error('Identificador de conta inválido.');
  return 'user:' + accountId.toLowerCase();
}
export function remoteClient(config=supabaseConfig(), request=fetch, accountId=process.env.LDR_ACCOUNT_ID) {
  const stateId=accountStateId(accountId);
  const selection='?id=eq.'+encodeURIComponent(stateId);
  async function call(method, query='', body, prefer) {
    const response=await request(config.url + '/rest/v1/ldr_state' + query, {
      method, headers:{apikey:config.key,Authorization:'Bearer '+config.key,'Content-Type':'application/json',...(prefer ? {Prefer:prefer} : {})},
      ...(body ? {body:JSON.stringify(body)} : {}), signal:AbortSignal.timeout(60000)
    });
    if (!response.ok) throw new Error('Supabase indisponível (' + response.status + ').');
    const text=await response.text();
    return text ? JSON.parse(text) : null;
  }
  return {
    async read() { return (await call('GET',selection+'&select=id,revision,payload'))?.[0] || null; },
    async create(payload) { await call('POST','?on_conflict=id',{id:stateId,revision:0,payload},'resolution=ignore-duplicates,return=minimal'); },
    async update(revision,payload) {
      const rows=await call('PATCH',selection+'&revision=eq.'+revision,{revision:revision+1,payload},'return=representation');
      if (!rows?.length) throw new Error('O banco mudou em outra instância. Reinicie o LDR antes de tentar novamente.');
    }
  };
}
export async function openSupabaseStore(client=remoteClient()) {
  const row=await client.read();
  if (!row) throw new Error('Estado da conta ainda não foi criado no Supabase.');
  let mirror=openStore(':memory:'), revision=Number(row.revision), queue=Promise.resolve();
  try {
    const expected=Object.keys(mirror.exportState());
    if (!row.payload || expected.some(k=>!Array.isArray(row.payload[k])) ||
        Object.keys(row.payload).some(k=>!expected.includes(k)))
      throw new Error('Estado do banco incompatível com esta versão do LDR.');
    mirror.importState(row.payload);
  } catch(error) { mirror.close(); throw error; }
  const readMethods=['latest','listDays','profile','history','goals','prs','scanned','exportState'];
  const api=Object.fromEntries(readMethods.map(name=>[name,(...args)=>mirror[name](...args)]));
  for (const name of writes) api[name]=(...args)=>{
    const operation=queue.then(async()=>{
      const next=openStore(':memory:');
      try {
        next.importState(mirror.exportState());
        const result=next[name](...args);
        await client.update(revision,next.exportState());
        mirror.close(); mirror=next; revision++;
        return result;
      } catch(error) { next.close(); throw error; }
    });
    queue=operation.catch(()=>{});
    return operation;
  };
  api.close=()=>mirror.close();
  return api;
}
