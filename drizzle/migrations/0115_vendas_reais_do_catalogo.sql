-- 0115 — Vendas reais por produto para os cartões do catálogo (28/12/2026, pedido do dono)
--
-- O cartão mostrava nota e "vendas" inventadas a partir do id do produto. Agora mostra só o que os
-- vendedores da Velo venderam de verdade. Mesma conta de Produtos em alta (velo_units_sold em
-- get_trending_products): unidades de pedidos não cancelados nem reembolsados, desde o começo.
-- Devolve só produto e total, sem vendedor, comprador nem valor. Nenhuma policy muda.
CREATE OR REPLACE FUNCTION public.vendas_reais_do_catalogo()
RETURNS TABLE (product_id uuid, unidades integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT o.catalog_product_id, sum(greatest(coalesce(o.quantity, 1), 1))::int
    FROM public.orders o
    JOIN public.catalog_products c ON c.id = o.catalog_product_id AND c.source = 'c7drop'
   WHERE lower(coalesce(o.status, '')) NOT IN ('cancelled', 'canceled', 'refunded', 'chargeback')
   GROUP BY o.catalog_product_id;
$$;
REVOKE ALL ON FUNCTION public.vendas_reais_do_catalogo() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vendas_reais_do_catalogo() TO authenticated, service_role;
