---
fontes: [drizzle/migrations/0100_c7_carteira.sql, supabase/functions/c7-webhook, supabase/functions/_shared/c7Compra.ts, supabase/functions/_shared/c7Webhook.ts, supabase/functions/_shared/c7Api.ts]
atualizado: 2026-12-18
---
# Compra pela API da C7 (Etapa 2)

**Decisão (dono, 18/12/2026, plano aprovado):** o vendedor paga o pedido da C7 dentro da Velo, pelo botão **"Pagar"** na tela e no card do pedido (desktop e celular; nunca na sidebar). Substitui o "Comprar no fornecedor", que só aparece se a API estiver fora ou se algum item do envio não estiver ligado.

**Fluxo:** cotação (não cobra) → total (subtotal + FLEX). Saldo Velo cobre → paga com o saldo. Não cobre → PIX de recarga da carteira C7 no valor que falta (mínimo R$ 10; a sobra fica de troco no Saldo Velo). Confirmação pelo webhook `recarga.paga` (assinado) e, de reserva, pela consulta da recarga. Pago → `POST /pedidos` com `Idempotency-Key` fixa e a etiqueta do ML.

**Regras:**
- **Uma compra por envio do ML** (carrinho/pack = um envio, uma etiqueta, todos os itens). Chave `ml-envio-<shipment_id>` (sem envio: `ml-pack-<pack_id>`, senão `ml-pedido-<order_id>`); `Idempotency-Key` = `velo-<chave>`; `pedido_externo` = pack (ou a venda). A C7 recusa 2º pedido com o mesmo número (409 `pedido_ja_pago`): o carrinho conta como uma venda só para ela. Se o vendedor já comprou parte no site, a C7 pode não perceber: por isso a tela avisa "não compre no site da C7" e a compra confere o `dropship_orders` antes. 409 desconhecido = tratado como "já paga" (não cobra, não reembolsa sozinho; admin confere).
- Envio com item ligado e item não ligado: **não** mostra "Pagar" e não divide o pedido.
- A carteira da C7 é uma só: livro-caixa por vendedor (`c7_movimentos`), débito atômico (`c7_lancar`, trava a linha do saldo), pedidos um de cada vez (`c7_pegar_fila`), e antes de cada pedido o `GET /carteira` tem que cobrir a soma dos saldos. Dinheiro de um vendedor nunca paga o pedido de outro.
- FLEX pelo envio do ML (`self_service`), + R$ 15; depois do corte (14h seg–sex, 12h sáb) só avisa.
- **Compra só pelo clique** até o lançamento. Compra automática com saldo: Rodada 4.
- **Reembolso** por PIX da ValidaPay (`sendPixPayout`, chave de `profiles.pix_key`): tipo `pedido` (pedido pago que não saiu: adiantamento, a C7 deve à Velo até o saque manual) e tipo `saldo` (devolução do Saldo Velo, inclusive **a pedido do vendedor**). Com `reembolso_automatico = false` (padrão) tudo espera o admin. Ligado: automático com 3 travas (um por compra, valor ≤ o pago, exige chave Pix) e **teto diário** `reembolso_teto_diario` (padrão R$ 300); o que passar fica pendente para o admin.
- Fora por enquanto: taxa de R$ 2,50 e o limite diário de R$ 50.000 da chave.

**Rodadas:** 1) dinheiro (migration 0100, `c7Api` de escrita, `c7-webhook`) · 2) compra (`c7-compra`, `c7-compras-cron`, tela Pagar, devolução pelo WhatsApp (11) 94044-0067, endereço da C7 no FAQ e na IA) + teste real com `compra_api = 'admin'` · 3) admin (Carteira C7, reembolsos, saques, conferência diária) · 4) lançamento (`compra_api = 'todos'`, reembolso automático, `usar_preco_vip`, produtos novos pela API).

Ver: [[C7Drop]], [[Custo DROPSHIPPING até a Etapa 2]], [[Pedidos e dropshipping]], [[ValidaPay]].
