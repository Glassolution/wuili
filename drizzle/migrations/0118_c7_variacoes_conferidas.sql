-- 0118 — Variações da Velo ligadas a um só produto da C7 (29/12/2026, pedido do dono).
-- Esses produtos ficam fora da compra pela API até o admin confirmar em "Ligações para conferir".
-- Aqui fica a ligação que ele confirmou: se as variações ou os ids mudarem, volta a conferir.
ALTER TABLE public.catalog_products ADD COLUMN IF NOT EXISTS c7_variacoes_ok text;
COMMENT ON COLUMN public.catalog_products.c7_variacoes_ok IS 'Ligação das variações confirmada pelo admin (0118). Diferente da atual = não compra pela API.';
