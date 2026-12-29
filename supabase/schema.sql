-- Estado do aplicativo pessoal LDR. Execute em uma instância dedicada.
-- A configuração de acesso deve ser concluída antes de inserir dados pessoais.
create table if not exists public.ldr_state (
  id text primary key,
  revision bigint not null default 0,
  payload jsonb not null
);
