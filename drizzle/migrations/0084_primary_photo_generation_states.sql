ALTER TABLE public.publication_image_generations DROP CONSTRAINT publication_image_generations_status_check;
ALTER TABLE public.publication_image_generations ADD CONSTRAINT publication_image_generations_status_check
  CHECK (status = ANY (ARRAY['processing','completed','failed','uncertain','rejected','primary_ineligible']));
ALTER TABLE public.publication_image_generations
  ADD COLUMN primary_review_code text,
  ADD COLUMN primary_review_reason text,
  ADD COLUMN primary_reviewed_at timestamptz,
  ADD COLUMN retry_of uuid REFERENCES public.publication_image_generations(id);
COMMENT ON COLUMN public.publication_image_generations.status IS 'rejected is DEPRECATED: replaced by primary_ineligible (primary_review_code null = never analyzed as primary).';
CREATE INDEX IF NOT EXISTS publication_image_generations_user_product_idx
  ON public.publication_image_generations (user_id, product_key, created_at DESC);
CREATE INDEX IF NOT EXISTS publication_image_generations_retry_of_idx
  ON public.publication_image_generations (retry_of) WHERE retry_of IS NOT NULL;
UPDATE public.publication_image_generations SET status = 'primary_ineligible', updated_at = now() WHERE status = 'rejected';

CREATE OR REPLACE FUNCTION public.notify_primary_photo_missing(p_product_key text, p_title text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('primary_photo_missing:' || p_product_key));
  IF EXISTS (SELECT 1 FROM public.notifications WHERE type = 'admin_primary_photo_missing' AND metadata->>'product_key' = p_product_key) THEN
    RETURN false;
  END IF;
  INSERT INTO public.notifications(user_id, type, title, message, action_url, metadata)
  SELECT ur.user_id, 'admin_primary_photo_missing', 'Produto sem foto principal elegível',
    'O produto "' || left(coalesce(p_title, ''), 120) || '" não tem foto principal aprovada e a geração automática já foi usada. Os pedidos ficaram aguardando foto, sem novas gerações.',
    '/admin', jsonb_build_object('product_key', p_product_key)
  FROM public.user_roles ur WHERE ur.role = 'admin';
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.notify_primary_photo_missing(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_primary_photo_missing(text, text) TO service_role;