-- 0121 — Pausa recusada, anúncio sem Mercado Envios e tabelas de preço da C7 fora das variações (29/12/2026).
-- Não altera RLS.

-- 1) Por que o Mercado Livre não deixou pausar, e anúncio publicado sem Mercado Envios.
ALTER TABLE public.user_publications ADD COLUMN IF NOT EXISTS pausa_erro text;
ALTER TABLE public.user_publications ADD COLUMN IF NOT EXISTS pausa_erro_em timestamptz;
ALTER TABLE public.user_publications ADD COLUMN IF NOT EXISTS sem_mercado_envios_em timestamptz;
COMMENT ON COLUMN public.user_publications.pausa_erro IS 'Resposta do ML quando recusou pausar o anúncio sem estoque. Vazio = sem problema.';
COMMENT ON COLUMN public.user_publications.sem_mercado_envios_em IS 'Publicado com entrega a combinar nesta data. Some quando o anúncio passa a ter Mercado Envios.';
CREATE INDEX IF NOT EXISTS user_publications_sem_mercado_envios_idx ON public.user_publications (sem_mercado_envios_em) WHERE sem_mercado_envios_em IS NOT NULL;

-- 2) "Compra: Atacado / Dropshipping / Grupo Vip" é tabela de preço da C7, não variação.
--    Mesma regra de ehVariacaoDeFaixa (_shared/c7Link.ts). O custo do produto não muda: já é o da API.
WITH limpos AS (
  SELECT p.id, (
    SELECT coalesce(jsonb_agg(v ORDER BY n), '[]'::jsonb)
    FROM jsonb_array_elements(p.variants) WITH ORDINALITY AS e(v, n)
    WHERE NOT (
      btrim(regexp_replace(lower(public.unaccent(coalesce(v->>'name', ''))), '[^a-z0-9]+', ' ', 'g'))
        IN ('compra', 'compras', 'faixa', 'faixa de preco', 'tier', 'tabela', 'tabela de preco')
      OR btrim(regexp_replace(lower(public.unaccent(coalesce(v->>'value', ''))), '[^a-z0-9]+', ' ', 'g'))
        ~ '^(preco |valor |tabela )?(de |do |para )?(atacado|atacadista|dropshipping|drop|dropshipper|(grupo )?vip( c7| c7drop)?|varejo|revenda|revendedor|revendedores)$'
    )
  ) AS variants
  FROM public.catalog_products p
  WHERE p.source = 'c7drop' AND jsonb_typeof(p.variants) = 'array' AND jsonb_array_length(p.variants) > 0
)
UPDATE public.catalog_products p SET variants = l.variants, updated_at = now()
FROM limpos l WHERE l.id = p.id AND l.variants IS DISTINCT FROM p.variants;

-- 3) Artigo da Central de Ajuda com o mesmo passo a passo do aviso (antes mandava criar um anúncio de teste).
UPDATE public.help_articles SET
  summary = 'Sem o Mercado Envios a etiqueta não sai, e a fornecedora não consegue enviar o pedido. Veja como ativar.',
  content = 'Se o anúncio mostra "Entrega a combinar", ele está sem o Mercado Envios. **Sem o Mercado Envios a etiqueta não sai, e a fornecedora não consegue enviar o pedido.**' || E'\n\n' ||
    '## Como ativar' || E'\n\n' ||
    '1. Entre no Mercado Livre com a **mesma conta conectada na Velo**. Veja [Tenho mais de uma conta do Mercado Livre](/ajuda/mercado-livre/varias-contas-ml).' || E'\n' ||
    '2. Abra **Minha conta › Preferências de venda › Formas de entrega**.' || E'\n' ||
    '3. Ative o **Mercado Envios**. Se pedir endereço, veja [Qual endereço cadastrar](/ajuda/pos-venda/endereco-cadastro).' || E'\n' ||
    '4. Volte ao anúncio e marque **Mercado Envios** na parte de entrega. Anúncios antigos às vezes continuam "a combinar".' || E'\n\n' ||
    'Quando o anúncio passa a ter Mercado Envios, o aviso na Velo some sozinho. Pode levar algumas horas.' || E'\n\n' ||
    '## Não conseguiu?' || E'\n\n' ||
    'Fala com a gente pelo WhatsApp ou abra um ticket. Veja [Como falar com o suporte humano](/ajuda/conta-e-suporte/falar-com-suporte).' || E'\n\n' ||
    'Veja também [Problemas com a etiqueta](/ajuda/pos-venda/problemas-etiqueta).',
  updated_at = now()
WHERE slug = 'entrega-a-combinar';
