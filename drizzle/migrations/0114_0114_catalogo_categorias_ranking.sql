-- 0114 — Catálogo: categorias da Velo e nota de ordem com dados reais (28/12/2026, pedido do dono)
--
-- Categorias: catalog_products.category passa a ser uma das categorias fixas da Velo
-- (regra em supabase/functions/_shared/categoriasVelo.ts). O nome cru da C7 vai para c7_category e a
-- campanha da C7 vira etiqueta. Quem preenche é a c7-sync-catalogo: a cada rodada ela classifica quem
-- está com category_regra vazia ou de uma versão antiga. Nada é reclassificado aqui no SQL.
--
-- Ordem: ranking_score, recalculado uma vez por dia só com dados do banco. Os números de cada
-- produto ficam em catalogo_ranking (só admin lê). Produto sem venda e sem anúncio fica com zero.
--
--   até 40  vendas dos últimos 30 dias        (escala log, 15 vendas = máximo)
--   até 20  vendas dos últimos 90 dias        (log, 30 = máximo)
--   até 15  vendedores diferentes que venderam (log, 10 = máximo)
--   até 10  conversão: vendas 90d ÷ (anúncios ativos + 10), 20% = máximo
--   até 15  vendedores que publicaram nos últimos 30 dias (log, 60 = máximo)
--      − 15 × canceladas ÷ (canceladas + vendas + 3)  (90 dias; fraude não conta)
--      + 8  produto criado há até 7 dias
--   até 0,009 "em alta no ML", só desempata e só se coletado há até 30 dias
--
-- Não muda RLS existente, preço, estoque, ligação com a C7, bloqueio nem anúncio.

ALTER TABLE public.catalog_products
  ADD COLUMN IF NOT EXISTS c7_category text,
  ADD COLUMN IF NOT EXISTS etiqueta text,
  ADD COLUMN IF NOT EXISTS category_regra smallint,
  ADD COLUMN IF NOT EXISTS ranking_score numeric(8,3) NOT NULL DEFAULT 0;
-- 8 = empurrão de produto novo: quem é criado durante o dia já entra com ele, sem esperar o cálculo.
ALTER TABLE public.catalog_products ALTER COLUMN ranking_score SET DEFAULT 8;
COMMENT ON COLUMN public.catalog_products.c7_category IS 'Categoria como veio da C7. A da Velo fica em category.';
COMMENT ON COLUMN public.catalog_products.etiqueta IS 'Campanha da C7 (Natal, Copa do Mundo...). Opcional; nunca é categoria.';
COMMENT ON COLUMN public.catalog_products.category_regra IS 'Versão da regra de _shared/categoriasVelo.ts que classificou o produto. Nulo = ainda não classificado.';
COMMENT ON COLUMN public.catalog_products.ranking_score IS 'Ordem padrão do catálogo. Recalculado por recalcular_ranking_catalogo() (cron diário).';

CREATE TABLE IF NOT EXISTS public.catalogo_ranking (
  product_id uuid PRIMARY KEY REFERENCES public.catalog_products(id) ON DELETE CASCADE,
  posicao integer NOT NULL,
  score numeric(8,3) NOT NULL,
  com_estoque boolean NOT NULL,
  vendas_30d integer NOT NULL,
  vendas_90d integer NOT NULL,
  vendedores_90d integer NOT NULL,
  canceladas_90d integer NOT NULL,
  anuncios_ativos integer NOT NULL,
  publicaram_30d integer NOT NULL,
  novo boolean NOT NULL,
  em_alta_ml integer NOT NULL,
  calculado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.catalogo_ranking ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.catalogo_ranking FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.catalogo_ranking TO authenticated;
GRANT ALL ON public.catalogo_ranking TO service_role;
DROP POLICY IF EXISTS "Admin lê o ranking" ON public.catalogo_ranking;
CREATE POLICY "Admin lê o ranking" ON public.catalogo_ranking FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()));

-- Só calcula, não grava.
CREATE OR REPLACE FUNCTION public.calcular_ranking_catalogo()
RETURNS TABLE (
  product_id uuid, posicao integer, score numeric, com_estoque boolean,
  vendas_30d integer, vendas_90d integer, vendedores_90d integer, canceladas_90d integer,
  anuncios_ativos integer, publicaram_30d integer, novo boolean, em_alta_ml integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH vendas AS (
    SELECT o.catalog_product_id AS pid, o.user_id,
           coalesce(o.ordered_at, o.created_at) AS em,
           lower(coalesce(o.status, '')) IN ('cancelled', 'canceled', 'refunded', 'chargeback') AS cancelada,
           lower(coalesce(o.status, '')) = 'pending' AS pendente,
           coalesce(o.raw->'cancel_detail'->>'group', '') = 'fraud' AS fraude
      FROM public.orders o
     WHERE o.catalog_product_id IS NOT NULL
       AND coalesce(o.ordered_at, o.created_at) > now() - interval '90 days'
  ), v AS (
    SELECT pid,
           count(*) FILTER (WHERE NOT cancelada AND NOT pendente AND em > now() - interval '30 days')::int AS v30,
           count(*) FILTER (WHERE NOT cancelada AND NOT pendente)::int AS v90,
           count(DISTINCT user_id) FILTER (WHERE NOT cancelada AND NOT pendente)::int AS vend,
           count(*) FILTER (WHERE cancelada AND NOT fraude)::int AS canc
      FROM vendas GROUP BY pid
  ), pubs AS (
    -- user_publications.catalog_product_id guarda o external_id (quase sempre) ou o uuid.
    SELECT c.id AS pid, u.user_id, u.status, coalesce(u.published_at, u.created_at) AS em
      FROM public.user_publications u JOIN public.catalog_products c ON c.source = 'c7drop' AND c.external_id = u.catalog_product_id
    UNION ALL
    SELECT c.id, u.user_id, u.status, coalesce(u.published_at, u.created_at)
      FROM public.user_publications u JOIN public.catalog_products c ON c.source = 'c7drop' AND c.id::text = u.catalog_product_id
  ), p AS (
    SELECT pid,
           count(*) FILTER (WHERE status = 'active')::int AS ativos,
           count(DISTINCT user_id) FILTER (WHERE em > now() - interval '30 days' AND coalesce(status, '') <> 'archived_duplicate')::int AS pub30
      FROM pubs GROUP BY pid
  ), ml AS (
    SELECT lower(btrim(t.title)) AS titulo, max(coalesce(t.sold_quantity_month_estimate, 0))::int AS alta
      FROM public.trending_products_real t
     WHERE t.match_confidence IN ('alto', 'medio') AND t.collected_at > now() - interval '30 days'
     GROUP BY 1
  ), base AS (
    SELECT c.id, coalesce(c.stock_quantity, 0) > 0 AS com_estoque, c.created_at,
           coalesce(v.v30, 0) AS v30, coalesce(v.v90, 0) AS v90, coalesce(v.vend, 0) AS vend, coalesce(v.canc, 0) AS canc,
           coalesce(p.ativos, 0) AS ativos, coalesce(p.pub30, 0) AS pub30, coalesce(ml.alta, 0) AS alta,
           c.created_at > now() - interval '7 days' AS novo
      FROM public.catalog_products c
      LEFT JOIN v ON v.pid = c.id
      LEFT JOIN p ON p.pid = c.id
      LEFT JOIN ml ON ml.titulo = lower(btrim(c.title))
     WHERE c.source = 'c7drop'
  ), nota AS (
    SELECT b.*, round((
        40 * least(1, ln(1 + b.v30) / ln(16))
      + 20 * least(1, ln(1 + b.v90) / ln(31))
      + 15 * least(1, ln(1 + b.vend) / ln(11))
      + 10 * least(1, b.v90 / (b.ativos + 10.0) / 0.20)
      + 15 * least(1, ln(1 + b.pub30) / ln(61))
      - 15 * b.canc / (b.canc + b.v90 + 3.0)
      + CASE WHEN b.novo THEN 8 ELSE 0 END
      )::numeric, 2) + round((0.009 * least(1, b.alta / 400.0))::numeric, 3) AS score
      FROM base b
  )
  SELECT n.id, (row_number() OVER (ORDER BY n.com_estoque DESC, n.score DESC, n.created_at DESC, n.id DESC))::int,
         n.score, n.com_estoque, n.v30, n.v90, n.vend, n.canc, n.ativos, n.pub30, n.novo, n.alta
    FROM nota n;
$$;

-- Liga venda sem produto pelo anúncio que a gerou (mesmo vendedor, vínculo já gravado na publicação).
-- Só preenche o que está vazio. Venda de anúncio que não nasceu na Velo continua sem produto.
CREATE OR REPLACE FUNCTION public.ligar_vendas_ao_catalogo()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n integer;
BEGIN
  UPDATE public.orders o
     SET catalog_product_id = c.id
    FROM public.user_publications u
    JOIN public.catalog_products c ON c.source = 'c7drop' AND (c.external_id = u.catalog_product_id OR c.id::text = u.catalog_product_id)
   WHERE o.catalog_product_id IS NULL
     AND o.platform = 'mercadolivre'
     AND u.user_id = o.user_id
     AND u.catalog_product_id IS NOT NULL
     AND u.ml_item_id = o.raw->'order_items'->0->'item'->>'id';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

CREATE OR REPLACE FUNCTION public.recalcular_ranking_catalogo()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ligadas integer; v_total integer; v_mudaram integer;
BEGIN
  v_ligadas := public.ligar_vendas_ao_catalogo();

  INSERT INTO public.catalogo_ranking AS r
  SELECT k.*, now() FROM public.calcular_ranking_catalogo() k
  ON CONFLICT (product_id) DO UPDATE SET
    posicao = excluded.posicao, score = excluded.score, com_estoque = excluded.com_estoque,
    vendas_30d = excluded.vendas_30d, vendas_90d = excluded.vendas_90d, vendedores_90d = excluded.vendedores_90d,
    canceladas_90d = excluded.canceladas_90d, anuncios_ativos = excluded.anuncios_ativos,
    publicaram_30d = excluded.publicaram_30d, novo = excluded.novo, em_alta_ml = excluded.em_alta_ml,
    calculado_em = excluded.calculado_em;
  GET DIAGNOSTICS v_total = ROW_COUNT;

  -- Só toca em quem mudou de nota; updated_at fica como está (a sync da C7 usa).
  UPDATE public.catalog_products c SET ranking_score = r.score
    FROM public.catalogo_ranking r
   WHERE r.product_id = c.id AND c.ranking_score IS DISTINCT FROM r.score;
  GET DIAGNOSTICS v_mudaram = ROW_COUNT;

  RETURN jsonb_build_object('vendas_ligadas', v_ligadas, 'produtos', v_total, 'notas_mudaram', v_mudaram);
END $$;

REVOKE ALL ON FUNCTION public.calcular_ranking_catalogo() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ligar_vendas_ao_catalogo() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recalcular_ranking_catalogo() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calcular_ranking_catalogo() TO service_role;
GRANT EXECUTE ON FUNCTION public.ligar_vendas_ao_catalogo() TO service_role;
GRANT EXECUTE ON FUNCTION public.recalcular_ranking_catalogo() TO service_role;

SELECT public.recalcular_ranking_catalogo();

-- Todo dia às 09:10 UTC (06:10 de Brasília). É só SQL, sem chamada HTTP nem segredo.
-- (linha de unschedule omitida: a plataforma bloqueia a leitura de cron.job; o job não existia)
SELECT cron.schedule('catalogo-ranking-diario', '10 9 * * *', $$SELECT public.recalcular_ranking_catalogo();$$);
