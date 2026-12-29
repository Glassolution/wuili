---
fontes: [src/lib/numerosDoCatalogo.ts, src/hooks/useVendasReais.ts, src/hooks/useAvaliacoesMl.ts, src/components/dashboard/AvaliacaoMl.tsx, supabase/functions/avaliacoes-ml, supabase/functions/_shared/avaliacoesMl.ts, drizzle/migrations/0117_avaliacoes_ml_e_ligacao_c7.sql]
atualizado: 2026-12-29
---
# Vendas e avaliações reais no cartão

**Decisão (dono, 29/12/2026):** número só aparece se for real e passar do mínimo. Abaixo disso, nada. Nunca estimar.

- **Vendas:** a partir de 100, arredondadas para baixo em centenas ("100+", "200+"…, "1 mil+"). Mesma base da ordem do catálogo (`vendas_reais_do_catalogo`, não canceladas). Em 29/12 o campeão tinha 59: a linha não aparece em nenhum cartão por enquanto.
- **Avaliações:** "★ 4,6 (38 avaliações no Mercado Livre)" a partir de 5, no cartão e na ficha.

## De onde vêm as avaliações
- `avaliacoes-ml` (cron de 10 min, 250 anúncios por vez, 20 por leitura) lê `GET /reviews/item/{id}` dos anúncios ativos/pausados ligados por `user_publications.catalog_product_id`. Cada anúncio volta à fila depois de 20 h. 429 para na hora.
- **Nunca renova token**: só usa o que está válido há mais de 10 min do fim. Renovar aqui brigaria com as outras funções e poderia desconectar o vendedor. Token vencido = espera (em 29/12: 10.333 de 14.852 anúncios com token válido).
- `ml_avaliacoes_itens` (por anúncio) → `catalogo_avaliacoes_recalcular()` às 06:40 → `catalogo_avaliacoes` → RPC `avaliacoes_do_catalogo()` (só logado, só total ≥ 5). As duas tabelas são só do service role.
- Anúncios do catálogo do ML dividem as mesmas avaliações: `digital` identifica o conjunto e ele conta uma vez.
- Formato da resposta **não conferido contra uma resposta real** (a documentação do ML recusou a leitura). Formato inesperado grava `erro` e não mostra nada. Conferir `ml_avaliacoes_itens.erro` depois do primeiro dia.

## O que saiu
Estrelas e números inventados das lojas públicas, do editor e das páginas de venda (4,3 + posição, "1.234 avaliações", "10.000+ clientes", "Emily Johnson"), a seção de depoimentos da IA no `PreviewPage`, a nota antiga do Atlas e o filtro "Melhor avaliação" dos Produtos em alta. `rating`/`orders_count` de `catalog_products` são legado: não mostrar. Avaliações que o próprio lojista cadastra na loja continuam.
