-- 0132: só vendas da Velo aparecem e ficam guardadas; escolha da variação na hora de pagar.
-- Nenhuma policy muda. Nada é apagado aqui: a limpeza só roda quando o admin manda (pedidos-fora-velo).

-- 1) Colunas. da_velo: true = da Velo, false = de outro negócio do vendedor, null = ainda não conferida (aparece).
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS da_velo boolean;
COMMENT ON COLUMN public.orders.da_velo IS 'Venda de produto da Velo (regra em vendas_da_velo). false = escondida das telas.';
CREATE INDEX IF NOT EXISTS orders_fora_da_velo_idx ON public.orders (id) WHERE da_velo IS FALSE;

ALTER TABLE public.c7_compras ADD COLUMN IF NOT EXISTS escolhas jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMENT ON COLUMN public.c7_compras.escolhas IS 'Variação da C7 que o vendedor escolheu ao pagar, por item. Vale só para esta compra; não muda o catálogo.';

-- 2) A regra "é da Velo", num lugar só (entrada de pedidos e marcação das antigas).
CREATE OR REPLACE FUNCTION public.velo_texto_norm(t text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path TO 'public' AS $$
  SELECT btrim(regexp_replace(translate(lower(coalesce(t, '')),
    'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', ' ', 'g'));
$$;

-- p_itens: [{chave, item_id, codigos: [sku, gtin...], titulo}]. Só devolve os que são da Velo.
--  anuncio: publicado pela Velo (inclusive o número antigo de um anúncio republicado);
--  codigo:  SKU ou código de barras igual ao de um produto da C7;
--  titulo:  título igual ao da C7 (25+ letras) ou o título inteiro da C7 mais um final
--           (30+ letras; o ML cola a cor no fim).
-- catalog_product_id só vem quando aponta para um produto só.
CREATE OR REPLACE FUNCTION public.vendas_da_velo(p_itens jsonb)
RETURNS TABLE(chave text, motivo text, catalog_product_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH itens AS MATERIALIZED (
    SELECT i->>'chave' AS chave, nullif(btrim(i->>'item_id'), '') AS item_id, public.velo_texto_norm(i->>'titulo') AS titulo,
           CASE WHEN jsonb_typeof(i->'codigos') = 'array' THEN i->'codigos' ELSE '[]'::jsonb END AS codigos
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_itens) = 'array' THEN p_itens ELSE '[]'::jsonb END) i
  ), produtos AS MATERIALIZED (
    SELECT c.id, c.external_id, c.c7_sku, c.gtin, c.variants, public.velo_texto_norm(c.title) AS titulo
      FROM public.catalog_products c WHERE c.source = 'c7drop'
  ), codigos AS MATERIALIZED (
    SELECT DISTINCT x.codigo, x.id FROM (
      SELECT lower(btrim(p.external_id)) AS codigo, p.id FROM produtos p
      UNION ALL SELECT lower(btrim(p.c7_sku)), p.id FROM produtos p
      UNION ALL SELECT btrim(p.gtin), p.id FROM produtos p WHERE length(btrim(p.gtin)) >= 8
      UNION ALL SELECT lower(btrim(v->>'sku')), p.id FROM produtos p
        CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.variants) = 'array' THEN p.variants ELSE '[]'::jsonb END) v
    ) x WHERE length(x.codigo) >= 4
  ), achados AS (
    SELECT i.chave, 1 AS ordem, 'anuncio' AS motivo, p.id
      FROM itens i JOIN public.user_publications u ON u.ml_item_id = i.item_id
      LEFT JOIN produtos p ON p.external_id = u.catalog_product_id OR p.id::text = u.catalog_product_id
    UNION ALL
    SELECT i.chave, 1, 'anuncio', p.id
      FROM itens i JOIN public.ml_republication_log r ON i.item_id IN (r.old_ml_item_id, r.new_ml_item_id)
      LEFT JOIN public.user_publications u ON u.ml_item_id = r.new_ml_item_id
      LEFT JOIN produtos p ON p.external_id = u.catalog_product_id OR p.id::text = u.catalog_product_id
    UNION ALL
    SELECT i.chave, 2, 'codigo', k.id
      FROM itens i CROSS JOIN LATERAL jsonb_array_elements_text(i.codigos) c JOIN codigos k ON k.codigo = lower(btrim(c))
    UNION ALL
    SELECT i.chave, 3, 'titulo', p.id
      FROM itens i JOIN produtos p ON i.titulo = p.titulo WHERE length(p.titulo) >= 25
    UNION ALL
    -- As 30 primeiras letras iguais deixam o banco cruzar por igualdade (rápido) antes de comparar o resto.
    SELECT i.chave, 3, 'titulo', p.id
      FROM itens i JOIN produtos p ON left(i.titulo, 30) = left(p.titulo, 30)
     WHERE length(p.titulo) >= 30 AND starts_with(i.titulo, p.titulo || ' ')
  ), melhor AS (
    SELECT a.chave, min(a.ordem) AS ordem FROM achados a GROUP BY a.chave
  )
  -- O produto vem do sinal mais forte que aponta para um só.
  SELECT m.chave, (ARRAY['anuncio', 'codigo', 'titulo'])[m.ordem],
         (SELECT (array_agg(DISTINCT a.id))[1] FROM achados a
           WHERE a.chave = m.chave AND a.id IS NOT NULL
             AND a.ordem = (SELECT min(b.ordem) FROM achados b WHERE b.chave = m.chave AND b.id IS NOT NULL)
          HAVING count(DISTINCT a.id) = 1)
    FROM melhor m;
$$;

-- 3) Marca as vendas já guardadas. Ligada ao catálogo, com compra na C7 ou reembolso da Velo = sempre da Velo.
CREATE OR REPLACE FUNCTION public.marcar_vendas_da_velo() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' SET statement_timeout TO '120s' AS $$
DECLARE v_n integer;
BEGIN
  WITH alvo AS MATERIALIZED (
    SELECT o.id, o.user_id, o.ml_order_id, o.catalog_product_id, o.product_title, o.da_velo,
           CASE WHEN jsonb_typeof(o.raw->'order_items') = 'array' THEN o.raw->'order_items' ELSE '[]'::jsonb END AS ois
      FROM public.orders o WHERE o.platform = 'mercadolivre' AND o.da_velo IS DISTINCT FROM true
  ), linhas AS MATERIALIZED (
    SELECT a.id, oi->'item'->>'id' AS item_id, oi->'item'->>'seller_sku' AS s1, oi->'item'->>'seller_custom_field' AS s2,
           oi->'item'->>'title' AS titulo
      FROM alvo a CROSS JOIN LATERAL jsonb_array_elements(a.ois) oi
    UNION ALL
    SELECT a.id, NULL, NULL, NULL, a.product_title FROM alvo a WHERE a.ois = '[]'::jsonb
  ), distintas AS MATERIALIZED (
    SELECT md5(concat_ws('|', coalesce(l.item_id, ''), coalesce(l.s1, ''), coalesce(l.s2, ''), coalesce(l.titulo, ''))) AS chave,
           l.item_id, l.s1, l.s2, l.titulo
      FROM linhas l GROUP BY 1, 2, 3, 4, 5
  ), velo AS MATERIALIZED (
    SELECT v.chave FROM public.vendas_da_velo((
      SELECT coalesce(jsonb_agg(jsonb_build_object('chave', d.chave, 'item_id', d.item_id, 'titulo', d.titulo,
               'codigos', jsonb_build_array(coalesce(d.s1, ''), coalesce(d.s2, '')))), '[]'::jsonb) FROM distintas d)) v
  ), pelo_item AS MATERIALIZED (
    SELECT DISTINCT l.id FROM linhas l
      JOIN velo v ON v.chave = md5(concat_ws('|', coalesce(l.item_id, ''), coalesce(l.s1, ''), coalesce(l.s2, ''), coalesce(l.titulo, '')))
  ), nota AS (
    SELECT a.id, a.da_velo,
           a.catalog_product_id IS NOT NULL
           OR EXISTS (SELECT 1 FROM pelo_item p WHERE p.id = a.id)
           OR EXISTS (SELECT 1 FROM public.c7_compras k WHERE a.ml_order_id = ANY (k.ml_order_ids))
           OR EXISTS (SELECT 1 FROM public.c7_reembolsos_venda r WHERE r.ml_order_id = a.ml_order_id OR a.ml_order_id = ANY (r.ml_order_ids))
           OR (a.ois = '[]'::jsonb AND EXISTS (SELECT 1 FROM public.user_publications u
                WHERE u.user_id = a.user_id AND public.velo_texto_norm(u.title) = public.velo_texto_norm(a.product_title))) AS nova
      FROM alvo a
  )
  UPDATE public.orders o SET da_velo = n.nova FROM nota n WHERE o.id = n.id AND o.da_velo IS DISTINCT FROM n.nova;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

-- 4) Limpeza das vendas de fora: candidatas, simulação e apagar. Dinheiro nunca entra.
CREATE OR REPLACE FUNCTION public.pedidos_fora_candidatos()
RETURNS TABLE(id uuid, user_id uuid, ml_order_id text, titulo text, sem_dados_do_item boolean, protegido boolean, reembolso_ml boolean, ja_limpo boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT o.id, o.user_id, o.ml_order_id, o.product_title,
         jsonb_typeof(o.raw->'order_items') IS DISTINCT FROM 'array',
         o.catalog_product_id IS NOT NULL
         OR EXISTS (SELECT 1 FROM public.c7_compras k WHERE o.ml_order_id = ANY (k.ml_order_ids))
         OR EXISTS (SELECT 1 FROM public.c7_reembolsos_venda r WHERE r.ml_order_id = o.ml_order_id OR o.ml_order_id = ANY (r.ml_order_ids))
         OR EXISTS (SELECT 1 FROM public.utmify_order_events u WHERE u.order_id::text IN (o.id::text, o.ml_order_id))
         OR EXISTS (SELECT 1 FROM public.dropship_orders d WHERE d.ml_order_id = o.ml_order_id AND (
              d.status NOT IN ('aguardando_dados_cliente', 'dados_completos')
              OR lower(coalesce(d.payment_status, '')) IN ('paid', 'approved', 'confirmed')
              OR d.payment_reference IS NOT NULL OR d.c7drop_pix_copy_paste IS NOT NULL OR d.pix_gerado_at IS NOT NULL)),
         lower(coalesce(o.status, '')) IN ('refunded', 'charged_back', 'chargeback')
         OR coalesce(jsonb_typeof(o.raw->'mediations') = 'array' AND o.raw->'mediations' <> '[]'::jsonb, false),
         o.raw IS NULL AND o.buyer_name IS NULL AND o.buyer_email IS NULL AND o.buyer_phone IS NULL AND o.buyer_address IS NULL AND o.buyer_zip IS NULL
    FROM public.orders o
   WHERE o.platform = 'mercadolivre' AND o.da_velo IS FALSE;
$$;

-- As que podem ser apagadas, numa resposta só (sem o limite de 1000 linhas da API).
CREATE OR REPLACE FUNCTION public.pedidos_fora_lista() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' SET statement_timeout TO '60s' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'ml_order_id', c.ml_order_id, 'titulo', c.titulo,
           'sem_dados_do_item', c.sem_dados_do_item, 'reembolso_ml', c.reembolso_ml) ORDER BY c.id), '[]'::jsonb)
    FROM public.pedidos_fora_candidatos() c WHERE NOT c.protegido AND NOT c.ja_limpo;
$$;

CREATE OR REPLACE FUNCTION public.pedidos_fora_simular() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH c AS MATERIALIZED (SELECT * FROM public.pedidos_fora_candidatos()),
  alvo AS (SELECT * FROM c WHERE NOT protegido AND NOT ja_limpo)
  SELECT jsonb_build_object(
    'guardados', (SELECT count(*) FROM public.orders WHERE platform = 'mercadolivre'),
    'da_velo', (SELECT count(*) FROM public.orders WHERE platform = 'mercadolivre' AND da_velo IS NOT FALSE),
    'de_fora', (SELECT count(*) FROM c),
    'vendedores', (SELECT count(DISTINCT user_id) FROM c),
    'protegidos', (SELECT count(*) FROM c WHERE protegido),
    'ja_limpos', (SELECT count(*) FROM c WHERE NOT protegido AND ja_limpo),
    'reembolso_ou_disputa', (SELECT count(*) FROM alvo WHERE reembolso_ml),
    'apagar_pedido', (SELECT count(*) FROM alvo WHERE NOT reembolso_ml AND NOT sem_dados_do_item),
    'apagar_so_comprador', (SELECT count(*) FROM alvo WHERE NOT reembolso_ml AND sem_dados_do_item),
    'etiquetas', (SELECT count(*) FROM alvo a JOIN public.dropship_orders d ON d.ml_order_id = a.ml_order_id
                   WHERE NOT a.reembolso_ml AND d.etiqueta_ml_path IS NOT NULL));
$$;

-- p_ids vem da pedidos-fora-velo em lotes. Confere tudo de novo antes de apagar; p_reembolsadas inclui as
-- reembolsadas/em disputa no ML (só se o admin marcar). Sem os dados do item: apaga só o comprador.
CREATE OR REPLACE FUNCTION public.pedidos_fora_apagar(p_ids uuid[], p_reembolsadas boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_todos uuid[]; v_inteiros uuid[]; v_ml text[]; v_bot uuid[]; v_ap integer := 0; v_so integer := 0; v_av integer := 0;
BEGIN
  PERFORM 1 FROM public.orders WHERE id = ANY (p_ids) FOR UPDATE;
  SELECT array_agg(c.id), array_agg(c.id) FILTER (WHERE NOT c.sem_dados_do_item), array_agg(c.ml_order_id) FILTER (WHERE c.ml_order_id IS NOT NULL)
    INTO v_todos, v_inteiros, v_ml
    FROM public.pedidos_fora_candidatos() c
   WHERE c.id = ANY (p_ids) AND NOT c.protegido AND NOT c.ja_limpo AND (p_reembolsadas OR NOT c.reembolso_ml);
  IF v_todos IS NULL THEN RETURN jsonb_build_object('pedidos', 0, 'so_comprador', 0, 'avisos', 0); END IF;

  SELECT array_agg(d.id) INTO v_bot FROM public.dropship_orders d WHERE d.ml_order_id = ANY (v_ml);
  IF v_bot IS NOT NULL THEN
    UPDATE public.dropship_worker_heartbeats SET current_order_id = NULL WHERE current_order_id = ANY (v_bot);
    DELETE FROM public.dropship_worker_alerts WHERE order_id = ANY (v_bot);
    DELETE FROM public.dropship_orders WHERE id = ANY (v_bot);
  END IF;
  -- O aviso "Novo pedido recebido" traz o nome do comprador.
  DELETE FROM public.notifications n WHERE n.type IN ('order', 'new_sale', 'order_in_transit')
     AND n.metadata->>'order_id' = ANY (SELECT x::text FROM unnest(v_todos) x);
  GET DIAGNOSTICS v_av = ROW_COUNT;

  DELETE FROM public.orders WHERE id = ANY (coalesce(v_inteiros, '{}'::uuid[]));
  GET DIAGNOSTICS v_ap = ROW_COUNT;
  UPDATE public.orders SET buyer_name = NULL, buyer_email = NULL, buyer_phone = NULL, buyer_address = NULL, buyer_number = NULL,
         buyer_complement = NULL, buyer_neighborhood = NULL, buyer_city = NULL, buyer_state = NULL, buyer_zip = NULL, bot_payload = NULL, raw = NULL
   WHERE id = ANY (v_todos) AND NOT (id = ANY (coalesce(v_inteiros, '{}'::uuid[])));
  GET DIAGNOSTICS v_so = ROW_COUNT;
  RETURN jsonb_build_object('pedidos', v_ap, 'so_comprador', v_so, 'avisos', v_av);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['vendas_da_velo(jsonb)', 'marcar_vendas_da_velo()', 'pedidos_fora_candidatos()', 'pedidos_fora_lista()', 'pedidos_fora_simular()', 'pedidos_fora_apagar(uuid[], boolean)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

-- 5) A tela de pedidos (e tudo que lê a view) só vê vendas da Velo. Mesmas colunas da 0104.
CREATE OR REPLACE VIEW public.ml_orders_view WITH (security_invoker = true) AS
 SELECT o.id,
    o.user_id,
    o.ml_order_id,
    o.ml_user_id,
    o.external_order_id,
    o.shipment_id,
    o.status,
    o.fulfillment_status,
    o.sale_price,
    o.total_amount,
    o.cost_price,
    o.profit,
    o.quantity,
    o.ordered_at,
    o.created_at,
    o.product_title,
    o.product_image,
    o.buyer_name,
    o.buyer_email,
    o.buyer_phone,
    o.buyer_address,
    o.buyer_number,
    o.buyer_complement,
    o.buyer_neighborhood,
    o.buyer_city,
    o.buyer_state,
    o.buyer_zip,
    o.tracking_code,
    o.catalog_product_id,
    COALESCE(o.supplier_url, cp.product_url) AS supplier_url,
    cp.supplier_name,
    cp.title AS catalog_title,
    cp.images AS catalog_images,
    o.shipment_status,
    o.shipment_substatus,
    o.date_ready_to_ship,
    o.date_shipped,
    o.date_delivered
   FROM public.orders o
     LEFT JOIN public.catalog_products cp ON cp.id = o.catalog_product_id
  WHERE o.platform = 'mercadolivre'::text AND o.da_velo IS NOT FALSE;

-- 6) Contas do painel admin: só vendas da Velo. (Ranking e "vendas na Velo" do catálogo já contam só
--    venda ligada ao catálogo, que é sempre da Velo.)
DO $$
DECLARE d text; n text;
BEGIN
  d := pg_get_functiondef('public.admin_users_page(integer,integer,text,text)'::regprocedure);
  IF position('da_velo' IN d) = 0 THEN
    n := replace(d, 'FROM public.orders o WHERE o.user_id=r.user_id)', 'FROM public.orders o WHERE o.user_id=r.user_id AND o.da_velo IS NOT FALSE)');
    IF n = d THEN RAISE EXCEPTION '0132: admin_users_page mudou; ajuste à mão'; END IF;
    EXECUTE n;
  END IF;
  d := pg_get_functiondef('public.pedidos_em_aberto_ml(uuid)'::regprocedure);
  IF position('da_velo' IN d) = 0 THEN
    n := replace(d, 'WHERE o.user_id = p_user', 'WHERE o.user_id = p_user AND o.da_velo IS NOT FALSE');
    IF n = d THEN RAISE EXCEPTION '0132: pedidos_em_aberto_ml mudou; ajuste à mão'; END IF;
    EXECUTE n;
  END IF;
  d := pg_get_functiondef('public.assinatura_simular_antigas()'::regprocedure);
  IF position('da_velo' IN d) = 0 THEN
    n := replace(d, 'WHERE lower(coalesce(o.status, '''')) NOT IN', 'WHERE o.da_velo IS NOT FALSE AND lower(coalesce(o.status, '''')) NOT IN');
    IF n = d THEN RAISE EXCEPTION '0132: assinatura_simular_antigas mudou; ajuste à mão'; END IF;
    EXECUTE n;
  END IF;
END $$;

SELECT public.marcar_vendas_da_velo();
