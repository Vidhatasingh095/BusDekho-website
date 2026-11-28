-- Fresh Supabase project only. Do not rerun over existing tables.

create table public.role_grants(user_id uuid primary key references auth.users(id) on delete cascade, role text not null check(role in ('user','driver','owner','admin')), created_at timestamptz not null default now());
alter table public.role_grants enable row level security;
create policy grants_read on public.role_grants for select to authenticated using(user_id=(select auth.uid()) or (select auth.jwt()->'app_metadata'->>'role')='admin');
create policy grants_admin on public.role_grants for all to authenticated using((select auth.jwt()->'app_metadata'->>'role')='admin' and role<>'admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin' and role<>'admin');
create table public.profiles(user_id uuid primary key references auth.users(id) on delete cascade,name text not null default '' check(length(name)<=100),home_stop text not null default '',work_stop text not null default '',created_at timestamptz default now());
create table public.role_requests(user_id uuid primary key references auth.users(id) on delete cascade,requested_role text not null check(requested_role in ('driver','owner')),status text not null default 'pending' check(status in ('pending','approved','rejected')),created_at timestamptz default now());
create table public.buses(id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users(id),driver_id uuid references auth.users(id),plate text unique not null check(length(plate) between 3 and 20),route text not null check(length(route) between 3 and 200),capacity integer not null check(capacity between 1 and 100),status text not null default 'active' check(status in ('active','maintenance')),created_at timestamptz default now());
create index buses_owner on public.buses(owner_id);
create index buses_driver on public.buses(driver_id);
create table public.trips(id uuid primary key default gen_random_uuid(),bus_id uuid not null references public.buses(id),driver_id uuid not null references auth.users(id),status text not null default 'running' check(status in ('running','completed')),started_at timestamptz not null default now(),ended_at timestamptz);
create unique index one_running_bus on public.trips(bus_id) where status='running';
create unique index one_running_driver on public.trips(driver_id) where status='running';
create table public.locations(trip_id uuid primary key references public.trips(id),latitude double precision not null check(latitude between -90 and 90),longitude double precision not null check(longitude between -180 and 180),accuracy double precision check(accuracy>=0),updated_at timestamptz not null default now());
create table public.favourites(user_id uuid references auth.users(id) on delete cascade,bus_id uuid references public.buses(id) on delete cascade,primary key(user_id,bus_id));
create table public.support_tickets(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id),subject text not null check(length(subject) between 3 and 160),message text not null check(length(message) between 5 and 3000),status text not null default 'open' check(status in ('open','resolved')),created_at timestamptz default now());
create index support_user on public.support_tickets(user_id);
alter table public.profiles enable row level security;
alter table public.role_requests enable row level security;
alter table public.buses enable row level security;
alter table public.trips enable row level security;
alter table public.locations enable row level security;
alter table public.favourites enable row level security;
alter table public.support_tickets enable row level security;
create policy profile_self on public.profiles for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy requests_read on public.role_requests for select to authenticated using(user_id=(select auth.uid()) or (select auth.jwt()->'app_metadata'->>'role')='admin');
create policy requests_insert on public.role_requests for insert to authenticated with check(user_id=(select auth.uid()) and status='pending');
create policy requests_admin on public.role_requests for update to authenticated using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy buses_read on public.buses for select to authenticated using(true);
create policy buses_owner_insert on public.buses for insert to authenticated with check(owner_id=(select auth.uid()) and exists(select 1 from public.role_grants where user_id=(select auth.uid()) and role='owner'));
create policy buses_owner_update on public.buses for update to authenticated using(owner_id=(select auth.uid()) and exists(select 1 from public.role_grants where user_id=(select auth.uid()) and role='owner')) with check(owner_id=(select auth.uid()) and exists(select 1 from public.role_grants where user_id=(select auth.uid()) and role='owner'));
create policy trips_read on public.trips for select to authenticated using(true);
create policy trips_driver_insert on public.trips for insert to authenticated with check(driver_id=(select auth.uid()) and status='running' and exists(select 1 from public.role_grants where user_id=(select auth.uid()) and role='driver') and exists(select 1 from public.buses where id=bus_id and driver_id=(select auth.uid()) and status='active'));
create policy trips_driver_update on public.trips for update to authenticated using(driver_id=(select auth.uid())) with check(driver_id=(select auth.uid()) and exists(select 1 from public.buses where id=bus_id and driver_id=(select auth.uid())));
create policy locations_read on public.locations for select to authenticated using(exists(select 1 from public.trips where id=trip_id and status='running'));
create policy locations_driver on public.locations for all to authenticated using(exists(select 1 from public.trips where id=trip_id and driver_id=(select auth.uid()) and status='running')) with check(exists(select 1 from public.trips where id=trip_id and driver_id=(select auth.uid()) and status='running'));
create policy favourites_self on public.favourites for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy support_read on public.support_tickets for select to authenticated using(user_id=(select auth.uid()) or (select auth.jwt()->'app_metadata'->>'role')='admin');
create policy support_insert on public.support_tickets for insert to authenticated with check(user_id=(select auth.uid()) and status='open');
create policy support_admin on public.support_tickets for update to authenticated using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
revoke all on public.role_grants,public.profiles,public.role_requests,public.buses,public.trips,public.locations,public.favourites,public.support_tickets from anon,authenticated;
grant select,insert,update,delete on public.profiles,public.favourites to authenticated;
grant select,insert,update on public.role_grants,public.role_requests,public.buses,public.trips,public.locations,public.support_tickets to authenticated;



revoke execute on function public.rls_auto_enable() from public,anon,authenticated;
create function public.guard_bus_trip() returns trigger language plpgsql security invoker set search_path='' as $$
begin
if TG_TABLE_NAME='trips' then
 if NEW.bus_id<>OLD.bus_id or NEW.driver_id<>OLD.driver_id or NEW.started_at<>OLD.started_at or OLD.status='completed' then raise exception 'Trip identity is immutable'; end if;
 if NEW.status='completed' then NEW.ended_at=now(); end if;
else
 if NEW.owner_id<>OLD.owner_id then raise exception 'Owner cannot change'; end if;
 if (NEW.driver_id is distinct from OLD.driver_id or NEW.status<>OLD.status) and exists(select 1 from public.trips where bus_id=OLD.id and status='running') then raise exception 'Finish the running trip first'; end if;
end if;
return NEW;
end $$;
create trigger guard_trip before update on public.trips for each row execute function public.guard_bus_trip();
create trigger guard_bus before update on public.buses for each row execute function public.guard_bus_trip();
revoke execute on function public.guard_bus_trip() from public,anon,authenticated;


create schema if not exists private;
create function private.assign_busdekho_admin() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if lower(NEW.email)='vsadmin@admin.in' and NEW.email_confirmed_at is not null then
   NEW.raw_app_meta_data=coalesce(NEW.raw_app_meta_data,'{}'::jsonb)||jsonb_build_object('role','admin');
 end if;
 return NEW;
end $$;
revoke all on function private.assign_busdekho_admin() from public,anon,authenticated;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.assign_busdekho_admin() to supabase_auth_admin;
create trigger busdekho_admin_verification before insert or update of email,email_confirmed_at on auth.users for each row execute function private.assign_busdekho_admin();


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



alter table public.buses add column route_shape jsonb not null default '[]'::jsonb check(jsonb_typeof(route_shape)='array' and jsonb_array_length(route_shape)<=2000), add column route_stops jsonb not null default '[]'::jsonb check(jsonb_typeof(route_stops)='array' and jsonb_array_length(route_stops)<=200);
alter table public.trips add column delay_minutes integer check(delay_minutes between 0 and 600), add column route_update text check(length(route_update)<=500);
create function public.validate_bus_geometry() returns trigger language plpgsql security invoker set search_path='' as $$
declare p jsonb;
begin
for p in select value from jsonb_array_elements(NEW.route_shape) loop
if jsonb_typeof(p)<>'array' or jsonb_array_length(p)<>2 or jsonb_typeof(p->0)<>'number' or jsonb_typeof(p->1)<>'number' or (p->>0)::numeric not between -90 and 90 or (p->>1)::numeric not between -180 and 180 then raise exception 'Route points must be [latitude,longitude]'; end if;
end loop;
for p in select value from jsonb_array_elements(NEW.route_stops) loop
if jsonb_typeof(p)<>'object' or not(p ?& array['name','lat','lng']) or jsonb_typeof(p->'name')<>'string' or length(p->>'name') not between 1 and 120 or jsonb_typeof(p->'lat')<>'number' or jsonb_typeof(p->'lng')<>'number' or (p->>'lat')::numeric not between -90 and 90 or (p->>'lng')::numeric not between -180 and 180 then raise exception 'Each stop needs name,lat,lng'; end if;
end loop;
return NEW;
end $$;
revoke execute on function public.validate_bus_geometry() from public,anon,authenticated;
create trigger validate_bus_geometry before insert or update of route_shape,route_stops on public.buses for each row execute function public.validate_bus_geometry();
create function public.stamp_trip_status() returns trigger language plpgsql security invoker set search_path='' as $$
begin NEW.status_updated_at=now();return NEW;end $$;
revoke execute on function public.stamp_trip_status() from public,anon,authenticated;
create trigger stamp_trip_status before update of next_stop,next_arrival_at,last_stop,delay_minutes,route_update on public.trips for each row execute function public.stamp_trip_status();

-- Hardware GPS integration (see database/migrations/20261127010000_gps_hardware_tracking.sql)
create table if not exists public.gps_devices (
  id uuid primary key default gen_random_uuid(),
  device_uid text unique not null check (length(device_uid) between 3 and 64 and device_uid ~ '^[A-Za-z0-9_-]+$'),
  label text not null default '' check (length(label) <= 100),
  owner_id uuid not null references auth.users(id) on delete cascade,
  bus_id uuid unique references public.buses(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'disabled')),
  hardware_model text not null default 'ESP8266-NEO6M' check (length(hardware_model) <= 60),
  firmware_version text check (length(firmware_version) <= 40),
  token_hint text not null default '' check (length(token_hint) <= 20),
  last_seen_at timestamptz,
  last_fix_valid boolean not null default false,
  last_latitude double precision check (last_latitude between -90 and 90),
  last_longitude double precision check (last_longitude between -180 and 180),
  last_speed_kmph double precision check (last_speed_kmph >= 0 and last_speed_kmph <= 300),
  last_satellites integer check (last_satellites >= 0 and last_satellites <= 100),
  last_hdop double precision check (last_hdop >= 0 and last_hdop <= 100),
  last_trip_id uuid references public.trips(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists private.gps_device_secrets (
  device_id uuid primary key references public.gps_devices(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  rotated_at timestamptz not null default now()
);
revoke all on private.gps_device_secrets from public, anon, authenticated;
alter table public.locations
  add column if not exists speed_kmph double precision check (speed_kmph >= 0 and speed_kmph <= 300),
  add column if not exists heading double precision check (heading >= 0 and heading <= 360),
  add column if not exists satellites integer check (satellites >= 0 and satellites <= 100),
  add column if not exists hdop double precision check (hdop >= 0 and hdop <= 100),
  add column if not exists source text not null default 'browser' check (source in ('browser', 'hardware')),
  add column if not exists device_id uuid references public.gps_devices(id) on delete set null,
  add column if not exists recorded_at timestamptz;
