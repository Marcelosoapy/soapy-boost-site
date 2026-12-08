-- Soapy Boost — Programa Fundadores (500 primeiros do Vitalício) e conferência diária

-- Fundador dado à mão (ex.: o dono) nunca é mexido pelas compras
alter table public.profiles add column if not exists founder_manual boolean not null default false;
update public.profiles set founder_manual = true where plan = 'founder';

-- Quantas vagas de Fundador ainda restam (vitalícios válidos contam; reembolso/chargeback devolvem a vaga)
create or replace function public.founders_left()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, 500 - (select count(distinct lower(email)) from public.purchases
                            where plan = 'lifetime' and status in ('active', 'canceled', 'late')))::int;
$$;
grant execute on function public.founders_left() to anon, authenticated, service_role;

-- Recalcula o plano: Vitalício entre os 500 primeiros vira Fundador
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
  rank_lifetime int;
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

  if best_plan = 'lifetime' then
    -- posição deste cliente entre os compradores do Vitalício (pela primeira compra válida)
    select pos into rank_lifetime from (
      select lower(email) as e, row_number() over (order by min(created_at)) as pos
      from public.purchases
      where plan = 'lifetime' and status in ('active', 'canceled', 'late')
      group by lower(email)
    ) x where x.e = lower(p_email);
    if rank_lifetime is not null and rank_lifetime <= 500 then best_plan := 'founder'; end if;
  end if;

  update public.profiles
     set plan = best_plan, plan_expires = best_until
   where lower(email) = lower(p_email) and not founder_manual;
end;
$$;
revoke all on function public.recompute_plan(text) from public, anon, authenticated;
grant execute on function public.recompute_plan(text) to service_role;

-- Conferência diária: devolve quem venceu (para tirar o cargo no Discord)
drop function if exists public.expire_plans();
create function public.expire_plans()
returns table (email text, discord_id text)
language sql
security definer
set search_path = ''
as $$
  update public.profiles set plan = 'free', plan_expires = null
   where plan in ('monthly', 'annual') and plan_expires is not null
     and plan_expires < now() - interval '3 days' and not founder_manual
  returning email, discord_id;
$$;
revoke all on function public.expire_plans() from public, anon, authenticated;
grant execute on function public.expire_plans() to service_role;

-- Agenda: todo dia às 06:10 (UTC) a função do Discord roda a conferência
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule(jobid) from cron.job where jobname = 'soapy-conferencia-diaria';
select cron.schedule('soapy-conferencia-diaria', '10 6 * * *', $$
  select net.http_post(
    url := 'https://zndnjocydwxtfdujteuz.supabase.co/functions/v1/discord',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"action": "sweep"}'::jsonb
  );
$$);
