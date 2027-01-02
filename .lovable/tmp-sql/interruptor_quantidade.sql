-- 0134: interruptor da correção de quantidade no Mercado Livre (nasce DESLIGADO) e motivo "anúncio com variações".
-- Nenhuma policy muda e nenhum dado é alterado.
ALTER TABLE public.c7_sync_state ADD COLUMN IF NOT EXISTS corrigir_quantidade_ml boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.c7_sync_state.corrigir_quantidade_ml IS 'ml-sync-stock: diminuir no Mercado Livre a quantidade maior que o estoque da C7. Só o dono liga, depois de ver a simulação.';

ALTER TABLE public.user_publications DROP CONSTRAINT IF EXISTS user_publications_estoque_motivo_check;
ALTER TABLE public.user_publications ADD CONSTRAINT user_publications_estoque_motivo_check
  CHECK (estoque_motivo IS NULL OR estoque_motivo IN
    ('ml_desconectado', 'sem_produto', 'fora_do_catalogo', 'ml_sem_token', 'ml_sem_acesso', 'ml_sem_resposta', 'ml_recusou', 'ml_variacoes'));
