const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
export function recordsPage(profile, days, today, { error, notice } = {}) {
  const rows = [...days].reverse().map(d => `<tr><td>${escape(d.date)}</td><td>${escape(d.sleep ?? '—')}</td><td>${escape(d.hrv ?? '—')}</td><td>${escape(d.rest ?? '—')}</td></tr>`).join('');
  const flash = error ? `<p class="error" role="alert">${escape(error)}</p>` : notice ? `<p class="notice" role="status">${escape(notice)}</p>` : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="icon" href="/assets/ldr-logo.svg" type="image/svg+xml"><title>LDR · Dados salvos</title><style>
  *{box-sizing:border-box}body{margin:0;background:#211c19;color:#f5eee7;font:15px system-ui,sans-serif}
  main{max-width:850px;margin:auto;padding:28px 20px}header{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
  header img{width:34px}h1{font:600 34px Georgia,serif}a{color:#ffab70}section{background:#302823;border:1px solid #4b3c33;border-radius:16px;padding:20px;margin:18px 0}
  form{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,145px),1fr));gap:12px;align-items:end}label{display:grid;gap:5px;min-width:0}
  input,button{font:inherit;padding:10px;border-radius:8px;border:1px solid #6b5547;background:#241e1a;color:inherit;min-width:0}
  input{width:100%}form>button{align-self:end;min-height:44px}
  button{background:#f38a49;color:#211c19;font-weight:650;cursor:pointer}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:9px;border-bottom:1px solid #514238}
  p{color:#cbbbaf}small{color:#cbbbaf}.error{color:#ffbcbc;background:#472022;border:1px solid #8a4347;border-radius:10px;padding:10px 12px}.notice{color:#a5ecd0;background:#183329;border:1px solid #3b7b63;border-radius:10px;padding:10px 12px}
  @media(max-width:560px){main{padding:20px 14px}section{padding:16px}}
  </style></head><body><main><header><img src="/assets/ldr-logo.svg" alt=""><strong>LDR</strong><a href="/">Voltar ao dashboard</a></header>
  <h1>Dados salvos</h1><p>Cadastro local de perfil e medições manuais.</p>
  ${flash}
  <section><h2>Perfil</h2><form method="post" action="/registros"><input type="hidden" name="action" value="profile">
  <label>Apelido<input name="nickname" maxlength="60" required value="${escape(profile)}"></label><button>Salvar perfil</button></form></section>
  <section><h2>Registrar dia</h2><p>Preencha somente medições que você conhece. Um registro da mesma data substitui o cadastro manual anterior.</p>
  <form method="post" action="/registros"><input type="hidden" name="action" value="day">
  <label>Data<input type="date" name="date" value="${escape(today)}" max="${escape(today)}" required></label>
  <label>Sono (min)<input type="number" name="sleep" min="0" max="1440" step="any"></label>
  <label>HRV (ms)<input type="number" name="hrv" min="0" max="500" step="any"></label>
  <label>FC repouso (bpm)<input type="number" name="rest" min="0" max="250" step="any"></label>
  <button>Salvar dia</button></form></section>
  <section><h2>Medições manuais</h2>${rows ? `<table><thead><tr><th>Data</th><th>Sono</th><th>HRV</th><th>FC</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>Nenhuma medição cadastrada.</p>'}</section>
  <small>As medições manuais preenchem apenas lacunas dos dados Garmin no dashboard.</small></main></body></html>`;
}
