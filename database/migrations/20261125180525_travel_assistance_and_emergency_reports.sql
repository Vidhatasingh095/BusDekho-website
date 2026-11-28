
alter table public.trips add column next_stop text check(length(next_stop)<=120), add column next_arrival_at timestamptz, add column last_stop text check(length(last_stop)<=120), add column status_updated_at timestamptz;
create table public.emergency_reports(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id),kind text not null check(kind in ('accident','medical','safety')),message text not null check(length(message) between 5 and 1500),latitude double precision check(latitude between -90 and 90),longitude double precision check(longitude between -180 and 180),created_at timestamptz not null default now(),status text not null default 'recorded' check(status in ('recorded','reviewed')),check((latitude is null)=(longitude is null)));
alter table public.emergency_reports enable row level security;
revoke all on public.emergency_reports from anon,authenticated;
grant select,insert on public.emergency_reports to authenticated;
grant update(status) on public.emergency_reports to authenticated;
create policy emergency_read on public.emergency_reports for select to authenticated using(user_id=(select auth.uid()) or (select auth.jwt()->'app_metadata'->>'role')='admin');
create policy emergency_insert on public.emergency_reports for insert to authenticated with check(user_id=(select auth.uid()) and status='recorded');
create policy emergency_admin_review on public.emergency_reports for update to authenticated using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create index emergency_reports_user on public.emergency_reports(user_id);

