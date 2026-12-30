import { icon } from './icons.js';

const disciplines = [
  ['Triatlo', 'M2 15q3-3 6 0t6 0 6 0 3 0 3 0M2 19q3-3 6 0t6 0 6 0 3 0 3 0M5 11l5-4 5 4 5-5M7 5a2 2 0 1 0 0 .1'],
  ['HYROX', 'M3 8v8m3-11v14m12-14v14m3-11v8M6 12h12'],
  ['Corrida', 'M14 4a2 2 0 1 0 0 .1M10 9l4-2 3 5 4 1m-8-4-3 6 5 3 2 4m-7-7-4 4H2m8-10-4 3-3-1']
];

function sportIcon(d) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}

export function loginPage() {
  const sports = disciplines.map(([name, path]) => `<span class="sport">${sportIcon(path)}${name}</span>`).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="/assets/ldr-logo.svg" type="image/svg+xml"><title>LDR · Área do atleta</title>
  <style>
  :root{color-scheme:dark;--bg:#10191b;--ink:#f5f1e9;--muted:#a9b6b4;--accent:#ff9b55;--line:#344447;--danger:#ff8f8f;--ok:#7ce0b2}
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
  .topline a{text-decoration:none}.topline a:hover,.text-link:hover{color:var(--accent)}
  .secure-tag{border:1px solid #49675d;background:#16302a;color:#9de2c2;padding:5px 10px;border-radius:20px;font-size:10px;letter-spacing:.12em;text-transform:uppercase}
  .access-inner{width:min(100%,430px);margin:auto;padding:42px 0}
  .mark{width:50px;height:50px;display:grid;place-items:center;border:1px solid #815236;background:#ff9b5514;border-radius:17px;color:var(--accent);margin-bottom:20px}
  .mark svg{width:26px;height:26px}.access h2{font:500 clamp(32px,3.2vw,48px)/1.07 Georgia,serif;letter-spacing:-.045em;margin:8px 0 10px}
  .sub{color:var(--muted);font-size:15px;max-width:360px}
  .modes{position:relative;margin:24px 0 22px;display:grid;grid-template-columns:1fr 1fr;background:#0c1416;border:1px solid var(--line);border-radius:13px;padding:4px;gap:4px}
  .modes button{padding:10px 8px;text-align:center;border:0;background:transparent;border-radius:9px;color:var(--muted);cursor:pointer;font-weight:650;font-size:14px}
  .modes button[aria-selected="true"]{background:#29383a;color:var(--ink);box-shadow:0 2px 7px #0003}
  .modes button:focus-visible,input:focus-visible,.submit-btn:focus-visible,.text-link:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
  .field{margin:14px 0}.field label{display:block;font-size:13px;font-weight:650;margin-bottom:6px;color:#dce4df}
  .field input{width:100%;border:1px solid var(--line);background:#172326;border-radius:11px;padding:12px 14px;color:var(--ink);font-size:14px;min-height:48px;transition:border-color .15s}
  .field input:focus{border-color:var(--accent);outline:none}
  .hint{font-size:12px;color:var(--muted);margin-top:5px}
  .submit-btn{width:100%;margin-top:12px;border:0;border-radius:12px;padding:14px;background:var(--accent);color:#17201e;font-weight:800;cursor:pointer;transition:opacity .15s}
  .submit-btn:hover{opacity:.92}.submit-btn:disabled{opacity:.6;cursor:wait}
  .alert{margin:12px 0 4px;padding:11px 13px;border-radius:11px;font-size:13px;display:none;line-height:1.45}
  .alert.show{display:block}.alert.error{background:#3a1d1f;border:1px solid #8a4347;color:#ffc4c4}
  .alert.success{background:#163029;border:1px solid #3c7b67;color:#b8f0d5}
  .row-links{display:flex;justify-content:space-between;align-items:center;margin-top:14px;gap:12px}
  .text-link{background:none;border:0;padding:0;color:var(--accent);font-size:13px;font-weight:650;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
  .panel{display:none}.panel.active{display:block}
  .foot{display:flex;justify-content:space-between;gap:12px;color:#859694;font-size:11px;border-top:1px solid var(--line);padding-top:15px}
  @media(min-width:851px){.layout{align-items:start}.hero{position:sticky;top:0;height:100dvh;min-height:0}
    .access{min-height:100dvh}.access-inner{padding:28px 0}}
  @media(max-width:850px){.layout{grid-template-columns:1fr}.hero{min-height:320px;padding:22px 24px}.hero-art{object-position:center 58%}
    .hero-copy{margin-top:26px;max-width:75%}h1{font-size:clamp(35px,7vw,57px);margin:10px 0}.hero-copy p{font-size:13px}
    .hero-bottom{padding-top:20px}.edition{display:none}.access{padding:20px 24px}.access-inner{padding:24px 0;max-width:460px}.mark{display:none}}
  @media(max-width:450px){.hero{min-height:270px;padding:16px}.brand{font-size:24px}.brand img{width:31px;height:31px}.brand small{font-size:9px}
    .hero-copy{max-width:85%;margin-top:18px}.hero-copy p{display:none}.sport{padding:5px 8px;font-size:11px}.access{padding:16px}.topline{font-size:11px}}
  @media(prefers-reduced-motion:reduce){*{scroll-behavior:auto;transition:none}}
  </style></head><body><div class="layout">
  <section class="hero" aria-label="Identidade esportiva LDR">
    <img class="hero-art" src="/assets/endurance-hero.svg" alt="">
    <a class="brand" href="/login"><img src="/assets/ldr-logo.svg" alt="">LDR <small>Endurance</small></a>
    <div class="hero-copy"><div class="eyebrow">Área do atleta</div>
    <h1>Seu próximo nível<br>começa <em>aqui.</em></h1>
    <p>Treinos, recuperação e evolução em um só lugar, com dados privados por conta.</p></div>
    <div class="hero-bottom"><div class="sports">${sports}</div><span class="edition">LDR / Performance</span></div>
  </section>
  <section class="access" aria-label="Acesso à conta">
    <div class="topline"><span>Monitoramento Garmin + Horizonte</span><span class="secure-tag">Conexão protegida</span></div>
    <div class="access-inner">
      <div class="mark">${icon('goals', 26)}</div>
      <div class="eyebrow">LDR Athlete</div>
      <h2 id="view-title">Entrar na conta</h2>
      <p class="sub" id="view-sub">Acesse seu painel pessoal de sono, recuperação, metas e recordes.</p>

      <div class="modes" role="tablist" aria-label="Modo de acesso" id="auth-tabs">
        <button type="button" role="tab" id="tab-login" aria-selected="true" aria-controls="panel-login">Entrar</button>
        <button type="button" role="tab" id="tab-register" aria-selected="false" aria-controls="panel-register">Cadastrar</button>
      </div>

      <div id="alert" class="alert" role="alert" aria-live="polite"></div>

      <form id="panel-login" class="panel active" novalidate>
        <div class="field">
          <label for="login-email">E-mail</label>
          <input id="login-email" name="email" type="email" autocomplete="email" placeholder="seu@email.com" required>
        </div>
        <div class="field">
          <label for="login-password">Senha</label>
          <input id="login-password" name="password" type="password" autocomplete="current-password" placeholder="••••••••" required>
        </div>
        <button class="submit-btn" type="submit">Entrar no LDR</button>
        <div class="row-links">
          <button type="button" class="text-link" id="go-forgot">Esqueci minha senha</button>
        </div>
      </form>

      <form id="panel-register" class="panel" novalidate>
        <div class="field">
          <label for="reg-name">Nome</label>
          <input id="reg-name" name="name" type="text" autocomplete="name" maxlength="80" placeholder="Seu nome" required>
        </div>
        <div class="field">
          <label for="reg-email">E-mail</label>
          <input id="reg-email" name="email" type="email" autocomplete="email" placeholder="seu@email.com" required>
        </div>
        <div class="field">
          <label for="reg-password">Senha</label>
          <input id="reg-password" name="password" type="password" autocomplete="new-password" minlength="8" placeholder="Mínimo 8 caracteres" required>
          <div class="hint">Use ao menos 8 caracteres com letra e número.</div>
        </div>
        <div class="field">
          <label for="reg-confirm">Confirmar senha</label>
          <input id="reg-confirm" name="confirmPassword" type="password" autocomplete="new-password" minlength="8" placeholder="Repita sua senha" required>
        </div>
        <button class="submit-btn" type="submit">Criar conta</button>
      </form>

      <form id="panel-forgot" class="panel" novalidate>
        <div class="field">
          <label for="forgot-email">E-mail da conta</label>
          <input id="forgot-email" name="email" type="email" autocomplete="email" placeholder="seu@email.com" required>
          <div class="hint">Se existir uma conta com este e-mail, geraremos instruções de redefinição válidas por 1 hora.</div>
        </div>
        <button class="submit-btn" type="submit">Solicitar redefinição</button>
        <div class="row-links">
          <button type="button" class="text-link" data-back-login>← Voltar ao login</button>
        </div>
      </form>

      <form id="panel-reset" class="panel" novalidate>
        <input id="reset-token" name="token" type="hidden">
        <div class="field">
          <label for="reset-password">Nova senha</label>
          <input id="reset-password" name="password" type="password" autocomplete="new-password" minlength="8" placeholder="Mínimo 8 caracteres" required>
          <div class="hint">Use ao menos 8 caracteres com letra e número.</div>
        </div>
        <div class="field">
          <label for="reset-confirm">Confirmar nova senha</label>
          <input id="reset-confirm" name="confirmPassword" type="password" autocomplete="new-password" minlength="8" placeholder="Repita a nova senha" required>
        </div>
        <button class="submit-btn" type="submit">Redefinir senha</button>
        <div class="row-links">
          <button type="button" class="text-link" data-back-login>← Voltar ao login</button>
        </div>
      </form>
    </div>
    <div class="foot"><span>LDR · Performance</span><span>Isolamento por conta</span></div>
  </section></div>
  <script>
  (function() {
    const alertBox = document.getElementById('alert');
    const title = document.getElementById('view-title');
    const sub = document.getElementById('view-sub');
    const tabs = document.getElementById('auth-tabs');
    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const panels = {
      login: document.getElementById('panel-login'),
      register: document.getElementById('panel-register'),
      forgot: document.getElementById('panel-forgot'),
      reset: document.getElementById('panel-reset')
    };

    function showAlert(message, type) {
      alertBox.textContent = message || '';
      alertBox.className = message ? 'alert show ' + (type || 'error') : 'alert';
    }

    function switchView(view) {
      showAlert('');
      Object.values(panels).forEach(p => p.classList.remove('active'));
      panels[view].classList.add('active');
      const showTabs = view === 'login' || view === 'register';
      tabs.style.display = showTabs ? 'grid' : 'none';
      tabLogin.setAttribute('aria-selected', String(view === 'login'));
      tabRegister.setAttribute('aria-selected', String(view === 'register'));
      if (view === 'login') {
        title.textContent = 'Entrar na conta';
        sub.textContent = 'Acesse seu painel pessoal de sono, recuperação, metas e recordes.';
      } else if (view === 'register') {
        title.textContent = 'Criar sua conta';
        sub.textContent = 'Cada atleta possui espaço isolado e sua própria conexão Garmin.';
      } else if (view === 'forgot') {
        title.textContent = 'Recuperar senha';
        sub.textContent = 'Informe seu e-mail cadastrado para iniciar a redefinição.';
      } else if (view === 'reset') {
        title.textContent = 'Nova senha';
        sub.textContent = 'Defina uma senha forte para voltar a acessar sua conta.';
      }
    }

    async function postJson(url, body, button) {
      const prev = button.textContent;
      button.disabled = true;
      button.textContent = 'Aguarde…';
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          credentials: 'same-origin'
        });
        const data = await res.json().catch(() => ({}));
        return { ok: res.ok, status: res.status, data };
      } catch {
        return { ok: false, status: 0, data: { error: 'Falha de conexão com o servidor.' } };
      } finally {
        button.disabled = false;
        button.textContent = prev;
      }
    }

    tabLogin.addEventListener('click', () => switchView('login'));
    tabRegister.addEventListener('click', () => switchView('register'));
    document.getElementById('go-forgot').addEventListener('click', () => switchView('forgot'));
    document.querySelectorAll('[data-back-login]').forEach(el => el.addEventListener('click', () => switchView('login')));

    panels.login.addEventListener('submit', async e => {
      e.preventDefault();
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;
      if (!email || !password) return showAlert('Informe e-mail e senha.', 'error');
      const result = await postJson('/api/auth/login', { email, password }, e.submitter || panels.login.querySelector('button[type="submit"]'));
      if (!result.ok) return showAlert(result.data.error || 'E-mail ou senha inválidos.', 'error');
      window.location.href = '/';
    });

    panels.register.addEventListener('submit', async e => {
      e.preventDefault();
      const name = document.getElementById('reg-name').value.trim();
      const email = document.getElementById('reg-email').value.trim();
      const password = document.getElementById('reg-password').value;
      const confirmPassword = document.getElementById('reg-confirm').value;
      if (name.length < 2) return showAlert('Informe seu nome (mínimo 2 caracteres).', 'error');
      if (!email || !email.includes('@')) return showAlert('Informe um e-mail válido.', 'error');
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\\d/.test(password)) {
        return showAlert('A senha precisa ter ao menos 8 caracteres, com letra e número.', 'error');
      }
      if (password !== confirmPassword) return showAlert('As senhas não coincidem.', 'error');
      const result = await postJson('/api/auth/register', { name, email, password, confirmPassword }, e.submitter || panels.register.querySelector('button[type="submit"]'));
      if (!result.ok) return showAlert(result.data.error || 'Não foi possível criar a conta.', 'error');
      window.location.href = '/';
    });

    panels.forgot.addEventListener('submit', async e => {
      e.preventDefault();
      const email = document.getElementById('forgot-email').value.trim();
      if (!email || !email.includes('@')) return showAlert('Informe um e-mail válido.', 'error');
      const result = await postJson('/api/auth/forgot', { email }, e.submitter || panels.forgot.querySelector('button[type="submit"]'));
      if (!result.ok) return showAlert(result.data.error || 'Não foi possível processar a solicitação.', 'error');
      let msg = result.data.message || 'Se o e-mail estiver cadastrado, as instruções foram geradas.';
      if (result.data.devResetToken) {
        document.getElementById('reset-token').value = result.data.devResetToken;
        msg += ' (Ambiente de teste: token preenchido automaticamente.)';
        showAlert(msg, 'success');
        switchView('reset');
        return;
      }
      showAlert(msg, 'success');
    });

    panels.reset.addEventListener('submit', async e => {
      e.preventDefault();
      const token = document.getElementById('reset-token').value;
      const password = document.getElementById('reset-password').value;
      const confirmPassword = document.getElementById('reset-confirm').value;
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\\d/.test(password)) {
        return showAlert('A senha precisa ter ao menos 8 caracteres, com letra e número.', 'error');
      }
      if (password !== confirmPassword) return showAlert('As senhas não coincidem.', 'error');
      const result = await postJson('/api/auth/reset', { token, password, confirmPassword }, e.submitter || panels.reset.querySelector('button[type="submit"]'));
      if (!result.ok) return showAlert(result.data.error || 'Token inválido ou expirado.', 'error');
      switchView('login');
      showAlert('Senha redefinida com sucesso. Entre com a nova senha.', 'success');
    });

    const params = new URLSearchParams(window.location.search);
    const resetToken = params.get('reset');
    if (resetToken) {
      document.getElementById('reset-token').value = resetToken;
      switchView('reset');
    } else if (params.get('mode') === 'register') {
      switchView('register');
    }
  })();
  </script></body></html>`;
}
