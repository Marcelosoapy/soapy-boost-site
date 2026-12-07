-- Soapy Boost — contas do site (Supabase)
-- Cada usuário lê só os próprios dados. O PLANO só muda pelo servidor (pagamento/webhook),
-- nunca pelo navegador do cliente.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text,
  plan text not null default 'free' check (plan in ('free', 'monthly', 'annual', 'lifetime', 'founder')),
  plan_expires timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.downloads (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists downloads_user_id_idx on public.downloads (user_id);

-- acesso pela API (o projeto não libera tabelas novas automaticamente)
grant select on public.profiles to authenticated;
grant select, insert on public.downloads to authenticated;

alter table public.profiles enable row level security;
alter table public.downloads enable row level security;

create policy "perfil: ler o próprio" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

create policy "downloads: registrar o próprio" on public.downloads
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "downloads: ler os próprios" on public.downloads
  for select to authenticated using ((select auth.uid()) = user_id);

-- cria o perfil automaticamente quando alguém se cadastra
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email, left(coalesce(new.raw_user_meta_data ->> 'name', ''), 80));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
