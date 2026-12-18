-- Sincronização do catálogo pela API da C7 (rodada B, 18/12/2026).
--
-- catalog_products:
--   c7_preco_revisao  diferença de custo acima de 30%: o custo NÃO é atualizado
--                     sozinho. Guarda {custo_atual, custo_api, detectado_em}.
--                     Para aprovar: c7_preco_revisao || '{"aprovar": true}'
--                     (a próxima rodada aplica o custo da API e limpa a coluna).
--   c7_sincronizado_em última vez que a sync pela API gravou este produto
--   c7_ausente_desde   sumiu da listagem completa da API (produto pausado no ML
--                     pelo ml-sync-stock, porque is_active vira false)
ALTER TABLE public.catalog_products
  ADD COLUMN IF NOT EXISTS c7_preco_revisao jsonb,
  ADD COLUMN IF NOT EXISTS c7_sincronizado_em timestamptz,
  ADD COLUMN IF NOT EXISTS c7_ausente_desde timestamptz;

CREATE INDEX IF NOT EXISTS catalog_products_c7_link_status_idx
  ON public.catalog_products (c7_link_status) WHERE c7_link_status IS NOT NULL;

-- c7_sync_state:
--   ultimo_completo_em / total_api_ultimo_completo  conferência completa diária
--   precos_liberados_ate  trava de preços em massa desligada até esta data
--                         (UPDATE ... SET precos_liberados_ate = now() + interval '1 day')
--   trava_precos_desde    a trava de preços em massa está segurando os custos
--   estoque_liberado_ate  trava de estoque em massa desligada até esta data
--   trava_estoque_desde   a trava de estoque em massa está segurando os zerados
--   ultimo_resumo         resumo da última rodada
--   alertas_enviados      {chave: data} para não repetir o mesmo aviso
--   rodando_ate           trava de execução (UPDATE atômico; job_locks não é atômico)
ALTER TABLE public.c7_sync_state
  ADD COLUMN IF NOT EXISTS ultimo_completo_em timestamptz,
  ADD COLUMN IF NOT EXISTS total_api_ultimo_completo integer,
  ADD COLUMN IF NOT EXISTS precos_liberados_ate timestamptz,
  ADD COLUMN IF NOT EXISTS trava_precos_desde timestamptz,
  ADD COLUMN IF NOT EXISTS estoque_liberado_ate timestamptz,
  ADD COLUMN IF NOT EXISTS trava_estoque_desde timestamptz,
  ADD COLUMN IF NOT EXISTS ultimo_resumo jsonb,
  ADD COLUMN IF NOT EXISTS alertas_enviados jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS rodando_ate timestamptz;

-- O admin lê as colunas novas (o token do diagnóstico continua de fora).
GRANT SELECT (
  ultimo_completo_em, total_api_ultimo_completo, precos_liberados_ate,
  trava_precos_desde, estoque_liberado_ate, trava_estoque_desde, ultimo_resumo, alertas_enviados, rodando_ate
) ON TABLE public.c7_sync_state TO authenticated;

-- Token do cron da sync (mesmo padrão da 0012: o segredo fica no banco, nunca no SQL do cron).
INSERT INTO public.cron_tokens (name, token)
VALUES ('c7-sync-catalogo', encode(gen_random_bytes(24), 'hex'))
ON CONFLICT (name) DO NOTHING;
