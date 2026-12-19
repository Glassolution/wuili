---
fontes: [drizzle/migrations/0099_0100_c7_carteira.sql, drizzle/migrations/0101_c7_compra_fila.sql, supabase/functions/c7-webhook, supabase/functions/c7-compra, supabase/functions/c7-compras-cron, supabase/functions/c7-carteira-admin, drizzle/migrations/0102_c7_carteira_admin.sql, src/pages/admin/AdminC7WalletPage.tsx, src/components/dashboard/compraC7, supabase/functions/_shared/c7Envio.ts, supabase/functions/_shared/c7CompraBanco.ts, supabase/functions/_shared/c7Compra.ts, supabase/functions/_shared/c7Webhook.ts, supabase/functions/_shared/c7Api.ts, supabase/functions/_shared/c7FluxoApi.ts, drizzle/rodada4/c7_faq_fluxo_api.sql]
atualizado: 2026-12-19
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

## Como funciona (rodada 2)
- **`c7-compra`** (vendedor logado): `lista` (quais vendas mostram "Pagar"), `cotar` (cotação da C7, não cobra), `pagar` (confere a venda no ML, cota de novo; total mudou → mostra o novo; saldo cobre → fila; senão PIX de recarga do que falta, mínimo R$ 10, sobra vira Saldo Velo), `estado` (a janela consulta a cada 4 s; consulta a recarga na C7 se o webhook atrasar), `devolver_saldo` (pede o Saldo Velo de volta por PIX; fica pendente para o admin).
- **`c7-compras-cron`** `fila` (1 min, um pedido de cada vez): confere a venda no ML → carteira da C7 ≥ soma dos Saldos Velo e dentro do limite → reserva o total no Saldo Velo do vendedor (ref `<compra>:<n>`, coluna `reserva_n` da 0101) → `POST /pedidos` com a chave fixa. Recusa sem estoque → a reserva volta e abre devolução por PIX. 409 de venda já paga → `ja_paga_fora` + aviso. Sem saldo/limite na C7 → a fila para e avisa. `acompanhar` (30 min): status, etiqueta e rastreio; cancelado/estornado na C7 → reembolso `pedido` pendente.
- **Tela:** lista (desktop e celular) troca o "Comprar" por "Pagar" quando o envio todo está ligado; tela do pedido tem o bloco "Compra na C7" (Pagar, estado, rastreio, Saldo Velo, devolução pelo WhatsApp com mensagem pronta). Janela: modal no desktop, folha de baixo no celular. `?pagar=1` abre a janela.
- **Fora do ar:** `compra_api = 'desligada'` ou a sync com 3 falhas seguidas (`reserva_ativa`) → volta o "Comprar no fornecedor" (compra já começada continua visível).
- **Endereço:** FAQ `endereco-cadastro` (0101) e a IA do suporte dizem o endereço da C7 com o nome do vendedor, envio e devolução; na Shopee, não marcar como padrão.

## Admin: Carteira C7 (rodada 3)
- Página `/admin/carteira-c7` (Financeiro; Mais no celular), função `c7-carteira-admin` (só admin). Abas: Resumo (conferência e interruptores, tudo com confirmação), Reembolsos, Saldos, Livro-caixa (busca e filtro por tipo), Saques.
- **Conferência:** carteira da C7 (GET /carteira) × soma dos Saldos Velo; "em pedidos" = reservado em compras 'enviando'; "C7 deve à Velo" = adiantado − sacado; "sobra sem explicação" = diferença − em pedidos − C7 deve. Cron diário (modo `conferir`, padrão autenticado da Lovable) grava em `c7_sync_state.conferencia` e avisa os admins se a carteira ficar menor.
- **Reembolso por PIX** em 3 funções do banco (0102), cada uma trava a linha: `c7_reembolso_iniciar` (pendente/falhou → enviando; exige chave Pix; pedido: valor ≤ o pago na C7; saldo: valor fixo) → `sendPixPayout` com `externalReference = c7reemb_<id>` → `c7_reembolso_concluir` (enviado; no tipo pedido lança pedido_volta + devolucao_pix, que se anulam) ou falhou. `c7_reembolso_recusar`: devolução de saldo volta ao Saldo Velo (devolucao_volta).
- PIX sem resposta (rede/5xx/409) fica "Sem confirmação": nunca reenvia sozinho; o admin confere na ValidaPay e marca enviado ou não saiu. 4xx = falhou (nada saiu).
- Sem chave Pix: continua pendente e o vendedor recebe aviso (no máximo 1 por reembolso a cada 24 h).
- "Devolver" na aba Saldos: abre a devolução do Saldo Velo (valor ≤ saldo) e já manda o PIX. O pedido de devolução do vendedor (c7-compra `devolver_saldo`) aparece em Reembolsos com "Pedido pelo vendedor".
- Saques da C7: só registro (data, valor, observação); relatório adiantado / sacado / pendente.

## Preparo da Rodada 4: sem restos do fluxo antigo (19/12)
- Tudo atrás da liberação **por usuário**: `c7-compra` ação `acesso` → `ativo` (compra_api 'todos', ou 'admin' para admin) e `liberado` (e a API no ar). Front: `useAcessoC7` / `produtoPelaApi` em `compraC7.ts`. Com compra_api desligada nada muda; qualquer falha da chamada vale como "não".
- Com `liberado` e produto ligado (`c7_link_status = 'ligado'`) some o "Ver no fornecedor": Catálogo (detalhe, mobile e desktop, e o toast de "sem link"), Publicações (menu) e Tilo (`fornecedorUrl` vazio). Produto não ligado continua com o link.
- Pedidos: com `liberado`, some o "Conectar conta C7 Drop" (banner, modais e o cartão "Fornecedor" do celular). Cartão **Saldo Velo** no topo (desktop e celular; só com `ativo`): saldo, histórico (`c7-compra` `livro`, de `c7_movimentos`) e "Pedir devolução por PIX" (confirma antes; sem chave Pix abre o cadastro; vai para o admin aprovar).
- **Na Rodada 4, antes de `compra_api = todos`: desligar o bot de compra.** Com a API liberada, Pedidos esconde a conta C7 Drop, que o bot ainda usaria nos pedidos mistos.
- **Loja própria fica no fluxo antigo** (decisão do dono, 19/12): a API da C7 só aceita pedido de marketplace (ML/Shopee/Magalu/Amazon) com a etiqueta dele; pedido da loja não tem etiqueta.
- IAs: `support-assistant` (pós-venda, perguntas de envio, motivo `reembolso_fornecedora` e a resposta fixa dele) e `atlas-chat` (passo 5 da primeira venda, reputação e o "falta" de `ver_pedido`/`listar_pedidos`) têm os dois textos e escolhem por `fluxoApiLiberado` (`_shared/c7FluxoApi.ts`): podem ser publicadas a qualquer hora e trocam sozinhas na Rodada 4.
- FAQ: `drizzle/rodada4/c7_faq_fluxo_api.sql` (14 artigos: pós-venda, frete, dados do comprador, sem dinheiro, rastreio, defeito, custos, checklist, reembolso, pagar antes, etiqueta, sem produto, quem entrega, como a Velo funciona). **Fora de drizzle/migrations de propósito**: só vai para lá, com o próximo número, no dia da Rodada 4. O guia de Pedidos (`GuiaPosVenda`) lê `pos-venda-fluxo` e troca junto.

**Rodadas:** 1) dinheiro (migration 0100, `c7Api` de escrita, `c7-webhook`) · 2) compra (`c7-compra`, `c7-compras-cron`, tela Pagar, devolução pelo WhatsApp (11) 94044-0067, endereço da C7 no FAQ e na IA) + teste real com `compra_api = 'admin'` · 3) admin (Carteira C7, reembolsos, saques, conferência diária) · 4) lançamento (`compra_api = 'todos'`, reembolso automático, `usar_preco_vip`, produtos novos pela API).

Ver: [[C7Drop]], [[Custo DROPSHIPPING até a Etapa 2]], [[Pedidos e dropshipping]], [[ValidaPay]].
