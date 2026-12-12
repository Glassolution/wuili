-- Notas do Workspace podem ser públicas (os outros admins veem e editam) ou
-- privadas (só quem criou). Só quem criou apaga a nota ou muda a visibilidade.

ALTER TABLE public.admin_work_notes
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false;

DROP POLICY IF EXISTS admin_work_notes_owner_all ON public.admin_work_notes;

DROP POLICY IF EXISTS admin_work_notes_read ON public.admin_work_notes;
CREATE POLICY admin_work_notes_read ON public.admin_work_notes
  FOR SELECT TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role) AND (owner_id = auth.uid() OR is_public));

DROP POLICY IF EXISTS admin_work_notes_insert ON public.admin_work_notes;
CREATE POLICY admin_work_notes_insert ON public.admin_work_notes
  FOR INSERT TO authenticated
  WITH CHECK (private.has_role(auth.uid(), 'admin'::public.app_role) AND owner_id = auth.uid());

-- quem não é dono só edita nota pública e não consegue torná-la privada
-- (a linha precisa continuar pública para passar no WITH CHECK)
DROP POLICY IF EXISTS admin_work_notes_update ON public.admin_work_notes;
CREATE POLICY admin_work_notes_update ON public.admin_work_notes
  FOR UPDATE TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role) AND (owner_id = auth.uid() OR is_public))
  WITH CHECK (private.has_role(auth.uid(), 'admin'::public.app_role) AND (owner_id = auth.uid() OR is_public));

DROP POLICY IF EXISTS admin_work_notes_delete ON public.admin_work_notes;
CREATE POLICY admin_work_notes_delete ON public.admin_work_notes
  FOR DELETE TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role) AND owner_id = auth.uid());

-- o dono da nota não pode ser trocado: UPDATE só nas colunas que o painel edita
REVOKE UPDATE ON TABLE public.admin_work_notes FROM authenticated;
GRANT UPDATE (title, body, is_public) ON TABLE public.admin_work_notes TO authenticated;

-- nota pública editada por um sócio aparece na hora para o outro
DO $realtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_work_notes;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END;
$realtime$;
