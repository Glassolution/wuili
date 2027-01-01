-- 0133: por que um anúncio não pôde ter o estoque conferido. Nenhuma policy muda e nenhum dado é alterado.
-- stock_synced_at passa a dizer só "conferido de verdade"; estas colunas dizem por que não foi.
ALTER TABLE public.user_publications
  ADD COLUMN IF NOT EXISTS estoque_motivo text,
  ADD COLUMN IF NOT EXISTS estoque_motivo_em timestamptz;

ALTER TABLE public.user_publications DROP CONSTRAINT IF EXISTS user_publications_estoque_motivo_check;
ALTER TABLE public.user_publications ADD CONSTRAINT user_publications_estoque_motivo_check
  CHECK (estoque_motivo IS NULL OR estoque_motivo IN
    ('ml_desconectado', 'sem_produto', 'fora_do_catalogo', 'ml_sem_token', 'ml_sem_acesso', 'ml_sem_resposta', 'ml_recusou'));

COMMENT ON COLUMN public.user_publications.estoque_motivo IS 'Por que a ml-sync-stock não conseguiu conferir o anúncio. Nulo = conferido (ver stock_synced_at).';
COMMENT ON COLUMN public.user_publications.estoque_motivo_em IS 'Última vez que a ml-sync-stock tentou e não conseguiu conferir.';
