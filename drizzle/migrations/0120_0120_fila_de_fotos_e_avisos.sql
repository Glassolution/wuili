-- 0120 — Fila de publicação: espera entre tentativas, pausa da IA que se recupera sozinha e aviso ao admin (29/12/2026).
-- Não altera RLS nem dados existentes.

-- 1) Quando um item depende da conta ou do plano, a repetição automática espera até esta data.
ALTER TABLE public.pending_publications ADD COLUMN IF NOT EXISTS retomar_em timestamptz;
COMMENT ON COLUMN public.pending_publications.retomar_em IS 'A fila automática só tenta de novo depois desta data. Vazio = já pode tentar.';

-- A pessoa mudou o anúncio guardado (preço, título, fotos): tenta de novo já.
CREATE OR REPLACE FUNCTION public.pending_publications_retomar_ao_editar()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF (NEW.payload - '_image_recovery') IS DISTINCT FROM (OLD.payload - '_image_recovery') THEN NEW.retomar_em := NULL; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS pending_publications_retomar_ao_editar ON public.pending_publications;
CREATE TRIGGER pending_publications_retomar_ao_editar BEFORE UPDATE OF payload ON public.pending_publications
  FOR EACH ROW EXECUTE FUNCTION public.pending_publications_retomar_ao_editar();

-- 2) A pausa só ficava registrada em job_locks: ninguém era avisado. Agora o admin recebe uma notificação por dia e tipo.
CREATE OR REPLACE FUNCTION public.publication_image_pause(p_kind text, p_message text, p_delay_seconds integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d text := ((now() AT TIME ZONE 'America/Sao_Paulo')::date)::text;
BEGIN
  IF p_kind NOT IN ('credit','rate','terminal','temporary') THEN RAISE EXCEPTION 'Invalid pause'; END IF;
  INSERT INTO public.job_locks(job, locked_until, last_result)
  VALUES ('publication-image-circuit', now() + make_interval(secs => greatest(300, p_delay_seconds)),
          jsonb_build_object('kind', p_kind, 'message', p_message, 'paused_at', now()))
  ON CONFLICT (job) DO UPDATE SET locked_until = excluded.locked_until, last_result = excluded.last_result
    WHERE p_kind = 'terminal' OR public.job_locks.last_result->>'kind' IS DISTINCT FROM 'terminal';
  IF p_kind IN ('terminal','credit') THEN
    PERFORM pg_advisory_xact_lock(hashtext('admin_image_ai_paused'));
    IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE type = 'admin_image_ai_paused' AND metadata->>'day' = d AND metadata->>'kind' = p_kind) THEN
      INSERT INTO public.notifications(user_id, type, title, message, action_url, metadata)
      SELECT ur.user_id, 'admin_image_ai_paused',
        CASE WHEN p_kind = 'credit' THEN 'IA de fotos sem crédito' ELSE 'IA de fotos fora do ar' END,
        'As publicações que dependem de foto estão esperando. Motivo: ' || left(coalesce(p_message, 'não informado'), 200) || ' A Velo tenta de novo sozinha a cada 5 minutos.',
        '/admin', jsonb_build_object('day', d, 'kind', p_kind)
      FROM public.user_roles ur WHERE ur.role = 'admin';
    END IF;
  END IF;
END $$;

-- 3) A pausa "terminal" barrava a fila automática para sempre, até alguém publicar pela tela. Agora ela mesma testa uma vez a cada 5 minutos.
CREATE OR REPLACE FUNCTION public.publication_image_gate(p_background boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE liberado boolean;
BEGIN
  INSERT INTO public.job_locks(job) VALUES ('publication-image-circuit') ON CONFLICT DO NOTHING;
  IF NOT coalesce(p_background, false) THEN RETURN true; END IF;
  IF EXISTS (SELECT 1 FROM public.job_locks WHERE job = 'publication-image-circuit' AND coalesce(last_result->>'kind', '') <> 'terminal') THEN RETURN true; END IF;
  UPDATE public.job_locks SET locked_until = now() + interval '5 minutes'
   WHERE job = 'publication-image-circuit' AND (locked_until IS NULL OR locked_until <= now());
  liberado := FOUND;
  RETURN liberado;
END $$;

-- 4) Rede de segurança: qualquer que seja o motivo, fila de fotos com pedidos de mais de 24 h avisa o admin (um aviso por dia).
CREATE OR REPLACE FUNCTION public.avisar_fila_de_fotos_parada()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d text := ((now() AT TIME ZONE 'America/Sao_Paulo')::date)::text; n integer; contas integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.notifications WHERE type = 'admin_image_queue_overdue' AND metadata->>'day' = d) THEN RETURN false; END IF;
  SELECT count(*), count(DISTINCT user_id) INTO n, contas FROM public.pending_publications
   WHERE status = 'pending' AND reason = 'image_compliance_unavailable' AND created_at <= now() - interval '24 hours'
     AND (retomar_em IS NULL OR retomar_em <= now());
  IF n < 5 THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('overdue_image_queue_digest'));
  IF EXISTS (SELECT 1 FROM public.notifications WHERE type = 'admin_image_queue_overdue' AND metadata->>'day' = d) THEN RETURN false; END IF;
  INSERT INTO public.notifications(user_id, type, title, message, action_url, metadata)
  SELECT ur.user_id, 'admin_image_queue_overdue', 'Fila de fotos com pedidos atrasados',
    n || ' anúncio(s) de ' || contas || ' vendedor(es) esperam a conferência de fotos há mais de 24 horas.', '/admin',
    jsonb_build_object('day', d, 'overdue', n)
  FROM public.user_roles ur WHERE ur.role = 'admin';
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.publication_image_gate(boolean), public.publication_image_pause(text,text,integer), public.avisar_fila_de_fotos_parada(), public.pending_publications_retomar_ao_editar() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publication_image_gate(boolean), public.publication_image_pause(text,text,integer), public.avisar_fila_de_fotos_parada() TO service_role;
