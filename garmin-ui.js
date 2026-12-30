const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function accountBar({ user, garmin, csrfToken }) {
  if (!user) return '';
  const status = garmin?.status || 'disconnected';
  const statusLabel = status === 'connected'
    ? 'Garmin conectada' + (garmin?.apiKeyMasked ? ` (${garmin.apiKeyMasked})` : '')
    : status === 'expired'
      ? 'Reconecte sua conta Garmin'
      : status === 'revoked'
        ? 'Garmin desconectada'
        : 'Garmin não conectada';
  const statusClass = status === 'connected' ? 'ok' : status === 'expired' ? 'warn' : 'off';
  const lastSync = garmin?.lastSyncAt
    ? new Date(garmin.lastSyncAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
    : 'Nunca';

  return `
  <style>
    .ldr-account-bar{position:fixed!important;top:12px!important;right:16px!important;z-index:2147483000!important;display:flex!important;align-items:center!important;gap:8px;flex-wrap:wrap;background:#1c1613f2!important;border:1px solid #765943aa!important;backdrop-filter:blur(14px);border-radius:999px;padding:6px 10px 6px 14px;color:#f6eee3!important;font:12px/1.2 system-ui,-apple-system,sans-serif!important;box-shadow:0 8px 24px #0006;pointer-events:auto!important;visibility:visible!important;opacity:1!important}
    .ldr-account-bar strong{font-weight:700;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#f6eee3!important}
    .ldr-g-pill{display:inline-flex!important;align-items:center!important;gap:6px;border-radius:999px!important;padding:5px 10px!important;font:650 12px/1.2 system-ui,-apple-system,sans-serif!important;border:1px solid transparent;cursor:pointer!important;background:#2f241d;color:#f6eee3;pointer-events:auto!important}
    .ldr-g-pill.ok{border-color:#3b7b63!important;background:#183329!important;color:#a5ecd0!important}
    .ldr-g-pill.warn{border-color:#b36f38!important;background:#3a2413!important;color:#ffc494!important}
    .ldr-g-pill.off{border-color:#614d40!important;background:#2f241d!important;color:#d6c6b8!important}
    .ldr-g-dot{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
    .ldr-logout-btn{border:1px solid #6b4e3c!important;background:transparent!important;color:#ffb47d!important;border-radius:999px!important;padding:5px 10px!important;cursor:pointer!important;font:650 12px/1.2 system-ui,sans-serif!important;pointer-events:auto!important}
    .ldr-logout-btn:hover{background:#69402b!important;color:#fff!important}
    .ldr-garmin-dialog{position:fixed!important;inset:0!important;margin:auto!important;height:fit-content!important;max-height:90vh!important;overflow:auto!important;z-index:2147483600!important;background:#1b1613!important;color:#f6eee3!important;border:1px solid #765943!important;border-radius:18px!important;padding:22px!important;width:min(460px,92vw)!important;box-shadow:0 20px 60px #000b!important;font:14px/1.45 system-ui,-apple-system,sans-serif!important;pointer-events:auto!important}
    .ldr-garmin-dialog:not([open]){display:none!important}
    .ldr-garmin-dialog[open]{display:block!important}
    .ldr-garmin-dialog::backdrop{background:#000a;z-index:2147483500}
    .ldr-garmin-dialog h3{margin:0 0 6px;font:600 22px Georgia,serif;color:#f6eee3!important}
    .ldr-garmin-dialog p{margin:6px 0 14px;color:#c7b5a6!important;font-size:13px}
    .ldr-garmin-dialog label{display:block;font-weight:650;font-size:13px;margin:10px 0 5px;color:#f6eee3!important}
    .ldr-garmin-dialog input[type=password],.ldr-garmin-dialog input[type=text]{width:100%;padding:10px 12px;border-radius:10px;border:1px solid #6b4e3c;background:#28201b;color:#f6eee3;font:14px system-ui;box-sizing:border-box}
    .ldr-garmin-meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0 14px;padding:10px;border-radius:12px;background:#251d18;border:1px solid #594335;font-size:12px;color:#f6eee3}
    .ldr-garmin-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
    .ldr-garmin-actions button{border:0;border-radius:10px;padding:9px 14px;font:700 13px/1.2 system-ui,sans-serif;cursor:pointer;pointer-events:auto}
    .ldr-btn-primary{background:#ff9b55!important;color:#1d1510!important}
    .ldr-btn-secondary{background:#342820!important;color:#f6eee3!important;border:1px solid #6b4e3c!important}
    .ldr-btn-danger{background:#472022!important;color:#ffbcbc!important;border:1px solid #8a4347!important}
    .ldr-garmin-msg{margin-top:10px;font-size:13px;min-height:18px;color:#ffd0b4}
    .ldr-garmin-msg.ok{color:#a5ecd0}
    .ldr-check{display:flex!important;align-items:center;gap:8px;font-weight:500!important;font-size:12px!important;color:#c7b5a6!important;margin-top:10px!important}
    @media(max-width:760px){.ldr-account-bar{position:relative!important;top:auto!important;right:auto!important;left:auto!important;margin:8px 12px 0!important;justify-content:space-between;border-radius:14px}}
  </style>
  <div class="ldr-account-bar" data-csrf="${esc(csrfToken || '')}">
    <strong title="${esc(user.email)}">${esc(user.name)}</strong>
    <button type="button" class="ldr-g-pill ${statusClass}" id="ldr-garmin-open" aria-haspopup="dialog">
      <span class="ldr-g-dot"></span><span>${esc(statusLabel)}</span>
    </button>
    <button type="button" class="ldr-logout-btn" id="ldr-logout-btn">Sair</button>
  </div>
  <dialog class="ldr-garmin-dialog" id="ldr-garmin-dialog" aria-labelledby="ldr-garmin-title">
    <h3 id="ldr-garmin-title">Conexão Garmin</h3>
    <p>Cada usuário conecta sua própria Garmin Personal API Key. A chave é criptografada com AES-256-GCM e nunca é exibida novamente.</p>
    <div class="ldr-garmin-meta">
      <div><small style="color:#a9998a">Status</small><div id="ldr-g-status">${esc(statusLabel)}</div></div>
      <div><small style="color:#a9998a">Última sincronização</small><div id="ldr-g-sync">${esc(lastSync)}</div></div>
    </div>
    <form id="ldr-garmin-connect-form">
      <label for="ldr-garmin-key-input">Personal API Key da Garmin</label>
      <input id="ldr-garmin-key-input" type="password" autocomplete="off" placeholder="Cole sua nova API Key" required>
      <div class="ldr-garmin-actions">
        <button type="submit" class="ldr-btn-primary">Conectar e validar</button>
        <button type="button" class="ldr-btn-secondary" id="ldr-garmin-sync-btn" ${status === 'connected' ? '' : 'hidden'}>Sincronizar agora</button>
      </div>
    </form>
    <div id="ldr-garmin-disconnect-box" ${garmin?.apiKeyMasked ? '' : 'hidden'}>
      <label class="ldr-check"><input type="checkbox" id="ldr-garmin-delete-data"> Apagar também meus dados sincronizados ao desconectar</label>
      <div class="ldr-garmin-actions">
        <button type="button" class="ldr-btn-danger" id="ldr-garmin-disconnect-btn">Desconectar Garmin</button>
      </div>
    </div>
    <div class="ldr-garmin-msg" id="ldr-garmin-msg" role="status" aria-live="polite"></div>
    <div class="ldr-garmin-actions" style="justify-content:flex-end">
      <button type="button" class="ldr-btn-secondary" id="ldr-garmin-close">Fechar</button>
    </div>
  </dialog>
  <script src="/assets/account-bar.js" defer></script>`;
}
