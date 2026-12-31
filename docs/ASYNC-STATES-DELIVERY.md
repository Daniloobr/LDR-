# Estados assíncronos — entrega

## Mapa dos estados

| Momento | Estado anterior | Estado entregue |
|---|---|---|
| Primeiro carregamento / conteúdo vazio | cards sem contexto ou área vazia | estado vazio com CTA; skeleton reutilizável disponível para carregamentos de conteúdo |
| Sync Garmin | linha de texto e possível reload | snapshot antigo preservado + overlay central, etapas, tempo decorrido, progresso indeterminado e cancelar |
| Atualização em segundo plano | usuário sem feedback | nota de atualização e overlay somente durante o sync; conteúdo anterior segue no DOM |
| Erro de API / timeout | mensagem pouco acionável | card/fallback com mensagem clara, retry e reconexão quando aplicável |
| Token expirado | falha genérica | mensagem de reconexão Garmin |
| Troca de aba / navegação | risco de conteúdo vazio | shell preservado; o script assíncrono não limpa o conteúdo anterior |
| Cancelamento | inexistente | `AbortController` no cliente + endpoint cooperativo de cancelamento no servidor |

## Componentes alterados

- `async-state.js`: helpers server-side `asyncState()` e `syncOverlay()`.
- `assets/async-state.js`: polling de status, elapsed time, retry, cancelamento, foco no erro e `window.LDRAsyncState`.
- `template.js`: CSS Gavu, overlay, estado vazio, `aria-live`, `aria-busy`, `prefers-reduced-motion` e carregamento do cliente.
- `assets/account-bar.js`: inicia o overlay e aborta o request de sync.
- `server.js`: serve o novo asset e adiciona `/api/garmin/sync/cancel`; cancelamento é isolado por usuário.

## Testes

- Sintaxe dos arquivos alterados: passou (`node --check`).
- Teste de missão: 10/10 passou (`node --test test/mission.test.js`).
- Suíte completa anterior: 43/44 passou; a única falha era a asserção legada que esperava o texto `Atualizar painel`. O texto foi restaurado e o teste isolado passou depois da correção.

T1–T10 ainda precisam de execução visual em staging com Garmin mock/offline e viewports 375/768/1440. Não há screenshots novos neste commit.

## Pendências e risco

- O progresso de etapas é honesto/indeterminado: o backend atual expõe apenas `syncing/ready/error/expired`, não eventos por chamada.
- O cancelamento é cooperativo no servidor: interrompe o commit e a UI imediatamente; o `fetchData` legado ainda não recebe um `AbortSignal` ponta a ponta.
- Prioridade pós-deploy: instrumentar eventos reais de sono/HRV/atividades/PRs/metas e executar QA visual em staging.

## Checklist pós-deploy

- [ ] Validar skeleton, overlay, retry, vazio e token expirado em staging.
- [ ] Testar cancelar em conexão lenta e confirmar que o snapshot antigo permanece.
- [ ] Testar dark/light, 375/768/1440px e ausência de overflow horizontal.
- [ ] Confirmar `aria-live`, foco no erro e `prefers-reduced-motion`.
- [ ] Verificar console sem erros, sem reload extra e sem loop de requests.
- [ ] Promover para produção somente após os testes de staging.
