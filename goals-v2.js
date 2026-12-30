import { metrics, sports, validDate, parseGoal, progressFor } from './goals.js';
import { distances, bestMarks, parseTime } from './prs.js';
import { shiftDate } from './transform.js';

export const periods={weekly:'Semanal',monthly:'Mensal',quarterly:'Trimestral',yearly:'Anual',custom:'Personalizado'};
export const types={PR:'Recorde pessoal',DISTANCE:'Distância',FREQUENCY:'Frequência',DURATION:'Duração',HEALTH:'Saúde'};
export const allMetrics={...metrics,pace:{label:'Pace médio',unit:'s/km ou s/100 m',kind:'average'},pr_time:{label:'Tempo de recorde',unit:'s',kind:'pr'}};
// Datas do período escolhido no formulário, calculadas em UTC para evitar mudanças por fuso.
export function calendarGoalRange(date, period) {
  if (typeof date!=='string' || !/^\d{4}-\d\d-\d\d$/.test(date) ||
    !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date ||
    !['weekly','monthly','quarterly','yearly'].includes(period)) return null;
  const shift=(value,days)=>{const d=new Date(value+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10);};
  if (period==='weekly') {
    const day=new Date(date+'T12:00:00Z').getUTCDay();
    const start=shift(date,-((day+6)%7));
    return {start,end:shift(start,6)};
  }
  const year=Number(date.slice(0,4)), month=Number(date.slice(5,7))-1;
  const first=period==='yearly'?0:period==='quarterly'?Math.floor(month/3)*3:month;
  const months=period==='yearly'?12:period==='quarterly'?3:1;
  const start=new Date(Date.UTC(year,first,1,12)).toISOString().slice(0,10);
  const next=new Date(Date.UTC(year,first+months,1,12)).toISOString().slice(0,10);
  return {start,end:shift(next,-1)};
}
export function parseAdvancedGoal(form, marks=[], previous) {
  form=new URLSearchParams(form);
  if (!form.has('start') && form.has('startDate')) form.set('start',form.get('startDate'));
  if (!form.has('end') && form.has('endDate')) form.set('end',form.get('endDate'));
  const metric=form.get('metric');
  // O formulário aceita minutos e segundos. A API também aceita segundos numéricos.
  if (['pace','pr_time'].includes(metric) && form.get('targetTime')?.trim()) {
    form.set('target',String(parseTime(form.get('targetTime').trim())));
  }
  const type=({sleep:'HEALTH',hrv:'HEALTH',rest:'HEALTH',sessions:'FREQUENCY',minutes:'DURATION',
    distance:'DISTANCE',pace:'DURATION',pr_time:'PR'})[metric];
  if (!type) throw new Error('Métrica inválida.');
  const period=form.get('period') || 'custom';
  if (!Object.hasOwn(periods,period)) throw new Error('Período inválido.');
  const sport=form.get('sport') === 'general' ? 'all' : form.get('sport') || 'all';
  let base;
  if (metric === 'pace' || metric === 'pr_time') {
    const copy=new URLSearchParams(form); copy.set('metric','sessions'); copy.set('sport','all'); copy.set('direction','at_least');
    base=parseGoal(copy);
    if (!Object.hasOwn(sports,sport) || sport === 'all' || sport === 'strength') throw new Error('Escolha uma modalidade de endurance.');
    base={...base,metric,sport,direction:'at_most'};
  } else {
    const copy=new URLSearchParams(form); copy.set('sport',sport); base=parseGoal(copy);
  }
  const prDistance=metric === 'pr_time' ? Number(form.get('prDistance')) : null;
  if (metric === 'pr_time' && !distances[sport]?.includes(prDistance)) throw new Error('Distância de recorde inválida.');
  const mark=metric === 'pr_time' ? bestMarks(marks).find(p=>p.sport===sport && p.distanceM===prDistance) : null;
  const baseline=metric === 'pr_time' ? (previous?.metric===metric && previous.sport===sport &&
    previous.prDistance===prDistance ? previous.baseline : mark?.timeSeconds ?? null) : null;
  return {...base,type,period,baseline,prDistance};
}
export function goalWindow(goal,today) {
  if (!['weekly','monthly'].includes(goal.period) || today < goal.start) return {start:goal.start,end:goal.end};
  let start,end;
  if (goal.period==='weekly') {
    const day=new Date(today+'T12:00:00Z').getUTCDay();
    start=shiftDate(today,-((day+6)%7)); end=shiftDate(start,6);
  } else {
    start=today.slice(0,7)+'-01';
    const d=new Date(start+'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth()+1); end=shiftDate(d.toISOString().slice(0,10),-1);
  }
  return {start:start < goal.start ? goal.start : start,end};
}
export function evaluateGoal(goal,history,marks,today) {
  const window=goalWindow(goal,today);
  const g={...goal,...window};
  let value=null,percent=null,samples=0;
  if (goal.metric==='pr_time') {
    value=bestMarks(marks).find(p=>p.sport===goal.sport && p.distanceM===goal.prDistance)?.timeSeconds ?? null;
    if (value != null && goal.baseline != null && goal.baseline > goal.target)
      percent=Math.max(0,Math.min(100,100*(goal.baseline-value)/(goal.baseline-goal.target)));
    else if (value != null && value<=goal.target) percent=100;
    samples=value == null ? 0 : 1;
  } else if (goal.metric==='pace') {
    const factor=goal.sport==='swimming' ? 0.1 : 1;
    const selected=history.sessions.filter(s=>s.done && s.sport===goal.sport && s.date>=window.start &&
      s.date<=window.end && s.date<=today && s.r?.distanceKm>0 && s.r?.durationMinutes>0);
    samples=selected.length;
    if (samples) {
      value=selected.reduce((a,s)=>a+s.r.durationMinutes*60,0)/
        selected.reduce((a,s)=>a+s.r.distanceKm,0)*factor;
      percent=value<=goal.target ? 100 : 100*goal.target/value;
    }
  } else ({value,percent,samples}=progressFor(g,history.days,history.sessions,today));
  const achievedAt=goal.achievedAt ?? goal.updatedAt;
  const achieved=(percent===100) || (goal.statusOverride==='achieved' &&
    (!['weekly','monthly'].includes(goal.period) || achievedAt?.slice(0,10)>=window.start));
  const status=goal.archived ? 'archived' : achieved ? 'achieved' : today>window.end ? 'missed' : 'active';
  const observed=goal.metric==='pr_time' ?
    bestMarks(marks).find(p=>p.sport===goal.sport && p.distanceM===goal.prDistance)?.date ?? null :
    ['sleep','hrv','rest'].includes(goal.metric) ?
      history.days.filter(d=>Number.isFinite(d[goal.metric])).map(d=>d.date).sort()[0] ?? null :
      history.days.map(d=>d.date).sort()[0] ?? null;
  let projection=null;
  if (metrics[goal.metric]?.kind==='sum' && value != null && today>=window.start && today<window.end) {
    const elapsed=(Date.parse(today)-Date.parse(window.start))/86400000+1;
    const total=(Date.parse(window.end)-Date.parse(window.start))/86400000+1;
    projection=value/elapsed*total;
  }
  return {...goal,startDate:window.start,endDate:window.end,status,progress:{value,percent,samples},
    observedSince:observed,projection,currentPr:goal.metric==='pr_time' ? value : null};
}
export function goalResults(store,today) {
  const marks=store.prs();
  return store.goals().map(goal=>{
    const window=goalWindow(goal,today);
    const history=store.history(window.start,window.end<today ? window.end : today);
    return evaluateGoal(goal,history,marks,today);
  });
}
