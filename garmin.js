import { datesBetween, localDate, shiftDate, transform, classifySport, localActivityId } from './transform.js';

const base = 'https://personal.connectapi.garmin.com';
const apiKey = () => process.env.GARMIN_API_KEY?.trim() || process.env.GARMIN_PERSONAL_API_KEY?.trim() || '';
export const hasGarminKey = () => Boolean(apiKey());
let token;
let expires = 0;
let exchange;
async function getToken() {
  if (token && Date.now() < expires) return token;
  if (exchange) return exchange;
  exchange = (async () => {
    const key = apiKey();
    if (!key) throw new Error('Configure GARMIN_PERSONAL_API_KEY no servidor.');
    const response = await fetch(base + '/personalapitoken-service/personal-api/personal-api-key/token', {
      method: 'POST', headers: { Authorization: 'ApiKey ' + key, Accept: '*/*' },
      signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) throw new Error('Falha na conexão Garmin (' + response.status + ').');
    const value = (await response.text()).trim();
    if (!value) throw new Error('Resposta vazia da Garmin.');
    let exp;
    try { exp = JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString()).exp * 1000; } catch {}
    token = value;
    expires = Math.min(Date.now() + 23 * 3600000, Number.isFinite(exp) ? exp - 3600000 : Infinity);
    return token;
  })();
  try { return await exchange; } finally { exchange = undefined; }
}
async function read(path, params = {}) {
  const url = new URL(base + path);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  let renewed = false, rateRetries = 0;
  while (true) {
    const bearer = await getToken();
    const response = await fetch(url, {
      headers: { Authorization: 'Bearer ' + bearer, Accept: '*/*' },
      signal: AbortSignal.timeout(30000)
    });
    if (response.status === 401 && !renewed) {
      renewed = true; token = undefined; expires = 0; continue;
    }
    if (response.status === 429 && rateRetries++ < 3) {
      let seconds = Number(response.headers.get('retry-after'));
      try { seconds ||= Number((await response.json()).retryInSeconds); } catch {}
      await new Promise(resolve => setTimeout(resolve, Math.min(60, Math.max(1, seconds || 10)) * 1000));
      continue;
    }
    if (response.status === 204 || response.status === 404) return null;
    if (!response.ok) throw new Error('Consulta Garmin indisponível (' + response.status + ').');
    return response.json();
  }
}
export { read as readGarmin };
export async function activityRefs(period = 30) {
  const zone = process.env.GARMIN_ZONE || 'UTC';
  const today = localDate(new Date(), zone), start = shiftDate(today, 1-period);
  const refs = [];
  for (let offset=0; ; offset+=100) {
    const page = await read('/activitylist-service/activities/search/activities', {
      start:offset, limit:100, startDate:start, endDate:today
    });
    if (page === null) break;
    if (!Array.isArray(page)) throw new Error('Lista de atividades indisponível.');
    for (const a of page) {
      const sport=classifySport(a.activityType?.typeKey), date=a.startTimeLocal?.slice(0,10);
      if (!a.isParent && a.activityId != null && ['running','cycling','swimming'].includes(sport) && date >= start && date <= today)
        refs.push({id:localActivityId(a.activityId),remoteId:String(a.activityId),sport,date});
    }
    if (page.length < 100 || offset >= 100000) break;
  }
  return [...new Map(refs.map(r=>[r.id,r])).values()];
}
export async function activityFit(remoteId) {
  const response=await fetch(base + '/download-service/files/activity/' + encodeURIComponent(remoteId), {
    headers:{Authorization:'Bearer ' + await getToken(),Accept:'application/octet-stream'},
    signal:AbortSignal.timeout(30000)
  });
  if (response.status === 404 || response.status === 204) return null;
  if (!response.ok) throw new Error('Arquivo da atividade indisponível.');
  const bytes=await response.arrayBuffer();
  if (bytes.byteLength > 50*1024*1024) throw new Error('Arquivo muito grande.');
  return bytes;
}
export async function connectionStatus() {
  const settings = await read('/userprofile-service/userprofile/settings');
  if (!settings) throw new Error('Configurações Garmin indisponíveis.');
  return { connected: true };
}
export async function fetchData(period = 30) {
  if (!Number.isInteger(period) || period < 1 || period > 366) throw new Error('Período inválido.');
  const settings = await read('/userprofile-service/userprofile/settings');
  const zone = process.env.GARMIN_ZONE || settings?.timeZone?.timeZoneId || settings?.timeZone || 'UTC';
  new Intl.DateTimeFormat('en', { timeZone: zone });
  const now = new Date();
  const today = localDate(now, zone);
  const start = shiftDate(today, 1 - period);
  const sleep = [], hrv = [], summaries = [], battery = [], activities = [];
  const dates = datesBetween(start, today);
  for (let i = 0; i < dates.length; i += 28) {
    const from = dates[i], end = dates[Math.min(i + 27, dates.length - 1)];
    const range = { startDate: from, endDate: end };
    sleep.push(...(await read('/sleep-service/sleep/dailySleepSummariesByDate', range) ?? []));
    const h = await read('/hrv-service/hrv/daily/' + from + '/' + end);
    hrv.push(...(h?.hrvSummaries ?? []));
    const s = await read('/usersummary-service/v2/dailysummaries', range);
    summaries.push(...(s?.data ?? []));
    battery.push(...(await read('/wellness-service/wellness/bodyBattery/reports/daily', range) ?? []));
  }
  for (let offset = 0; ; ) {
    const page = await read('/activitylist-service/activities/search/activities', {
      start: offset, limit: 100, startDate: start, endDate: today
    });
    if (!Array.isArray(page)) { if (page === null) break; throw new Error('Formato de atividades inesperado.'); }
    activities.push(...page);
    if (page.length < 100) break;
    offset += page.length;
    if (offset > 100000) throw new Error('Limite de paginação atingido.');
  }
  for (const activity of activities) {
    if (!activity.isParent && activity.activityId != null && classifySport(activity.activityType?.typeKey)) {
      const detail = await read('/activity-service/activity/' + encodeURIComponent(String(activity.activityId)));
      if (detail?.summaryDTO) activity.summaryDTO = detail.summaryDTO;
    }
  }
  return transform({ sleep, hrv, summaries, battery, activities, start, today, zone, at: now.toISOString() });
}
