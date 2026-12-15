-- Additive. No backfill, triggers on existing tables, or automatic actions.
create table public.bright_plans (
  id uuid not null,
  revision integer not null check (revision > 0),
  recorded_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'
    and payload ?& array['kind','title','business','owner','stage','due']
    and payload->>'kind' in ('opportunity','experiment')
    and octet_length(payload::text) < 16384),
  primary key(id, revision)
);
-- The first revision reserves the title and any source task. Reopen by editing.
create unique index bright_plan_title on public.bright_plans
 ((payload->>'kind'),lower(payload->>'business'),lower(regexp_replace(btrim(payload->>'title'),'[[:space:]]+',' ','g')))
 where revision=1;
create unique index bright_plan_source on public.bright_plans
 ((payload->>'kind'),(payload->>'sourceId')) where revision=1 and payload->>'sourceId' is not null;
alter table public.bright_plans enable row level security;
create view public.bright_plans_latest with (security_invoker = true) as
  select distinct on (id) * from public.bright_plans order by id,revision desc;
revoke all on public.bright_plans,public.bright_plans_latest from public,anon,authenticated,service_role;
grant select,insert on public.bright_plans to service_role;
grant select on public.bright_plans_latest to service_role;
