---
atualizado: 2026-12-20
fontes: [supabase/functions/dropship-*, _shared/c7dropBotDispatch.ts]
---
# Pedidos e dropshipping

1. Venda no ML → webhook → fila → `dropship_orders` (via `c7dropBotDispatch.ts`) → [[Webhook ML com fila]]
2. Sem vínculo com o catálogo → `catalogLink.ts` tenta resolver; sem SKU → `needs_manual_sku` → [[Vínculo anúncio-catálogo]]
3. Seller paga o fornecedor: Pix gerado **pelo bot dentro do checkout da C7Drop** (`dropship-request-c7drop-pix` / `-confirm-`), não pela ValidaPay. Retentativa: `dropship-request-payment-retry`; expiração: `dropship-expire-pending-payments`.
4. Etiqueta ML: `ml-retry-shipping-labels`, `dropship-watch-pending-labels`.
5. Bot Node externo opera via `dropship-worker` (lista pedidos, recebe comandos/heartbeats). Controle no admin: `/admin/automacao-bot`.
6. Envio no Mercado Livre ("Enviado", "Entregue", datas e código de rastreio, desde 20/12/2026): colunas `orders.shipment_status`, `shipment_substatus`, `date_ready_to_ship`, `date_shipped`, `date_delivered`, `shipment_checked_at`, expostas na `ml_orders_view`. Regra única em `_shared/mlShipmentTracking.ts`; quem grava: aviso de venda e aviso `shipments` (`mlWebhookQueue.ts`), `ml-sync-orders` e a conferência `ml-sync-shipments` (agendamento `ml-sync-shipments-15min`, 150 pedidos pagos dos últimos 60 dias por rodada). **Nunca muda `orders.status`**; a tela junta os dois em `src/lib/statusDoPedido.ts`. O tópico `shipments` precisa estar ativo no app do ML (DevCenter).
7. Rastreio (visitas): `/admin/rastreio`. Cancelamentos ML tratados (migration `20261017030000_fix_dropship_ml_cancellations`).

Telas: `/dashboard/pedidos`, `/dashboard/orders/:id` (`OrdersPage`, `OrderDetailPage`, `MobileOrdersView`).
Visual do desktop (29/11/2026, mesmo padrão de Publicações): sem painel próprio, direto na moldura da página (o dono achou o painel interno "uma moldura dentro de uma moldura"); cabeçalho da tabela é uma barra cinza arredondada, abas Mercado Livre / Minha Loja em segmento cinza e "N pedidos" à direita; tabela sem borda própria com cabeçalho `#FAFAFA` em letra normal, foto 56px (ícone se o link quebrar), status com ponto colorido, data curta ("24 jun. 2026"), "Comprar" azul sem relevo (cinza quando não há fornecedor vinculado). Em tela estreita a tabela rola para o lado dentro do painel. O celular (`MobileOrdersView`) não mudou.

Tabelas: [[Tabelas - Pedidos e dropshipping]]. Fornecedor: [[C7Drop]].
