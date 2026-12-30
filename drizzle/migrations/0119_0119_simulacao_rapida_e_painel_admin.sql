-- 0119 — Simulação das contas antigas sem estourar o tempo e estilo do painel salvo na conta do admin (29/12/2026).

-- 1) A versão da 0116 chamava pedidos_em_aberto_ml() conta por conta (1.447 vezes) e levava até 19 s;
--    a API do banco corta em 8 s e o quadro mostrava erro. Mesmos números, contados de uma vez (~0,05 s).
--    Só lê: a desconexão continua conferindo cada conta com pedidos_em_aberto_ml().
CREATE OR REPLACE FUNCTION public.assinatura_simular_antigas()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH antigas AS MATERIALIZED (
    SELECT user_id FROM public.assinatura_encerramentos WHERE estado = 'antiga'
  ), ligadas AS MATERIALIZED (
    SELECT ui.user_id, ui.ml_user_id::text AS ml, ui.expires_at, ui.refresh_failed_at, ui.refresh_token
      FROM public.user_integrations ui JOIN antigas USING (user_id) WHERE ui.platform = 'mercadolivre'
  ), abertos AS (
    -- As mesmas três contas de pedidos_em_aberto_ml(). Mudou lá, mude aqui.
    SELECT x.user_id, sum(x.n) AS n FROM (
      SELECT o.user_id, count(*) AS n FROM public.orders o JOIN antigas USING (user_id)
       WHERE lower(coalesce(o.status, '')) NOT IN ('cancelled', 'canceled', 'refunded', 'chargeback', 'delivered', 'completed')
         AND lower(coalesce(o.shipment_status, '')) NOT IN ('delivered', 'not_delivered', 'cancelled')
         AND coalesce(o.ordered_at, o.created_at) > now() - interval '60 days'
       GROUP BY o.user_id
      UNION ALL
      SELECT c.user_id, count(*) FROM public.c7_compras c JOIN antigas USING (user_id)
       WHERE c.estado IN ('aguardando_pix', 'na_fila', 'enviando')
          OR (c.estado = 'feita' AND upper(coalesce(c.c7_status, '')) NOT IN ('ENTREGUE', 'CANCELADO', 'DEVOLVIDO', 'ESTORNADO', 'REEMBOLSADO'))
       GROUP BY c.user_id
      UNION ALL
      SELECT l.user_id, count(*) FROM public.ml_webhook_queue q JOIN ligadas l ON l.ml = q.ml_user_id::text
       WHERE q.status <> 'done' AND q.received_at > now() - interval '7 days'
       GROUP BY l.user_id
    ) x GROUP BY x.user_id
  ), pubs AS (
    SELECT p.user_id, count(*) AS n FROM public.user_publications p JOIN antigas USING (user_id)
     WHERE p.status IN ('active', 'published') GROUP BY p.user_id
  ), a AS (
    SELECT coalesce(ab.n, 0) AS abertos, coalesce(p.n, 0) AS anuncios, l.user_id IS NOT NULL AS ligado,
           l.expires_at > now() AND l.refresh_failed_at IS NULL AS valido,
           l.user_id IS NOT NULL AND l.expires_at <= now() AND l.refresh_failed_at IS NULL AND l.refresh_token IS NOT NULL AS renovavel
      FROM antigas e
      LEFT JOIN ligadas l USING (user_id)
      LEFT JOIN abertos ab USING (user_id)
      LEFT JOIN pubs p USING (user_id)
  )
  SELECT jsonb_build_object(
    'contas', count(*), 'com_anuncio', count(*) FILTER (WHERE anuncios > 0), 'anuncios', coalesce(sum(anuncios), 0),
    'token_valido', count(*) FILTER (WHERE valido), 'token_renovavel', count(*) FILTER (WHERE renovavel),
    'token_vencido', count(*) FILTER (WHERE ligado AND NOT coalesce(valido, false) AND NOT renovavel),
    'com_pedido_em_aberto', count(*) FILTER (WHERE abertos > 0), 'pedidos_em_aberto', coalesce(sum(abertos), 0),
    'desconectaria_agora', count(*) FILTER (WHERE abertos = 0),
    'ja_desconectadas', (SELECT count(*) FROM public.assinatura_encerramentos WHERE origem = 'antiga' AND estado = 'desconectada' AND desconectada_em IS NOT NULL),
    'liberada_em', (SELECT antigas_liberadas_em FROM public.assinatura_fim_config WHERE id = 1)) FROM a;
$$;
REVOKE ALL ON FUNCTION public.assinatura_simular_antigas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assinatura_simular_antigas() TO service_role;

-- 2) Estilo do painel admin (antigo × atual) na conta. Sem linha = atual. Cada um só vê e muda a sua.
CREATE TABLE IF NOT EXISTS public.admin_preferencias (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  painel_estilo text NOT NULL DEFAULT 'current' CHECK (painel_estilo IN ('old', 'current')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.admin_preferencias ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_preferencias FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.admin_preferencias TO authenticated;
GRANT ALL ON public.admin_preferencias TO service_role;
DROP POLICY IF EXISTS "Cada um lê a sua preferência" ON public.admin_preferencias;
CREATE POLICY "Cada um lê a sua preferência" ON public.admin_preferencias
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Cada um cria a sua preferência" ON public.admin_preferencias;
CREATE POLICY "Cada um cria a sua preferência" ON public.admin_preferencias
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Cada um muda a sua preferência" ON public.admin_preferencias;
CREATE POLICY "Cada um muda a sua preferência" ON public.admin_preferencias
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
