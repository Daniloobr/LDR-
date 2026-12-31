import { esc } from './ui.js';

export const syncSteps = ['Buscando sono', 'Buscando HRV', 'Buscando atividades', 'Calculando PRs', 'Atualizando metas'];

export function asyncState({ loading = false, error = '', empty = false, emptyTitle = 'Nenhum treino sincronizado ainda', emptyAction = 'Sincronizar agora' } = {}) {
  if (error) return `<section class="ldr-async-card ldr-async-error" role="alert" tabindex="-1" data-async-error>
    <span class="ldr-async-icon" aria-hidden="true">!</span><div><h2>Não foi possível sincronizar</h2>
    <p>${esc(error)}</p><div class="ldr-async-actions"><button type="button" data-async-retry>Tentar novamente</button>
    <a href="#conexoes" data-async-reconnect>Reconectar Garmin</a></div></div></section>`;
  if (empty) return `<section class="ldr-async-card ldr-async-empty" role="status"><span class="ldr-empty-art" aria-hidden="true">◌</span>
    <div><h2>${esc(emptyTitle)}</h2><p>Conecte sua Garmin para ver sono, HRV, atividades e evolução.</p>
    <button type="button" data-async-sync>${esc(emptyAction)}</button></div></section>`;
  if (loading) return `<section class="ldr-skeleton-grid" aria-label="Carregando painel" aria-busy="true" data-async-skeleton>
    ${['wide','stat','stat','stat','chart'].map(kind => `<div class="ldr-skeleton ldr-skeleton-${kind}"></div>`).join('')}</section>`;
  return '';
}

export function syncOverlay() { return `<div class="ldr-sync-overlay" data-sync-overlay hidden>
  <section class="ldr-sync-panel" role="status" aria-live="polite" aria-label="Sincronização em andamento">
    <div class="ldr-sync-heading"><span class="ldr-spinner" aria-hidden="true"></span><div><h2>Sincronizando com o Garmin...</h2><p data-sync-elapsed>há 0s</p></div></div>
    <ol class="ldr-sync-steps">${syncSteps.map((step, i) => `<li data-sync-step="${i}"><span>${i + 1}</span>${step}</li>`).join('')}</ol>
    <div class="ldr-progress" aria-hidden="true"><i></i></div><p class="ldr-sync-hint">Você pode continuar navegando</p>
    <button type="button" class="quiet" data-sync-cancel>Cancelar</button>
  </section></div>`; }
