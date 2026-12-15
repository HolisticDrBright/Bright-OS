-- Independent snapshots. An interrupted poll never erases a good reading.
create table public.bright_sales_checks (
 source text not null check (source in ('campaigns','mail','hold','ranking','deals','results','intelligence')),
 checked_at timestamptz not null default clock_timestamp(),
 as_of timestamptz,
 issue text check (issue in ('missing','format','partial','access','connection','limit','config','stopped')),
 metrics jsonb,
 primary key (source,checked_at),
 check ((issue is not null and as_of is null and metrics is null) or
        (issue is null and as_of is not null and as_of<=checked_at+interval '1 minute' and
         metrics is not null and jsonb_typeof(metrics) in ('object','array') and
         octet_length(metrics::text) <= 16384 and metrics::text !~ '(@|https?://)'))
);
alter table public.bright_sales_checks enable row level security;
revoke all on public.bright_sales_checks from public,anon,authenticated,service_role;
grant select,insert on public.bright_sales_checks to service_role;
create index bright_sales_success on public.bright_sales_checks(source,checked_at desc) where issue is null;

create view public.bright_sales_latest with (security_invoker=true) as
 select latest.source, latest.checked_at as attempted,latest.issue,
        good.checked_at as success,good.as_of,good.metrics
 from (select distinct on (source) source,checked_at,issue from public.bright_sales_checks
       order by source,checked_at desc) latest
 left join lateral (select checked_at,as_of,metrics from public.bright_sales_checks
         where source=latest.source and issue is null order by checked_at desc limit 1) good on true;

-- Include all stored threads, not just the most recent page of the operator queue.
create view public.bright_sales_outcomes with (security_invoker=true) as
 select d.division,
 count(*) filter(where category='Needs review' and reviewed_at is null) as pending,
 count(*) filter(where category='Possible interest' and reviewed_at is null) as positive,
 count(*) filter(where category like 'Opt-out%' and reviewed_at is null) as optouts,
 count(*) filter(where category='Possible interest' and stage='booked') as booked,
 count(*) filter(where category='Possible interest' and stage='won') as won,
 coalesce(sum(revenue*100) filter(where category='Possible interest' and stage='won'),0)::bigint as cents
 from (values ('Bright Digital'),('Corporate Wellness'),('Executive Wellness')) d(division)
 left join public.outreach_review r on d.division=r.division group by d.division;

revoke all on public.bright_sales_latest, public.bright_sales_outcomes from public,anon,authenticated,service_role;
grant select on public.bright_sales_latest, public.bright_sales_outcomes to service_role;
