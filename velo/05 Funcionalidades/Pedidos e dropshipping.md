---
atualizado: 2027-01-01
fontes: [_shared/c7dropBotDispatch.ts, ml-retry-shipping-labels, src/pages/dashboard/OrdersPage.tsx]
---
# Pedidos e dropshipping

1. Venda no ML → webhook → fila → `dropship_orders` (via `c7dropBotDispatch.ts`) → [[Webhook ML com fila]] Só entra venda de produto da Velo → [[Só vendas da Velo]].
2. Sem vínculo com o catálogo → `catalogLink.ts` tenta resolver; sem SKU → `needs_manual_sku` → [[Vínculo anúncio-catálogo]]
3. Seller paga pela Velo: botão **Pagar** / Saldo Velo → [[Compra pela API da C7]]. O "Comprar no fornecedor" fica em "Outras opções", dentro do pedido (`OutrasOpcoesC7.tsx`), com o aviso do preço VIP; some quando a compra começa. Loja própria (aba Minha Loja) segue com o link: a API da C7 só aceita pedido de marketplace.
4. Etiqueta ML: `ml-retry-shipping-labels` grava `dropship_orders.etiqueta_ml_url`, que a compra pela API lê (`_shared/c7Envio.ts`). Por isso `dropship_orders` e `c7dropBotDispatch.ts` ficam.
- **Cancelamento no ML (01/01/2027):** fica em `orders.status`; a fila da compra não compra e a `c7-compras-cron` abre o reembolso se já comprou. `dropship_orders` só vira `cancelado` (`_shared/cancelamentoEtiqueta.ts`). As colunas `refund_*` dela nunca existiram no banco: não usar.
5. **Bot de compra removido (22/12/2026):** nunca comprou nada (os 10.087 `dropship_orders` seguem com `payment_status = pending`). Saíram a tela `/admin/automacao-bot` (o link leva à Carteira C7), o "Conectar conta C7 Drop" e o PIX do bot no vendedor, e as funções `dropship-worker`, `dropship-worker-control`, `dropship-request-c7drop-pix`, `dropship-confirm-c7drop-pix`, `dropship-request-payment-retry`, `dropship-expire-pending-payments`, `dropship-process-refunds`, `dropship-watch-pending-labels` e `c7drop-account`. As tabelas (`dropship_worker_*`, `c7drop_user_accounts`) e os dados ficam.
6. Envio no Mercado Livre ("Enviado", "Entregue", datas e código de rastreio, desde 20/12/2026): colunas `orders.shipment_status`, `shipment_substatus`, `date_ready_to_ship`, `date_shipped`, `date_delivered`, `shipment_checked_at`, expostas na `ml_orders_view`. Regra única em `_shared/mlShipmentTracking.ts`; quem grava: aviso de venda e aviso `shipments` (`mlWebhookQueue.ts`), `ml-sync-orders` e a conferência `ml-sync-shipments` (agendamento `ml-sync-shipments-15min`, 150 pedidos pagos dos últimos 60 dias por rodada). **Nunca muda `orders.status`**; a tela junta os dois em `src/lib/statusDoPedido.ts`. O tópico `shipments` precisa estar ativo no app do ML (DevCenter).
7. Rastreio (visitas): `/admin/rastreio`. Cancelamentos ML tratados (migration `20261017030000_fix_dropship_ml_cancellations`).

Telas: `/dashboard/pedidos`, `/dashboard/orders/:id` (`OrdersPage`, `OrderDetailPage`, `MobileOrdersView`).
Visual do desktop (29/11/2026, mesmo padrão de Publicações): sem painel próprio, direto na moldura da página (o dono achou o painel interno "uma moldura dentro de uma moldura"); cabeçalho da tabela é uma barra cinza arredondada, abas Mercado Livre / Minha Loja em segmento cinza e "N pedidos" à direita; tabela sem borda própria com cabeçalho `#FAFAFA` em letra normal, foto 56px (ícone se o link quebrar), status com ponto colorido, data curta ("24 jun. 2026"), "Comprar" azul sem relevo (cinza quando não há fornecedor vinculado). Em tela estreita a tabela rola para o lado dentro do painel. O celular (`MobileOrdersView`) não mudou.

Tabelas: [[Tabelas - Pedidos e dropshipping]]. Fornecedor: [[C7Drop]].
