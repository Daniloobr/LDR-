-- Migração multi-usuário LDR (PostgreSQL / Supabase).
-- Seguro para reexecução (idempotente).

create table if not exists public.users (
  id uuid primary key,
  email text not null unique,
  password_hash text not null,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  email_verified boolean not null default false,
  status text not null default 'active' check (status in ('active', 'suspended'))
);

create index if not exists idx_users_email on public.users (email);

create table if not exists public.sessions (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  token_hash text not null unique,
  csrf_token text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  user_agent text,
  ip text
);

create index if not exists idx_sessions_user_id on public.sessions (user_id);
create index if not exists idx_sessions_expires_at on public.sessions (expires_at);

create table if not exists public.password_resets (
  id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_password_resets_user_id on public.password_resets (user_id);

create table if not exists public.garmin_credentials (
  id uuid primary key,
  user_id uuid not null unique references public.users(id) on delete cascade,
  api_key_encrypted text not null,
  api_key_last4 text not null,
  garmin_user_id text,
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  status text not null default 'connected' check (status in ('connected', 'expired', 'revoked'))
);

create table if not exists public.user_data (
  user_id uuid primary key references public.users(id) on delete cascade,
  payload jsonb not null,
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.audit_log (
  id uuid primary key,
  user_id uuid references public.users(id) on delete set null,
  event text not null,
  ip text,
  detail jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_log_user_id on public.audit_log (user_id, created_at desc);

-- Mantém tabela legada caso exista migração a partir do modo de conta única.
create table if not exists public.ldr_state (
  id text primary key,
  revision bigint not null default 0,
  payload jsonb not null
);

-- Segurança: ativa RLS sem políticas públicas (apenas o backend com service role/DATABASE_URL acessa).
alter table public.users enable row level security;
alter table public.sessions enable row level security;
alter table public.password_resets enable row level security;
alter table public.garmin_credentials enable row level security;
alter table public.user_data enable row level security;
alter table public.audit_log enable row level security;
alter table public.ldr_state enable row level security;

-- Permissões explícitas: bloqueia acesso público (anon/authenticated) e libera apenas o backend (service_role).
revoke all on public.users, public.sessions, public.password_resets,
  public.garmin_credentials, public.user_data, public.audit_log
  from anon, authenticated;

grant select, insert, update, delete on public.users, public.sessions, public.password_resets,
  public.garmin_credentials, public.user_data, public.audit_log
  to service_role;
