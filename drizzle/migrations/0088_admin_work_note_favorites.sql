-- Favoritos das notas do Workspace (estrela no canto da nota). Cada admin tem
-- os seus; aparecem na seção "Favoritos" da sidebar do Work.

CREATE TABLE IF NOT EXISTS public.admin_work_note_favorites (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles (id) ON DELETE CASCADE,
  note_id uuid NOT NULL REFERENCES public.admin_work_notes (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, note_id)
);

CREATE INDEX IF NOT EXISTS admin_work_note_favorites_note_idx ON public.admin_work_note_favorites (note_id);

REVOKE ALL ON TABLE public.admin_work_note_favorites FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON TABLE public.admin_work_note_favorites TO authenticated;
GRANT ALL ON TABLE public.admin_work_note_favorites TO service_role;

ALTER TABLE public.admin_work_note_favorites ENABLE ROW LEVEL SECURITY;

-- só admin, só os próprios favoritos (a nota em si continua protegida pela RLS dela)
DROP POLICY IF EXISTS admin_work_note_favorites_own ON public.admin_work_note_favorites;
CREATE POLICY admin_work_note_favorites_own ON public.admin_work_note_favorites
  FOR ALL TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role) AND user_id = auth.uid())
  WITH CHECK (private.has_role(auth.uid(), 'admin'::public.app_role) AND user_id = auth.uid());