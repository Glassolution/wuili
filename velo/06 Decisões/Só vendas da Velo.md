---
fontes: [supabase/functions/_shared/vendaDaVelo.ts, supabase/functions/_shared/pedidosFora.ts, supabase/functions/pedidos-fora-velo, drizzle/migrations/0132_so_vendas_da_velo.sql, src/components/admin/PedidosForaVeloCard.tsx]
atualizado: 2026-12-31
---
# Só vendas da Velo

**Decisão (dono, 31/12/2026):** o vendedor pode ter outros negócios na mesma conta do ML. Venda que não é de produto da Velo não é guardada nem mostrada (das 65 vendas de 30/12, 64 eram de fora).

- **É da Velo** quando o anúncio está em `user_publications` **ou** o item é, com certeza, um produto da C7: SKU, código de barras ou título inteiro igual. Regra única no banco: `vendas_da_velo(jsonb)`.
- **Entrada** (`mlWebhookQueue.ts`, `ml-sync-orders`): `vendaDaVelo` decide antes de gravar. Banco ou ML sem resposta = `VendaSemResposta`, tenta de novo; **nunca descarta no escuro**. O "não" não é lembrado: anúncio ligado depois passa a entrar.
- **Vários itens:** ficam só os da Velo; `raw.velo_itens_de_fora` guarda a quantidade dos outros.
- **Telas e relatórios:** `ml_orders_view` só mostra `da_velo IS NOT FALSE`; admin, funil e relatórios filtram igual. Nulo = ainda não conferido, aparece.
- **Antigos:** cartão "Pedidos que não são da Velo" em `/admin/diagnosticos` (simula, depois apaga em lotes; sem volta). Nunca apaga pedido com compra na C7, reembolso ou dinheiro da Velo. Reembolsadas/em disputa no ML e títulos parecidos com os da C7 (≥ 0,7) ficam de fora por padrão.
- O faturamento mediano do `/vender` (`funil-numeros`) passa a contar só venda da Velo, por isso muda.
