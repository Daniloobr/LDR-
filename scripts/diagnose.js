// Diagnóstico de formatos. Não imprime valores de saúde nem credenciais.
import { fetchData } from '../garmin.js';
const original = globalThis.fetch;
function shape(value, depth = 0) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return { type: 'array', length: value.length,
    first: value.length && depth < 2 ? shape(value[0], depth + 1) : undefined };
  if (typeof value === 'object') {
    if (depth >= 2) return 'object';
    return Object.fromEntries(Object.entries(value).map(([key, item]) =>
      [key, depth === 0 ? shape(item, depth + 1) : Array.isArray(item) ? { type: 'array', length: item.length } : typeof item]));
  }
  return typeof value;
}
globalThis.fetch = async (...args) => {
  const response = await original(...args);
  const url = new URL(args[0]);
  const group = url.pathname.includes('dailySleepSummaries') ? 'sono'
    : url.pathname.includes('/hrv/daily/') ? 'hrv'
    : url.pathname.includes('/v2/dailysummaries') ? 'resumo'
    : url.pathname.includes('/bodyBattery/') ? 'bateria' : null;
  if (/\/activity-service\/activity\/\d+$/.test(url.pathname) && response.ok) {
    try {
      const body = await response.clone().json();
      const summary = body.summaryDTO ?? {};
      const fields = Object.entries(summary).filter(([key]) => /heart|zone|bpm|hrTime/i.test(key))
        .map(([key, value]) => [key, value == null ? 'null' : Array.isArray(value) ? 'array' : typeof value]);
      console.log('atividade · campos de FC', JSON.stringify(fields));
    } catch {}
  }
  if (group && response.ok) {
    try {
      const body = await response.clone().json();
      if (group === 'bateria') {
        const pairs = Array.isArray(body) ? body.flatMap(x => x.bodyBatteryValuesArray ?? []) : [];
        console.log(group, JSON.stringify({ entries: pairs.length,
          values: pairs.reduce((counts, pair) => {
            const type = !Array.isArray(pair) ? 'other' : pair[1] === null ? 'null' : typeof pair[1];
            counts[type] = (counts[type] ?? 0) + 1; return counts;
          }, {}) }));
      } else if (group === 'resumo') {
        const first = body.data?.[0] ?? {};
        console.log(group, JSON.stringify({ count: body.data?.length,
          heartRate: shape(first.heartRate), stress: shape(first.stress), battery: shape(first.bodyBattery) }));
      } else console.log(group, JSON.stringify(shape(body)));
    }
    catch { console.log(group, 'sem JSON'); }
  }
  return response;
};
try { await fetchData(7); }
catch { console.error('Diagnóstico incompleto.'); process.exitCode = 1; }
