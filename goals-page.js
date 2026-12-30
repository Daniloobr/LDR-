import { shell, esc, fmt, dateLabel, statCard } from './ui.js';
import { icon } from './icons.js';
import { allMetrics, periods, types, goalResults, calendarGoalRange } from './goals-v2.js';
import { sports } from './goals.js';
import { distances, distanceLabel, secondsText } from './prs.js';
import { shiftDate } from './transform.js';
const statusNames={active:'Ativa',achieved:'Atingida',missed:'Encerrada sem atingir',archived:'Arquivada'};
const options=(items,selected)=>Object.entries(items).map(([k,v])=>`<option value="${esc(k)}" ${k===selected?'selected':''}>${esc(v.label || v)}</option>`).join('');
export function goalsPage(store,today,{editId,error='',form,suggest=false}={}) {
  const goals=goalResults(store,today);
  const editing=goals.find(g=>g.id===editId && g.status!=='archived');
  const weekday=(new Date(today+'T12:00:00Z').getUTCDay()+6)%7;
  const monday=shiftDate(today,-weekday);
  const history=store.history(shiftDate(today,-6),today);
  const count=history.sessions.filter(s=>s.done).length;
  const defaults={title:'',metric:'sessions',sport:'all',direction:'at_least',target:'',period:'weekly',start:monday,end:shiftDate(monday,6)};
  if (suggest && count) Object.assign(defaults,{title:'Sessões por semana',target:count});
  const v=form?Object.fromEntries(form):editing || defaults;
  const timed=['pace','pr_time'].includes(v.metric);
  const timeValue=v.targetTime ?? (timed && Number.isFinite(Number(v.target)) && Number(v.target)>0 ? secondsText(Number(v.target)) : '');
  const id=editing?.id || form?.get('id') || '';
  const dialogOpen=Boolean(editing || form || suggest);
  const active=goals.filter(g=>g.status==='active').length, achieved=goals.filter(g=>g.status==='achieved').length;
  const percentages=goals.filter(g=>g.status!=='archived').map(g=>g.progress.percent).filter(Number.isFinite);
  const avg=percentages.length?fmt(percentages.reduce((a,b)=>a+b,0)/percentages.length)+'%':'—';
  const cards=goals.map(g=>{
    const metric=allMetrics[g.metric], p=g.progress;
    const paceUnit=g.sport==='swimming'?'/100 m':'/km';
    const display=n=>g.metric==='pr_time'?secondsText(n):g.metric==='pace'?secondsText(n)+paceUnit:fmt(n)+' '+metric.unit;
    return {type:g.type,html:`<article class="glass goal" data-type="${g.type}" data-sport="${g.sport}" data-period="${g.period}">
      <div class="row"><span class="tag">${statusNames[g.status]}</span><small>${periods[g.period]}</small></div>
      <div class="goal-title"><span class="stat-symbol">${icon(g.type==='PR'?'records':'goals',22)}</span><h3>${esc(g.title)}</h3></div><p>${esc(types[g.type])} · ${esc(sports[g.sport] || g.sport)}</p>
      <p>Alvo ${display(g.target)}${g.metric==='pr_time'?' · '+distanceLabel(g.sport,g.prDistance):''}</p>
      <small>${dateLabel(g.startDate)} a ${dateLabel(g.endDate)}</small>
      ${g.metric==='pr_time'? `<p>Baseline ${g.baseline==null?'sem marca':secondsText(g.baseline)} · PR atual ${g.currentPr==null?'sem marca':secondsText(g.currentPr)}</p>`:''}
      ${p.value==null?'<p>Sem medições disponíveis.</p>':`<div class="row"><strong>${display(p.value)}</strong><span>${fmt(p.percent ?? 0)}%</span></div>
      ${p.percent==null?'':`<div class="track" role="progressbar" aria-label="Progresso" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p.percent)}"><i style="width:${p.percent}%"></i></div>`}`}
      <small>${g.observedSince?'Dados desde '+dateLabel(g.observedSince):'Sem histórico no período'}</small>
      ${g.projection==null?'':`<p>Projeção linear ${display(g.projection)}</p>`}
      <div class="actions">${g.status==='archived'?'':`<a href="/metas?editar=${g.id}">Editar</a>
      <form class="inline" method="post" action="/metas"><input type="hidden" name="id" value="${g.id}"><button class="quiet" name="action" value="achieve">Marcar atingida</button></form>`}
      <form class="inline" method="post" action="/metas"><input type="hidden" name="id" value="${g.id}"><button class="quiet" name="action" value="${g.status==='archived'?'restore':'archive'}">${g.status==='archived'?'Restaurar':'Arquivar'}</button></form></div>
    </article>`};
  });
  const groups=Object.entries(types).map(([type,label])=>{
    const items=cards.filter(c=>c.type===type);
    return items.length?`<section class="goal-group section"><h3>${label}</h3><div class="grid">${items.map(c=>c.html).join('')}</div></section>`:'';
  }).join('');
  const prOptions=Object.entries(distances).flatMap(([sport,ds])=>ds.map(d=>`<option value="${d}" data-sport="${sport}" ${Number(v.prDistance)===d?'selected':''}>${distanceLabel(sport,d)} · ${sports[sport]}</option>`)).join('');
  const content=`<p class="intro">Acompanhe objetivos com seus dados registrados. Metas semanais e mensais se renovam no calendário.</p>
    ${!dialogOpen && error?`<p class="error" role="alert">${esc(error)}</p>`:''}
    <div class="grid">${statCard('Ativas',active,'active')}${statCard('Atingidas',achieved,'achieved')}${statCard('Progresso médio',avg,'progress')}</div>
    <section class="section"><div class="row"><h2>Suas metas</h2><button id="create">${goals.length?'Criar meta':'Criar primeira meta'}</button></div>
    <div class="fields glass"><label>Tipo<select id="ft"><option value="">Todos</option>${options(types,'')}</select></label>
    <label>Esporte<select id="fs"><option value="">Todos</option>${options(sports,'')}</select></label>
    <label>Período<select id="fp"><option value="">Todos</option>${options(periods,'')}</select></label></div>
    <div id="cards">${groups || '<p class="glass section">Você ainda não criou metas.</p>'}</div>
    ${count?`<p class="section"><a href="/metas?sugestao=1">Sugerir meta de ${count} sessões com base nos últimos 7 dias</a></p>`:''}</section>
    <dialog id="editor" ${dialogOpen?'data-open':''}><h2>${id?'Editar meta':'Criar meta'}</h2>
    ${dialogOpen && error?`<p class="error" role="alert">${esc(error)}</p>`:''}
    <form method="post" action="/metas"><input type="hidden" name="action" value="save"><input type="hidden" name="id" value="${esc(id)}">
    <div class="fields"><label>Nome<input required maxlength="80" name="title" value="${esc(v.title)}"></label>
    <label>Métrica<select name="metric" id="metric">${options(allMetrics,v.metric)}</select></label>
    <label>Esporte<select name="sport" id="sport">${options(sports,v.sport)}</select></label>
    <label>Distância do PR<select name="prDistance" id="prd">${prOptions}</select></label>
    <label>Direção<select name="direction" id="direction">${options({at_least:'Pelo menos',at_most:'No máximo'},v.direction)}</select></label>
    <label>Período<select name="period" id="goal-period">${options(periods,v.period)}</select></label>
    <label id="number-target" ${timed?'hidden':''}>Alvo numérico<input required name="target" type="number" min="0.1" max="100000" step="any" value="${esc(v.target)}" ${timed?'disabled':''}></label>
    <label id="time-target" ${timed?'':'hidden'}>Tempo alvo<input name="targetTime" type="text" inputmode="text" placeholder="25:00" pattern="[0-9]{1,3}:[0-9]{2}(:[0-9]{2})?" value="${esc(timeValue)}" ${timed?'required':'disabled'}></label>
    <label>Início<input required name="start" type="date" value="${esc(v.start)}"></label>
    <label>Fim inicial<input required name="end" type="date" value="${esc(v.end)}"></label></div>
    <p class="intro"><small id="target-help">Escolha a métrica para ver a unidade do alvo.</small></p>
    <div class="actions"><button>Salvar meta</button><button type="button" class="quiet" id="cancel">Cancelar</button></div></form></dialog>`;
  const script=`<script>
  const dialog=document.getElementById('editor'), metric=document.getElementById('metric'), sport=document.getElementById('sport'), direction=document.getElementById('direction'), prd=document.getElementById('prd');
  document.getElementById('create').onclick=()=>dialog.showModal();
  document.getElementById('cancel').onclick=()=>{if(dialog.hasAttribute('data-open')) location.href='/metas'; else dialog.close()};
  if(dialog.hasAttribute('data-open')) dialog.showModal();
  function update(){
    const health=['sleep','hrv','rest'].includes(metric.value), endurance=['pace','pr_time'].includes(metric.value);
    const timed=['pace','pr_time'].includes(metric.value);
    const numberBox=document.getElementById('number-target'), timeBox=document.getElementById('time-target');
    numberBox.hidden=timed; timeBox.hidden=!timed;
    numberBox.querySelector('input').disabled=timed;
    timeBox.querySelector('input').disabled=!timed;
    timeBox.querySelector('input').required=timed;
    const units={sleep:'minutos',hrv:'milissegundos',rest:'bpm',sessions:'sessões',minutes:'minutos',distance:'quilômetros'};
    document.getElementById('target-help').textContent=metric.value==='pr_time' ?
      'Digite o tempo total, por exemplo 25:00 para 25 minutos ou 1:05:00 para 1 hora e 5 minutos.' :
      metric.value==='pace' ? 'Digite o ritmo como 5:00 por km, ou 1:45 por 100 m na natação.' :
      'Informe o alvo em '+(units[metric.value] || 'unidades da métrica')+'.';
    if(health) sport.value='all';
    sport.disabled=health;
    for(const o of sport.options) o.disabled=(endurance && ['all','strength'].includes(o.value)) ||
      (metric.value==='distance' && o.value==='strength');
    if(endurance && ['all','strength'].includes(sport.value)) sport.value='running';
    if(metric.value==='distance' && sport.value==='strength') sport.value='all';
    if(endurance) direction.value='at_most'; else if(!health) direction.value='at_least';
    direction.disabled=!health;
    prd.disabled=metric.value!=='pr_time';
    for(const o of prd.options) o.hidden=o.disabled=o.dataset.sport!==sport.value;
    if(prd.selectedOptions[0]?.disabled) prd.selectedIndex=[...prd.options].findIndex(o=>!o.disabled);
  }
  metric.onchange=update; sport.onchange=update; update();
  const rangeFor=${calendarGoalRange.toString()};
  const start=document.querySelector('[name="start"]'), end=document.querySelector('[name="end"]');
  document.getElementById('goal-period').onchange=event=>{
    const range=rangeFor(start.value,event.target.value);
    if(range) {start.value=range.start; end.value=range.end;}
  };
  start.onchange=()=>{end.min=start.value;};
  end.min=start.value;
  function filter(){for(const card of document.querySelectorAll('.goal')) card.hidden=
    [['type','ft'],['sport','fs'],['period','fp']].some(([k,id])=>document.getElementById(id).value && card.dataset[k]!==document.getElementById(id).value);
    for(const group of document.querySelectorAll('.goal-group')) group.hidden=![...group.querySelectorAll('.goal')].some(c=>!c.hidden);}
  for(const id of ['ft','fs','fp']) document.getElementById(id).onchange=filter;
  </script><style>.goal[hidden],.goal-group[hidden],#number-target[hidden],#time-target[hidden]{display:none}.goal-group>h3{margin-bottom:10px}.goal-title{display:flex;align-items:center;gap:10px;margin:10px 0}.goal-title .stat-symbol{width:34px;height:34px;border-radius:11px}.goal{display:flex;flex-direction:column;gap:5px}.goal .actions{margin-top:auto;padding-top:8px}</style>`;
  return shell('Metas e objetivos','/metas',content,script);
}
