-- Additive non-destructive RLS fix for deployed smart-features tables
-- Uses JWT app_metadata role claims instead of legacy role_grants admin lookups
-- and ensures policies are scoped cleanly to authenticated users.

DO $$
BEGIN
  IF to_regclass('public.gps_history') IS NOT NULL THEN
    DROP POLICY IF EXISTS "owner_read_history" ON public.gps_history;
    CREATE POLICY "owner_read_history" ON public.gps_history
      FOR SELECT TO authenticated
      USING (bus_id IN (SELECT id FROM public.buses WHERE owner_id = (select auth.uid())));

    DROP POLICY IF EXISTS "admin_read_all_history" ON public.gps_history;
    CREATE POLICY "admin_read_all_history" ON public.gps_history
      FOR SELECT TO authenticated
      USING ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
  END IF;

  IF to_regclass('public.eta_predictions') IS NOT NULL THEN
    DROP POLICY IF EXISTS "owner_read_eta" ON public.eta_predictions;
    CREATE POLICY "owner_read_eta" ON public.eta_predictions
      FOR SELECT TO authenticated
      USING (bus_id IN (SELECT id FROM public.buses WHERE owner_id = (select auth.uid())));

    DROP POLICY IF EXISTS "admin_read_all_eta" ON public.eta_predictions;
    CREATE POLICY "admin_read_all_eta" ON public.eta_predictions
      FOR SELECT TO authenticated
      USING ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
  END IF;

  IF to_regclass('public.lost_found_reports') IS NOT NULL THEN
    DROP POLICY IF EXISTS "owner_read_own_report" ON public.lost_found_reports;
    CREATE POLICY "owner_read_own_report" ON public.lost_found_reports
      FOR SELECT TO authenticated
      USING (user_id = (select auth.uid()));

    DROP POLICY IF EXISTS "auth_insert_report" ON public.lost_found_reports;
    CREATE POLICY "auth_insert_report" ON public.lost_found_reports
      FOR INSERT TO authenticated
      WITH CHECK ((select auth.uid()) IS NOT NULL AND user_id = (select auth.uid()));

    DROP POLICY IF EXISTS "admin_read_all_reports" ON public.lost_found_reports;
    CREATE POLICY "admin_read_all_reports" ON public.lost_found_reports
      FOR SELECT TO authenticated
      USING ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
  END IF;
END;
$$;
