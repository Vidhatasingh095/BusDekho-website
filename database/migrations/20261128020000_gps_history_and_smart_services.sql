-- BusDekho Phase 2/3 Smart Travel, GPS History & ETA Migration
-- Preserves all existing tables and policies while adding historical GPS
-- storage, Lost & Found persistence, and unique ETA prediction keys.

-- 1. Historical GPS telemetry for ETA & ML model training
create table if not exists public.gps_history (
  id uuid primary key default gen_random_uuid(),
  bus_id uuid references public.buses(id) on delete cascade,
  trip_id uuid references public.trips(id) on delete cascade,
  device_id uuid references public.gps_devices(id) on delete set null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  speed_kmh double precision check (speed_kmh >= 0 and speed_kmh <= 300),
  heading double precision check (heading >= 0 and heading <= 360),
  satellites integer check (satellites >= 0 and satellites <= 100),
  hdop double precision check (hdop >= 0 and hdop <= 100),
  source text not null default 'hardware' check (source in ('browser', 'hardware')),
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists gps_history_trip_recorded_idx
  on public.gps_history(trip_id, recorded_at desc);

create index if not exists gps_history_bus_recorded_idx
  on public.gps_history(bus_id, recorded_at desc);

create index if not exists gps_history_recorded_idx
  on public.gps_history(recorded_at desc);

alter table public.gps_history enable row level security;
revoke all on public.gps_history from public, anon, authenticated;
grant select on public.gps_history to authenticated;

drop policy if exists gps_history_read on public.gps_history;
create policy gps_history_read on public.gps_history
  for select to authenticated
  using (
    exists (
      select 1 from public.trips t
      where t.id = trip_id and (t.status = 'running' or t.driver_id = (select auth.uid()))
    )
    or exists (
      select 1 from public.buses b
      where b.id = bus_id and (b.owner_id = (select auth.uid()) or b.driver_id = (select auth.uid()))
    )
    or (select auth.jwt()->'app_metadata'->>'role') = 'admin'
  );

-- 2. Extend eta_predictions for deterministic rule-based / ML ETA upserts
alter table public.eta_predictions
  add column if not exists remaining_distance_km double precision check (remaining_distance_km >= 0 and remaining_distance_km <= 5000),
  add column if not exists estimated_speed_kmh double precision check (estimated_speed_kmh >= 0 and estimated_speed_kmh <= 300);

create unique index if not exists eta_predictions_trip_stop_uidx
  on public.eta_predictions(trip_id, stop_name);

-- 3. Lost & Found community reports (no external API required)
create table if not exists public.lost_found_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  bus_id uuid references public.buses(id) on delete set null,
  report_type text not null check (report_type in ('lost', 'found')),
  item_name text not null check (length(trim(item_name)) between 2 and 120),
  description text not null default '' check (length(description) <= 1000),
  route_label text not null default '' check (length(route_label) <= 160),
  contact_note text not null default '' check (length(contact_note) <= 120),
  status text not null default 'open' check (status in ('open', 'matched', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lost_found_items_status_idx
  on public.lost_found_items(status, created_at desc);

create index if not exists lost_found_items_user_idx
  on public.lost_found_items(user_id, created_at desc);

alter table public.lost_found_items enable row level security;
revoke all on public.lost_found_items from public, anon, authenticated;
grant select, insert, update, delete on public.lost_found_items to authenticated;

drop policy if exists lost_found_read on public.lost_found_items;
create policy lost_found_read on public.lost_found_items
  for select to authenticated
  using (
    status = 'open'
    or user_id = (select auth.uid())
    or (select auth.jwt()->'app_metadata'->>'role') = 'admin'
  );

drop policy if exists lost_found_insert on public.lost_found_items;
create policy lost_found_insert on public.lost_found_items
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'open'
  );

drop policy if exists lost_found_update on public.lost_found_items;
create policy lost_found_update on public.lost_found_items
  for update to authenticated
  using (
    user_id = (select auth.uid())
    or (select auth.jwt()->'app_metadata'->>'role') = 'admin'
  )
  with check (
    user_id = (select auth.uid())
    or (select auth.jwt()->'app_metadata'->>'role') = 'admin'
  );

drop policy if exists lost_found_delete on public.lost_found_items;
create policy lost_found_delete on public.lost_found_items
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or (select auth.jwt()->'app_metadata'->>'role') = 'admin'
  );
