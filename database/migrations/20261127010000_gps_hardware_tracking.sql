-- BusDekho Physical GPS Hardware Integration (NodeMCU ESP8266 + NEO-6M)
-- Preserves all existing tables, triggers, grants, and RLS policies.

-- 1. GPS devices registry (non-secret metadata & live hardware diagnostics)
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

create index if not exists gps_devices_owner_idx on public.gps_devices(owner_id);
create index if not exists gps_devices_bus_idx on public.gps_devices(bus_id);

-- 2. Private per-device SHA-256 token hashes (never exposed via PostgREST)
create schema if not exists private;

create table if not exists private.gps_device_secrets (
  device_id uuid primary key references public.gps_devices(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  rotated_at timestamptz not null default now()
);

alter table private.gps_device_secrets enable row level security;
revoke all on private.gps_device_secrets from public, anon, authenticated;

-- 3. Extend public.locations with hardware telemetry while preserving browser GPS compatibility
alter table public.locations
  add column if not exists speed_kmph double precision check (speed_kmph >= 0 and speed_kmph <= 300),
  add column if not exists heading double precision check (heading >= 0 and heading <= 360),
  add column if not exists satellites integer check (satellites >= 0 and satellites <= 100),
  add column if not exists hdop double precision check (hdop >= 0 and hdop <= 100),
  add column if not exists source text not null default 'browser' check (source in ('browser', 'hardware')),
  add column if not exists device_id uuid references public.gps_devices(id) on delete set null,
  add column if not exists recorded_at timestamptz;

create index if not exists locations_device_idx on public.locations(device_id);

-- 4. RLS & column-level permissions on public.gps_devices
alter table public.gps_devices enable row level security;

revoke all on public.gps_devices from public, anon, authenticated;
grant select, delete on public.gps_devices to authenticated;
grant update (label, bus_id, status, hardware_model) on public.gps_devices to authenticated;

drop policy if exists gps_devices_read on public.gps_devices;
create policy gps_devices_read on public.gps_devices
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or (select auth.jwt()->'app_metadata'->>'role') = 'admin'
    or exists (
      select 1 from public.buses b
      where b.id = bus_id and b.driver_id = (select auth.uid())
    )
  );

drop policy if exists gps_devices_manage_update on public.gps_devices;
create policy gps_devices_manage_update on public.gps_devices
  for update to authenticated
  using (
    (
      owner_id = (select auth.uid())
      and exists (
        select 1 from public.role_grants rg
        where rg.user_id = (select auth.uid()) and rg.role = 'owner'
      )
    )
    or (select auth.jwt()->'app_metadata'->>'role') = 'admin'
  )
  with check (
    (
      owner_id = (select auth.uid())
      and exists (
        select 1 from public.role_grants rg
        where rg.user_id = (select auth.uid()) and rg.role = 'owner'
      )
      and (
        bus_id is null
        or exists (
          select 1 from public.buses b
          where b.id = bus_id and b.owner_id = (select auth.uid())
        )
      )
    )
    or (select auth.jwt()->'app_metadata'->>'role') = 'admin'
  );

drop policy if exists gps_devices_manage_delete on public.gps_devices;
create policy gps_devices_manage_delete on public.gps_devices
  for delete to authenticated
  using (
    (
      owner_id = (select auth.uid())
      and exists (
        select 1 from public.role_grants rg
        where rg.user_id = (select auth.uid()) and rg.role = 'owner'
      )
    )
    or (select auth.jwt()->'app_metadata'->>'role') = 'admin'
  );

-- 5. Integrity trigger on public.gps_devices
create or replace function public.guard_gps_device()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bus_owner uuid;
  v_is_admin boolean;
begin
  v_is_admin := coalesce((select auth.jwt()->'app_metadata'->>'role') = 'admin', false);

  if TG_OP = 'UPDATE' then
    if NEW.owner_id <> OLD.owner_id and not v_is_admin and current_user not in ('postgres', 'service_role') then
      raise exception 'Device owner cannot change';
    end if;
    NEW.updated_at := now();
  end if;

  if NEW.bus_id is not null then
    select b.owner_id into v_bus_owner from public.buses b where b.id = NEW.bus_id;
    if v_bus_owner is null then
      raise exception 'Assigned bus does not exist';
    end if;
    if v_bus_owner <> NEW.owner_id and not v_is_admin and current_user not in ('postgres', 'service_role') then
      raise exception 'Bus belongs to a different owner';
    end if;
  end if;

  return NEW;
end $$;

revoke execute on function public.guard_gps_device() from public, anon, authenticated;

drop trigger if exists guard_gps_device on public.gps_devices;
create trigger guard_gps_device
  before insert or update on public.gps_devices
  for each row execute function public.guard_gps_device();

-- 6. Safe passenger-readable hardware online/offline status table (no coordinates, no UIDs, no tokens)
create table if not exists public.bus_hardware_status (
  bus_id uuid primary key references public.buses(id) on delete cascade,
  device_status text not null default 'active' check (device_status in ('active', 'disabled')),
  last_seen_at timestamptz,
  last_fix_valid boolean not null default false,
  last_satellites integer check (last_satellites >= 0 and last_satellites <= 100),
  firmware_version text check (length(firmware_version) <= 40),
  updated_at timestamptz not null default now()
);

alter table public.bus_hardware_status enable row level security;
revoke all on public.bus_hardware_status from public, anon, authenticated;
grant select on public.bus_hardware_status to authenticated;

drop policy if exists bus_hardware_status_read on public.bus_hardware_status;
create policy bus_hardware_status_read on public.bus_hardware_status
  for select to authenticated
  using (true);

create or replace function private.sync_bus_hardware_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if TG_OP = 'DELETE' then
    if OLD.bus_id is not null then
      delete from public.bus_hardware_status where bus_id = OLD.bus_id;
    end if;
    return OLD;
  end if;

  if TG_OP = 'UPDATE' and OLD.bus_id is not null and OLD.bus_id is distinct from NEW.bus_id then
    delete from public.bus_hardware_status where bus_id = OLD.bus_id;
  end if;

  if NEW.bus_id is not null then
    insert into public.bus_hardware_status (
      bus_id, device_status, last_seen_at, last_fix_valid, last_satellites, firmware_version, updated_at
    ) values (
      NEW.bus_id, NEW.status, NEW.last_seen_at, NEW.last_fix_valid, NEW.last_satellites, NEW.firmware_version, NEW.updated_at
    )
    on conflict (bus_id) do update
      set device_status = excluded.device_status,
          last_seen_at = excluded.last_seen_at,
          last_fix_valid = excluded.last_fix_valid,
          last_satellites = excluded.last_satellites,
          firmware_version = excluded.firmware_version,
          updated_at = excluded.updated_at;
  end if;

  return NEW;
end $$;

revoke all on function private.sync_bus_hardware_status() from public, anon, authenticated;

drop trigger if exists sync_bus_hardware_status on public.gps_devices;
create trigger sync_bus_hardware_status
  after insert or update or delete on public.gps_devices
  for each row execute function private.sync_bus_hardware_status();

-- 7. Secure device registration & token rotation RPCs (token returned once, only SHA-256 hash stored)
create or replace function public.register_gps_device(
  p_device_uid text,
  p_label text default '',
  p_bus_id uuid default null,
  p_hardware_model text default 'ESP8266-NEO6M'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_is_admin boolean;
  v_is_owner boolean;
  v_owner_id uuid;
  v_bus_owner uuid;
  v_clean_uid text;
  v_clean_label text;
  v_clean_model text;
  v_token text;
  v_hint text;
  v_hash text;
  v_device public.gps_devices;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_is_admin := coalesce((auth.jwt()->'app_metadata'->>'role') = 'admin', false);
  select exists(
    select 1 from public.role_grants where user_id = v_uid and role = 'owner'
  ) into v_is_owner;

  if not v_is_admin and not v_is_owner then
    raise exception 'Only approved bus owners or admins can register GPS devices';
  end if;

  v_clean_uid := trim(coalesce(p_device_uid, ''));
  if length(v_clean_uid) not between 3 and 64 or v_clean_uid !~ '^[A-Za-z0-9_-]+$' then
    raise exception 'Device UID must be 3-64 characters using letters, numbers, hyphens, or underscores';
  end if;

  v_clean_label := left(trim(coalesce(p_label, '')), 100);
  v_clean_model := coalesce(nullif(left(trim(coalesce(p_hardware_model, '')), 60), ''), 'ESP8266-NEO6M');

  v_owner_id := v_uid;
  if p_bus_id is not null then
    select b.owner_id into v_bus_owner from public.buses b where b.id = p_bus_id;
    if v_bus_owner is null then
      raise exception 'Selected bus does not exist';
    end if;
    if not v_is_admin and v_bus_owner <> v_uid then
      raise exception 'You can only assign devices to buses you own';
    end if;
    v_owner_id := v_bus_owner;
  end if;

  v_token := 'bd_dev_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_hint := left(v_token, 13) || '...';
  v_hash := encode(pg_catalog.sha256(convert_to(v_token, 'UTF8')), 'hex');

  insert into public.gps_devices (
    device_uid, label, owner_id, bus_id, status, hardware_model, token_hint
  ) values (
    v_clean_uid, v_clean_label, v_owner_id, p_bus_id, 'active', v_clean_model, v_hint
  )
  returning * into v_device;

  insert into private.gps_device_secrets (device_id, token_hash)
  values (v_device.id, v_hash);

  return jsonb_build_object(
    'device', to_jsonb(v_device),
    'device_token', v_token
  );
end $$;

revoke all on function public.register_gps_device(text, text, uuid, text) from public, anon;
grant execute on function public.register_gps_device(text, text, uuid, text) to authenticated;

create or replace function public.rotate_gps_device_token(p_device_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_is_admin boolean;
  v_is_owner boolean;
  v_device public.gps_devices;
  v_token text;
  v_hint text;
  v_hash text;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_is_admin := coalesce((auth.jwt()->'app_metadata'->>'role') = 'admin', false);
  select exists(
    select 1 from public.role_grants where user_id = v_uid and role = 'owner'
  ) into v_is_owner;

  select * into v_device from public.gps_devices where id = p_device_id;
  if v_device.id is null then
    raise exception 'GPS device not found';
  end if;

  if not v_is_admin and not (v_is_owner and v_device.owner_id = v_uid) then
    raise exception 'Not authorized to rotate token for this device';
  end if;

  v_token := 'bd_dev_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_hint := left(v_token, 13) || '...';
  v_hash := encode(pg_catalog.sha256(convert_to(v_token, 'UTF8')), 'hex');

  insert into private.gps_device_secrets (device_id, token_hash, rotated_at)
  values (v_device.id, v_hash, now())
  on conflict (device_id) do update
    set token_hash = excluded.token_hash,
        rotated_at = now();

  update public.gps_devices
  set token_hint = v_hint, updated_at = now()
  where id = v_device.id;

  return jsonb_build_object(
    'device_id', v_device.id,
    'device_uid', v_device.device_uid,
    'token_hint', v_hint,
    'device_token', v_token
  );
end $$;

revoke all on function public.rotate_gps_device_token(uuid) from public, anon;
grant execute on function public.rotate_gps_device_token(uuid) to authenticated;

-- 8. Edge Function service-role-only token lookup (never callable by anon/authenticated)
create or replace function public.verify_gps_device_token(p_token_hash text)
returns table (
  device_id uuid,
  device_uid text,
  owner_id uuid,
  bus_id uuid,
  status text
)
language sql
security definer
set search_path = ''
as $$
  select d.id, d.device_uid, d.owner_id, d.bus_id, d.status
  from private.gps_device_secrets s
  join public.gps_devices d on d.id = s.device_id
  where s.token_hash = p_token_hash
  limit 1;
$$;

revoke all on function public.verify_gps_device_token(text) from public, anon, authenticated;
grant execute on function public.verify_gps_device_token(text) to service_role;

-- 9. Enable Supabase Realtime for live GPS tracking
alter table public.locations replica identity full;
alter table public.trips replica identity full;
alter table public.bus_hardware_status replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'locations'
    ) then
      alter publication supabase_realtime add table public.locations;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trips'
    ) then
      alter publication supabase_realtime add table public.trips;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'gps_devices'
    ) then
      alter publication supabase_realtime add table public.gps_devices;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bus_hardware_status'
    ) then
      alter publication supabase_realtime add table public.bus_hardware_status;
    end if;
  end if;
end $$;
