import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { dashboardGoalsPanel } from './dashboard-goals.js';
import { icon } from './icons.js';
import { accountBar } from './garmin-ui.js';
import { asyncState, syncOverlay } from './async-state.js';
const rawTemplate=gunzipSync(readFileSync(new URL('./vendor/gavu/templates/horizonte.html.gz',import.meta.url))).toString('utf8');
const marker='<script id="data" type="text/plain">{}</script>';
if(!rawTemplate.includes(marker)) throw new Error('Marcador de dados ausente no template.');
const abOriginal='function Ab(t,e,r){return(Object.hasOwn(JA,t)?e?.[t]:r?.[t])??Jwe}';
const abFixed='function Ab(t,e,r){let d=(Object.hasOwn(JA,t)?e?.[t]:r?.[t]);if(!d)return Jwe;let s=Array.isArray(d.sessions)?d.sessions:Array.isArray(d.contributors)?d.contributors:[],st=d.state??Jwe.state,rec=d.recovery??(d.recoversAt&&!Number.isNaN(Date.parse(d.recoversAt))?new Intl.DateTimeFormat("pt-BR",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(d.recoversAt)):Jwe.recovery);return{...Jwe,...d,state:st,sessions:s,recovery:rec}}';
const origScriptHash='JkO7K/Kunsi1D3va+DJGYzJuZ3wPVzXxBZA0CSEwTqA=';
let template=rawTemplate;
let scriptHash=origScriptHash;
if(template.includes(abOriginal)){
  template=template.replace(abOriginal,abFixed);
  const scriptMatches=[...template.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  const mainScript=scriptMatches.find(m=>!m[1].includes('type="text/plain"')&&m[2].includes('function Ab('));
  if(mainScript){
    scriptHash=createHash('sha256').update(mainScript[2]).digest('base64');
  }
}
const logo='data:image/svg+xml;base64,'+readFileSync(new URL('./assets/ldr-logo.svg',import.meta.url)).toString('base64');
const branded=template
  .replace('connect-src data: blob:;',"connect-src 'self' data: blob:;")
  .replace('img-src data: blob:;',"img-src 'self' data: blob:;")
  .replace(`script-src 'sha256-${origScriptHash}'`,`script-src 'self' 'sha256-${scriptHash}'`)
  .replace("form-action 'none';","form-action 'self';")
  .replace('<title>Gavu · Meu painel de treino</title>','<title>LDR · Dashboard</title>')
  .replace('</head>',`<link rel="icon" href="/assets/ldr-logo.svg" type="image/svg+xml"><style>
    .brand-row img,.panel-brand img{display:none!important}
    .brand-row::before,.panel-brand::before{content: "LDR";font:700 28px Arial,sans-serif;letter-spacing:-1px;color:inherit;display:inline-block;padding-left:34px;min-height:28px;background:url("${logo}") no-repeat left center / 28px 28px}
    #page-content>.live-notice:first-child,#conheca-a-gavu,a[href*="conheca-a-gavu"]{display:none!important}
    .canvas-zones-note{font-size:0!important;visibility:hidden}
    .canvas-zones-note::after{content:"Zonas estimadas com médias de frequência cardíaca por intervalo do Garmin. Cobertura parcial.";font-size:14px;visibility:visible}
    .chart-empty-note>span{font-size:0!important;visibility:hidden}
    .chart-empty-note>span::after{content:"Os dados aparecem após a sincronização com a Garmin.";font-size:14px;visibility:visible}
    .dashboard-nav{display:none!important}
    .ldr-dashboard-nav{position:fixed;inset:78px auto 16px 14px;z-index:14;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;gap:2px;border:1px solid #ffffff47;background:#211b17e8;backdrop-filter:blur(20px);border-radius:32px;padding:8px;box-shadow:0 6px 18px #30241430}
    .ldr-dashboard-nav a{position:relative;display:grid;place-items:center;align-content:center;gap:2px;flex:0 1 58px;width:52px;min-height:28px;border-radius:15px;color:#ead8c6}
    .ldr-dashboard-nav a:hover,.ldr-dashboard-nav a:focus-visible{background:#71503a;color:#fff}
    .ldr-dashboard-nav a[data-page-link]{color:#ffac70}
    .ldr-dashboard-nav a[data-page-link="goals"]{border-top:1px solid #bca08466;border-radius:0 0 50% 50%}
    .ldr-dashboard-nav a span{font:600 9px/1.1 system-ui;text-align:center}
    @media(min-width:761px){.analytics-panel-control{position:fixed!important;top:11px!important;right:420px!important;z-index:2147483001!important}}
    body:not(:has(.workspace :target)) .ldr-dashboard-nav a:first-child,
    body:has(#recuperacao:target) .ldr-dashboard-nav a[href="#recuperacao"],
    body:has(#geral:target) .ldr-dashboard-nav a[href="#geral"],
    body:has(#conexoes:target) .ldr-dashboard-nav a[href="#conexoes"],
    body:has(#modalidades:target) .ldr-dashboard-nav a[href="#modalidades"],
    body:has(#treinos:target) .ldr-dashboard-nav a[href="#treinos"],
    body:has(#integracoes:target) .ldr-dashboard-nav a[href="#integracoes"]{background:#68402c;color:#ffc391}
    .ldr-goals-footer{max-width:1920px;margin:0 auto;padding:0 18px 28px 90px}
  .ldr-sync-note{display:block;padding:8px 18px;color:#ffb47d;font:13px system-ui}
  .ldr-skeleton-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:20px 0}.ldr-skeleton{border-radius:18px;background:linear-gradient(90deg,#ffffff0a 25%,#ffffff1c 37%,#ffffff0a 63%);background-size:400% 100%;min-height:84px}.ldr-skeleton-wide{grid-column:1/-1;min-height:118px}.ldr-skeleton-chart{grid-column:1/-1;min-height:260px}.ldr-async-card{display:flex;align-items:center;gap:16px;margin:20px 0;padding:22px;border:1px solid #76594388;border-radius:18px;background:#45352a80}.ldr-async-card h2{margin:0 0 5px}.ldr-async-card p{margin:0 0 12px}.ldr-async-icon,.ldr-empty-art{display:grid;place-items:center;flex:none;width:48px;height:48px;border-radius:16px;background:#ff9a5c18;color:#ffb47d;font:700 26px Georgia}.ldr-empty-art{font-size:38px}.ldr-async-actions{display:flex;align-items:center;gap:14px;flex-wrap:wrap}.ldr-async-actions button{background:var(--accent);color:#231b16;font-weight:700}.ldr-sync-overlay{position:fixed;inset:0;z-index:2147482000;display:grid;place-items:center;padding:20px;background:#100c0acc;backdrop-filter:blur(3px)}.ldr-sync-overlay[hidden]{display:none}.ldr-sync-panel{width:min(480px,100%);padding:24px;border:1px solid #9b6d4c;background:#30241df5;border-radius:20px;box-shadow:0 20px 70px #0008}.ldr-sync-heading{display:flex;gap:14px;align-items:center}.ldr-sync-heading h2{margin:0 0 3px}.ldr-sync-heading p,.ldr-sync-hint{margin:0;color:var(--muted)}.ldr-spinner{width:24px;height:24px;border:3px solid #ffffff36;border-top-color:var(--accent);border-radius:50%;flex:none;animation:ldr-spin 1s linear infinite}.ldr-sync-steps{list-style:none;padding:18px 0 8px;margin:0;display:grid;gap:8px}.ldr-sync-steps li{display:flex;align-items:center;gap:9px;color:var(--muted)}.ldr-sync-steps li span{display:grid;place-items:center;width:23px;height:23px;border-radius:50%;border:1px solid #765943;color:#c6b3a2;font-size:12px}.ldr-sync-steps li.is-current{color:var(--ink)}.ldr-sync-steps li.is-current span{background:var(--accent);border-color:var(--accent);color:#231b16}.ldr-progress{height:5px;overflow:hidden;background:#604b3c;border-radius:6px;margin:4px 0 10px}.ldr-progress i{display:block;width:38%;height:100%;background:var(--accent);border-radius:6px;animation:ldr-progress 1.3s ease-in-out infinite}.ldr-sync-panel-error{display:grid;gap:10px}.ldr-sync-panel-error h2{margin:0}.ldr-sync-panel-error .ldr-async-icon{margin-bottom:2px}@keyframes ldr-spin{to{transform:rotate(360deg)}}@keyframes ldr-progress{0%{transform:translateX(-120%)}100%{transform:translateX(330%)}}@media(prefers-reduced-motion:reduce){.ldr-skeleton{background:#ffffff0a}.ldr-spinner,.ldr-progress i{animation:none}.ldr-progress i{width:100%}}@media(max-width:600px){.ldr-skeleton-grid{grid-template-columns:1fr}.ldr-async-card{align-items:flex-start}.ldr-sync-panel{padding:20px}}
    @media(max-width:820px),(max-height:550px){
      .ldr-dashboard-nav{inset:auto 8px calc(8px + env(safe-area-inset-bottom)) 8px;flex-direction:row;justify-content:space-around;gap:0;padding:5px;max-width:460px;margin:auto;height:54px}
      .ldr-dashboard-nav a{width:min(44px,12vw);height:42px;flex:0 1 44px}
      .ldr-dashboard-nav a svg{width:20px;height:20px}
      .ldr-dashboard-nav a span{font-size:8px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ldr-goals-footer{padding:0 12px 80px}
    }
    @media(max-width:760px),(max-width:900px) and (max-height:500px) and (pointer:coarse){
      .analytics-panel-control{position:relative!important;top:auto!important;right:auto!important;z-index:auto!important}
      .ldr-dashboard-nav{position:relative;inset:auto;z-index:14;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;padding:6px;max-width:none;margin:10px 12px 0;height:auto;border-radius:16px;backdrop-filter:none}
      .ldr-dashboard-nav a{width:auto;min-width:0;height:46px;min-height:44px;flex:none}
      .ldr-dashboard-nav a svg{width:20px;height:20px}
      .ldr-dashboard-nav a span{font-size:11px;max-width:100%;overflow:visible;text-overflow:clip;white-space:nowrap}
      .ldr-goals-footer{padding:0 12px 28px}
    }
  </style></head>`);
const views=[
  ['#recuperacao','Recuperação','recovery','Recup.'],['#geral','Visão geral','overview','Visão'],
  ['#conexoes','Conexões de treino','brain','Conexões'],['#modalidades','Desempenho por modalidade','sports','Esportes'],
  ['#treinos','Treinos','workouts','Treinos'],['#integracoes','Integrações','integrations','Fontes'],
  ['/metas','Metas e objetivos','goals','Metas'],['/recordes','Recordes','records','Recordes']
];
const navigation='<nav class="ldr-dashboard-nav" aria-label="Navegação LDR">'+views.map(([href,label,symbol,short])=>
  `<a href="${href}" ${href.startsWith('/')?'data-page-link="'+symbol+'"':''} aria-label="${label}" title="${label}">${icon(symbol,23)}<span>${short}</span></a>`).join('')+'</nav>';
export function render(data,options={}){
  const json=JSON.stringify(data).replaceAll('<','\\u003c');
  const goals=options.goals?'<div class="ldr-goals-footer">'+dashboardGoalsPanel(options.goals)+'</div>':'';
  const hasData=(data?.sessions?.length || data?.days?.some?.(d=>d.sleep != null || d.hrv != null || d.rest != null));
  const note=options.syncing?'<div class="ldr-sync-note" id="sync-note">Sincronização em andamento. Seus dados anteriores continuam disponíveis. <a href="/">Atualizar painel</a></div>':
    options.syncError?asyncState({ error: 'Verifique sua conexão ou reconecte o Garmin.' }):(!hasData?asyncState({ empty: true }):'');
  const manual=options.manual?'<p class="ldr-sync-note">Inclui medições manuais</p>':'';
  const page=branded;
  const acct=options.account?accountBar(options.account):'';
  return page.replace(marker,()=>'<script id="data" type="text/plain">'+json+'</script>')
    .replace(/<body\b[^>]*>/i,match=>match.replace('>', ` data-ldr-syncing="${options.syncing?'true':'false'}">`)+navigation+acct+(options.syncing?syncOverlay():''))
    .replace('</body>',()=>goals+note+manual+'<script src="/assets/async-state.js" defer></script></body>');
}
