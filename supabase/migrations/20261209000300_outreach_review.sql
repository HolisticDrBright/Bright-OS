create table public.outreach_review (
 thread_key text primary key, division text not null check(division in ('Bright Digital','Corporate Wellness','Executive Wellness')),
 received_at timestamptz not null, category text not null, stage text not null default 'review' check(stage in ('review','handled','booked','won','closed')),
 revenue numeric(12,2) check(revenue>=0), reviewed_at timestamptz,
 check ((stage='won')=(revenue is not null))
);
alter table public.outreach_review enable row level security;
revoke all on public.outreach_review from public,anon,authenticated;
grant select,insert,update on public.outreach_review to service_role;
create index outreach_recent on public.outreach_review(received_at desc);
create table public.outreach_monitor (id int primary key check(id=1),checked_at timestamptz not null,details jsonb not null);
alter table public.outreach_monitor enable row level security;
revoke all on public.outreach_monitor from public,anon,authenticated;
grant select,insert,update on public.outreach_monitor to service_role;
create or replace function public.bright_inbound(k text,d text,t timestamptz,c text) returns void language sql security invoker set search_path='' as $$
 insert into public.outreach_review(thread_key,division,received_at,category) values(k,d,t,c)
 on conflict(thread_key) do update set received_at=t,category=c,stage=case when outreach_review.stage='won' then 'won' else 'review' end,reviewed_at=null
 where outreach_review.received_at<t;
$$;
revoke all on function public.bright_inbound(text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.bright_inbound(text,text,timestamptz,text) to service_role;