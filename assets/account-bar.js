(function () {
  function initAccountBar() {
    const bar = document.querySelector('.ldr-account-bar');
    if (!bar) return;
    if (bar.dataset.ldrBound === 'true') return;
    bar.dataset.ldrBound = 'true';

    const csrf = bar.getAttribute('data-csrf') || '';
    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf };
    const dialog = document.getElementById('ldr-garmin-dialog');
    const msg = document.getElementById('ldr-garmin-msg');
    const syncBtn = document.getElementById('ldr-garmin-sync-btn');
    const disconnectBtn = document.getElementById('ldr-garmin-disconnect-btn');
    const connectForm = document.getElementById('ldr-garmin-connect-form');
    let syncController;

    function setMsg(text, ok) {
      if (!msg) return;
      msg.textContent = text || '';
      msg.className = 'ldr-garmin-msg' + (ok ? ' ok' : '');
    }

    function openDialog() {
      setMsg('');
      if (!dialog) return;
      if (!dialog.open) {
        try {
          if (typeof dialog.showModal === 'function') dialog.showModal();
          else dialog.setAttribute('open', '');
        } catch {
          dialog.setAttribute('open', '');
        }
      }
    }

    function closeDialog() {
      if (!dialog) return;
      try {
        if (typeof dialog.close === 'function' && dialog.open) dialog.close();
        else dialog.removeAttribute('open');
      } catch {
        dialog.removeAttribute('open');
      }
    }

    document.addEventListener('click', e => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (target.closest('#ldr-garmin-open')) {
        e.preventDefault();
        e.stopPropagation();
        openDialog();
      } else if (target.closest('#ldr-garmin-close')) {
        e.preventDefault();
        e.stopPropagation();
        closeDialog();
      } else if (target.closest('#ldr-logout-btn')) {
        e.preventDefault();
        e.stopPropagation();
        fetch('/api/auth/logout', { method: 'POST', headers, credentials: 'same-origin' })
          .finally(() => { window.location.href = '/login'; });
      }
    }, true);

    if (dialog) {
      dialog.addEventListener('click', e => {
        if (e.target === dialog) closeDialog();
      });
    }

    connectForm?.addEventListener('submit', async e => {
      e.preventDefault();
      const input = document.getElementById('ldr-garmin-key-input');
      const apiKey = input?.value.trim() || '';
      if (!apiKey) return setMsg('Informe a Personal API Key da Garmin.', false);
      setMsg('Validando chave com a Garmin…', true);
      try {
        const res = await fetch('/api/garmin/connect', {
          method: 'POST', headers, credentials: 'same-origin', body: JSON.stringify({ apiKey })
        });
        const data = await res.json().catch(() => ({}));
        if (input) input.value = '';
        if (!res.ok) return setMsg(data.error || 'Falha ao validar a chave Garmin.', false);
        setMsg('Conta Garmin conectada (' + (data.apiKeyMasked || '****') + '). Recarregando…', true);
        setTimeout(() => window.location.reload(), 600);
      } catch {
        setMsg('Erro de comunicação com o servidor.', false);
      }
    });

    syncBtn?.addEventListener('click', async () => {
      syncBtn.disabled = true;
      setMsg('Sincronizando dados da Garmin…', true);
      syncController = new AbortController();
      window.LDRSyncCancel = () => syncController?.abort();
      window.LDRAsyncState?.begin();
      try {
        const res = await fetch('/api/garmin/sync', { method: 'POST', headers, credentials: 'same-origin', signal: syncController.signal });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return setMsg(data.error || 'Não foi possível sincronizar agora.', false);
        setMsg('Sincronização concluída! Atualizando painel…', true);
        setTimeout(() => window.location.reload(), 600);
      } catch (error) {
        if (error?.name === 'AbortError') return setMsg('Sincronização cancelada.', false);
        setMsg('Erro de comunicação com o servidor.', false);
      } finally {
        syncBtn.disabled = false;
        syncController = undefined;
        window.LDRSyncCancel = undefined;
      }
    });

    disconnectBtn?.addEventListener('click', async () => {
      const deleteData = Boolean(document.getElementById('ldr-garmin-delete-data')?.checked);
      try {
        const res = await fetch('/api/garmin/connect?deleteData=' + String(deleteData), {
          method: 'DELETE', headers, credentials: 'same-origin'
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return setMsg(data.error || 'Erro ao desconectar.', false);
        setMsg('Conta Garmin desconectada. Atualizando…', true);
        setTimeout(() => window.location.reload(), 500);
      } catch {
        setMsg('Erro de comunicação com o servidor.', false);
      }
    });

    if (csrf) {
      document.querySelectorAll('form').forEach(f => {
        if (f.id === 'ldr-garmin-connect-form') return;
        if ((f.getAttribute('method') || 'get').toLowerCase() === 'post' && !f.querySelector('input[name="_csrf"]')) {
          const h = document.createElement('input');
          h.type = 'hidden';
          h.name = '_csrf';
          h.value = csrf;
          f.appendChild(h);
        }
      });
    }

    document.addEventListener('submit', e => {
      const form = e.target;
      if (!(form instanceof HTMLFormElement) || form.id === 'ldr-garmin-connect-form') return;
      if ((form.getAttribute('method') || 'get').toLowerCase() !== 'post') return;
      if (e.defaultPrevented) return;
      if (form.dataset.ldrSubmitting === 'true') {
        e.preventDefault();
        return;
      }
      form.dataset.ldrSubmitting = 'true';
      const btn = e.submitter || form.querySelector('button[type="submit"], button:not([type])');
      if (btn instanceof HTMLButtonElement) btn.disabled = true;
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAccountBar);
  } else {
    initAccountBar();
  }
})();
