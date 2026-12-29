import { icon } from './icons.js';

const disciplines=[
  ['Triatlo','M2 15q3-3 6 0t6 0 6 0 3 0 3 0M2 19q3-3 6 0t6 0 6 0 3 0 3 0M5 11l5-4 5 4 5-5M7 5a2 2 0 1 0 0 .1'],
  ['HYROX','M3 8v8m3-11v14m12-14v14m3-11v8M6 12h12'],
  ['Corrida','M14 4a2 2 0 1 0 0 .1M10 9l4-2 3 5 4 1m-8-4-3 6 5 3 2 4m-7-7-4 4H2m8-10-4 3-3-1']
];
function sportIcon(d){
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}
export function loginPage(){
  const sports=disciplines.map(([name,path])=>`<span class="sport">${sportIcon(path)}${name}</span>`).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>LDR · Área do atleta</title>
  <style>
  :root{color-scheme:dark;--bg:#10191b;--ink:#f5f1e9;--muted:#a9b6b4;--accent:#ff9b55;--line:#344447}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
  a{color:inherit}button,input{font:inherit}.layout{min-height:100dvh;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(390px,.85fr)}
  .hero{position:relative;min-height:720px;overflow:hidden;background:#203638;isolation:isolate;display:flex;flex-direction:column;padding:clamp(25px,4vw,65px)}
  .hero-art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2}
  .hero:after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,#101c20a8 0%,#14262980 25%,transparent 53%,transparent 76%,#0c171bc9 100%)}
  .brand{display:inline-flex;align-items:center;gap:10px;text-decoration:none;width:max-content;font-weight:800;font-size:29px;letter-spacing:-.06em}
  .brand img{width:38px;height:38px}.brand small{font-size:10px;font-weight:650;letter-spacing:.19em;text-transform:uppercase;color:#c0ceca;border-left:1px solid #78918c;padding-left:13px;margin-left:5px}
  .hero-copy{margin-top:clamp(55px,9vh,115px);max-width:620px}
  .eyebrow{display:flex;align-items:center;gap:10px;color:#ffad73;font-size:11px;letter-spacing:.19em;font-weight:750;text-transform:uppercase}
  .eyebrow:before{content:"";width:27px;height:2px;background:currentColor}
  h1,h2,p{margin:0}h1{font:500 clamp(43px,5.2vw,86px)/.99 Georgia,serif;letter-spacing:-.06em;margin:18px 0}
  h1 em{color:#ffb37a;font-weight:400}.hero-copy p{color:#d4dfda;max-width:390px;font-size:clamp(15px,1.3vw,19px)}
  .hero-bottom{margin-top:auto;display:flex;align-items:flex-end;justify-content:space-between;gap:12px;padding-top:80px}
  .sports{display:flex;flex-wrap:wrap;gap:7px}.sport{display:inline-flex;align-items:center;gap:7px;border:1px solid #b7c5b94d;background:#13232691;backdrop-filter:blur(9px);border-radius:30px;padding:7px 12px;font-size:12px;font-weight:650}
  .sport svg{width:19px;height:19px;color:#ffab70}.edition{font-size:10px;letter-spacing:.16em;color:#d3d7c8;text-transform:uppercase;white-space:nowrap}
  .access{display:flex;flex-direction:column;min-width:0;background:radial-gradient(ellipse at 95% 5%,#253336 0%,#10191b 58%);padding:clamp(24px,4vw,65px)}
  .topline{display:flex;align-items:center;justify-content:space-between;gap:10px;color:var(--muted);font-size:12px}
  .topline a{text-decoration:none}.topline a:hover,.back:hover{color:var(--accent)}
  .preview-tag{border:1px solid var(--line);padding:5px 10px;border-radius:20px;font-size:10px;letter-spacing:.12em;text-transform:uppercase}
  .access-inner{width:min(100%,430px);margin:auto;padding:55px 0}
  .mark{width:50px;height:50px;display:grid;place-items:center;border:1px solid #815236;background:#ff9b5514;border-radius:17px;color:var(--accent);margin-bottom:22px}
  .mark svg{width:26px;height:26px}.access h2{font:500 clamp(33px,3.2vw,51px)/1.07 Georgia,serif;letter-spacing:-.045em;margin:8px 0 10px}
  .sub{color:var(--muted);font-size:15px;max-width:360px}
  .modes{position:relative;margin:27px 0 24px;display:grid;grid-template-columns:1fr 1fr;background:#0c1416;border:1px solid var(--line);border-radius:13px;padding:4px;gap:4px}
  .modes input{position:absolute;opacity:0;width:1px;height:1px}
  .modes label{padding:10px 8px;text-align:center;border-radius:9px;color:var(--muted);cursor:pointer;font-weight:650;font-size:14px}
  .modes input:checked+label{background:#29383a;color:var(--ink);box-shadow:0 2px 7px #0003}
  .modes input:focus-visible+label{outline:2px solid var(--accent)}
  .field{margin:15px 0}.field span{display:block;font-size:13px;font-weight:650;margin-bottom:6px;color:#dce4df}
  .placeholder{border:1px solid var(--line);background:#172326;border-radius:11px;padding:13px 14px;color:#879695;font-size:14px;min-height:49px}
  .preview-button{width:100%;margin-top:12px;border:0;border-radius:12px;padding:14px;background:var(--accent);color:#17201e;font-weight:800;opacity:.88}
  .register-only{display:none}.access-inner:has(#register:checked) .register-only{display:block}
  .access-inner:has(#register:checked) .login-only{display:none}
  .notice{margin-top:15px;color:var(--muted);font-size:12px;line-height:1.5}
  .back{display:inline-flex;margin-top:19px;color:var(--accent);font-size:13px;font-weight:650;text-underline-offset:3px}
  .foot{display:flex;justify-content:space-between;gap:12px;color:#859694;font-size:11px;border-top:1px solid var(--line);padding-top:15px}
  @media(min-width:851px){.layout{align-items:start}.hero{position:sticky;top:0;height:100dvh;min-height:0}
    .access{min-height:100dvh}.access-inner{padding:28px 0}}
  @media(max-width:850px){.layout{grid-template-columns:1fr}.hero{min-height:340px;padding:22px 24px}.hero-art{object-position:center 58%}
    .hero-copy{margin-top:30px;max-width:75%}h1{font-size:clamp(35px,7vw,57px);margin:10px 0}.hero-copy p{font-size:13px}
    .hero-bottom{padding-top:20px}.edition{display:none}.access{padding:20px 24px}.access-inner{padding:30px 0;max-width:460px}.mark{display:none}}
  @media(max-width:450px){.hero{min-height:285px;padding:16px}.brand{font-size:24px}.brand img{width:31px;height:31px}.brand small{font-size:9px}
    .hero-copy{max-width:85%;margin-top:20px}.hero-copy p{display:none}.sport{padding:5px 8px;font-size:11px}.access{padding:16px}.topline{font-size:11px}}
  @media(prefers-reduced-motion:reduce){*{scroll-behavior:auto}}
  </style></head><body><div class="layout">
  <section class="hero" aria-label="Identidade esportiva LDR">
    <img class="hero-art" src="/assets/endurance-hero.svg" alt="">
    <a class="brand" href="/"><img src="/assets/ldr-logo.svg" alt="">LDR <small>Endurance</small></a>
    <div class="hero-copy"><div class="eyebrow">Área do atleta</div>
    <h1>Seu próximo nível<br>começa <em>aqui.</em></h1>
    <p>Treinos, recuperação e evolução em um só lugar.</p></div>
    <div class="hero-bottom"><div class="sports">${sports}</div><span class="edition">LDR / Performance</span></div>
  </section>
  <section class="access" aria-label="Prévia de acesso">
    <div class="topline"><a href="/">← Dashboard</a><span class="preview-tag">Prévia visual</span></div>
    <div class="access-inner">
      <div class="mark">${icon('goals',26)}</div><div class="eyebrow">LDR Athlete</div>
      <h2>Área do atleta</h2><p class="sub">Conheça a experiência de entrada e cadastro do LDR.</p>
      <div class="modes" role="group" aria-label="Escolher prévia">
        <input type="radio" id="login" name="mode" checked><label for="login">Entrar</label>
        <input type="radio" id="register" name="mode"><label for="register">Cadastrar</label>
      </div>
      <div class="field register-only"><span>Nome</span><div class="placeholder">Seu nome</div></div>
      <div class="field"><span>E-mail</span><div class="placeholder">seu@email.com</div></div>
      <div class="field"><span>Senha</span><div class="placeholder">••••••••</div></div>
      <div class="field register-only"><span>Confirmar senha</span><div class="placeholder">••••••••</div></div>
      <button class="preview-button login-only" disabled>Entrar no LDR</button>
      <button class="preview-button register-only" disabled>Criar conta</button>
      <p class="notice">Prévia de design. Os campos e botões são ilustrativos e ainda não realizam login ou cadastro.</p>
      <a class="back" href="/">Voltar ao painel</a>
    </div>
    <div class="foot"><span>LDR · Performance</span><span>Área do atleta</span></div>
  </section></div></body></html>`;
}
