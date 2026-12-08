-- Soapy Boost — pagamentos (Kiwify) e licenças
-- Rodar depois de schema.sql. Só o servidor (funções com a chave secreta) escreve nestas tabelas.

-- Qual produto da Kiwify libera qual plano
create table if not exists public.kiwify_products (
  product_id text primary key,
  plan text not null check (plan in ('monthly', 'annual', 'lifetime')),
  label text
);

-- Uma linha por compra/assinatura (renovações atualizam a mesma linha)
create table if not exists public.purchases (
  key text primary key,                       -- subscription_id ou order_id
  email text not null,
  plan text not null check (plan in ('monthly', 'annual', 'lifetime')),
  status text not null,                       -- active | canceled | late | refunded | chargedback
  access_until timestamptz,                   -- null = vitalício
  order_id text,
  product_id text,
  last_event text,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists purchases_email_idx on public.purchases (lower(email));

-- PCs ativados por conta
create table if not exists public.licenses (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  machine_id text not null,
  created_at timestamptz not null default now(),
  last_issued_at timestamptz not null default now(),
  unique (user_id, machine_id)
);

-- Registro de webhooks recebidos (para conferir problemas)
create table if not exists public.webhook_log (
  id bigint generated always as identity primary key,
  source text not null default 'kiwify',
  event text,
  email text,
  ok boolean,
  note text,
  body jsonb,
  created_at timestamptz not null default now()
);

alter table public.kiwify_products enable row level security;
alter table public.purchases enable row level security;
alter table public.licenses enable row level security;
alter table public.webhook_log enable row level security;

grant select on public.licenses to authenticated;
create policy "licencas: ler as próprias" on public.licenses
  for select to authenticated using ((select auth.uid()) = user_id);
grant select on public.purchases to authenticated;
create policy "compras: ler as próprias" on public.purchases
  for select to authenticated using (lower(email) = lower((select auth.jwt()) ->> 'email'));

-- Recalcula o plano de um e-mail a partir das compras ativas.
-- Fundador é definido à mão e nunca é rebaixado por aqui.
create or replace function public.recompute_plan(p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  best_plan text := 'free';
  best_until timestamptz := null;
  r record;
begin
  for r in
    select plan, access_until from public.purchases
    where lower(email) = lower(p_email)
      and status in ('active', 'canceled', 'late')
      and ((access_until is null and plan = 'lifetime') or access_until > now())
  loop
    if r.plan = 'lifetime' then
      best_plan := 'lifetime'; best_until := null; exit;
    elsif r.plan = 'annual' and best_plan in ('free', 'monthly') then
      best_plan := 'annual'; best_until := r.access_until;
    elsif r.plan = 'monthly' and best_plan = 'free' then
      best_plan := 'monthly'; best_until := r.access_until;
    elsif r.plan = best_plan and r.access_until > coalesce(best_until, now()) then
      best_until := r.access_until;
    end if;
  end loop;

  update public.profiles
     set plan = best_plan, plan_expires = best_until
   where lower(email) = lower(p_email) and plan <> 'founder';
end;
$$;
revoke all on function public.recompute_plan(text) from public, anon, authenticated;

-- Quem compra antes de criar a conta recebe o plano ao se cadastrar
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email, left(coalesce(new.raw_user_meta_data ->> 'name', ''), 80));
  perform public.recompute_plan(new.email);
  return new;
end;
$$;

-- Planos vencidos voltam para o Grátis (o site também confere a data)
create or replace function public.expire_plans()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set plan = 'free', plan_expires = null
   where plan in ('monthly', 'annual') and plan_expires is not null and plan_expires < now() - interval '3 days';
$$;
revoke all on function public.expire_plans() from public, anon, authenticated;

-- Produtos da Kiwify (IDs do painel)
insert into public.kiwify_products (product_id, plan, label) values
  ('5d675250-f294-11f1-9134-5bda1cbc0381', 'monthly',  'Soapy Boost Pro - Mensal'),
  ('8bee5510-f294-11f1-98f6-db4f0511d9d4', 'annual',   'Soapy Boost Pro - Anual'),
  ('ba14c140-f294-11f1-97a8-4169419284bf', 'lifetime', 'Soapy Boost Pro - Vitalício')
on conflict (product_id) do update set plan = excluded.plan, label = excluded.label;

-- Projetos novos do Supabase não dão acesso automático às tabelas criadas por SQL:
-- libera só para o servidor (funções com a chave secreta)
grant select, insert, update, delete on public.kiwify_products, public.purchases, public.licenses, public.webhook_log, public.profiles, public.downloads to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.recompute_plan(text), public.expire_plans() to service_role;

-- Discord: qual conta do Discord pertence a cada conta do site
alter table public.profiles add column if not exists discord_id text, add column if not exists discord_name text;
create unique index if not exists profiles_discord_id_key on public.profiles (discord_id) where discord_id is not null;
