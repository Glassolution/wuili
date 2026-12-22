---
atualizado: 2026-12-22
fontes: [src/integrations/supabase/types.ts, supabase/functions/_shared/c7dropBotDispatch.ts]
---
# Tabelas — Pedidos e dropshipping

- **`dropship_orders`** — pedido do ML com a etiqueta que a compra pela API lê (`c7Envio.ts`); antes era a fila do bot (removido 22/12/2026): pedido do ML (`ml_order_id`), comprador, endereço, `sku_c7drop`, `c7drop_product_url`, etiqueta ML (`etiqueta_ml_url`), Pix da C7 (`c7drop_pix_*`, 45 min, até 3 renovações), `payment_status`, `status`, rastreio, flags `needs_manual_sku`/`needs_shipping_label`.
- `dropship_order_events` — histórico do pedido.
- `dropship_worker_settings`/`_commands`/`_heartbeats`/`_alerts` — do bot removido; ficam só com o histórico (`_alerts` ainda recebe avisos de SKU sem ligação do webhook e do `ml-sync-orders`).
- `c7drop_user_accounts` — conta C7 por usuário do bot removido; sem uso, dados guardados.
- **`orders`** — pedidos (modelo anterior, com `cj_*` legado, `profit`, `fulfillment_status`). Verifique qual tabela a tela usa antes de mexer.
- **Compra pela API da C7 (0100):** `c7_compras` (uma por envio do ML), `c7_recargas`, `c7_saldos` (Saldo Velo), `c7_movimentos` (livro-caixa), `c7_reembolsos`, `c7_saques`, `c7_webhook_eventos`. Vendedor só lê as dele; só as functions gravam. `c7_compras.reserva_n` (0101) numera as reservas no livro-caixa → [[Compra pela API da C7]].
- `store_orders` — pedidos das lojas próprias → [[Lojas públicas e páginas de venda]].

Ver também: [[Pedidos e dropshipping]], [[C7Drop]].
