create table public.bright_schedules (
 slug text primary key, title text not null, owner text not null, cadence text not null, zone text not null default 'America/Los_Angeles', starts date not null, at_time time not null, paused boolean not null default false, policy text not null, provider_id text unique, checked_at timestamptz default now()
);
create table public.bright_runs (
 slug text references public.bright_schedules, ran_at timestamptz not null, outcome text not null check(outcome in ('completed','failed','no_update','in_progress')), report text, primary key(slug,ran_at)
);
alter table public.bright_schedules enable row level security;
alter table public.bright_runs enable row level security;
revoke all on public.bright_schedules,public.bright_runs from public,anon,authenticated;
grant select,insert,update on public.bright_schedules,public.bright_runs to service_role;
create view public.bright_control with (security_invoker=true) as
select s.*, slots.next_at,slots.due_at,last_run.outcome,last_run.ran_at,
(select max(ran_at) from public.bright_runs r where r.slug=s.slug and outcome in ('completed','no_update')) success_at,
(select report from public.bright_runs r where r.slug=s.slug and report is not null order by ran_at desc limit 1) latest_report,
(select ran_at from public.bright_runs r where r.slug=s.slug and report is not null order by ran_at desc limit 1) report_at
from public.bright_schedules s
left join lateral (select outcome,ran_at from public.bright_runs r where r.slug=s.slug order by ran_at desc limit 1) last_run on true
left join lateral (
 select min(slot) filter(where slot>now()) next_at,max(slot) filter(where slot<=now()) due_at from (
 select (d+s.at_time) at time zone s.zone slot from (
 select (now() at time zone s.zone)::date+i d from generate_series(-100,100) i union select s.starts
 ) dates where d>=s.starts and not s.paused and case s.cadence
 when 'Once' then d=s.starts when 'Daily' then true when 'Weekdays' then extract(isodow from d)<=5
 when 'Tue / Thu' then extract(isodow from d) in (2,4)
 when 'Monday' then extract(isodow from d)=1 when 'Friday' then extract(isodow from d)=5 when 'Saturday' then extract(isodow from d)=6
 when 'Monthly · 1' then extract(day from d)=1 when '1st / 15th' then extract(day from d) in (1,15)
 when 'Quarterly · 8' then extract(day from d)=8 and mod(extract(month from d)-extract(month from s.starts),3)=0 else false end
 ) t
) slots on true;
revoke all on public.bright_control from public,anon,authenticated;
grant select on public.bright_control to service_role;