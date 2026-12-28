---
fontes: [supabase/functions/_shared/categoriasVelo.ts, drizzle/migrations/0114_catalogo_categorias_ranking.sql, src/lib/ordemDoCatalogo.ts]
atualizado: 2026-12-28
---
# Categorias fixas e ordem do catálogo

**Decisão (dono, 28/12/2026):** a categoria é da Velo e diz o **tipo** do produto; a ordem padrão do catálogo vem de vendas reais dos vendedores da Velo. Nada de nota inventada.

## Categorias
- 23 nomes fixos em `CATEGORIAS_VELO` (`_shared/categoriasVelo.ts`). Não existem "Fora de Estoque" nem "Outros".
- Ordem da regra: título → `ml_category_id` → categoria da C7 → "Casa e Organização". Quem não foi decidido pelo título, ou briga com uma categoria específica da C7, sai como `duvidoso` (só para conferir; nada é bloqueado).
- `category` = nome da Velo; `c7_category` = nome cru da C7 (dá para voltar atrás); `etiqueta` = campanha da C7 (Natal, Copa do Mundo…), só guardada, ainda sem uso na tela; `category_regra` = versão da regra.
- Quem grava: a `c7-sync-catalogo` a cada rodada classifica quem está sem a versão atual (`{"modo":"categorias"}` faz só isso); "Criar produtos pela API" e o `scrape-c7drop` usam a mesma função.
- **Mudar uma regra:** editar `REGRAS`, somar 1 em `REGRA_CATEGORIAS`, rodar os testes e publicar as três funções. A sync reclassifica sozinha.
- Simulação de 28/12: 1.355 ativos, 1.353 decididos pelo título, 16 duvidosos.

## Nota (`ranking_score`)
Calculada por `recalcular_ranking_catalogo()`, todo dia às 06:10 de Brasília (cron `catalogo-ranking-diario`, só SQL). Números por produto em `catalogo_ranking` (só admin lê).

| Sinal | Peso |
|---|---|
| Vendas 30 dias | até 40 (15 vendas = máximo) |
| Vendas 90 dias | até 20 (30 = máximo) |
| Vendedores diferentes que venderam (90 d) | até 15 (10 = máximo) |
| Conversão: vendas ÷ (anúncios ativos + 10) | até 10 (20% = máximo) |
| Vendedores que publicaram em 30 dias | até 15 (60 = máximo) |
| Canceladas/reembolsadas (90 d, menos fraude) | até −15 |
| Produto criado há até 7 dias | +8 |
| Em alta no ML coletado há até 30 dias | até +0,009 (só desempata) |

- Escala log: a 1ª venda vale mais que a 15ª. O "+10" da conversão evita que 1 venda com 1 anúncio vire 100%.
- Sem estoque vai para o fim. Sem dado nenhum = 0.
- `trending_products_real` está parada desde 15/08/2026, então o desempate hoje vale zero.
- **O front pode subir antes da migration:** `comOrdemDoCatalogo` cai em `orders_count` se a coluna não existir.

## Vendas ligadas ao produto
- Das 9.329 vendas do ML em 90 dias, só ~598 são de anúncios publicados pela Velo. As outras ~8.720 são de anúncios que o vendedor já tinha: o `ml_item_id` não está em `user_publications`, e ligar por título ou foto seria chute. Não é falha de ligação.
- Corrigido em 28/12: o reconhecimento por SKU/título exigia `product_url`, então produto criado pela API (`c7-…`) nunca era ligado; e venda já ligada podia trocar de produto quando ele não tinha `product_url`. Vale em `ml-orders-webhook`, `ml-sync-orders` e `_shared/mlWebhookQueue.ts`.
- 44 vendas têm `seller_sku` igual a um SKU da C7 e seguem sem ligação (não foi decidido).

Ver: [[Catálogo]], [[C7Drop]], [[Vínculo anúncio-catálogo]].
