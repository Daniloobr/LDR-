import { metrics, sports, progressFor } from './goals.js';
import { shiftDate } from './transform.js';
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[c]));
const fmt = value => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value);
const dateLabel = date => date.split('-').reverse().join('/');
const options = (items, selected) => Object.entries(items).map(([key, item]) =>
  `<option value="${key}" ${key === selected ? 'selected' : ''}>${escape(item.label || item)}</option>`).join('');
export function goalsPage(store, today, { editId, error = '', form } = {}) {
  const goals = store.goals();
  const editing = goals.find(g => g.id === editId && !g.archived);
  const weekday = new Date(today + 'T12:00:00Z').getUTCDay();
  const monday = shiftDate(today, -((weekday + 6) % 7));
  const defaults = { title:'', metric:'sessions', sport:'all', direction:'at_least', target:'', start:monday, end:shiftDate(monday,6) };
  const values = form ? Object.fromEntries(form) : editing || defaults;
  const id = editing?.id || (form?.get('id') || '');
  const cards = goals.map(g => {
    const history = store.history(g.start, g.end < today ? g.end : today);
    const progress = progressFor(g, history.days, history.sessions, today);
    const state = g.archived ? 'Arquivada' : today < g.start ? 'Agendada' : today > g.end ? 'Encerrada' : 'Em andamento';
    const metric = metrics[g.metric];
    const comparison = g.direction === 'at_most' ? 'até' : 'pelo menos';
    return `<article class="card">
      <div class="top"><span class="tag">${state}</span><span class="muted">${dateLabel(g.start)} – ${dateLabel(g.end)}</span></div>
      <h3>${escape(g.title)}</h3><p>${escape(metric.label)} · ${comparison} ${fmt(g.target)} ${metric.unit}${metric.kind === 'sum' ? ' · ' + sports[g.sport] : ''}</p>
      ${progress.value == null ? '<p class="muted">Sem medições disponíveis neste período.</p>' :
        `<div class="result"><strong>${fmt(progress.value)} ${metric.unit}</strong><span>${fmt(progress.percent)}% do alvo</span></div>
        <div class="track" role="progressbar" aria-label="Progresso da meta" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress.percent)}"><i style="width:${progress.percent}%"></i></div>
        <small>${progress.samples} ${metric.kind === 'average' ? 'dias com medição' : 'sessões com dados'} no período observado.</small>`}
      <div class="actions">${g.archived ? '' : `<a href="/metas?editar=${g.id}#formulario">Editar</a>`}
      <form method="post" action="/metas"><input type="hidden" name="action" value="${g.archived ? 'restore' : 'archive'}"><input type="hidden" name="id" value="${g.id}"><button class="quiet">${g.archived ? 'Restaurar' : 'Arquivar'}</button></form></div>
    </article>`;
  }).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>LDR · Metas e objetivos</title><style>
  *{box-sizing:border-box}body{margin:0;background:#211c19;color:#f5eee7;font:15px/1.5 system-ui,sans-serif}
  main{max-width:1050px;margin:auto;padding:24px 20px 48px}header,.top,.result,.actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
  header img{width:34px}header a{margin-left:auto}a{color:#ffab70}h1,h2,h3,p{margin:0}h1{font:600 36px Georgia,serif;margin-top:24px}h2{font:600 24px Georgia,serif;margin-bottom:12px}h3{font-size:20px;margin:10px 0 4px}
  p,.muted,small{color:#cbbbaf}.section{margin-top:26px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px}
  .card,.box{background:#302823;border:1px solid #4b3c33;border-radius:16px;padding:18px}.top,.result{justify-content:space-between}
  .tag{color:#ffb47d;background:#493225;border-radius:20px;padding:3px 10px;font-size:12px}.result{margin-top:14px}.track{height:8px;border-radius:8px;background:#514238;overflow:hidden;margin:8px 0}.track i{display:block;background:#f38a49;height:100%;border-radius:8px}
  .actions{margin-top:12px}.actions form{margin:0}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px}
  label{display:grid;gap:4px;color:#e9dace}input,select,button{font:inherit;padding:10px;border-radius:8px;border:1px solid #6b5547;background:#241e1a;color:inherit;width:100%}
  button{background:#f38a49;color:#211c19;font-weight:650;cursor:pointer;width:auto}.quiet{background:transparent;color:#ffab70;padding:5px 10px}
  .error{color:#ffd0b4;margin:8px 0}.submit{margin-top:15px}.intro{margin-top:8px;max-width:740px}
  </style></head><body><main><header><img src="/assets/ldr-logo.svg" alt=""><strong>LDR</strong><a href="/">Voltar ao dashboard</a></header>
  <h1>Metas e objetivos</h1><p class="intro">Acompanhe objetivos definidos por você com as medições registradas. Médias usam apenas dias com dados. Treinos usam sessões concluídas.</p>
  <section class="section"><h2>Suas metas</h2><div class="grid">${cards || '<div class="box"><p>Você ainda não criou metas. Comece pelo formulário abaixo.</p></div>'}</div></section>
  <section class="section box" id="formulario"><h2>${id ? 'Editar meta' : 'Criar meta'}</h2>
  ${error ? `<p class="error" role="alert">${escape(error)}</p>` : ''}
  <form method="post" action="/metas"><input type="hidden" name="action" value="save"><input type="hidden" name="id" value="${escape(id)}">
  <div class="fields">
  <label>Nome da meta<input name="title" maxlength="80" required value="${escape(values.title)}" placeholder="Ex.: treinar três vezes"></label>
  <label>Métrica<select name="metric" id="metric">${options(metrics, values.metric)}</select></label>
  <label>Modalidade<select name="sport" id="sport">${options(sports, values.sport)}</select></label>
  <label>Direção<select name="direction" id="direction">${options({at_least:'Pelo menos',at_most:'No máximo'},values.direction)}</select></label>
  <label>Alvo (unidade da métrica)<input name="target" type="number" min="0.1" max="100000" step="any" required value="${escape(values.target)}"></label>
  <label>Início<input name="start" type="date" required value="${escape(values.start)}"></label>
  <label>Fim<input name="end" type="date" required value="${escape(values.end)}"></label></div>
  <p class="intro"><small>Sessões, minutos e quilômetros são somados. Sono, HRV e FC usam a média dos dias disponíveis. Os alvos são pessoais e não substituem orientação médica.</small></p>
  <div class="submit"><button>Salvar meta</button> ${id ? '<a href="/metas">Cancelar edição</a>' : ''}</div></form></section>
  <script>
  const metric=document.getElementById('metric'), sport=document.getElementById('sport'), direction=document.getElementById('direction');
  function update(){
    const average=['sleep','hrv','rest'].includes(metric.value);
    sport.disabled=average;
    if(average) sport.value='all';
    if(metric.value==='distance' && sport.value==='strength') sport.value='all';
    sport.querySelector('option[value="strength"]').disabled=metric.value==='distance';
    if(!average) direction.value='at_least';
    direction.querySelector('option[value="at_most"]').disabled=!average;
  }
  metric.addEventListener('change',update); update();
  </script></main></body></html>`;
}
