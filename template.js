import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { dashboardGoalsPanel } from './dashboard-goals.js';
import { icon } from './icons.js';
import { accountBar } from './garmin-ui.js';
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
    @media(hover:hover) and (pointer:fine){.ldr-dashboard-nav a:hover{background:#71503a;color:#fff}}
    .ldr-dashboard-nav a:focus-visible{background:#71503a;color:#fff}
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
  const note=options.syncing?'<div class="ldr-sync-note" id="sync-note">Sincronizando com a Garmin… <a href="/">Atualizar painel</a></div>':
    options.syncError?'<p class="ldr-sync-note">Sincronização indisponível. <a href="/?sync=retry">Tentar novamente</a></p>':'';
  const manual=options.manual?'<p class="ldr-sync-note">Inclui medições manuais</p>':'';
  const page=branded;
  const acct=options.account?accountBar(options.account):'';
  return page.replace(marker,()=>'<script id="data" type="text/plain">'+json+'</script>')
    .replace(/<body\b[^>]*>/i,match=>match+navigation+acct)
    .replace('</body>',()=>goals+note+manual+'</body>');
}
