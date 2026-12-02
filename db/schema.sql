-- ============================================================================
-- LeitorHQ - Schema Neon Postgres + Better Auth
-- ============================================================================

-- 1. Tabelas do Better Auth (com coluna `role` integrada)
create table if not exists "user" (
  "id" text primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" boolean not null default false,
  "image" text,
  "role" text not null default 'reader' check ("role" in ('reader', 'uploader', 'admin')),
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table if not exists "session" (
  "id" text primary key,
  "expiresAt" timestamptz not null,
  "token" text not null unique,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now(),
  "ipAddress" text,
  "userAgent" text,
  "userId" text not null references "user"("id") on delete cascade
);

create table if not exists "account" (
  "id" text primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" text not null references "user"("id") on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  "password" text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table if not exists "verification" (
  "id" text primary key,
  "identifier" text not null,
  "value" text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create index if not exists "session_userId_idx" on "session" ("userId");
create index if not exists "account_userId_idx" on "account" ("userId");
create index if not exists "verification_identifier_idx" on "verification" ("identifier");

-- Trigger automática: o 1º usuário cadastrado na plataforma recebe cargo 'admin'
create or replace function public.assign_first_user_admin()
returns trigger
language plpgsql
as $$
begin
  if not exists (select 1 from "user" limit 1) then
    new."role" := 'admin';
  elsif new."role" is null then
    new."role" := 'reader';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assign_first_user_admin on "user";
create trigger trg_assign_first_user_admin
  before insert on "user"
  for each row execute function public.assign_first_user_admin();

-- ============================================================================
-- 2. Tabelas de Domínio do LeitorHQ
-- ============================================================================

create table if not exists public.series (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  synopsis text not null default '',
  author text not null default '',
  artist text not null default '',
  status text not null default 'ongoing' check (status in ('ongoing', 'completed', 'hiatus')),
  genres text[] not null default '{}',
  cover_path text,
  reading_direction text not null default 'ltr' check (reading_direction in ('ltr', 'rtl')),
  is_published boolean not null default true,
  created_by text references "user"("id") on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series(id) on delete cascade,
  chapter_number numeric(8,2) not null,
  title text not null default '',
  page_count integer not null default 0 check (page_count >= 0),
  created_by text references "user"("id") on delete set null,
  created_at timestamptz not null default now(),
  unique (series_id, chapter_number)
);

create table if not exists public.chapter_pages (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  page_number integer not null check (page_number >= 1),
  image_path text not null,
  width integer,
  height integer,
  unique (chapter_id, page_number)
);

create table if not exists public.reading_progress (
  user_id text not null references "user"("id") on delete cascade,
  series_id uuid not null references public.series(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  current_page integer not null default 1 check (current_page >= 1),
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, chapter_id)
);

create table if not exists public.favorites (
  user_id text not null references "user"("id") on delete cascade,
  series_id uuid not null references public.series(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, series_id)
);

-- Índices em todas as FKs e buscas frequentes
create index if not exists series_created_by_idx on public.series (created_by);
create index if not exists series_created_at_idx on public.series (created_at desc);
create index if not exists chapters_series_id_idx on public.chapters (series_id, chapter_number asc);
create index if not exists chapters_created_by_idx on public.chapters (created_by);
create index if not exists chapter_pages_chapter_id_idx on public.chapter_pages (chapter_id, page_number asc);
create index if not exists reading_progress_user_series_idx on public.reading_progress (user_id, series_id, updated_at desc);
create index if not exists reading_progress_series_id_idx on public.reading_progress (series_id);
create index if not exists reading_progress_chapter_id_idx on public.reading_progress (chapter_id);
create index if not exists favorites_series_id_idx on public.favorites (series_id);

