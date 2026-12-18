-- Ligação por foto + nome (rodada C, 18/12/2026, aprovada pelo dono).
-- A c7-sync-catalogo, no modo "fotos", liga produtos em revisão a produtos da
-- API quando uma das 2 primeiras fotos é idêntica (nome do arquivo ou conteúdo,
-- SHA-256), o nome é parecido e não há disputa. Grava c7_link_method = 'foto'.
ALTER TABLE public.catalog_products
  DROP CONSTRAINT IF EXISTS catalog_products_c7_link_method_check;
ALTER TABLE public.catalog_products
  ADD CONSTRAINT catalog_products_c7_link_method_check
  CHECK (c7_link_method IS NULL OR c7_link_method IN ('gtin', 'sku', 'gtin_sku', 'manual', 'id', 'nome_preco', 'foto'));
