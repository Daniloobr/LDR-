# Guia de Deploy, Migração e Segurança — LDR Multi-Usuário

Este documento descreve como colocar o LDR (dashboard Gavu Horizonte v1.0.2 + autenticação real + Garmin individual por usuário) em produção com HTTPS, Supabase/PostgreSQL, migração segura e rollback.

> [!CAUTION]
> **Ação imediata recomendada:** antes de publicar, rotacione `SUPABASE_SECRET_KEY` e `SUPABASE_PUBLISHABLE_KEY` no painel do Supabase. Versões anteriores de `.env.example` continham chaves preenchidas localmente (já removidas de `.env.example`). Nunca commite `.env`.

---

## 1. Variáveis de ambiente obrigatórias

Copie `.env.example` para `.env` em desenvolvimento ou configure no painel do provedor de hospedagem (Render / Railway / Fly.io):

| Variável | Obrigatória em produção | Descrição |
| --- | --- | --- |
| `NODE_ENV` | Sim | Defina `production` (ativa cookies `Secure` e exige `ENCRYPTION_KEY`). |
| `PORT` | Sim | Porta HTTP fornecida pela hospedagem (padrão `3000`). |
| `HOST` | Sim | `0.0.0.0` em container/cloud. |
| `APP_URL` | Sim | Origem pública HTTPS do app (ex.: `https://ldr.seudominio.com`). Usada para CORS e validação de `Origin`. |
| `ENCRYPTION_KEY` | Sim | Chave AES-256-GCM de 32 bytes (64 hex ou base64). Gere com `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. |
| `SESSION_SECRET` | Recomendado | Segredo de 32 bytes em hex (reserve para assinatura adicional). |
| `LDR_AUTH_STORE` | Sim | `postgres` (Supabase via `DATABASE_URL` — recomendado), `supabase` (PostgREST via `SUPABASE_URL` + `SUPABASE_SECRET_KEY`), ou `sqlite` (local/dev). |
| `DATABASE_URL` | Se `postgres` | String de conexão PostgreSQL do Supabase (com SSL). |
| `SUPABASE_URL` | Se `supabase` | URL do projeto Supabase. |
| `SUPABASE_SECRET_KEY` | Se `supabase` | Chave secreta (service role) usada apenas no backend. |
| `GARMIN_ZONE` | Não | Fuso padrão (`America/Sao_Paulo`). |
| `PERIOD_DAYS` | Não | Janela de sincronização (padrão `30`). |
| `GARMIN_API_KEY` | Apenas migração | Usada só por `scripts/migrate.js`; depois cada usuário conecta a própria chave na UI. |
| `SMTP_HOST/PORT/USER/PASS/FROM` | Opcional | Quando ausente, contas ficam com `emailVerified: false` (verificação pendente) e recuperação de senha não envia e-mail automático. |

---

## 2. Banco de dados (Supabase / PostgreSQL)

1. No SQL Editor do Supabase, aplique a migration versionada:
   - [supabase/migrations/001_multi_user.sql](supabase/migrations/001_multi_user.sql)
   - Ela cria de forma idempotente `users`, `sessions`, `password_resets`, `garmin_credentials`, `user_data`, `audit_log` e mantém `ldr_state` para compatibilidade.
   - **RLS (Row Level Security)** é ativado em todas as tabelas sem políticas públicas — apenas o backend autenticado acessa os dados.
2. Alternativamente, ao usar `LDR_AUTH_STORE=postgres` com `DATABASE_URL`, o backend também garante a criação das tabelas na inicialização (`CREATE TABLE IF NOT EXISTS`).

---

## 3. Migração dos dados reais e rollback

### Simular antes de migrar (somente leitura + backup)
```powershell
npm run db:migrate:dry
```

### Executar migração real (idempotente)
```powershell
$env:ADMIN_EMAIL="seu@email.com"
$env:ADMIN_PASSWORD="SuaSenhaForte123"
$env:ADMIN_NAME="Danilo"
node --env-file=.env scripts/migrate.js
```
O script:
1. Cria backup automático do SQLite legado em `data/backups/pre-migracao-*.sqlite` (e do banco auth SQLite, se aplicável, em `data/backups/pre-auth-migracao-*.sqlite`).
2. Cria o usuário administrador (com hash `argon2id`). Se já existir, reutiliza sem duplicar.
3. Criptografa `GARMIN_PERSONAL_API_KEY` / `GARMIN_API_KEY` com **AES-256-GCM** e grava em `garmin_credentials` vinculada ao admin.
4. Copia `profile`, `daily_manual`, `snapshots`, `garmin_days`, `garmin_sessions`, `battery_history`, `goals`, `personal_records` e `pr_scans` para `user_data` do admin.
5. Confere se todas as contagens (`garmin_days`, `garmin_sessions`, `battery_history`, `goals`, `latest_days`, `latest_sessions`, `latest_battery`, etc.) batem com a origem.
6. Registra `migration_completed` em `audit_log`.
7. Rodar duas vezes retorna `dataStatus: "already_migrated"` sem duplicar nada.

### Rollback da migração
- **Banco SQLite legado (`data/ldr.sqlite`)**: permanece intocado durante a migração. Para restaurar uma cópia, substitua pelo arquivo gerado em `data/backups/pre-migracao-*.sqlite`.
- **Banco multi-usuário SQLite (`data/ldr-auth.sqlite`)**: restaure o arquivo `data/backups/pre-auth-migracao-*.sqlite`.
- **PostgreSQL / Supabase**: execute backup lógico antes da migração:
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --file=backup-ldr-$(date +%Y%m%d).dump
  ```
  Para restaurar:
  ```bash
  pg_restore --clean --if-exists --dbname="$DATABASE_URL" backup-ldr-AAAAMMDD.dump
  ```

---

## 4. Deploy em container (Render / Railway / Fly.io)

O repositório já contém um [Dockerfile](Dockerfile) pronto com `HEALTHCHECK` apontando para `GET /health`.

1. Conecte o repositório GitHub (`Daniloobr/LDR-`) no provedor escolhido (Render, Railway ou Fly.io).
2. Configure o tipo de serviço como **Docker**.
3. Cadastre todas as variáveis obrigatórias da seção 1 no painel do provedor (com `NODE_ENV=production`, `HOST=0.0.0.0`, `LDR_AUTH_STORE=postgres` ou `supabase`).
4. Garanta que `APP_URL` corresponda exatamente à URL HTTPS pública do serviço.
5. Execute a migração inicial (seção 3) apontando para o mesmo banco de produção.
6. Verifique `GET https://<sua-url>/health` → deve retornar `{"status":"ok","db":"ok","driver":"..."}`.
7. Abra `https://<sua-url>/login`, faça login com o admin e confirme o dashboard preenchido e a badge Garmin conectada.

---

## 5. Checklist de segurança no deploy

- [x] Senhas com hash `argon2id` (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`).
- [x] Nunca loga ou retorna senha, hash, token de sessão ou API Key Garmin.
- [x] API Key Garmin criptografada em repouso com **AES-256-GCM** e exibida apenas mascarada (`****1234`).
- [x] Token bearer Garmin de 24h mantido **somente em memória** por `userId`, renovado 1h antes de expirar.
- [x] Cookies de sessão `HttpOnly`, `SameSite=Lax`, `Secure` (em HTTPS/produção), armazenando apenas `SHA-256(token)` no banco.
- [x] Proteção CSRF em rotas autenticadas que alteram estado (`X-CSRF-Token` / `_csrf` + checagem de `Origin`).
- [x] Rate limit e bloqueio progressivo no login (`5 tentativas/min` por IP+e-mail) com mensagem genérica (`E-mail ou senha inválidos.`).
- [x] Headers de segurança: `HSTS`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `COOP`, `CORP`.
- [x] CORS restrito a `APP_URL` (sem `*`).
- [x] Queries 100% parametrizadas e filtro obrigatório por `userId` vindo da sessão.
- [x] `userId` forjado em payload é ignorado; `?userId=` ou `/api/users/:id` de outra conta retorna `403`.
- [x] `GET /health` valida app + conectividade com banco.
- [x] Logs estruturados em JSON com redação automática de chaves sensíveis.

---

## 6. Limitações conhecidas e próximos passos

1. **Sem SMTP configurado (ressalva de e-mail):** novas contas ficam com `emailVerified: false` (verificação pendente). O fluxo `POST /api/auth/forgot` cria e armazena o hash do token de uso único (1h), mas o envio real de e-mail depende de configurar um provedor SMTP (ex.: Resend, Brevo, SES). Em produção, `devResetToken` **nunca** é retornado na API.
2. **Publicação online pendente de conta no provedor:** o deploy público em Render/Railway/Fly.io não foi criado automaticamente pois não há CLI autenticada nem escolha definitiva do provedor neste ambiente; o `Dockerfile`, migrations, healthcheck e documentação estão prontos.
3. **Rate limiter em memória:** ideal para 1 instância (container único). Caso escale para múltiplas réplicas horizontais, mover o rate limiter para Redis/Upstash.
4. **Validação Garmin com duas contas reais:** os testes automatizados (T5 e T8) validam duas contas Garmin distintas via mock HTTP isolado. Em produção, teste manualmente conectando duas Personal API Keys reais diferentes.
5. **Rotação de chaves do Supabase:** rotacione as chaves que estiveram presentes no `.env.example` local anterior.
