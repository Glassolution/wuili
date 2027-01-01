---
atualizado: 2027-01-01
fontes: [CLAUDE.md §7, AGENTS.md, supabase/functions/ml-*]
---
# Mercado Livre

> Investigação 03/12: `ml-publish` envia fotos aprovadas por URLs normalizadas em weserv, não diretamente pelas URLs do catálogo. Cinco originais do adaptador abriram HTTP 200, normalizadas retornaram 403 neste ambiente; cópias dos dois anúncios de teste já processadas no ML abriram HTTP 200. `picture_download_pending` transitório não prova falha definitiva; `waiting_for_patch` no GET não especificou correção. Terceiro teste com produto de anúncio cliente confirmado active também entrou em revisão após cinco minutos, fotos processadas. Causa de moderação não confirmada; nenhuma rotina alterada. Ver [[Atlas]] e [[Bugs conhecidos]].

Canal principal de venda. App ML: Client ID `5831446135077053`; redirect `https://nqzpoioxvbqavrtphtoa.supabase.co/functions/v1/ml-callback`. Há um **app novo do DevCenter**; tokens emitidos pelo app antigo falham no refresh.

## Conexão (OAuth)
`ml-connect` → ML → `ml-callback` grava em `user_integrations` (token, `ml_user_id`, `ml_nickname`) e limpa `refresh_failed_at`. Front: `src/lib/mercadoLivreOAuth.ts`, `mlConexao.ts`, `mlOauthRetorno.ts`.
- Refresh que falha com `invalid_grant` → marca token morto → [[Token ML morto não é renovado]].
- Apelido revisto a cada 7 dias por `ml-account-info`.

## Publicação → [[Publicação no Mercado Livre]]
`ml-publish` (limites do plano, conformidade, variações, categoria, dimensões). Mercado Envios: **não bloqueia** → [[ME2 não bloqueia publicação]].

## Vendas
Webhook `ml-orders-webhook-v2` só valida e enfileira; `ml-webhook-processor` (cron 1 min) processa → [[Webhook ML com fila]] → cria `dropship_orders` → [[Pedidos e dropshipping]].

## Sincronização
`ml-sync-stock` (estoque e aumento de custo da C7, preservando margem; preço recusado vira aviso, não pausa; só vendedor com plano → [[Fim da assinatura pausa os anúncios]]), `ml-sync-listings-status`, `ml-sync-orders`, `ml-retry-shipping-labels`.

Cron `ml-sync-stock-6h` (id 23, a cada hora no minuto 40). Cada rodada pega até 600 anúncios,
ordenados pela fila de prioridade de `supabase/functions/ml-sync-stock/priority.ts`:
1º pausar anúncio no ar com produto zerado/inativo · 2º custo da C7 subiu (sobe o preço na mesma
proporção; se o ML recusar, só avisa) · 3º reativar o que a Velo pausou quando o estoque voltou ·
4º nunca conferido ou conta que reconectou · 5º rotina de quantidade, do mais antigo.
Dentro do nível, quem está há mais tempo sem conferência vem primeiro. Custo que cai não mexe no
preço; anúncio pausado pelo próprio vendedor nunca é reativado pela Velo. A guarda cancela a rodada e
avisa os admins quando mais de 20% dos produtos **com anúncio no ar** aparecem zerados (`force` ignora).
Publicado em 01/12/2026 (commit `3d7c5772`); as primeiras rodadas pausam os anúncios sem estoque
e avisam cada vendedor.

**Conferido de verdade (01/01/2027, migration 0133):** a rodada lê o anúncio no ML e, com o interruptor
`c7_sync_state.corrigir_quantidade_ml` ligado (nasce **desligado**, migration 0134; só o dono liga), diminui a quantidade
que passa do estoque da C7. Nunca aumenta (`_shared/estoqueConferencia.ts`). Anúncio com variações pausa sem estoque, mas
não muda quantidade nem reativa (`ml_variacoes`): só parte dos produtos tem estoque real por variação na C7.
Simulação: `{ "dryRun": true, "limit": 5000 }` lê o ML de verdade e não grava nada.
`stock_synced_at` = conferido; quem não pôde ser conferido guarda `estoque_motivo`: `ml_desconectado`,
`sem_produto`, `fora_do_catalogo`, `ml_sem_token`, `ml_sem_acesso`, `ml_sem_resposta`, `ml_recusou`. Nenhum
motivo impede publicar. Anúncio sem ligação é procurado pelo título (`vendas_da_velo`) só para o estoque: a
ligação não é gravada porque o vendedor já tem outro anúncio do mesmo produto (índice único).

**Leitura em lote:** o ML desligou `GET /items?ids=` (410). Usar sempre `_shared/mlAnunciosEmLote.ts` (`/items/bulk`, 20 por
chamada, exige login, campos com prefixo `body.`). Anúncio fora do resultado = sem resposta, nunca encerrado. Falta trocar
em `assinatura-encerramento` (de propósito, 01/01/2027: pausaria 412 anúncios de 25 vendedores antes de o Pix ser resolvido).
`ml-sync-listings-status` avisa no máximo uma vez por vendedor a cada 24 h e lê só 1.000 anúncios por rodada, sem ordem.

**Crons desligados (01/01/2027, pela Lovable):** `ml-fix-shipping-hourly` (401 toda hora; repetia o `ml-fix-dimensions-hourly`,
a função `ml-fix-shipping-dimensions-batch` fica só para o admin) e `cj-tracking-sync` (410, CJ descontinuada).

## Cuidados
- Circuit breaker e cache: `ml_api_circuit`, `ml_api_cache`.
- `SELLER_SKU` do anúncio = código do catálogo (não é o SKU da C7) → [[Vínculo anúncio-catálogo]].
- `_shared/mlClient.ts`, `mlSellerToken.ts` antes de chamar a API direto.

Tabelas: [[Tabelas - Publicações ML]].
