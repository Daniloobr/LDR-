export const esc=v=>String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fmt=v=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(v);
export const dateLabel=v=>v ? v.slice(0,10).split('-').reverse().join('/') : '—';
export function shell(title,active,content,script='') {
  const links=[['/','Dashboard','◫'],['/metas','Metas','◎'],['/recordes','Recordes','◇'],['/registros','Dados salvos','▤']]
    .map(([url,label,icon])=>`<a href="${url}" ${url===active?'aria-current="page"':''}><span class="nav-icon" aria-hidden="true">${icon}</span><span class="nav-label">${label}</span></a>`).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>LDR · ${esc(title)}</title><style>
  @import url('https://fonts.googleapis.com/css2?family=Fraunces:wght@500;600;700&family=Manrope:wght@400;500;600;700&display=swap');
  *{box-sizing:border-box}body{margin:0;color:#f5eee7;background:radial-gradient(ellipse at 85% 0%,#493024,#211c19 60%);min-height:100vh;font:15px/1.5 Manrope,system-ui,sans-serif}
  aside{position:fixed;inset:0 auto 0 0;width:190px;background:#261e1bdc;border-right:1px solid #634b3c;padding:24px 14px;z-index:3}
  .brand{display:flex;align-items:center;gap:10px;font-size:25px;font-weight:700;margin:0 8px 32px}.brand img{width:34px}
  nav{display:grid;gap:6px}nav a{display:flex;align-items:center;gap:10px;padding:10px;color:#d9c8ba;border-radius:10px;text-decoration:none}
  nav a[aria-current]{background:#68402c;color:#ffd0ab}nav .nav-icon{font-size:20px;line-height:1}
  main{margin-left:190px;max-width:1450px;padding:32px clamp(18px,4vw,60px) 60px}
  h1,h2,h3,p{margin:0}h1,h2,h3{font-family:Fraunces,Georgia,serif;font-weight:600}h1{font-size:clamp(30px,4vw,48px)}h2{font-size:25px;margin-bottom:12px}h3{font-size:20px}
  p,small,.muted{color:#d4c0b1}.intro{max-width:800px;margin:4px 0 20px}.section{margin-top:28px}
  .glass{background:#45352a80;border:1px solid #76594388;border-radius:18px;padding:18px;backdrop-filter:blur(12px)}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:14px}.row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .tag{background:#64412d;color:#ffd0ab;border-radius:20px;padding:3px 10px;font-size:12px}.track{height:8px;background:#604b3c;border-radius:8px;overflow:hidden;margin:10px 0}.track i{display:block;height:100%;background:#f38a49}
  a{color:#ffb47d}button,input,select{font:inherit;color:inherit;border-radius:9px;border:1px solid #795c48;padding:9px 11px;max-width:100%;min-width:0}
  input,select{background:#2a211c;width:100%}button,.primary{background:#f38a49;color:#231b16;font-weight:700;cursor:pointer}
  .quiet{background:transparent;color:#ffb47d;padding:6px 10px}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:12px}
  label{display:grid;gap:4px}form.inline{display:inline}form.inline button{width:auto}.actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}
  dialog{background:#30251e;color:inherit;border:1px solid #795c48;border-radius:18px;width:min(650px,94vw);max-height:90vh;overflow:auto;padding:22px}
  dialog::backdrop{background:#0009}.error{color:#ffd0b4;margin:10px 0}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:8px;border-bottom:1px solid #76594366}
  .scroll{overflow-x:auto}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #ffb47d;outline-offset:3px}
  @media(max-width:760px){aside{inset:auto 0 0;width:auto;height:auto;background:#261e1b;padding:5px 6px max(5px,env(safe-area-inset-bottom));border:0;border-top:1px solid #634b3c}
  .brand{display:none}nav{display:flex;justify-content:space-around;gap:2px}nav a{display:grid;justify-items:center;gap:2px;padding:5px 4px;font-size:11px}
  main{margin:0;padding:20px 14px 90px}.glass{padding:14px}}
  </style></head><body><aside><div class="brand"><img src="/assets/ldr-logo.svg" alt="">LDR</div><nav aria-label="Navegação LDR">${links}</nav></aside>
  <main><h1>${esc(title)}</h1>${content}</main>${script}</body></html>`;
}
