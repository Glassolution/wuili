-- Ligação por variação (18/12/2026, modelo aprovado pelo dono).
-- Um produto da Velo pode ficar ligado a VÁRIOS produtos da API da C7, um por
-- variação: cada item de variants guarda o seu c7_product_id (e o
-- c7_variation_id quando a opção existe dentro do produto da API).
--   c7_product_id   continua sendo o "principal" (o da 1ª variação real) e
--                   mantém o índice único de antes;
--   c7_product_ids  todos os produtos da API do produto Velo (o principal e os
--                   das variações), para a sync achar o produto por qualquer um.
-- Um produto da API continua sendo de um produto Velo só (checado nas funções).
ALTER TABLE public.catalog_products
  ADD COLUMN IF NOT EXISTS c7_product_ids text[];

UPDATE public.catalog_products
  SET c7_product_ids = ARRAY[c7_product_id]
  WHERE c7_product_id IS NOT NULL AND c7_product_ids IS NULL;

CREATE INDEX IF NOT EXISTS catalog_products_c7_product_ids_gin
  ON public.catalog_products USING gin (c7_product_ids);

ALTER TABLE public.catalog_products
  DROP CONSTRAINT IF EXISTS catalog_products_c7_link_method_check;
ALTER TABLE public.catalog_products
  ADD CONSTRAINT catalog_products_c7_link_method_check
  CHECK (c7_link_method IS NULL OR c7_link_method IN ('gtin', 'sku', 'gtin_sku', 'manual', 'id', 'nome_preco', 'foto', 'variacao'));
