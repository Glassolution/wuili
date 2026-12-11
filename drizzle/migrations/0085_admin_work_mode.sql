CREATE TABLE IF NOT EXISTS public.admin_work_meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  starts_at timestamptz NOT NULL,
  duration_min integer NOT NULL DEFAULT 30 CHECK (duration_min BETWEEN 5 AND 480),
  link text CHECK (link IS NULL OR char_length(link) <= 500),
  agenda text CHECK (agenda IS NULL OR char_length(agenda) <= 4000),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 20000),
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_work_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 4000),
  status text NOT NULL DEFAULT 'a_fazer' CHECK (status IN ('a_fazer', 'fazendo', 'feito')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('baixa', 'normal', 'alta')),
  assignee_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  due_on date,
  meeting_id uuid REFERENCES public.admin_work_meetings (id) ON DELETE SET NULL,
  done_at timestamptz,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_work_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  kind text NOT NULL DEFAULT 'atualizacao' CHECK (kind IN ('atualizacao', 'decisao', 'bloqueio', 'conquista')),
  author_id uuid REFERENCES auth.users (id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_work_meetings_starts_idx ON public.admin_work_meetings (starts_at);
CREATE INDEX IF NOT EXISTS admin_work_tasks_status_idx ON public.admin_work_tasks (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS admin_work_tasks_meeting_idx ON public.admin_work_tasks (meeting_id) WHERE meeting_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS admin_work_updates_created_idx ON public.admin_work_updates (created_at DESC);

DROP TRIGGER IF EXISTS admin_work_meetings_set_updated_at ON public.admin_work_meetings;
CREATE TRIGGER admin_work_meetings_set_updated_at
  BEFORE UPDATE ON public.admin_work_meetings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS admin_work_tasks_set_updated_at ON public.admin_work_tasks;
CREATE TRIGGER admin_work_tasks_set_updated_at
  BEFORE UPDATE ON public.admin_work_tasks
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.admin_work_meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_work_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_work_updates ENABLE ROW LEVEL SECURITY;

-- quem acessa continua decidido pelas policies (só admins); aqui só liberamos as operações que o painel usa

REVOKE ALL ON TABLE public.admin_work_meetings, public.admin_work_tasks, public.admin_work_updates FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_work_meetings TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_work_tasks TO authenticated;

GRANT SELECT, INSERT, DELETE ON TABLE public.admin_work_updates TO authenticated;

GRANT ALL ON TABLE public.admin_work_meetings, public.admin_work_tasks, public.admin_work_updates TO service_role;

DROP POLICY IF EXISTS admin_work_meetings_admin_all ON public.admin_work_meetings;
CREATE POLICY admin_work_meetings_admin_all ON public.admin_work_meetings
  FOR ALL TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (private.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS admin_work_tasks_admin_all ON public.admin_work_tasks;
CREATE POLICY admin_work_tasks_admin_all ON public.admin_work_tasks
  FOR ALL TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (private.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS admin_work_updates_admin_read ON public.admin_work_updates;
CREATE POLICY admin_work_updates_admin_read ON public.admin_work_updates
  FOR SELECT TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS admin_work_updates_admin_insert ON public.admin_work_updates;
CREATE POLICY admin_work_updates_admin_insert ON public.admin_work_updates
  FOR INSERT TO authenticated
  WITH CHECK (private.has_role(auth.uid(), 'admin'::public.app_role) AND author_id = auth.uid());

DROP POLICY IF EXISTS admin_work_updates_author_delete ON public.admin_work_updates;
CREATE POLICY admin_work_updates_author_delete ON public.admin_work_updates
  FOR DELETE TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::public.app_role) AND author_id = auth.uid());

CREATE OR REPLACE FUNCTION public.admin_work_members()
RETURNS TABLE (user_id uuid, name text, email text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT private.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Somente admins' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT DISTINCT ON (r.user_id)
    r.user_id,
    COALESCE(NULLIF(btrim(p.display_name), ''), split_part(p.email, '@', 1), 'Admin')::text AS name,
    p.email::text
  FROM public.user_roles r
  LEFT JOIN public.profiles p ON p.user_id = r.user_id
  WHERE r.role = 'admin'::public.app_role
  ORDER BY r.user_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_work_members() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_work_members() TO authenticated;

DO $realtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_work_meetings;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_work_tasks;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_work_updates;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END;
$realtime$;