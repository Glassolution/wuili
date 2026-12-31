---
atualizado: 2026-12-31
fontes: [supabase/functions/]
---
# Edge Functions (mapa por domínio)

Pasta `supabase/functions/<nome>/index.ts`. Regras: `supabase/functions/AGENTS.md`. Helpers → [[Módulos compartilhados]].

## Mercado Livre → [[Mercado Livre]]
- Fim do plano: `assinatura-encerramento` (cron 10 min: avisa, pausa, desconecta, chama a volta) → [[Fim da assinatura pausa os anúncios]]
- Avaliações: `avaliacoes-ml` (cron 10 min, lê as avaliações dos anúncios em lotes; nunca renova token) → [[Vendas e avaliações reais no cartão]]
- Conta: `ml-connect`, `ml-callback` (salva token), `ml-account-info`, `ml-seller-status`, `ml-seller-readiness-refresh`, `ml-setup-webhook`
- Anúncios: `ml-publish`, `ml-update-listing`, `ml-delete-listing`, `ml-item-details`, `ml-search`, `ml-sync-listings-status`, `ml-sync-stock` (estoque e custo C7; pausa por preço recusado volta ao ar quando o custo deixa de estar acima do custo do anúncio; fila por prioridade em `priority.ts` → [[Mercado Livre]]), `auto-publish-pending`
- Pedidos: `ml-orders-webhook-v2` (ack rápido → fila), `ml-webhook-processor` (cron 1 min), `ml-orders-webhook` (antigo), `ml-sync-orders`, `ml-sync-shipments` (cron 15 min, situação do envio), `ml-retry-shipping-labels`, `ml-backfill-*`, `pedidos-fora-velo` (admin: simula e apaga vendas de fora → [[Só vendas da Velo]])
- Conformidade/ajustes: `ml-compliance-*`, `ml-catalog-*`, `ml-fix-*`, `ml-audit-variations`, `ml-variation-completion-preview` (admin, somente leitura, até 10 IDs), `ml-republish-legacy-shipping`, `cleanup-ml-duplicates`

## Pagamentos e assinatura → [[ValidaPay]]
`validapay-checkout`, `validapay-webhook`, `subscription-sync-self`, `expire-pending-charges`, `payments-reconcile` (cron 5 min), `validapay-cancel-sweep`, `validapay-refund-status`, `validapay-audit-subscriptions`, `validapay-diag`, `validapay-overdue-check` (**temporária**, nov/2026, apagar depois), `cancel-subscription`, `regularize-subscriptions`, `regularization-expire`, `lembrete-planos`, `migrate-subscriptions-to-validapay`

## Reembolso → [[Cancelamento e reembolso]]
`request-refund`, `refund-assistant` (IA do atendimento `/ajuda/reembolso`, nova, não publicada), `admin-refund-action`, `check-pending-refunds` (cron 30 min), `process-refund`, `admin-refund-post-cancel`, `admin-cancel-subscription`

## Pedidos/dropshipping → [[Pedidos e dropshipping]]
Bot de compra removido em 22/12/2026: `dropship-worker`, `dropship-worker-control`, `dropship-request-c7drop-pix`, `dropship-confirm-c7drop-pix`, `dropship-request-payment-retry`, `dropship-expire-pending-payments`, `dropship-process-refunds`, `dropship-watch-pending-labels` e `c7drop-account` saíram do código; em 23/12/2026 as nove funções publicadas foram apagadas, não havia cron correspondente e `dropship_worker_settings.enabled` foi desligado. Fica `ml-retry-shipping-labels` (etiqueta em `dropship_orders`, usada pela compra pela API).

## Catálogo → [[Catálogo]]
`catalog`, `scrape-c7drop`, `c7-api-diagnostico` (só leitura, admin/service role → [[C7Drop]]), `c7-ligacao-admin` (tela Ligação C7: lista os produtos em revisão com candidatos da API e grava a ligação `manual`, inteira ou por variação; busca ligados e desliga; só admin → [[C7Drop]]), `c7-compra` (botão Pagar do pedido: cotar, reserva no Saldo Velo e entra no lote de dia útil 11h/12h (`_shared/c7Lote.ts`), saldo a entrar, PIX de recarga, estado, devolução do Saldo Velo; `acesso` (se a compra pela API está liberada para o usuário, usado pelas telas) e `livro` (histórico do Saldo Velo); rodada 5: `recarregar`/`recarga_estado` (Colocar dinheiro), `preferencias` (Pagar automaticamente), `vendas` e `verificar_reembolso` (reembolso de venda até 48 h); vendedor logado → [[Compra pela API da C7]]), `c7-compras-cron` (fila que cria o pedido na C7 na hora do lote, confere a venda no ML antes, um por vez, a cada 1 min; acompanhamento a cada 30 min; `x-cron-secret` de `cron_tokens` `c7-compras-cron`), `c7-carteira-admin` (página Carteira C7; 24/12 (0110): colchão da Velo (0112: saldo da conta `colchao_user_id`, sem `aporte`), `adiantados`, `pagar_com_colchao`, sem `lista_caio`; conferência, interruptores, saldos, livro, reembolsos por PIX, saques; rodada 5: reembolsos de pedidos, modo de teste, checklist do lançamento, desligar bot, retirar não ligados (pausa os anúncios no ML, motivo `velo_fora_do_catalogo`); 21/12: `saques_semana`; 22/12 (0108): `publico` e `buscar_vendedor` (quem vê a compra pela API), teto diário fora; `c7-compras-cron` abre sozinho o reembolso de venda cancelada antes do envio, resumo diário às 20h e crédito automático com reembolso de venda. 22/12: `desfazer_retirada`; saque manual (`marcar_pago` com E2E, `marcar_nao_pago`, `validapay_retirar`; `pagar_saques_semana` e `enviar_reembolso` desligados); só admin; modo `conferir` pelo cron diário → [[Compra pela API da C7]]), `c7-webhook` (avisos da C7: `recarga.paga`/`recarga.estornada`; sem JWT, assinatura HMAC com `C7_WEBHOOK_SECRET` ou o segredo de uma chave extra de recarga `C7_WEBHOOK_SECRET_<n>` (ou o antigo `C7_WEBHOOK_SECRET_RECARGA_<n>`) → [[Compra pela API da C7]]), `c7-sync-catalogo` (sync do catálogo pela API da C7: a cada 10 min + completo diário; modo `criar` cria produtos novos `c7-<id>` com `criar_produtos_api`; cron com `x-cron-secret` de `cron_tokens` → [[C7Drop]]), `scrape-b2drop` (antigo), `get-curated-products`, `sync-trending-products`, `img-proxy`, `landing-stats`, `funil-numeros` (números de vendas do funil `/vender`, pública, só agregados; `crescimento` = bruto mês a mês e total desde o início; `?hoje=1` = vendido hoje, cache 1 min, sem uso na página)

## Suporte e IA → [[Suporte com IA]], [[Atlas]]
`support-assistant`, `support-chat`, `atlas-chat`, `atlas-search`, `chat`, `generate-*` (imagem, banner, personagem, página de vendas, relatório), `ai-page-create`, `ai-page-status`

## Admin → [[Painel admin]]
`admin-users`, `admin-user-*`, `admin-list-profiles`, `admin-overview`, `admin-wallet-finance`, `admin-pay-seller`, `admin-frete-check`, `admin-sandbox-subscription`, `admin-work-translate` (traduz uma nota do modo Work para pt/en/es pelo Lovable AI Gateway, `google/gemini-2.5-flash`; só admin; não grava nada; publicada pela Lovable em 12/12/2026, `verify_jwt = true`)

## Outros
E-mail: `send-*-email` → [[E-mail]] · Medição: `tiktok-events`, `utmify-backfill` → [[Pixels e medição]] · Afiliados: `create-referral`, `accept-referral` → [[Afiliados]] · Conta: `delete-account`, `auth-email-exists`, `get-user-details` · `mcp` (gerado de `src/lib/mcp/`) → [[MCP somente leitura]] · Legado: `cj-*`, `mp-*`, `stripe-webhook`, `aliexpress-*`, `shopify-*`, `tiktok-shop-*`, `create-checkout-session` → [[Integrações legadas]]
