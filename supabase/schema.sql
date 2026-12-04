-- =============================================================================
-- VISOR Y ANALIZADOR DE PLANOS MUNICIPALES - SOLUCIONES DE INGENIERÍA
-- Script SQL Idempotente para Supabase (Auth + Profiles + Projects + Licencias)
-- Ejecutar en: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =============================================================================

-- 1. Extensiones necesarias
create extension if not exists "pgcrypto";

-- 2. Función genérica para actualizar updated_at automáticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- =============================================================================
-- TABLA 1: public.profiles (Usuarios, Roles y Control de Licencias)
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  matricula_ref text default '',
  role text not null default 'profesional'
    check (role in ('administrador', 'profesional', 'cliente')),
  license_status text not null default 'trial'
    check (license_status in ('trial', 'active', 'expired')),
  license_expires_at timestamptz not null default (timezone('utc', now()) + interval '15 days'),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Índices de apoyo
create index if not exists idx_profiles_email on public.profiles (lower(email));
create index if not exists idx_profiles_role on public.profiles (role);

-- Trigger updated_at en profiles
drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- FUNCIÓN SEGURA ANTI-RECURSIÓN: public.is_admin()
-- Evalúa si el usuario autenticado es administrador sin provocar recursión RLS
-- =============================================================================
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and (
        p.role = 'administrador'
        or lower(p.email) = 'zambrano.julio@gmail.com'
      )
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- =============================================================================
-- TRIGGER DE ALTA AUTOMÁTICA EN auth.users -> public.profiles
-- * 15 días de prueba gratuita a todo usuario nuevo
-- * Rol 'administrador' automático para el dueño (zambrano.julio@gmail.com)
-- * Rol 'profesional' o 'cliente' para el resto
-- =============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_is_owner boolean;
  v_requested_role text;
  v_role text;
  v_full_name text;
  v_matricula text;
begin
  v_email := lower(coalesce(new.email, ''));
  v_is_owner := (v_email = 'zambrano.julio@gmail.com');
  v_requested_role := lower(coalesce(new.raw_user_meta_data ->> 'account_type', 'profesional'));

  if v_is_owner then
    v_role := 'administrador';
  elsif v_requested_role in ('profesional', 'cliente') then
    v_role := v_requested_role;
  else
    v_role := 'profesional';
  end if;

  v_full_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(v_email, '@', 1));
  v_matricula := coalesce(trim(new.raw_user_meta_data ->> 'matricula_ref'), '');

  insert into public.profiles (
    id,
    email,
    full_name,
    matricula_ref,
    role,
    license_status,
    license_expires_at
  )
  values (
    new.id,
    v_email,
    v_full_name,
    v_matricula,
    v_role,
    case when v_is_owner then 'active' else 'trial' end,
    case
      when v_is_owner then timezone('utc', now()) + interval '10 years'
      else timezone('utc', now()) + interval '15 days'
    end
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case when public.profiles.full_name = '' then excluded.full_name else public.profiles.full_name end,
        matricula_ref = case when coalesce(public.profiles.matricula_ref, '') = '' then excluded.matricula_ref else public.profiles.matricula_ref end,
        role = case when v_is_owner then 'administrador' else public.profiles.role end,
        license_status = case when v_is_owner then 'active' else public.profiles.license_status end,
        license_expires_at = case
          when v_is_owner then greatest(public.profiles.license_expires_at, timezone('utc', now()) + interval '10 years')
          else public.profiles.license_expires_at
        end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Backfill idempotente para usuarios ya existentes en auth.users antes de correr el script
insert into public.profiles (id, email, full_name, matricula_ref, role, license_status, license_expires_at)
select
  u.id,
  lower(u.email),
  coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(lower(u.email), '@', 1)),
  coalesce(trim(u.raw_user_meta_data ->> 'matricula_ref'), ''),
  case when lower(u.email) = 'zambrano.julio@gmail.com' then 'administrador' else 'profesional' end,
  case when lower(u.email) = 'zambrano.julio@gmail.com' then 'active' else 'trial' end,
  case
    when lower(u.email) = 'zambrano.julio@gmail.com' then timezone('utc', now()) + interval '10 years'
    else timezone('utc', now()) + interval '15 days'
  end
from auth.users u
where u.email is not null
on conflict (id) do update
  set role = case when lower(public.profiles.email) = 'zambrano.julio@gmail.com' then 'administrador' else public.profiles.role end,
      license_status = case when lower(public.profiles.email) = 'zambrano.julio@gmail.com' then 'active' else public.profiles.license_status end;

-- =============================================================================
-- TABLA 2: public.projects (Proyectos sincronizados en la nube por user_id)
-- =============================================================================
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_project_id text not null,
  title text not null,
  propietario text not null default '',
  profesional text not null default '',
  catastro text not null default '',
  superficie text not null default '',
  estructura text not null default '',
  file_url text not null default '',
  file_name text not null default '',
  file_type text not null default 'pdf' check (file_type in ('pdf', 'image')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, client_project_id)
);

create index if not exists idx_projects_user_id on public.projects (user_id);

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row
  execute function public.set_updated_at();

-- =============================================================================
-- TABLA 3: public.license_codes (Códigos LIC-PRO-... generados por el Admin)
-- =============================================================================
create table if not exists public.license_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  duration_days integer not null default 60 check (duration_days > 0 and duration_days <= 3650),
  status text not null default 'available' check (status in ('available', 'redeemed', 'revoked')),
  notes text default '',
  created_by uuid references auth.users (id) on delete set null,
  redeemed_by uuid references auth.users (id) on delete set null,
  redeemed_email text,
  redeemed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_license_codes_code on public.license_codes (upper(code));
create index if not exists idx_license_codes_status on public.license_codes (status);

-- =============================================================================
-- FUNCIÓN RPC: public.redeem_license_code(p_code text)
-- Permite a cualquier usuario autenticado canjear un código LIC-PRO-... válido
-- sumando sus días (60 por defecto) desde hoy o desde su vencimiento vigente.
-- =============================================================================
create or replace function public.redeem_license_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_user_email text;
  v_clean_code text;
  v_code_row public.license_codes%rowtype;
  v_profile public.profiles%rowtype;
  v_base_time timestamptz;
  v_new_expiry timestamptz;
begin
  v_uid := auth.uid();
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Debés iniciar sesión para activar una licencia.');
  end if;

  v_clean_code := upper(trim(coalesce(p_code, '')));
  if v_clean_code = '' then
    return jsonb_build_object('ok', false, 'message', 'Ingresá un código de licencia válido.');
  end if;

  select * into v_code_row
  from public.license_codes
  where upper(code) = v_clean_code
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'message', 'El código ingresado no existe.');
  end if;

  if v_code_row.status <> 'available' then
    return jsonb_build_object('ok', false, 'message', 'Este código ya fue utilizado o revocado.');
  end if;

  select * into v_profile
  from public.profiles
  where id = v_uid
  for update;

  if not found then
    select lower(email) into v_user_email from auth.users where id = v_uid;
    insert into public.profiles (id, email, full_name, role, license_status, license_expires_at)
    values (v_uid, coalesce(v_user_email, ''), split_part(coalesce(v_user_email, ''), '@', 1), 'profesional', 'trial', timezone('utc', now()))
    returning * into v_profile;
  end if;

  v_base_time := greatest(coalesce(v_profile.license_expires_at, timezone('utc', now())), timezone('utc', now()));
  v_new_expiry := v_base_time + make_interval(days => v_code_row.duration_days);

  update public.license_codes
  set status = 'redeemed',
      redeemed_by = v_uid,
      redeemed_email = v_profile.email,
      redeemed_at = timezone('utc', now())
  where id = v_code_row.id;

  update public.profiles
  set license_status = 'active',
      license_expires_at = v_new_expiry
  where id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'message', format('Licencia activada correctamente por %s días.', v_code_row.duration_days),
    'license_expires_at', v_new_expiry,
    'duration_days', v_code_row.duration_days
  );
end;
$$;

revoke all on function public.redeem_license_code(text) from public;
grant execute on function public.redeem_license_code(text) to authenticated;

-- =============================================================================
-- ROW LEVEL SECURITY (RLS) EN LAS 3 TABLAS
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.license_codes enable row level security;

-- ---------- POLICIES: public.profiles ----------
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_update_own_basic" on public.profiles;
create policy "profiles_update_own_basic"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and license_status = (select p.license_status from public.profiles p where p.id = auth.uid())
    and license_expires_at = (select p.license_expires_at from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "profiles_admin_all" on public.profiles;
create policy "profiles_admin_all"
  on public.profiles
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------- POLICIES: public.projects ----------
drop policy if exists "projects_select_own_or_admin" on public.projects;
create policy "projects_select_own_or_admin"
  on public.projects
  for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "projects_insert_own" on public.projects;
create policy "projects_insert_own"
  on public.projects
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "projects_update_own_or_admin" on public.projects;
create policy "projects_update_own_or_admin"
  on public.projects
  for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "projects_delete_own_or_admin" on public.projects;
create policy "projects_delete_own_or_admin"
  on public.projects
  for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- ---------- POLICIES: public.license_codes ----------
drop policy if exists "license_codes_admin_only" on public.license_codes;
create policy "license_codes_admin_only"
  on public.license_codes
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());
