import { shell, esc, fmt, dateLabel, statCard } from './ui.js';
import { icon } from './icons.js';
import { distances, distanceLabel, secondsText, bestMarks } from './prs.js';
import { sports } from './goals.js';
const options=(selected)=>Object.entries(distances).flatMap(([sport,ds])=>[...ds,0].map(d=>
  `<option value="${d}" data-sport="${sport}" ${Number(selected)===d?'selected':''}>${d?distanceLabel(sport,d):'Maior distância'} · ${sports[sport]}</option>`)).join('');
function subtractMonths(date, months) {
  const [year, month, day] = date.split('-').map(Number);
  const total = year * 12 + (month - 1) - months;
  const targetYear = Math.floor(total / 12);
  const targetMonth = total % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth + 1).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
}
function chart(marks,sport,distance) {
  const points=marks.filter(p=>!p.discarded && p.sport===sport && p.distanceM===distance)
    .sort((a,b)=>a.date.localeCompare(b.date)).map(p=>({date:p.date,v:distance?p.timeSeconds:p.maxM}));
  if (!points.length) return '<p>Sem marcas para este gráfico.</p>';
  const low=Math.min(...points.map(p=>p.v)), high=Math.max(...points.map(p=>p.v));
  const xy=points.map((p,i)=>({x:points.length===1?300:30+540*i/(points.length-1),y:150-120*(p.v-low)/(high-low||1),...p}));
  return `<svg viewBox="0 0 600 180" role="img" aria-label="Evolução das marcas por data" style="width:100%;max-height:260px">
    <path d="M30 20 V150 H570" fill="none" stroke="#765943"/>
    <polyline points="${xy.map(p=>p.x+','+p.y).join(' ')}" fill="none" stroke="#f38a49" stroke-width="3"/>
    ${xy.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="5" fill="#ffb47d"><title>${dateLabel(p.date)} · ${distance?secondsText(p.v):fmt(p.v)+' m'}</title></circle>`).join('')}
  </svg><small>${dateLabel(points[0].date)} – ${dateLabel(points.at(-1).date)}</small>`;
}
export function prsPage(store,today,{error='',form,notice='',sport='running',distance=5000,months='all'}={}) {
  if (!Object.hasOwn(distances,sport)) sport='running';
  if (![...distances[sport],0].includes(distance)) distance=distances[sport][0];
  const all=store.prs(), best=bestMarks(all);
  const visible=all.filter(p=>!p.discarded && p.sport===sport && p.distanceM===distance);
  let cutoff='0000-00-00';
  if (['3','6','12'].includes(months)) cutoff=subtractMonths(today,Number(months));
  const rows=visible.filter(p=>p.date>=cutoff).sort((a,b)=>b.date.localeCompare(a.date));
  const fastest=best.filter(p=>p.sport===sport && p.distanceM===distance);
  const newest=rows[0], oldest=rows.at(-1);
  const improvements=[];
  const chronological=[...rows].sort((a,b)=>a.date.localeCompare(b.date));
  if (chronological.length>1) {
    const delta=distance?chronological[0].timeSeconds-Math.min(...chronological.map(p=>p.timeSeconds)):Math.max(...chronological.map(p=>p.maxM))-chronological[0].maxM;
    if(delta>0) improvements.push({d:distance,delta});
  }
  const improvement=improvements[0];
  const label=p=>p.distanceM?distanceLabel(p.sport,p.distanceM):'Maior distância';
  const value=p=>p.distanceM?secondsText(p.timeSeconds):fmt(p.maxM)+' m';
  const pace=p=>p.distanceM?secondsText(p.timeSeconds/p.distanceM*(p.sport==='swimming'?100:1000))+(p.sport==='swimming'?'/100 m':'/km'):'—';
  const selectSport=Object.keys(distances).map(s=>`<option value="${s}" ${s===sport?'selected':''}>${sports[s]}</option>`).join('');
  const selectDistance=[...distances[sport],0].map(d=>`<option value="${d}" ${d===distance?'selected':''}>${d?distanceLabel(sport,d):'Maior distância'}</option>`).join('');
  const content=`<p class="intro">Seus melhores tempos e maiores distâncias. Marcas manuais e trechos contínuos de atividades FIT são mantidos separadamente.</p>
  ${error?`<p class="error" role="alert">${esc(error)}</p>`:''}${notice?`<p role="status">${esc(notice)}</p>`:''}
  <form class="fields glass" method="get" action="/recordes">
    <label>Esporte<select name="sport">${selectSport}</select></label>
    <label>Distância<select name="distance">${selectDistance}</select></label>
    <label>Período<select name="months">${[['3','3 meses'],['6','6 meses'],['12','12 meses'],['all','Tudo']].map(([v,l])=>`<option value="${v}" ${months===v?'selected':''}>${l}</option>`).join('')}</select></label>
    <button>Aplicar filtros</button></form>
  <section class="section"><div class="grid">
  ${statCard('Mais recente',newest?dateLabel(newest.date):'—','active')}
  ${statCard('Mais antigo',oldest?dateLabel(oldest.date):'—','dashboard')}
  ${statCard('Maior evolução',improvement?improvement.d?distanceLabel(sport,improvement.d)+' · '+secondsText(improvement.delta):fmt(improvement.delta)+' m':'—','progress')}</div></section>
  <section class="section"><h2>Melhores marcas</h2><div class="grid">${fastest.map(p=>`<article class="glass"><div class="row"><small>${label(p)}</small><span class="stat-symbol">${icon('records')}</span></div><h3>${value(p)}</h3><p>${dateLabel(p.date)} · ${p.source==='manual'?'Manual':'FIT'}</p></article>`).join('') || '<p class="glass">Sem marcas cadastradas.</p>'}</div></section>
  <section class="section glass"><h2>Evolução · ${distance?distanceLabel(sport,distance):'Maior distância'}</h2>${chart(rows,sport,distance)}</section>
  <section class="section"><h2>Histórico</h2><div class="glass scroll"><table><thead><tr><th>Data</th><th>Distância</th><th>Marca</th><th>Pace</th><th>Origem</th><th></th></tr></thead><tbody>
  ${rows.map(p=>`<tr><td>${dateLabel(p.date)}</td><td>${label(p)}</td><td>${value(p)}</td><td>${pace(p)}</td><td>${p.source==='manual'?'Manual':'FIT'}</td>
  <td><form method="post" action="/recordes" onsubmit="return confirm('Descartar esta marca?')"><input type="hidden" name="id" value="${esc(p.id)}"><button class="quiet" name="action" value="discard">Descartar</button></form></td></tr>`).join('') || '<tr><td colspan="6">Nenhuma marca para este filtro.</td></tr>'}
  </tbody></table></div></section>
  <section class="section glass"><h2>Registrar marca manual</h2><form method="post" action="/recordes">
  <input type="hidden" name="action" value="save"><div class="fields">
  <label>Esporte<select name="sport" id="ps">${Object.keys(distances).map(s=>`<option value="${s}" ${(form?.get('sport') || sport)===s?'selected':''}>${sports[s]}</option>`).join('')}</select></label>
  <label>Distância<select name="distance" id="pd">${options(form?.get('distance') ?? distance)}</select></label>
  <label>Tempo (mm:ss ou h:mm:ss)<input name="time" placeholder="25:00" value="${esc(form?.get('time'))}"></label>
  <label>Maior distância (m)<input name="maxM" type="number" min="1" step="any" value="${esc(form?.get('maxM'))}"></label>
  <label>Data<input required type="date" name="date" max="${today}" value="${esc(form?.get('date') || today)}"></label>
  </div><div class="actions"><button>Salvar marca</button></div></form></section>
  <section class="section"><form method="post" action="/recordes"><button class="quiet" name="action" value="recalculate">Recalcular PRs</button></form></section>`;
  return shell('Recordes pessoais','/recordes',content,`<script>
  const ps=document.getElementById('ps'),pd=document.getElementById('pd');
  function update(){for(const o of pd.options) o.hidden=o.disabled=o.dataset.sport!==ps.value;
  if(pd.selectedOptions[0]?.disabled) pd.selectedIndex=[...pd.options].findIndex(o=>!o.disabled);}
  ps.onchange=update;update();
  </script>`);
}
