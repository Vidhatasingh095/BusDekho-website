-- BusDekho Phase 1 smart travel foundation
-- Preserves existing tables and introduces only the entities needed for the
-- first controlled rollout.

create table if not exists public.feature_flags (
  key text primary key check (length(key) between 1 and 80),
  enabled boolean not null default false,
  description text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.feature_flags (key, enabled, description) values
  ('food_express', false, 'Commercial food ordering and delivery are disabled'),
  ('medicare', false, 'Commercial medicine ordering and delivery are disabled'),
  ('digital_bus_pass', false, 'Authorized digital pass issuance is disabled'),
  ('busdekho_ai', true, 'Deterministic, backend-grounded BusDekho AI assistant')
on conflict (key) do nothing;

alter table public.feature_flags enable row level security;
revoke all on public.feature_flags from public, anon, authenticated;
grant select on public.feature_flags to authenticated, anon;
drop policy if exists feature_flags_public_read on public.feature_flags;
create policy feature_flags_public_read on public.feature_flags
  for select to anon, authenticated using (true);

create table if not exists public.service_launch_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  service text not null check (service in ('food_express','medicare','digital_bus_pass')),
  created_at timestamptz not null default now(),
  unique (user_id, service)
);

alter table public.service_launch_subscriptions enable row level security;
revoke all on public.service_launch_subscriptions from public, anon, authenticated;
grant select, insert, delete on public.service_launch_subscriptions to authenticated;
drop policy if exists launch_subscriptions_self on public.service_launch_subscriptions;
create policy launch_subscriptions_self on public.service_launch_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  bus_approaching boolean not null default true,
  bus_arrival boolean not null default true,
  delays boolean not null default true,
  route_changes boolean not null default true,
  destination_alerts boolean not null default true,
  journey_updates boolean not null default true,
  service_disruptions boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from public, anon, authenticated;
grant select, insert, update on public.notification_preferences to authenticated;
drop policy if exists notification_preferences_self on public.notification_preferences;
create policy notification_preferences_self on public.notification_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table if not exists public.destination_alarms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trip_id uuid references public.trips(id) on delete set null,
  stop_name text not null check (length(stop_name) between 1 and 120),
  remind_distance_m integer check (remind_distance_m between 50 and 50000),
  remind_minutes integer check (remind_minutes between 1 and 180),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (remind_distance_m is not null or remind_minutes is not null)
);

create index if not exists destination_alarms_user_idx
  on public.destination_alarms(user_id, active);
alter table public.destination_alarms enable row level security;
revoke all on public.destination_alarms from public, anon, authenticated;
grant select, insert, update, delete on public.destination_alarms to authenticated;
drop policy if exists destination_alarms_self on public.destination_alarms;
create policy destination_alarms_self on public.destination_alarms
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table if not exists public.journey_sharing_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  share_token_hash text not null unique,
  status text not null default 'active'
    check (status in ('active','revoked','expired','completed')),
  expires_at timestamptz not null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at)
);

create index if not exists journey_sharing_owner_idx
  on public.journey_sharing_sessions(user_id, status, expires_at);
alter table public.journey_sharing_sessions enable row level security;
revoke all on public.journey_sharing_sessions from public, anon, authenticated;
grant select, insert, update on public.journey_sharing_sessions to authenticated;
drop policy if exists journey_sharing_self on public.journey_sharing_sessions;
create policy journey_sharing_self on public.journey_sharing_sessions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table if not exists public.eta_predictions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  stop_name text not null check (length(stop_name) between 1 and 120),
  predicted_eta timestamptz,
  estimated_delay_minutes integer check (estimated_delay_minutes between 0 and 600),
  prediction_method text not null check (prediction_method in ('rule_based','ml_model','unavailable')),
  model_version text not null default 'rule-v1',
  confidence text check (confidence in ('high','medium','low','unknown')),
  last_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists eta_predictions_trip_idx
  on public.eta_predictions(trip_id, last_updated_at desc);
alter table public.eta_predictions enable row level security;
revoke all on public.eta_predictions from public, anon, authenticated;
grant select on public.eta_predictions to authenticated;

drop policy if exists eta_predictions_read on public.eta_predictions;
create policy eta_predictions_read on public.eta_predictions
  for select to authenticated using (true);
