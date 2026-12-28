# LDR — Seu painel de treino e recuperação

O LDR reúne seus dados de treino e recuperação em um painel pessoal. Ele consulta a Garmin Personal API, organiza as medições por data e apresenta os resultados em gráficos e cartões. Você também pode registrar algumas medições manualmente e consultar o histórico salvo no próprio aplicativo.

O projeto foi pensado para uso pessoal. Seus dados de saúde ficam no banco SQLite da instalação. O repositório contém o código e os arquivos visuais necessários para executar o painel.

## O que você encontra no painel

- Histórico de sono, variabilidade da frequência cardíaca (HRV) e frequência cardíaca de repouso, quando disponíveis na Garmin.
- Série de Body Battery e sessões de corrida, ciclismo, natação e força.
- Gráficos, cartões e filtros fornecidos pelo modelo visual original.
- Página **Dados salvos** para cadastrar um apelido e medições manuais.
- Consulta ao último registro salvo quando a sincronização com a Garmin falha.

Os campos dependem das medições disponíveis na conta. Um gráfico vazio pode indicar que a Garmin não retornou aquele dado. O aplicativo não inventa valores para preencher lacunas.

## Antes de começar

Você precisa de Node.js 22.13 ou superior e de uma chave da Garmin Personal API. O projeto usa recursos nativos do Node.js, incluindo SQLite, e não exige dependências npm externas.

Na Garmin Connect Web, procure a opção Personal API nas configurações da conta. Guarde a chave quando ela for exibida e mantenha-a fora do repositório. A disponibilidade da API depende da conta Garmin.

## Executar no Windows

Abra o PowerShell na pasta do projeto. Copie o arquivo de exemplo:

```powershell
Copy-Item .env.example .env
```

Abra o arquivo `.env` no seu editor e preencha `GARMIN_API_KEY` com a chave. Ajuste o fuso e o período se necessário. O exemplo usa o fuso de São Paulo e 30 dias.

Inicie o servidor carregando esse arquivo:

```powershell
node --env-file=.env server.js
```

Abra [http://127.0.0.1:3000](http://127.0.0.1:3000). Se você alterou a porta no arquivo, use a porta configurada. Para cadastrar medições, selecione **Dados salvos** no painel ou abra `/registros`. Para encerrar o servidor, pressione Ctrl+C no terminal.

Também é possível configurar as variáveis no ambiente do processo e iniciar com `npm start`.

## Como os dados são salvos

O banco padrão é `data/ldr.sqlite`. O servidor cria a pasta e o banco na primeira utilização. Cada sincronização válida salva um retrato dos dados, mantendo os 30 mais recentes.

O banco também consolida medições diárias, sessões e amostras de Body Battery por data. Esse histórico permanece após a rotação dos retratos. Na primeira abertura de um banco antigo, o LDR recupera os dados disponíveis nos retratos existentes. Medições ausentes preservam os valores já registrados. A lista de sessões de uma sincronização com atividades substitui as sessões do intervalo consultado.

Na página de cadastro, você pode informar sono em minutos, HRV em milissegundos e frequência de repouso em batimentos por minuto. Um novo cadastro manual para a mesma data substitui o anterior. No painel, os valores manuais preenchem apenas campos ausentes na Garmin e dentro do período exibido.

## Metas e objetivos

Abra **Metas e objetivos** no painel ou acesse `/metas`. Escolha um nome, a métrica, o alvo e as datas. Você pode acompanhar quantidade de sessões, minutos ou quilômetros por modalidade. Também pode acompanhar médias de sono, HRV e frequência de repouso.

As metas usam o histórico consolidado e consideram somente dados até a data atual. Médias ignoram dias sem medição. Quando não há dados, o cartão mostra essa condição. Para métricas médias, é possível escolher um limite mínimo ou máximo. Os percentuais são limitados a 100%.

Metas podem ser editadas, arquivadas e restauradas. Os alvos são definidos por você e não representam recomendações médicas.

## Cópia do banco

Execute `npm run db:backup` para criar uma cópia consistente em `data/backups/`, ou na pasta `backups` ao lado do arquivo definido em `LDR_DB_PATH`. A cópia contém dados pessoais. Guarde-a em um local privado. O comando é manual e não agenda backups.

O arquivo do banco e o arquivo `.env` ficam fora do Git. Para preservar seu histórico ao mudar de instalação, faça uma cópia do banco com o servidor encerrado e restaure-a no caminho configurado.

## Configuração

| Variável | Uso |
| --- | --- |
| `GARMIN_API_KEY` | Chave pessoal da Garmin. Também é aceito `GARMIN_PERSONAL_API_KEY`. |
| `GARMIN_ZONE` | Fuso IANA, por exemplo `America/Sao_Paulo`. |
| `PERIOD_DAYS` | Quantidade de dias consultados, de 1 a 366. |
| `PORT` | Porta HTTP do servidor. |
| `HOST` | Endereço de escuta. O padrão é `127.0.0.1`. |
| `LDR_DB_PATH` | Caminho do arquivo SQLite. |

## Testes e diagnóstico

Execute os testes locais com `npm test`. Eles usam dados sintéticos e verificam a transformação, o armazenamento e as páginas do aplicativo.

Com o ambiente configurado, execute:

```powershell
node --env-file=.env scripts/check.js
node --env-file=.env scripts/acceptance.js
```

O primeiro comando consulta sete dias reais e valida o formato do painel. O segundo faz uma verificação mais extensa de 30 dias e pode demorar. Os resultados apresentam contagens e médias, sem imprimir a chave.

Se o painel mostrar poucos dados, confira a sincronização do dispositivo no Garmin Connect e o período configurado. Uma chave vencida ou uma consulta indisponível pode impedir a atualização. Quando houver um retrato salvo, ele permanece disponível como referência.

## Publicação e hospedagem

O GitHub guarda o código do projeto. Para executar o aplicativo online, é necessário um serviço Node.js com armazenamento persistente para o SQLite. Configure o comando `npm start`, a versão do Node.js e as variáveis no ambiente do serviço. Aponte `LDR_DB_PATH` para o volume persistente.

A instalação atual é destinada ao uso local e ainda não oferece login de visitantes. Não disponibilize o servidor com dados de saúde em uma URL pública sem controle de acesso apropriado em todas as rotas. O repositório e a hospedagem são etapas distintas.

## Organização do projeto

- `server.js` inicia o servidor e atende o painel, o cadastro e as rotas de dados.
- `garmin.js` consulta a Garmin e coordena a coleta.
- `transform.js` organiza as medições no formato do painel.
- `schema.js` valida o formato dos dados.
- `store.js` mantém o histórico no SQLite.
- `goals.js` calcula o progresso e valida os objetivos.
- `goals-page.js` apresenta a página de metas.
- `records-page.js` apresenta o cadastro manual.
- `template.js` prepara a página do dashboard.
- `assets/` reúne a identidade visual LDR.
- `scripts/` contém verificações com dados reais.
- `test/` contém os testes automatizados locais.
- `vendor/` preserva o modelo visual e sua documentação de origem.

## Créditos e limites

O modelo visual Horizonte vem da [versão v1.0.2 do projeto de referência](https://github.com/gavu-company/gavu-dashboards/tree/v1.0.2). Seus arquivos e créditos incorporados são preservados. O LDR obtém os dados diretamente da Garmin e não usa a plataforma de referência como fonte de dados.

O formato visual não representa todos os campos da Garmin. Estágios e pontuação do sono, estresse diário e passos não são exportados nesse formato. Zonas de frequência cardíaca e recuperação muscular podem permanecer vazias quando não há dados compatíveis.
