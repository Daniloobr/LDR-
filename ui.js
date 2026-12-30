import { icon } from './icons.js';
import { accountBar } from './garmin-ui.js';
export const esc=v=>String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fmt=v=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(v);
export const dateLabel=v=>v ? v.slice(0,10).split('-').reverse().join('/') : '—';
export function statCard(label,value,symbol){
  return `<article class="stat-card"><span class="stat-symbol">${icon(symbol,24)}</span><div><small>${esc(label)}</small><strong>${esc(value)}</strong></div></article>`;
}
export function shell(title,active,content,script='',account=null) {
  const acct=account?accountBar(account):'';
  const links=[['/','Dashboard','dashboard'],['/metas','Metas','goals'],['/recordes','Recordes','records']]
    .map(([url,label,symbol])=>`<a href="${url}" ${url===active?'aria-current="page"':''}>${icon(symbol,24)}<span>${label}</span></a>`).join('');
  const symbol=active==='/metas'?'goals':active==='/recordes'?'records':'dashboard';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="icon" href="/assets/ldr-logo.svg" type="image/svg+xml"><title>LDR · ${esc(title)}</title><style>
  @import url('https://fonts.googleapis.com/css2?family=Fraunces:wght@500;600;700&family=Manrope:wght@400;500;600;700&display=swap');
  :root{--bg:#211a15;--surface:#30241d;--line:#74543d;--accent:#ff9a5c;--ink:#f6eee3;--muted:#c6b3a2}
  *{box-sizing:border-box}body{margin:0;color:var(--ink);background:radial-gradient(ellipse at 85% 0%,#493024,var(--bg) 65%);min-height:100vh;font:15px/1.5 Manrope,system-ui,sans-serif}
  .ldr-rail{position:fixed;inset:16px auto 16px 14px;width:68px;display:flex;align-items:center;flex-direction:column;gap:20px;background:#261e1bef;border:1px solid #634b3c;border-radius:32px;padding:12px 5px;z-index:3}
  .brand{display:flex;align-items:center;justify-content:center}.brand img{width:36px;height:36px}
  .ldr-rail nav{display:grid;gap:9px;width:100%}.ldr-rail nav a{display:grid;justify-items:center;gap:3px;padding:8px 1px;color:var(--muted);border-radius:15px;text-decoration:none;font-size:10px;font-weight:700}
  .ldr-rail nav a[aria-current],.ldr-rail nav a:hover{background:#69402b;color:#ffbf91}
  .ldr-main{margin-left:96px;max-width:1450px;padding:32px clamp(18px,4vw,60px) 60px}
  .page-heading{display:flex;align-items:center;gap:16px;margin-bottom:12px}
  .heading-symbol,.stat-symbol{display:grid;place-items:center;flex:none;color:var(--accent);background:#ff9a5c16;border:1px solid #ff9a5c39}
  .heading-symbol{width:56px;height:56px;border-radius:18px}.stat-symbol{width:42px;height:42px;border-radius:13px}
  h1,h2,h3,p{margin:0}h1,h2,h3{font-family:Fraunces,Georgia,serif;font-weight:600}h1{font-size:clamp(30px,4vw,48px);line-height:1.15}h2{font-size:25px;margin-bottom:12px}h3{font-size:20px}
  .eyebrow{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--accent);font-weight:700}
  p,small,.muted{color:var(--muted)}.intro{max-width:800px;margin:4px 0 20px}.section{margin-top:28px}
  .glass,.stat-card{background:#45352a80;border:1px solid #76594388;border-radius:18px;padding:18px}
  .stat-card{display:flex;align-items:center;gap:13px;min-height:84px}.stat-card strong{display:block;font:600 27px Fraunces,Georgia,serif;color:var(--ink)}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:14px}.row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .tag{background:#64412d;color:#ffd0ab;border-radius:20px;padding:3px 10px;font-size:12px}.track{height:8px;background:#604b3c;border-radius:8px;overflow:hidden;margin:10px 0}.track i{display:block;height:100%;background:var(--accent)}
  a{color:#ffb47d}button,input,select{font:inherit;color:inherit;border-radius:9px;border:1px solid #795c48;padding:9px 11px;max-width:100%;min-width:0}
  input,select{background:#2a211c;width:100%}button,.primary{background:var(--accent);color:#231b16;font-weight:700;cursor:pointer}
  .quiet{background:transparent;color:#ffb47d;padding:6px 10px}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:12px;align-items:end}.fields>button{min-height:46px}
  label{display:grid;gap:4px}form.inline{display:inline}form.inline button{width:auto}.actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}
  dialog{background:var(--surface);color:inherit;border:1px solid #795c48;border-radius:18px;width:min(650px,94vw);max-height:90vh;overflow:auto;padding:22px}
  dialog::backdrop{background:#0009}.error{color:#ffd0b4;margin:10px 0}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:8px;border-bottom:1px solid #76594366}
  .scroll{overflow-x:auto}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #ffb47d;outline-offset:3px}
  @media(max-width:760px),(max-width:900px) and (max-height:500px) and (pointer:coarse){
  .ldr-rail{position:relative;inset:auto;width:auto;max-width:none;margin:10px 12px 0;padding:5px;border-radius:16px;gap:0;z-index:auto}
  .ldr-rail .brand{display:none}.ldr-rail nav{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
  .ldr-rail nav a{min-width:0;min-height:44px;align-content:center;padding:5px;font-size:11px}
  .ldr-main{margin:0;padding:20px 14px 28px}.glass,.stat-card{padding:14px}.heading-symbol{width:44px;height:44px;border-radius:14px}.page-heading{gap:10px}}
  </style></head><body>${acct}<aside class="ldr-rail"><div class="brand"><img src="/assets/ldr-logo.svg" alt="LDR"></div><nav aria-label="Navegação LDR">${links}</nav></aside>
  <main class="ldr-main"><header class="page-heading"><span class="heading-symbol">${icon(symbol,28)}</span><div><div class="eyebrow">LDR · Treino</div><h1>${esc(title)}</h1></div></header>${content}
  ${active!=='/registros'?'<footer class="section"><small><a href="/registros">Medições manuais</a></small></footer>':''}</main>${script}</body></html>`;
}
