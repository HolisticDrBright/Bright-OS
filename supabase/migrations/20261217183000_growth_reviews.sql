create table if not exists public.bright_growth_reviews(
week_start date not null check(extract(isodow from week_start)=1),
scope text not null check(scope ~ '^[a-z0-9-]{1,40}$'),
signal text not null check(length(signal) between 1 and 400),
proposal text not null check(length(proposal) between 1 and 400),
metric text not null check(length(metric) between 1 and 80),
evidence text not null check(length(evidence) between 1 and 200),
decision text not null check(decision in ('hold','investigate','test','review')),
recorded_at timestamptz not null default now(),primary key(week_start,scope));
alter table public.bright_growth_reviews enable row level security;
revoke all on public.bright_growth_reviews from anon,authenticated,public;
grant select,insert on public.bright_growth_reviews to service_role;