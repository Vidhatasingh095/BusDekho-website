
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

