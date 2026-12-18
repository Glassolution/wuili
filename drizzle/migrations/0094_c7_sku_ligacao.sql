-- Ligação Velo ↔ API da C7 por GTIN e SKU (18/12/2026).
-- Os ids da C7 Drop e da API NÃO são iguais (conferido: cmrnvohfs… × cm9aab3c…),
-- então a ligação passa a ser por GTIN único e por SKU. Nome + preço nunca liga
-- sozinho: só vira sugestão para revisão.
--
-- c7_sku = SKU do produto na C7 (o detalhe da C7 Drop traz; o scraper passa a
-- gravar). O SKU de cada variação continua em variants[].sku.

ALTER TABLE public.catalog_products
  ADD COLUMN IF NOT EXISTS c7_sku text;

CREATE INDEX IF NOT EXISTS catalog_products_c7_sku_idx
  ON public.catalog_products (lower(c7_sku)) WHERE c7_sku IS NOT NULL;

-- Métodos de ligação aceitos: gtin, sku, gtin_sku (os dois concordam) e manual
-- (aprovado na revisão). id e nome_preco ficam aceitos só por compatibilidade.
ALTER TABLE public.catalog_products
  DROP CONSTRAINT IF EXISTS catalog_products_c7_link_method_check;
ALTER TABLE public.catalog_products
  ADD CONSTRAINT catalog_products_c7_link_method_check
  CHECK (c7_link_method IS NULL OR c7_link_method IN ('gtin', 'sku', 'gtin_sku', 'manual', 'id', 'nome_preco'));
