-- 0117 — Avaliações reais do Mercado Livre no catálogo e "desligado pelo admin" na C7
-- (29/12/2026, pedido do dono). Aditiva: nenhuma tabela existente muda de RLS ou policy.

-- 1) Produto que o admin desligou da C7: a sync não liga de novo sozinha. Ligar à mão limpa.
ALTER TABLE public.catalog_products ADD COLUMN IF NOT EXISTS c7_desligado_em timestamptz;
COMMENT ON COLUMN public.catalog_products.c7_desligado_em IS 'Admin desligou da C7: a sync não religa sozinha (0117).';

-- 2) Avaliações lidas do Mercado Livre, por anúncio. Só a função avaliacoes-ml (service role) mexe.
CREATE TABLE IF NOT EXISTS public.ml_avaliacoes_itens (
  ml_item_id text PRIMARY KEY,
  total integer NOT NULL DEFAULT 0 CHECK (total >= 0),
  media numeric(6,4) CHECK (media IS NULL OR media BETWEEN 1 AND 5),
  -- Igual em dois anúncios = o Mercado Livre mostra as mesmas avaliações nos dois (catálogo do ML).
  digital text,
  lido_em timestamptz,
  verificado_em timestamptz NOT NULL DEFAULT now(),
  erro text
);
CREATE INDEX IF NOT EXISTS ml_avaliacoes_itens_verificado_idx ON public.ml_avaliacoes_itens (verificado_em);
ALTER TABLE public.ml_avaliacoes_itens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ml_avaliacoes_itens FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ml_avaliacoes_itens TO service_role;

-- 3) Média e total por produto do catálogo, refeitos uma vez por dia.
CREATE TABLE IF NOT EXISTS public.catalogo_avaliacoes (
  product_id uuid PRIMARY KEY REFERENCES public.catalog_products(id) ON DELETE CASCADE,
  media numeric(6,4) NOT NULL CHECK (media BETWEEN 1 AND 5),
  total integer NOT NULL CHECK (total > 0),
  anuncios integer NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.catalogo_avaliacoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.catalogo_avaliacoes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.catalogo_avaliacoes TO service_role;

-- 4) Próximos anúncios a ler: no ar ou pausados, ligados a um produto do catálogo, não lidos nas
--    últimas 20 h e de vendedor com token válido agora. O token nunca é renovado aqui: renovar o
--    mesmo token em duas tarefas ao mesmo tempo desconectaria o vendedor.
CREATE OR REPLACE FUNCTION public.avaliacoes_ml_fila(p_limite integer DEFAULT 250)
RETURNS TABLE (ml_item_id text, user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT f.ml_item_id, f.user_id FROM (
    SELECT DISTINCT ON (p.ml_item_id) p.ml_item_id, p.user_id, a.verificado_em
      FROM public.user_publications p
      JOIN public.user_integrations i ON i.user_id = p.user_id AND i.platform = 'mercadolivre'
       AND i.access_token IS NOT NULL AND i.expires_at > now() + interval '10 minutes'
      LEFT JOIN public.ml_avaliacoes_itens a ON a.ml_item_id = p.ml_item_id
     WHERE p.catalog_product_id IS NOT NULL AND p.status IN ('active', 'paused')
       AND p.ml_item_id ~ '^MLB[0-9]+$'
       AND (a.verificado_em IS NULL OR a.verificado_em < now() - interval '20 hours')
     ORDER BY p.ml_item_id, p.user_id
  ) f
  ORDER BY f.verificado_em NULLS FIRST, f.user_id, f.ml_item_id
  LIMIT greatest(1, least(coalesce(p_limite, 250), 1000));
$$;
REVOKE ALL ON FUNCTION public.avaliacoes_ml_fila(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.avaliacoes_ml_fila(integer) TO service_role;

-- 5) Junta por produto: média pesada pelo número de avaliações; anúncios que mostram as mesmas
--    avaliações contam uma vez só.
CREATE OR REPLACE FUNCTION public.catalogo_avaliacoes_recalcular()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n integer;
BEGIN
  DELETE FROM public.catalogo_avaliacoes;
  INSERT INTO public.catalogo_avaliacoes (product_id, media, total, anuncios)
  WITH ligados AS (
    SELECT c.id AS product_id, p.ml_item_id
      FROM public.user_publications p
      JOIN public.catalog_products c ON c.source = 'c7drop' AND c.external_id = p.catalog_product_id
    UNION
    SELECT c.id, p.ml_item_id
      FROM public.user_publications p
      JOIN public.catalog_products c ON c.source = 'c7drop' AND c.id::text = p.catalog_product_id
  ), unicas AS (
    SELECT DISTINCT ON (l.product_id, coalesce(a.digital, a.ml_item_id)) l.product_id, a.total, a.media
      FROM ligados l JOIN public.ml_avaliacoes_itens a ON a.ml_item_id = l.ml_item_id
     WHERE a.total > 0 AND a.media IS NOT NULL
     ORDER BY l.product_id, coalesce(a.digital, a.ml_item_id), a.lido_em DESC NULLS LAST
  )
  SELECT product_id, sum(media * total) / sum(total), sum(total)::int, count(*)::int FROM unicas GROUP BY product_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION public.catalogo_avaliacoes_recalcular() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.catalogo_avaliacoes_recalcular() TO service_role;

-- 6) O que a tela lê: só produto com 5 avaliações ou mais.
CREATE OR REPLACE FUNCTION public.avaliacoes_do_catalogo()
RETURNS TABLE (product_id uuid, media numeric, total integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT product_id, round(media, 1), total FROM public.catalogo_avaliacoes WHERE total >= 5;
$$;
REVOKE ALL ON FUNCTION public.avaliacoes_do_catalogo() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.avaliacoes_do_catalogo() TO authenticated, service_role;

-- 7) Segredo do cron (nasce no banco, nunca aparece no código) e as duas rotinas.
INSERT INTO public.cron_tokens (name, token)
SELECT 'avaliacoes-ml', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
 WHERE NOT EXISTS (SELECT 1 FROM public.cron_tokens WHERE name = 'avaliacoes-ml');
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.schedule('avaliacoes-ml-10min', '6-59/10 * * * *', $cron$
      SELECT net.http_post(
        url := 'https://nqzpoioxvbqavrtphtoa.supabase.co/functions/v1/avaliacoes-ml',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-cron-secret', (SELECT token FROM public.cron_tokens WHERE name = 'avaliacoes-ml')),
        body := '{}'::jsonb, timeout_milliseconds := 120000);
    $cron$);
    PERFORM cron.schedule('catalogo-avaliacoes-diario', '40 6 * * *', $cron$ SELECT public.catalogo_avaliacoes_recalcular(); $cron$);
  END IF;
END $$;
