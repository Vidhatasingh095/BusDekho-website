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
