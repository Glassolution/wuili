-- Notas privadas do modo Work (seção "Workspace" da sidebar, como as páginas
-- privadas do Notion). Cada admin vê e edita só as próprias notas.

CREATE TABLE IF NOT EXISTS public.admin_work_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '' CHECK (char_length(title) <= 200),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 50000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_work_notes_owner_idx ON public.admin_work_notes (owner_id, created_at);

DROP TRIGGER IF EXISTS admin_work_notes_set_updated_at ON public.admin_work_notes;
CREATE TRIGGER admin_work_notes_set_updated_at
  BEFORE UPDATE ON public.admin_work_notes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.admin_work_notes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.admin_work_notes FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_work_notes TO authenticated;
GRANT ALL ON TABLE public.admin_work_notes TO service_role;

-- só admin, e só a própria nota (nem o outro sócio vê)
DROP POLICY IF EXISTS admin_work_notes_owner_all ON public.admin_work_notes;
CREATE POLICY admin_work_notes_owner_all ON public.admin_work_notes
  FOR ALL TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role) AND owner_id = auth.uid())
  WITH CHECK (private.has_role(auth.uid(), 'admin'::public.app_role) AND owner_id = auth.uid());
