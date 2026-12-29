---
atualizado: 2026-12-29
fontes: [src/integrations/supabase/types.ts]
---
# Tabelas — Catálogo

- **`catalog_products`** — catálogo Velo, vindo **só** do scraping [[C7Drop]]. Colunas-chave: `title`, `cost_price`, `suggested_price`, `margin_percent`, `stock_quantity` (0 = nunca mostrar), `is_active`, `is_blocked`, `images`, `variants` (`variants[].sku` = SKU real na C7), `external_id` (slug na C7), `product_url`, `source`, categoria ML (`ml_category_id`, `ml_category_status`), conformidade (`ml_compliance_*`, `ml_vision_*`). Ligação com a API da C7 (drizzle `0093_c7_api_catalogo` + `0094_c7_sku_ligacao`): `c7drop_id` (id do site, ≠ id da API), `c7_sku` (SKU do produto na C7), `c7_product_id` (único), `c7_link_status` (`ligado`/`revisao`), `c7_link_method` (`gtin`/`sku`/`gtin_sku`/`manual`; `id`/`nome_preco` só por compatibilidade), `c7_linked_at`, `gtin`, `ncm`; `variants[].c7_variation_id` → [[C7Drop]].
- Sync pela API (drizzle `0095_c7_sync`): `c7_preco_revisao` (custo da API >30% diferente: não atualiza; aprovar com `"aprovar": true`), `c7_sincronizado_em`, `c7_ausente_desde` (sumiu da API → `is_active=false`).
- Categoria e ordem (drizzle `0114`): `category` (categoria da Velo), `c7_category`, `etiqueta`, `category_regra`, `ranking_score` → [[Categorias fixas e ordem do catálogo]].
- Drizzle `0118`: `c7_variacoes_ok` (ligação das variações confirmada pelo admin) → [[Ligação suspeita não compra pela API]].
- Drizzle `0117`: `catalog_products.c7_desligado_em` (admin desligou da C7: a sync não religa), **`ml_avaliacoes_itens`** e **`catalogo_avaliacoes`** (só service role) → [[Vendas e avaliações reais no cartão]].
- **`catalogo_ranking`** (drizzle `0114`) — posição, nota e números reais de cada produto C7, refeita uma vez por dia. RLS: só admin lê; só a função do banco escreve.
- **`c7_sync_state`** (drizzle `0093_c7_api_catalogo` + `0095_c7_sync`, 1 linha): cursor `atualizado_desde`, falhas seguidas, reserva (scraper) ligada, último sucesso/erro, último diagnóstico e token de uso único do diagnóstico. RLS: admin só lê, e por GRANT de coluna não vê o token (no front, listar colunas; `select('*')` falha); só service role grava.
- **`catalog_image_analysis_results`** — evidência append-only da análise de imagens (respostas brutas e falhas técnicas); gravar antes de avançar o lote → [[Validação de imagens do catálogo]]. (Criada em drizzle `0048`, pode não estar no `types.ts` local.)
- `category_mapping` — categoria → categoria ML.
- `collections`, `collection_products` — coleções curadas (`/colecoes`).
- `user_products` — produtos importados pelo usuário.
- `trending_products_real`/`_staging`/`_history` — "produtos em alta".
- `suppliers`, `supplier_products` — fornecedores/chat com fornecedores (pouco usado).
- `cj_token_cache` — **legada, não usar** → [[CJ Dropshipping descontinuada]].

Ver também: [[Catálogo]], [[Banco de dados]].
