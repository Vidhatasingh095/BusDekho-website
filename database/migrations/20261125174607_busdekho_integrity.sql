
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

