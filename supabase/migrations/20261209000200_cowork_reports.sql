alter table public.bright_runs drop constraint bright_runs_outcome_check, add constraint bright_runs_outcome_check check(outcome in ('completed','failed','partial','no_update','in_progress'));
create table public.bright_manual_reports (ran_at timestamptz primary key, outcome text not null, report text not null);
alter table public.bright_manual_reports enable row level security;
revoke all on public.bright_manual_reports from public,anon,authenticated;
grant select,insert on public.bright_manual_reports to service_role;