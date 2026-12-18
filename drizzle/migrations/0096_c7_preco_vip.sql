-- Interruptor do custo VIP da C7 (18/12/2026, decisão do fundador).
--
-- Enquanto a Etapa 2 (pagar o pedido dentro da Velo) não existe, o vendedor
-- compra no site da C7 Drop pelo preço DROPSHIPPING. Com o interruptor
-- desligado (padrão), a c7-sync-catalogo cuida só de estoque, ativo/inativo e
-- ligação, e o custo, o preço sugerido e o preço das variações vêm do scraper
-- (DROPSHIPPING), inclusive nos produtos ligados.
-- Ligar SÓ quando a Etapa 2 estiver pronta:
--   UPDATE public.c7_sync_state SET usar_preco_vip = true WHERE id = 1;
ALTER TABLE public.c7_sync_state
  ADD COLUMN IF NOT EXISTS usar_preco_vip boolean NOT NULL DEFAULT false;

GRANT SELECT (usar_preco_vip) ON TABLE public.c7_sync_state TO authenticated;
