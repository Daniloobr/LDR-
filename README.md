# LDR — Metas, recordes e dashboard Garmin

O LDR reúne o painel pessoal de treino e recuperação, o cadastro manual, metas e recordes em uma aplicação Node.js. O dashboard mantém o modelo visual original e consulta a Garmin Personal API diretamente. Os dados de saúde não fazem parte do repositório.

## Requisitos

- Node.js 22.13 ou superior.
- Uma Personal API Key da Garmin para sincronizar a conta.
- Um projeto Supabase caso deseje usar a persistência remota.

## Executar localmente

```powershell
npm ci
Copy-Item .env.example .env
```

Edite `.env` no seu computador e informe a chave Garmin. O exemplo usa SQLite local como ponto de partida. Ajuste `GARMIN_ZONE` para o fuso da conta.

```powershell
node --env-file=.env server.js
```

Abra o endereço e a porta configurados em `PORT`. O padrão é http://127.0.0.1:3000. As páginas estão em `/metas`, `/recordes` e `/registros`. O dashboard pode abrir com o último retrato salvo enquanto a sincronização acontece.

## Metas

Crie metas de distância, frequência, duração, pace, saúde e tempo de recorde. Semanas e meses usam janelas de calendário recorrentes. Os demais períodos usam as datas informadas. Médias consideram apenas medições existentes e a página informa desde quando há dados disponíveis.

Uma meta de recorde guarda o melhor tempo conhecido na criação como referência inicial. O progresso compara o tempo atual com a referência e o alvo. Sem marca inicial comparável, a interface evita inventar progresso. A marca pode ser cadastrada manualmente em Recordes.

As projeções lineares usam o ritmo observado no período e servem apenas como estimativas. Metas de saúde são pessoais e não representam orientação médica.

## Recordes

A página permite registrar marcas manuais e consultar o histórico por esporte, distância e período. A melhor marca é escolhida entre os registros disponíveis. Descartar uma marca a retira dos resultados e mantém o descarte no banco.

O recálculo consulta atividades dos últimos 30 dias e usa o SDK FIT oficial da Garmin para arquivos disponíveis. Trechos contínuos são calculados a partir das amostras de distância e tempo. Na piscina, são usados comprimentos ativos consecutivos quando a distância é compatível com o tamanho da piscina. Lacunas grandes e pausas interrompem trechos. Arquivos ausentes, inválidos ou em formato não suportado não geram marcas.

A Garmin documenta o [download de atividades na Personal API](https://developer.garmin.com/gc-developer-program/personal/swagger-docs/) e o [FIT SDK](https://developer.garmin.com/fit/get-the-sdk). O cálculo depende dos campos efetivamente presentes no arquivo. A validação com atividades reais e comparação com os recordes da conta ainda precisa ser feita.

## Banco e migração

Para verificar a conexão configurada no ambiente local, execute

```powershell
npm run db:check
```

A verificação consulta somente a disponibilidade da tabela `ldr_state`, sem retornar registros. A aplicação ainda precisa da integração individual de contas antes de ser compartilhada.

### Preparação para várias contas

O adaptador pode armazenar um estado independente por identificador de conta. O modo antigo continua usando o estado `personal` quando `LDR_ACCOUNT_ID` está vazio. As coleções incluem metas, recordes, medições e históricos.

Para criar um estado vazio em um projeto Supabase já configurado, execute localmente

```powershell
node --env-file=.env scripts/create-account-state.js
```

Para simular a cópia local e conferir as coleções, execute

```powershell
node scripts/migrate-supabase.js
```

A simulação cria um backup local e valida a importação em memória. Ela não faz chamadas ao Supabase. A estrutura de trabalho é atualizada somente em uma cópia temporária do backup.

Após validar a integração e concluir a preparação da instância, a migração real exige a opção explícita `--execute`. Com `--new-account`, cada execução cria um identificador novo. Sem essa opção, o destino é o identificador configurado ou o estado legado.

O identificador retornado pode ser usado em `LDR_ACCOUNT_ID` para selecionar esse estado em uma instância dedicada. Ele não funciona como senha ou login.

**O aplicativo ainda usa uma única conta e uma única conexão Garmin por processo.** O cadastro acima cria somente os dados da conta. O uso simultâneo por amigos ainda depende de integração de identidade, conexão Garmin individual e validação do acesso de cada pessoa. Não publique a instância pessoal como serviço compartilhado.

O modo padrão usa `data/ldr.sqlite`. O adaptador Supabase usa a Data API e mantém as coleções do aplicativo em um documento JSONB versionado na tabela `ldr_state`. Isso simplifica a instalação pessoal e a migração. Cada alteração envia o estado completo, portanto esta estrutura tem limites para históricos muito grandes. Use uma única instância local por vez. Uma alteração concorrente pode exigir reiniciar o aplicativo.

O arquivo `supabase/schema.sql` define a estrutura da tabela. A configuração de controle de acesso do projeto Supabase ainda precisa ser concluída e verificada antes de armazenar dados pessoais. Não execute a migração de dados reais enquanto essa etapa estiver pendente.

Após preparar e validar a instância, a migração lê o SQLite indicado em `LDR_DB_PATH`, cria uma cópia local antes de importar e confere o conteúdo e as contagens. Se já houver um estado remoto diferente, a migração é interrompida.

```powershell
node --env-file=.env scripts/migrate-supabase.js --execute --new-account
```

Depois de uma migração conferida, altere `LDR_STORE` para `supabase` no arquivo local e reinicie o servidor. O SQLite original permanece no computador. Para criar uma cópia manual do SQLite, execute `npm run db:backup`.

O estado migrado inclui perfil, medições manuais, retratos e históricos Garmin, sessões, Body Battery, metas, recordes e registros de recálculo. A chave Garmin continua sendo uma variável do servidor. Ela não integra o estado do banco.

## Preparar a versão online

O projeto inclui um `Dockerfile` para execução em uma hospedagem compatível com contêineres. A imagem usa Node 22 e espera a conexão Supabase no ambiente do servidor. O endpoint `/health` informa se o processo iniciou.

1. Crie um projeto dedicado no Supabase e aplique `supabase/schema.sql` pelo editor SQL. A configuração de acesso ao banco e à aplicação deve ser concluída e verificada por um responsável antes de enviar dados pessoais.
2. No computador que contém o SQLite, configure o endereço e a chave do projeto no `.env` local. Faça a migração descrita acima e confira as contagens retornadas.
3. Escolha a hospedagem e conecte o repositório ao serviço. No ambiente do servidor, o LDR usa `LDR_STORE=supabase`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `GARMIN_API_KEY`, `GARMIN_ZONE` e `HOST=0.0.0.0`. A porta deve ser a fornecida pela hospedagem.
4. Somente publique o serviço após a configuração de acesso externo ter sido concluída e verificada. Confira o dashboard, metas e recordes em celular e tablet pelo endereço fornecido pela hospedagem.

O arquivo `Dockerfile` prepara a execução. Nenhum serviço de hospedagem é criado automaticamente pelo repositório. A aplicação ainda não inclui login de visitantes.

Referências de hospedagem disponíveis em [Render](https://render.com/docs/deploy-node-express-app) e [documentação de contêineres do Render](https://render.com/docs/docker).

## Testes

```powershell
npm test
```

Os testes usam bancos temporários e respostas simuladas. Cobrem persistência após reinício, metas por modalidade e período, referências de recorde, leitura FIT sintética, descarte, recálculo repetido e o adaptador Supabase simulado.

Para conferir a interface com dados fictícios isolados, execute `node scripts/preview-fixture.js`. O script usa um banco temporário próprio, imprime as credenciais da conta de demonstração e exige login na porta 4321. Para conferir larguras de 375 e 1440 pixels, execute `node scripts/viewport-preview.js` e abra http://127.0.0.1:4322/?page=metas&width=375. Troque `page` para `recordes` e `width` para `1440` conforme necessário.

As capturas em `docs/screenshots/` usam apenas essa prévia sintética. Nenhuma marca fictícia é inserida no banco pessoal.

## Limitações e estado da entrega

- Supabase real não foi validado sem uma instância configurada.
- A configuração de acesso por linha solicitada para o Supabase permanece pendente.
- A comparação dos recordes com atividades reais da Garmin precisa da confirmação do proprietário.
- A hospedagem pública ainda não foi criada e o login de visitantes permanece pendente.
- A leitura FIT depende de arquivos binários compatíveis. Respostas em outros formatos ficam indisponíveis para o recálculo.
- A persistência remota usa um documento versionado, indicado para uso pessoal em uma única instância.

## Organização

- `server.js` atende as páginas e as APIs.
- `garmin.js` consulta a Garmin e obtém arquivos de atividades.
- `store.js` mantém o modelo SQLite e a conversão das coleções.
- `supabase-store.js` implementa o adaptador remoto.
- `goals-v2.js` calcula metas e janelas recorrentes.
- `prs.js` e `pr-sync.js` calculam e armazenam recordes.
- `ui.js`, `goals-page.js` e `prs-page.js` apresentam as páginas próprias.
- `vendor/` preserva o dashboard de referência e seus créditos.

O template Horizonte é da [versão v1.0.2 do projeto de referência](https://github.com/gavu-company/gavu-dashboards/tree/v1.0.2). O LDR não consulta essa plataforma para obter dados.
