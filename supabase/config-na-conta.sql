-- Soapy Boost — configuração do app guardada na conta (Pro)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  computer text,
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
-- o próprio usuário pode ver a data da última cópia no site; escrita só pelo servidor (service_role)
drop policy if exists "dono le a propria configuracao" on public.user_settings;
create policy "dono le a propria configuracao" on public.user_settings for select using (auth.uid() = user_id);
grant select on public.user_settings to authenticated;
grant select, insert, update, delete on public.user_settings to service_role;
