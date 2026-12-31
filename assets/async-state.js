(function () {
  const steps = ['sono', 'HRV', 'atividades', 'PRs', 'metas'];
  let pollTimer, startedAt;
  const $ = s => document.querySelector(s);
  const show = el => { if (el) el.hidden = false; };
  const hide = el => { if (el) el.hidden = true; };
  function elapsed() { const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000)); const el = $('[data-sync-elapsed]'); if (el) el.textContent = 'há ' + seconds + 's'; }
  function clearPoll() { clearInterval(pollTimer); pollTimer = undefined; }
  function showError(message, expired) {
    clearPoll();
    const overlay = $('[data-sync-overlay]');
    if (overlay) overlay.innerHTML = '<section class="ldr-sync-panel ldr-sync-panel-error" role="alert" tabindex="-1"><div class="ldr-async-icon">!</div><h2>Não foi possível sincronizar</h2><p>' + message + '</p><div class="ldr-async-actions"><button type="button" data-async-retry>Tentar novamente</button>' + (expired ? '<a href="#conexoes" data-async-reconnect>Reconectar Garmin</a>' : '') + '</div></section>';
    show(overlay); overlay?.querySelector('[data-async-retry]')?.focus();
  }
  function stepFor(seconds) { return Math.min(4, Math.floor(seconds / 4)); }
  function update(status) {
    if (status === 'ready') { clearPoll(); window.location.reload(); return; }
    if (status === 'expired') { showError('Verifique sua conexão ou reconecte o Garmin.', true); return; }
    if (status === 'error') { showError('Verifique sua conexão e tente novamente.', false); return; }
    const n = stepFor((Date.now() - startedAt) / 1000);
    document.querySelectorAll('[data-sync-step]').forEach((el, i) => el.classList.toggle('is-current', i === n));
  }
  function begin() {
    const overlay = $('[data-sync-overlay]'); if (!overlay) return;
    startedAt = Date.now(); show(overlay); elapsed();
    pollTimer = setInterval(async () => { elapsed(); try { const res = await fetch('/api/sync-status', { credentials: 'same-origin' }); const data = await res.json(); update(data.status); } catch { /* keep the old data visible while status is unavailable */ } }, 1200);
  }
  function retry() { window.location.href = '/?sync=retry'; }
  function bind() {
    document.querySelector('[data-sync-cancel]')?.addEventListener('click', async () => { clearPoll(); window.LDRSyncCancel?.(); const csrf = document.querySelector('.ldr-account-bar')?.dataset.csrf || ''; try { await fetch('/api/garmin/sync/cancel', { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': csrf } }); } finally { hide($('[data-sync-overlay]')); } });
    document.addEventListener('click', e => { const t = e.target.closest?.('[data-async-retry]'); if (t) retry(); });
    if (document.body.dataset.ldrSyncing === 'true') begin();
    window.addEventListener('error', e => { if (!e.error) return; showError('O painel encontrou um erro inesperado. Tente novamente.', false); });
    window.addEventListener('unhandledrejection', () => showError('O painel encontrou um erro inesperado. Tente novamente.', false));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
  window.LDRAsyncState = { begin, retry, showError };
})();
