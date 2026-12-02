-- ============================================================================
-- LeitorHQ - Schema Inicial + RLS + Storage Buckets
-- Execute este script no SQL Editor do Supabase (ou via `supabase db push`)
-- ============================================================================

create schema if not exists private;

-- ============================================================================
-- 1. Tabelas Principais
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  role text not null default 'reader' check (role in ('reader', 'uploader', 'admin')),
  created_at timestamptz not null default now()
);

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
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series(id) on delete cascade,
  chapter_number numeric(8,2) not null,
  title text not null default '',
  page_count integer not null default 0 check (page_count >= 0),
  created_by uuid references public.profiles(id) on delete set null,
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
  user_id uuid not null references public.profiles(id) on delete cascade,
  series_id uuid not null references public.series(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  current_page integer not null default 1 check (current_page >= 1),
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, chapter_id)
);

create table if not exists public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  series_id uuid not null references public.series(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, series_id)
);

-- ============================================================================
-- 2. Índices em Chaves Estrangeiras e Consultas Frequentes
-- ============================================================================

create index if not exists series_created_by_idx on public.series (created_by);
create index if not exists series_created_at_idx on public.series (created_at desc);
create index if not exists chapters_series_id_idx on public.chapters (series_id, chapter_number asc);
create index if not exists chapters_created_by_idx on public.chapters (created_by);
create index if not exists chapter_pages_chapter_id_idx on public.chapter_pages (chapter_id, page_number asc);
create index if not exists reading_progress_user_series_idx on public.reading_progress (user_id, series_id, updated_at desc);
create index if not exists reading_progress_series_id_idx on public.reading_progress (series_id);
create index if not exists reading_progress_chapter_id_idx on public.reading_progress (chapter_id);
create index if not exists favorites_series_id_idx on public.favorites (series_id);

-- ============================================================================
-- 3. Funções Internas Seguras (Schema `private`, fora da Data API)
-- ============================================================================

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role in ('admin', 'uploader')
  );
$$;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
revoke execute on function private.is_admin() from public, anon;
revoke execute on function private.is_staff() from public, anon;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_staff() to authenticated;

-- Trigger automática ao cadastrar novo usuário (1º usuário vira admin automaticamente)
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assigned_role text;
  fallback_name text;
begin
  if not exists (select 1 from public.profiles limit 1) then
    assigned_role := 'admin';
  else
    assigned_role := 'reader';
  end if;

  fallback_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
    split_part(coalesce(new.email, 'Leitor'), '@', 1)
  );

  insert into public.profiles (id, display_name, role)
  values (new.id, fallback_name, assigned_role)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Impede escalonamento de privilégio na coluna `role` por não-admins
create or replace function private.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role then
    if (select auth.uid()) is not null and not private.is_admin() then
      raise exception 'Apenas administradores podem alterar cargos de usuários.';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function private.protect_profile_role() from public, anon, authenticated;

drop trigger if exists before_profile_update_protect_role on public.profiles;
create trigger before_profile_update_protect_role
  before update on public.profiles
  for each row execute function private.protect_profile_role();

-- ============================================================================
-- 4. Grants para Data API + Row Level Security (RLS)
-- ============================================================================

grant usage on schema public to anon, authenticated;
grant select on public.series, public.chapters to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.series, public.chapters, public.chapter_pages, public.reading_progress, public.favorites to authenticated;

alter table public.profiles enable row level security;
alter table public.series enable row level security;
alter table public.chapters enable row level security;
alter table public.chapter_pages enable row level security;
alter table public.reading_progress enable row level security;
alter table public.favorites enable row level security;

-- Policies: profiles
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using ( (select auth.uid()) = id or (select private.is_admin()) );

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ( (select auth.uid()) = id and role = 'reader' );

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles for update
  to authenticated
  using ( (select auth.uid()) = id or (select private.is_admin()) )
  with check ( (select auth.uid()) = id or (select private.is_admin()) );

-- Policies: series (catálogo visível publicamente quando publicado; staff gerencia)
drop policy if exists "series_select_public" on public.series;
create policy "series_select_public"
  on public.series for select
  to anon, authenticated
  using ( is_published = true or (select private.is_staff()) );

drop policy if exists "series_insert_staff" on public.series;
create policy "series_insert_staff"
  on public.series for insert
  to authenticated
  with check ( (select private.is_staff()) );

drop policy if exists "series_update_staff" on public.series;
create policy "series_update_staff"
  on public.series for update
  to authenticated
  using ( (select private.is_staff()) )
  with check ( (select private.is_staff()) );

drop policy if exists "series_delete_admin" on public.series;
create policy "series_delete_admin"
  on public.series for delete
  to authenticated
  using ( (select private.is_admin()) );

-- Policies: chapters (listagem pública de capítulos; leitura das páginas exige login)
drop policy if exists "chapters_select_public" on public.chapters;
create policy "chapters_select_public"
  on public.chapters for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.series s
      where s.id = chapters.series_id
        and (s.is_published = true or (select private.is_staff()))
    )
  );

drop policy if exists "chapters_insert_staff" on public.chapters;
create policy "chapters_insert_staff"
  on public.chapters for insert
  to authenticated
  with check ( (select private.is_staff()) );

drop policy if exists "chapters_update_staff" on public.chapters;
create policy "chapters_update_staff"
  on public.chapters for update
  to authenticated
  using ( (select private.is_staff()) )
  with check ( (select private.is_staff()) );

drop policy if exists "chapters_delete_staff" on public.chapters;
create policy "chapters_delete_staff"
  on public.chapters for delete
  to authenticated
  using ( (select private.is_staff()) );

-- Policies: chapter_pages (somente usuários autenticados podem ler páginas)
drop policy if exists "chapter_pages_select_authenticated" on public.chapter_pages;
create policy "chapter_pages_select_authenticated"
  on public.chapter_pages for select
  to authenticated
  using ( (select auth.uid()) is not null );

drop policy if exists "chapter_pages_insert_staff" on public.chapter_pages;
create policy "chapter_pages_insert_staff"
  on public.chapter_pages for insert
  to authenticated
  with check ( (select private.is_staff()) );

drop policy if exists "chapter_pages_update_staff" on public.chapter_pages;
create policy "chapter_pages_update_staff"
  on public.chapter_pages for update
  to authenticated
  using ( (select private.is_staff()) )
  with check ( (select private.is_staff()) );

drop policy if exists "chapter_pages_delete_staff" on public.chapter_pages;
create policy "chapter_pages_delete_staff"
  on public.chapter_pages for delete
  to authenticated
  using ( (select private.is_staff()) );

-- Policies: reading_progress (estritamente isolado por usuário)
drop policy if exists "reading_progress_select_own" on public.reading_progress;
create policy "reading_progress_select_own"
  on public.reading_progress for select
  to authenticated
  using ( (select auth.uid()) = user_id );

drop policy if exists "reading_progress_insert_own" on public.reading_progress;
create policy "reading_progress_insert_own"
  on public.reading_progress for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

drop policy if exists "reading_progress_update_own" on public.reading_progress;
create policy "reading_progress_update_own"
  on public.reading_progress for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

drop policy if exists "reading_progress_delete_own" on public.reading_progress;
create policy "reading_progress_delete_own"
  on public.reading_progress for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

-- Policies: favorites (estritamente isolado por usuário)
drop policy if exists "favorites_select_own" on public.favorites;
create policy "favorites_select_own"
  on public.favorites for select
  to authenticated
  using ( (select auth.uid()) = user_id );

drop policy if exists "favorites_insert_own" on public.favorites;
create policy "favorites_insert_own"
  on public.favorites for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

drop policy if exists "favorites_delete_own" on public.favorites;
create policy "favorites_delete_own"
  on public.favorites for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

-- ============================================================================
-- 5. Storage Buckets (`covers` público e `pages` privado para leitores logados)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('covers', 'covers', true, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('pages', 'pages', false, 20971520, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage RLS: covers (SELECT público; INSERT + SELECT + UPDATE + DELETE para staff)
drop policy if exists "covers_public_read" on storage.objects;
create policy "covers_public_read"
  on storage.objects for select
  to anon, authenticated
  using ( bucket_id = 'covers' );

drop policy if exists "covers_staff_insert" on storage.objects;
create policy "covers_staff_insert"
  on storage.objects for insert
  to authenticated
  with check ( bucket_id = 'covers' and (select private.is_staff()) );

drop policy if exists "covers_staff_update" on storage.objects;
create policy "covers_staff_update"
  on storage.objects for update
  to authenticated
  using ( bucket_id = 'covers' and (select private.is_staff()) )
  with check ( bucket_id = 'covers' and (select private.is_staff()) );

drop policy if exists "covers_staff_delete" on storage.objects;
create policy "covers_staff_delete"
  on storage.objects for delete
  to authenticated
  using ( bucket_id = 'covers' and (select private.is_staff()) );

-- Storage RLS: pages (SELECT apenas para usuários autenticados; escrita para staff)
drop policy if exists "pages_authenticated_read" on storage.objects;
create policy "pages_authenticated_read"
  on storage.objects for select
  to authenticated
  using ( bucket_id = 'pages' and (select auth.uid()) is not null );

drop policy if exists "pages_staff_insert" on storage.objects;
create policy "pages_staff_insert"
  on storage.objects for insert
  to authenticated
  with check ( bucket_id = 'pages' and (select private.is_staff()) );

drop policy if exists "pages_staff_update" on storage.objects;
create policy "pages_staff_update"
  on storage.objects for update
  to authenticated
  using ( bucket_id = 'pages' and (select private.is_staff()) )
  with check ( bucket_id = 'pages' and (select private.is_staff()) );

drop policy if exists "pages_staff_delete" on storage.objects;
create policy "pages_staff_delete"
  on storage.objects for delete
  to authenticated
  using ( bucket_id = 'pages' and (select private.is_staff()) );

