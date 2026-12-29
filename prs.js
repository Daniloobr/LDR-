import { Decoder, Stream } from '@garmin/fitsdk';
import { randomUUID } from 'node:crypto';
import { validDate } from './goals.js';

export const distances = {
  running: [1000, 1609.344, 5000, 10000, 21000, 42000],
  cycling: [10000, 20000, 40000, 50000, 100000],
  swimming: [100, 400, 1500]
};
export const distanceLabel = (sport, meters) => meters === 1609.344 ? '1 milha' :
  sport === 'swimming' ? meters + ' m' : meters / 1000 + ' km';
export const secondsText = seconds => {
  if (!Number.isFinite(seconds)) return '—';
  const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return (h ? h + ':' + String(m).padStart(2,'0') : String(m)) + ':' + String(s % 60).padStart(2,'0');
};
export function parseTime(text) {
  if (!/^\d{1,3}:\d{2}(:\d{2})?$/.test(text || '')) throw new Error('Use mm:ss ou h:mm:ss.');
  const parts = text.split(':').map(Number);
  if (parts.slice(1).some(v => v >= 60)) throw new Error('Tempo inválido.');
  const value = parts.reduce((a,b) => a*60+b,0);
  if (!value) throw new Error('O tempo deve ser positivo.');
  return value;
}
export function manualPr(form) {
  const sport = form.get('sport'), distanceM = Number(form.get('distance'));
  const date = form.get('date');
  if (!Object.hasOwn(distances,sport) || !validDate(date)) throw new Error('Modalidade ou data inválida.');
  if (distanceM === 0) {
    const maxM = Number(form.get('maxM'));
    if (!Number.isFinite(maxM) || maxM <= 0 || maxM > 1000000) throw new Error('Distância inválida.');
    return {id:randomUUID(),sport,distanceM:0,maxM,date,source:'manual',discarded:false};
  }
  if (!distances[sport].includes(distanceM)) throw new Error('Distância inválida.');
  return {id:randomUUID(),sport,distanceM,timeSeconds:parseTime(form.get('time')),date,source:'manual',discarded:false};
}
export function bestMarks(marks) {
  const best = new Map();
  for (const mark of marks) {
    if (mark.discarded) continue;
    const key = mark.sport + ':' + mark.distanceM;
    const previous = best.get(key);
    if (!previous || (mark.distanceM === 0 ? mark.maxM > previous.maxM : mark.timeSeconds < previous.timeSeconds))
      best.set(key,mark);
  }
  return [...best.values()];
}
// Interpolação linear somente dentro de trechos contínuos observados.
export function fastestDistance(points, target) {
  if (!(target > 0)) return null;
  let best = Infinity, segment = [];
  function scan(p) {
    if (p.length < 2 || p.at(-1).d - p[0].d < target) return;
    function timeAt(d) {
      let lo = 0, hi = p.length - 1;
      while (lo < hi) { const mid = (lo+hi) >> 1; if (p[mid].d < d) lo=mid+1; else hi=mid; }
      if (p[lo].d === d || lo === 0) return p[lo].t;
      const a=p[lo-1], b=p[lo];
      return a.t+(d-a.d)*(b.t-a.t)/(b.d-a.d);
    }
    for (const v of p) {
      if (v.d + target <= p.at(-1).d) best=Math.min(best,timeAt(v.d+target)-v.t);
      if (v.d - target >= p[0].d) best=Math.min(best,v.t-timeAt(v.d-target));
    }
  }
  for (const p of points) {
    if (!Number.isFinite(p.t) || !Number.isFinite(p.d)) { scan(segment); segment=[]; continue; }
    const last=segment.at(-1);
    if (last && (p.t <= last.t || p.d < last.d || p.t-last.t > 30)) { scan(segment); segment=[]; }
    segment.push(p);
  }
  scan(segment);
  return Number.isFinite(best) && best > 0 ? best : null;
}
export function poolDistance(lengths, poolM, target) {
  if (!(poolM > 0) || !Number.isInteger(target/poolM)) return null;
  const needed=target/poolM;
  let run=[], best=Infinity;
  for (const l of lengths) {
    if (l.lengthType !== 'active' || !Number.isFinite(l.totalTimerTime) || l.totalTimerTime <= 0) { run=[]; continue; }
    run.push(l.totalTimerTime);
    if (run.length > needed) run.shift();
    if (run.length === needed) best=Math.min(best,run.reduce((a,b)=>a+b,0));
  }
  return Number.isFinite(best) ? best : null;
}
export function marksFromFit(bytes, ref) {
  const stream=Stream.fromByteArray([...new Uint8Array(bytes)]);
  const decoder=new Decoder(stream);
  if (!decoder.isFIT() || !decoder.checkIntegrity()) throw new Error('Arquivo FIT inválido.');
  const {messages,errors}=decoder.read();
  if (errors.length) throw new Error('Não foi possível decodificar o FIT.');
  const records=messages.recordMesgs || [];
  const events=(messages.eventMesgs || []).filter(e => e.event === 'timer' && ['stop','stopAll','stopDisable','stopDisableAll','start'].includes(e.eventType))
    .map(e => ({t:new Date(e.timestamp).getTime()/1000,type:e.eventType})).filter(e=>Number.isFinite(e.t)).sort((a,b)=>a.t-b.t);
  let ei=0, running=true;
  const points=[];
  for (const r of records) {
    const t=new Date(r.timestamp).getTime()/1000;
    while (ei<events.length && events[ei].t<=t) {
      running=events[ei++].type === 'start';
      points.push({t:NaN,d:NaN});
    }
    if (running) points.push({t,d:r.distance});
  }
  const session=(messages.sessionMesgs || [])[0] || {};
  const lengths=messages.lengthMesgs || [];
  const result=[];
  for (const distanceM of distances[ref.sport] || []) {
    const timeSeconds=ref.sport === 'swimming' && lengths.length ?
      poolDistance(lengths,session.poolLength,distanceM) : fastestDistance(points,distanceM);
    if (timeSeconds != null) result.push({id:'fit:'+ref.id+':'+distanceM,sport:ref.sport,distanceM,timeSeconds,
      date:ref.date,source:'fit',activityId:ref.id,discarded:false});
  }
  if (Number.isFinite(session.totalDistance) && session.totalDistance>0)
    result.push({id:'fit:'+ref.id+':max',sport:ref.sport,distanceM:0,maxM:session.totalDistance,
      date:ref.date,source:'fit',activityId:ref.id,discarded:false});
  return result;
}
