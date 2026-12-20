-- C7, ajustes antes do lançamento (21/12/2026).
-- 1) Rodízio de chaves da API só para recargas PIX: a C7 aceita no máximo 5 PIX de
--    recarga pendentes por chave (1 h cada). c7_recargas.chave_n guarda qual chave
--    gerou o PIX (1 = C7_API_KEY; 2..10 = C7_API_KEY_RECARGA_<n>); a consulta usa a
--    mesma chave. Recargas antigas ficam na 1 (foram geradas pela principal).
-- 2) catalog_products.c7_retirado_em (abaixo). O saque semanal não precisa de coluna nova.
-- Nenhuma policy muda.

ALTER TABLE public.c7_recargas
  ADD COLUMN IF NOT EXISTS chave_n smallint NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'c7_recargas_chave_n_check') THEN
    ALTER TABLE public.c7_recargas
      ADD CONSTRAINT c7_recargas_chave_n_check CHECK (chave_n BETWEEN 1 AND 10);
  END IF;
END $$;

-- Conta os PIX abertos por chave a cada recarga nova.
CREATE INDEX IF NOT EXISTS c7_recargas_abertas_chave_idx
  ON public.c7_recargas (chave_n, created_at)
  WHERE status IN ('criando', 'pendente');

-- 2) Produto C7 não ligado retirado do catálogo de propósito (c7-carteira-admin
--    retirar_nao_ligados). O scrape-c7drop não traz de volta e o ml-sync-stock pausa
--    os anúncios dele com paused_reason 'velo_fora_do_catalogo' (sem volta automática).
ALTER TABLE public.catalog_products
  ADD COLUMN IF NOT EXISTS c7_retirado_em timestamptz;
