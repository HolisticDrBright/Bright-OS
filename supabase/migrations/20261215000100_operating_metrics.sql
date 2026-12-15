-- Append-only monthly snapshots. Only the authenticated operator API and
-- the local import worker use the service role. No browser grants.
create table public.bright_business_metrics (
  month text not null check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  source text not null check (source in ('manual','jane','practice_better','ghl','affiliate','ga4','gsc')),
  revision integer not null check (revision > 0),
  origin text not null check (origin in ('operator','import','google','vault')),
  payload jsonb not null check (jsonb_typeof(payload)='object' and octet_length(payload::text)<16384),
  recorded_at timestamptz not null default now(),
  primary key (month,source,revision)
);
alter table public.bright_business_metrics enable row level security;
revoke all on public.bright_business_metrics from public, anon, authenticated, service_role;
grant select,insert on public.bright_business_metrics to service_role;

create view public.bright_business_latest with (security_invoker=true) as
select distinct on (month,source) month,source,revision,origin,payload,recorded_at
from public.bright_business_metrics order by month,source,revision desc;
revoke all on public.bright_business_latest from public, anon, authenticated;
grant select on public.bright_business_latest to service_role;

create or replace view public.bright_control with (security_invoker=true) as  SELECT s.slug,
    s.title,
    s.owner,
    s.cadence,
    s.zone,
    s.starts,
    s.at_time,
    s.paused,
    s.policy,
    s.provider_id,
    s.checked_at,
    slots.next_at,
    slots.due_at,
    last_run.outcome,
    last_run.ran_at,
    ( SELECT max(r.ran_at) AS max
           FROM public.bright_runs r
          WHERE r.slug = s.slug AND (r.outcome = ANY (ARRAY['completed'::text, 'no_update'::text]))) AS success_at,
    ( SELECT r.report
           FROM public.bright_runs r
          WHERE r.slug = s.slug AND r.report IS NOT NULL
          ORDER BY r.ran_at DESC
         LIMIT 1) AS latest_report,
    ( SELECT r.ran_at
           FROM public.bright_runs r
          WHERE r.slug = s.slug AND r.report IS NOT NULL
          ORDER BY r.ran_at DESC
         LIMIT 1) AS report_at
   FROM public.bright_schedules s
     LEFT JOIN LATERAL ( SELECT r.outcome,
            r.ran_at
           FROM public.bright_runs r
          WHERE r.slug = s.slug
          ORDER BY r.ran_at DESC
         LIMIT 1) last_run ON true
     LEFT JOIN LATERAL ( SELECT min(t.slot) FILTER (WHERE t.slot > now()) AS next_at,
            max(t.slot) FILTER (WHERE t.slot <= now()) AS due_at
           FROM ( SELECT ((dates.d + s.at_time) AT TIME ZONE s.zone) AS slot
                   FROM ( SELECT (now() AT TIME ZONE s.zone)::date + i.i AS d
                           FROM generate_series('-100'::integer, 100) i(i)
                        UNION
                         SELECT s.starts) dates
                  WHERE dates.d >= s.starts AND NOT s.paused AND
                        CASE s.cadence
                            WHEN 'Once'::text THEN dates.d = s.starts
                            WHEN 'Daily'::text THEN true
                            WHEN 'Weekdays'::text THEN EXTRACT(isodow FROM dates.d) <= 5::numeric
                            WHEN 'Tue / Thu'::text THEN EXTRACT(isodow FROM dates.d) = ANY (ARRAY[2::numeric, 4::numeric])
                            WHEN 'Thursday'::text THEN EXTRACT(isodow FROM dates.d) = 4::numeric
                            WHEN 'Wednesday'::text THEN EXTRACT(isodow FROM dates.d) = 3::numeric
                            WHEN 'Tuesday'::text THEN EXTRACT(isodow FROM dates.d) = 2::numeric
                            WHEN 'Monday'::text THEN EXTRACT(isodow FROM dates.d) = 1::numeric
                            WHEN 'Friday'::text THEN EXTRACT(isodow FROM dates.d) = 5::numeric
                            WHEN 'Saturday'::text THEN EXTRACT(isodow FROM dates.d) = 6::numeric
                            WHEN 'Monthly · 1'::text THEN EXTRACT(day FROM dates.d) = 1::numeric
                            WHEN '1st / 15th'::text THEN EXTRACT(day FROM dates.d) = ANY (ARRAY[1::numeric, 15::numeric])
                            WHEN 'Quarterly · 8'::text THEN EXTRACT(day FROM dates.d) = 8::numeric AND mod(EXTRACT(month FROM dates.d) - EXTRACT(month FROM s.starts), 3::numeric) = 0::numeric
                            ELSE false
                        END) t) slots ON true;
