DROP POLICY IF EXISTS admin_work_note_favorites_own ON public.admin_work_note_favorites;
CREATE POLICY admin_work_note_favorites_own ON public.admin_work_note_favorites
  FOR ALL TO authenticated
  USING (private.has_role((select auth.uid()), 'admin'::public.app_role) AND user_id = (select auth.uid()))
  WITH CHECK (private.has_role((select auth.uid()), 'admin'::public.app_role) AND user_id = (select auth.uid()));