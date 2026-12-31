# QA de frontend LDR

## Resumo

| ID | Severidade | Dispositivo | Resultado | Pendência |
|---|---|---|---|---|
| QA-01 | MAJOR (risco) | Touch até 760 px | Hover da navegação limitado a ponteiro fino | Validar em touch real |
| QA-02 | **CRITICAL** | Chrome desktop, 1440×900 | Reproduzido: hover no modelo causa erro React e tela branca; correção local normaliza `sessions` | Deploy corrigido ainda precisa de Preview |
| QA-03 | MAJOR (teste) | CI | Expectativa de auto-refresh corrigida | Nenhuma |
| QA-04 | — | 375/768/1440, Firefox/Safari, temas | Não validado visualmente | Acesso a staging e browsers |
| QA-05 | MAJOR (teste) | Automatizado | Cancelamentos corrigidos; 44/44 testes passam | Confirmar workflow remoto |

## Contexto e ambiente

- Branch: `codex/qa-responsive-dashboard`; commit `c9e1809` enviado e PR [#3](https://github.com/Daniloobr/LDR-/pull/3) aberto para `main`. Nenhum merge foi feito.
- Produção consultada: [ldr-steel.vercel.app](https://ldr-steel.vercel.app/). Nenhuma alteração, deploy, sync Garmin ou registro de treino foi feito.
- Não existe staging isolado. Por autorização expressa do usuário, foram criadas duas contas sintéticas persistentes no deploy público para este QA, usando e-mails reservados `example.org`. Os identificadores são `qa-ldr-a-20261231@example.org` e `qa-ldr-b-20261231@example.org`; senhas não são registradas neste relatório. As contas estão vazias e sem conexão Garmin.
- Só foram usados dados sintéticos; nenhuma credencial Garmin ou dado real de saúde foi usado.
- Chrome está instalado; Firefox/Safari e dispositivo touch físico não estão disponíveis.

## QA-01 — Hover da navegação em touch

- **Severidade:** MAJOR (risco de interação; não reproduzido em dispositivo físico).
- **Evidência:** `template.js` aplicava `:hover` globalmente na navegação customizada.
- **Correção:** `:hover` agora existe sob `(hover:hover) and (pointer:fine)`. `:focus-visible` segue separado para teclado.
- **Limite:** falta validar visualmente em iOS/Android.

## QA-02 — Hover no modelo muscular derruba o dashboard

- **Severidade:** CRITICAL. **Ambiente:** Chrome no deploy público, 1440×900, conta sintética vazia.
- **Reprodução:** abrir `/`, rolar até Recuperação e mover o ponteiro sobre o torso do modelo 3D. O canvas permaneceu colorido; imediatamente depois, o painel foi desmontado e ficou em branco. O evento de hover não demonstrou um preenchimento branco antes da falha.
- **Evidência capturada no navegador:** console mostra `TypeError: Cannot read properties of undefined (reading 'length')` no bundle de `https://ldr-steel.vercel.app/` (linha 5075, coluna 120737). O conteúdo do `#root` passou de aproximadamente 2,7 MB para 0; o canvas desapareceu. Arquivo anterior/depois: [qa-dashboard-1440-normal-viewport.png](qa-evidence/qa-dashboard-1440-normal-viewport.png) e [qa-dashboard-1440-hover-viewport.png](qa-evidence/qa-dashboard-1440-hover-viewport.png).
- **Causa raiz provável confirmada pelo stack:** helper minificado `Ab` entrega grupos sem `sessions`; componente assume `v.sessions.length`. O bundle publicado ainda contém `function Ab(t,e,r){return(Object.hasOwn(JA,t)?e?.[t]:r?.[t])??Jwe}` sem normalização.
- **Correção local:** `template.js` normaliza `sessions` para array vazio e fornece defaults para `state`/`recovery` antes do componente. Hash CSP recalculado para o script modificado. Não foi enviado para o deploy. Um teste automatizado agora confirma que o HTML renderizado inclui a normalização e não mantém o helper original.
- **Limite:** causa e correção local foram verificadas por teste de renderização; não há evidência pós-fix visual no Preview porque não existe staging isolado.

## QA-03 — Teste de sincronização obsoleto

- O teste esperava `http-equiv="refresh"`, mas a implementação atual mostra uma nota e link manual. Atualizei `test/mission.test.js` para verificar a nota e o link e proibir meta refresh. Nenhum auto-refresh foi adicionado.

## QA-05 — Cancelamentos em `auth-multiuser.test.js`

- **Causa reproduzida:** o mock Garmin era importado com uma URL `file://` montada manualmente. Caminhos temporários contendo `#` eram interpretados incorretamente pelo loader ESM; o subprocesso encerrava antes de imprimir a porta e o teste aguardava stdout sem observar saída/erro. O cancelamento do teste de migração era cascata do teste anterior.
- **Correção:** `pathToFileURL(mockPath).href`; helper de inicialização acumula chunks até a linha de prontidão e trata erro, saída antecipada e timeout, mostrando logs sanitizados do processo filho.
- **Resultado isolado:** `node --test test/auth-multiuser.test.js` — 4/4 passaram.
- **Resultado completo atual:** `npm test` — 44 passaram, 0 falhas, 0 cancelados, incluindo o teste do helper com `sessions` ausente.

## Arquivos alterados

- `template.js`: hover customizado só para ponteiro fino; foco de teclado preservado.
- `test/mission.test.js`: atualizada expectativa de sincronização.
- `test/auth-multiuser.test.js`: inicialização robusta do servidor de teste e URL de módulo mock segura no Windows.
- `test/dashboard.test.js`: executa o helper `Ab` extraído do HTML final com um grupo sintético sem `sessions` e confirma `sessions: []` mais defaults de estado/recuperação.
- `scripts/check-syntax.js`, `package.json`: `npm run check` verifica sintaxe JS rastreada.
- `.github/workflows/quality.yml`: roda `npm ci`, `npm run check` e `npm test` em PR e nos branches configurados.

## T1–T8

| Teste | Resultado | Evidência/limite |
|---|---|---|
| T1 Hover do boneco mantém cores | **Falha no deploy** | Hover derruba o React por `sessions.length`; canvas observado colorido antes da tela branca. Fix local ainda não publicado. |
| T2 Touch sem hover preso | **Não verificado em touch real** | Media query limita hover a ponteiro fino; sem Android/iOS físico. |
| T3 Console limpo | **Falha reproduzida no deploy** | TypeError acima, capturado após hover. |
| T4 Sem overflow em 375/768/1440 | **Parcial** | Dashboard em desktop mediu `documentElement.scrollWidth=1425` para 1440; 375 e 768 autenticados não medidos nesta rodada. |
| T5 Dark/light | **Não verificado** | Não houve inspeção de ambos os temas. |
| T6 Regressão nas abas | **Parcial** | Renderização e testes automatizados passaram; regressão visual das abas não foi feita. |
| T7 Build | **Sintaxe validada; sem etapa de compilação** | O app Node não tem bundler/build de assets. `npm run check` passou em 52 arquivos. |
| T8 Acessibilidade básica | **Parcial** | Foco `:focus-visible` global e labels da navegação presentes; contraste/foco visual não medidos no browser. |

## Staging e fixtures

- **URL e credenciais de staging:** ainda não existem. Não houve deploy externo nem criação de contas em serviço externo.
- **Preview local existente:** `node scripts/preview-fixture.js` inicia servidor em localhost com SQLite temporário e dados artificiais. A conta efêmera é `preview@ldr.local` / `Preview123!`; o script apaga o banco temporário ao terminar. Não reutilize fora do localhost.
- O teste multiusuário semeia Alice e Bob com respostas Garmin sintéticas; essas contas duram apenas durante o teste e não são contas de staging.
- Para criar staging, vincular o branch a um projeto Vercel Preview e Supabase separado. Configurar env vars apenas no escopo Preview e criar duas contas de teste pela UI. Não apontar Preview para o Supabase de produção.

## Verificação no deploy público

- **Timestamp:** 2026-12-31 UTC (sessão desta rodada).
- **URL alvo:** `https://ldr-steel.vercel.app/`; `/health` respondeu status/db `ok` na verificação anterior desta rodada.
- Cadastro e acesso das contas QA A e B concluídos. Ambos os painéis abriram sem dados pessoais ou conexão Garmin.
- O modelo de recuperação é canvas WebGL, não SVG anatômico; portanto computed `fill` de paths não se aplica. O canvas tinha `opacity:1`, `filter:none` e o hit-test retornou o próprio `CANVAS` antes do crash.
- Erro de hover reproduzido e screenshot antes/depois referenciados em QA-02. Console não ficou limpo após reproduzir.
- **Preview local:** `node scripts/preview-fixture.js` iniciou e reportou `http://127.0.0.1:4321/login`; o navegador integrado retornou `ERR_CONNECTION_TIMED_OUT` ao abrir esse localhost. Não foi possível confirmar visualmente o canvas/console do preview. O processo temporário foi encerrado.
- **Preview Vercel:** criado automaticamente para o PR em `https://ldr-git-codex-qa-responsive-dashboard-danilos-projects-39d96eed.vercel.app/`, mas a resposta da aplicação foi `Configure SUPABASE_URL e SUPABASE_SECRET_KEY (ou DATABASE_URL) no ambiente de produção.`. O Preview está sem configuração de banco, então não foi possível entrar, testar hover ou usar fixture via navegador. Nenhuma variável foi adicionada; não há Supabase isolado disponível nesta sessão.
- **Checks do PR:** 3 verificações passaram; `Quality / test (pull_request)` estava em fila no momento da consulta. O check de push passou em 20 s e Vercel marcou a implantação como pronta, embora a aplicação retorne o erro de configuração descrito acima.
- Não foi testado Firefox/Safari ou touch físico.

## Pendências por prioridade

| Prioridade | Ação | Motivo/risco |
|---|---|---|
| P0 | Configurar Supabase isolado no projeto Preview | O Preview criado pelo PR retorna erro por ausência de `SUPABASE_URL`/`SUPABASE_SECRET_KEY` ou `DATABASE_URL`; requer projeto Supabase próprio para staging e segredos do escopo Preview. |
| P0 | Repetir hover no Preview funcional | A aplicação não passa da configuração inicial; produção segue com o crash até merge/deploy aprovado. |
| P1 | Completar viewport 375/768 e screenshots de todas as abas | Ainda não foi concluído nesta rodada. |
| P1 | Validar o fix do crash em staging com dados vazios e sintéticos | O deploy público tem o defeito; Preview pós-fix é necessário para evidência visual segura. |
| P1 | Testar touch real, dark/light, Firefox/Safari e acessibilidade | Browsers/dispositivos indisponíveis. |
| P2 | Aguardar o check `Quality / test (pull_request)` | Três checks passaram; o job de PR estava queued na última observação. |

## Checklist pós-deploy

- [ ] Confirmar deploy de Preview vindo deste branch, usando somente env vars/banco de staging.
- [ ] Abrir Dashboard, Metas, PRs/Recordes e Recuperação em 375, 768 e 1440 px.
- [ ] Verificar overflow horizontal, cortes, sobreposição e console.
- [ ] No desktop, testar hover da navegação e do modelo; registrar computed styles de cada path.
- [ ] Em touch, testar navegação e modelo sem estado hover persistente.
- [ ] Verificar dark/light, foco de teclado, labels e contraste.
- [ ] Rodar `npm run check` e `npm test`; guardar screenshots e resultado do workflow.
