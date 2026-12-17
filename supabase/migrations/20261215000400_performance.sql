-- Additive. No triggers or grants on operational source tables.
create table public.bright_indicators (
 business text not null check(business in ('clinic','digital','corporate','executive','dspiked','longevity','affiliate','software','bright14')),
 feed text not null check(feed in ('search','organic','ga4','instagram','email','ghl','jane','practice_better','sales','product','challenge','sellbird','affiliate','quality')),
 period text not null check(period in ('day','month','goal')),
 day date not null, through date not null, revision integer not null check(revision>0),
 origin text not null check(origin in ('operator','vault','google','openseo','ghl')),
 metrics jsonb not null check(jsonb_typeof(metrics)='object' and metrics<>'{}'::jsonb and octet_length(metrics::text)<4096
   and not jsonb_path_exists(metrics,'$.* ? (@.type() != "number")')),
 recorded_at timestamptz not null default now(),
 check(through>=day and date_trunc('month',day::timestamp)=date_trunc('month',through::timestamp)
    and ((period='day' and through=day) or (period<>'day' and extract(day from day)=1))),
 primary key (day,business,feed,period,revision)
);
create view public.bright_indicator_latest with(security_invoker=true) as
 select distinct on (day,business,feed,period) * from public.bright_indicators order by day,business,feed,period,revision desc;

-- One attribution record per existing non-clinical opportunity. Keep outcomes in the plan.
create table public.bright_touchpoints (
 plan_id uuid not null, plan_revision int not null, revision int not null check(revision>0),
 origin text not null check(origin in ('Apollo','Sellbird','Instantly','Website','GHL','Instagram','Referral','Partner','Other')),
 via text[] not null check(via <@ array['Apollo','Sellbird','Instantly','Website','GHL','Instagram','Referral','Partner','Other']::text[] and cardinality(via)<=9),
 thread_key text references public.outreach_review(thread_key) check(thread_key ~ '^[0-9a-f]{64}$'),
 recorded_at timestamptz not null default now(), primary key(plan_id,revision),
 foreign key(plan_id,plan_revision) references public.bright_plans(id,revision)
);
create unique index bright_first_touch on public.bright_touchpoints(thread_key) where revision=1 and thread_key is not null;
create index bright_touch_thread on public.bright_touchpoints(thread_key);
create view public.bright_touch_latest with(security_invoker=true) as select distinct on(plan_id) *
 from public.bright_touchpoints order by plan_id,revision desc;

create table public.bright_run_reviews (
 slug text not null, ran_at timestamptz not null, revision integer not null check(revision>0),
 minutes_before int not null check(minutes_before between 0 and 1440),
 minutes_after int not null check(minutes_after between 0 and 1440),
 useful boolean not null, opportunities int not null check(opportunities between 0 and 1000),
 recorded_at timestamptz not null default now(), primary key(slug,ran_at,revision),
 foreign key(slug,ran_at) references public.bright_runs(slug,ran_at)
);
create view public.bright_review_latest with(security_invoker=true) as select distinct on(slug,ran_at) *
 from public.bright_run_reviews order by slug,ran_at desc,revision desc;

-- One short operational heartbeat per five-minute window.
create table public.bright_pulses (
 slot bigint primary key default floor(extract(epoch from now())/300)::bigint,
 checked_at timestamptz not null default now(),
 schedule_issues int check(schedule_issues>=0), overdue_relays int check(overdue_relays>=0),
 source_issues int check(source_issues>=0), inbox_ok boolean, relay_ok boolean, brief_ok boolean,
 imported integer not null default 0 check(imported>=0), rejected int not null default 0 check(rejected>=0),
 ghl text not null check(ghl in ('off','ok','error')), google text not null check(google in ('off','ok','error'))
);
alter table public.bright_indicators enable row level security;
alter table public.bright_touchpoints enable row level security;
alter table public.bright_run_reviews enable row level security;
alter table public.bright_pulses enable row level security;
revoke all on public.bright_indicators,public.bright_indicator_latest,public.bright_touchpoints,
 public.bright_touch_latest,public.bright_run_reviews,public.bright_review_latest,public.bright_pulses
 from public,anon,authenticated,service_role;
grant select,insert on public.bright_indicators,public.bright_touchpoints,public.bright_run_reviews,public.bright_pulses to service_role;
grant select on public.bright_indicator_latest,public.bright_touch_latest,public.bright_review_latest to service_role;
