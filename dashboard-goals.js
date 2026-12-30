import { esc, fmt, dateLabel } from './ui.js';
import { secondsText, distanceLabel } from './prs.js';
import { allMetrics } from './goals-v2.js';

export function dashboardGoalsPanel(goals) {
  const selected=goals.filter(g=>g.status==='active' || g.status==='achieved')
    .sort((a,b)=>Number(a.status==='achieved')-Number(b.status==='achieved')).slice(0,3);
  const cards=selected.map(g=>{
    const p=g.progress, metric=allMetrics[g.metric];
    const paceUnit=g.sport==='swimming'?'/100 m':'/km';
    const value=v=>g.metric==='pr_time'?secondsText(v):g.metric==='pace'?secondsText(v)+paceUnit:fmt(v)+' '+metric.unit;
    const detail=g.metric==='pr_time' ? distanceLabel(g.sport,g.prDistance)+' · alvo '+value(g.target) :
      metric.label+' · alvo '+value(g.target);
    return `<article class="ldr-goal-card"><strong>${esc(g.title)}</strong><span>${esc(detail)}</span>
      ${p.value==null?'<span>Sem dados para calcular o progresso.</span>':
        `<div class="ldr-goal-result"><b>${esc(value(p.value))}</b><span>${p.percent==null?'Sem referência':fmt(p.percent)+'%'}</span></div>
        ${p.percent==null?'':`<div class="ldr-goal-track" role="progressbar" aria-label="Progresso da meta" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p.percent)}"><i style="width:${p.percent}%"></i></div>`}`}
      <small>${g.status==='achieved'?'Meta atingida':'Até '+dateLabel(g.endDate)}</small></article>`;
  }).join('');
  return `<style>
    .ldr-goal-panel{margin:0 16px 12px;padding:14px 18px;border:1px solid #76594388;border-radius:16px;background:#30251f;color:#f5eee7;font:14px/1.45 Manrope,system-ui,sans-serif}
    .ldr-goal-head,.ldr-goal-result{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
    .ldr-goal-head h2{font:600 24px Fraunces,Georgia,serif;margin:0;color:inherit}
    .ldr-goal-head a{color:inherit;text-decoration:underline;text-underline-offset:3px}
    .ldr-goal-panel p{margin:4px 0 12px;color:inherit;opacity:.8}
    .ldr-goal-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:10px}
    .ldr-goal-card{display:grid;gap:5px;padding:12px;border:1px solid #87664b77;border-radius:12px;background:#ffffff08;color:inherit}
    .ldr-goal-card span,.ldr-goal-card small{opacity:.82}.ldr-goal-card strong{font-size:16px}
    .ldr-goal-track{height:7px;background:#87664b66;border-radius:9px;overflow:hidden}.ldr-goal-track i{display:block;height:100%;background:#f38a49;border-radius:9px}
    @media(max-width:600px){.ldr-goal-panel{padding:12px}.ldr-goal-head h2{font-size:20px}}
  </style>
  <section class="ldr-goal-panel" aria-label="Progresso das metas">
    <div class="ldr-goal-head"><h2>Suas metas</h2><a href="/metas">${selected.length?'Ver todas':'Criar primeira meta'}</a></div>
    <p>${selected.length?'Acompanhe sua evolução em relação aos alvos que definiu.':'Defina um objetivo e acompanhe sua evolução aqui.'}</p>
    ${selected.length?`<div class="ldr-goal-grid">${cards}</div>`:''}
  </section>`;
}
