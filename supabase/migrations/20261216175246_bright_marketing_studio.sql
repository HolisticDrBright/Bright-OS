-- Additive marketing planning and aggregate evidence. No operational source tables changed.
create table public.bright_marketing_records (
  record_key text not null check(record_key ~ '^[a-z0-9:_-]{1,160}$'),
  revision integer not null check(revision > 0),
  payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<16384),
  kind text generated always as (payload->>'kind') stored not null check(kind in ('campaign','creator','measurement','referral')),
  scope text generated always as (payload->>'scope') stored not null check(scope ~ '^[a-z0-9_-]{1,40}$'),
  recorded_at timestamptz not null default now(),
  primary key(record_key,revision),
  check(split_part(record_key,':',1)=kind)
);
create unique index bright_marketing_creator_code on public.bright_marketing_records ((payload->>'code')) where kind='creator' and revision=1;
create view public.bright_marketing_latest with(security_invoker=true) as
select distinct on(record_key) record_key,revision,payload,kind,scope,recorded_at
from public.bright_marketing_records order by record_key,revision desc;
alter table public.bright_marketing_records enable row level security;
revoke all on public.bright_marketing_records,public.bright_marketing_latest from public,anon,authenticated,service_role;
grant select,insert on public.bright_marketing_records to service_role;
grant select on public.bright_marketing_latest to service_role;
