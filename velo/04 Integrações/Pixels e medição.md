---
atualizado: 2026-12-30
fontes: [CLAUDE.md §11]
---
# Pixels e medição

Detalhes completos estão no `CLAUDE.md` §11 (não duplicar aqui).

- **TikTok** `src/lib/tiktokPixel.ts` (ID `DB63UB3C77UEG70QI8NG`): só `/`, `/vender`, `/login`, `/cadastro` e criação de conta. Cadastro também via servidor (`tiktok-events`, dedupe por `event_id` em `tiktok_events`); Purchase sai do `validapay-webhook`.
- **Meta** `src/lib/veloMetaPixel.ts`: dois pixels recebem todo evento do navegador (`VELO_META_PIXEL_IDS`), com o mesmo `eventID`: `1471185231740534` (PX Velo 2, BM 1) e `1055667737560092` (PX Velo BM 2, BM 2, desde 05/12, porque o BM 1 ainda não pode compartilhar pixel com outra empresa). Lead, CompleteRegistration, InitiateCheckout, Purchase (+ Subscribe). PageView em `/`, `/vender`, `/login`, `/cadastro`, `/checkout` e `/assinatura/confirmada`; `/vender` também manda `FunilVenderEtapa` e `FunilVenderVsl` (0/25/50/75/100% da VSL) por etapa ([[Landing e cadastro]]). Não mede em `localhost`, rede local e prévias da Lovable/Vercel (`hostDeTeste`, desde 30/12); para testar evento, use o site no ar. Usa `trackSingle` porque divide o `fbq` com os pixels dos sellers (`src/lib/metaPixel.ts`).
  - **Purchase** em `/assinatura/confirmada` usa `eventID` = `purchase_<sid>` (o `?sid=` que a ValidaPay devolve = `subscription_id`), o mesmo `event_id` do envio pelo `validapay-webhook`, para a Meta deduplicar. Sem `sid` não dispara (só `console.warn`). Antes de disparar, `src/lib/assinaturaPaga.ts` lê `subscriptions.status` do `sid` (RLS "Users can view own subscriptions"): só `active` dispara; `pending` tenta de 3 em 3 s por até 30 s; sid inexistente/de outra pessoa ou outro status não dispara e o checkout pendente continua guardado.
  - **Purchase pelo servidor** (`_shared/metaCapi.ts`, `trackMetaPurchaseTodosPixels`, chamado pelo `validapay-webhook`): vai aos dois pixels, cada um com o seu token (`META_CAPI_ACCESS_TOKEN` do BM 1, `META_CAPI_ACCESS_TOKEN_BM2` do BM 2). Sem o secret do BM 2 ele é pulado sem gravar. Mesmo `event_id` (`purchase_<sid>`) nos dois; em `meta_capi_events` a linha do BM 2 é `purchase_<sid>:bm2`. `meta-capi-test` aceita `{ "pixel": "bm2" }`. Manda o navegador da pessoa (`client_user_agent`, obrigatório para evento de site) lido da sessão mais recente em `user_sessions` (gravada pelo `ActivityTracker` para todo usuário logado); sem sessão, segue sem o campo. Ainda não manda o IP (`client_ip_address`, recomendado).
  - **Clique do anúncio** (`src/lib/veloMetaClique.ts`): em qualquer rota com `?fbclid=`, guarda em `localStorage.velo_meta_click` `{fbclid, fbp, fbc, captured_at}`; `_fbc` montado como `fb.1.<ms>.<fbclid>` quando o cookie falta ou é de outro clique. Na criação da conta (`concluirCadastroNoTikTok`, e-mail e Google) `salvarCliqueMetaNoPerfil` grava em `profiles.meta_fbclid/meta_fbc/meta_fbp/meta_click_captured_at`, só se houver clique e com filtro `meta_fbclid IS NULL` (não sobrescreve). Erro vira `console.warn`.
- **Utmify** `supabase/functions/utmify-backfill`: apenas admin, compras novas do Meta e sem renovações. O dry-run e o envio excluem qualquer pedido com evento `result='sent'`; `order_ids` pode limitar a execução a uma lista explícita. Em 29/11, commit `b4e496f0`, dry-run de dois dias e envio dos quatro pedidos elegíveis terminaram com HTTP 200 individual; `validapay-webhook` e `UTMIFY_ENABLED` não foram alterados.
- **Placeholders de UTM**: macro que o Meta não substituiu (`{{campaign.name}}`, `{campaign_name}`, `%7Bcampaign_name%7D`) vira `null` no payload (`safeUtm`, `supabase/functions/_shared/utmify.ts`) e é descartada na captura do site (`limparUtm`, `src/lib/signupFunnel.ts`). Os filtros de privacidade existentes (e-mail, CPF, telefone, IP, nomes) continuam iguais.
- **Funil** `src/lib/landingFunnel.ts` → `dataLayer`/`gtag`/`fbq`; GA4 via `VITE_GA_MEASUREMENT_ID`.
- Eventos próprios no banco: `landing_events`, `mobile_home_events`, `user_page_views` + RPCs `rpc_admin_*_funnel`.

Ver no admin: Vendas → Trackeamento → botão **Números** mostra origem das contas, campanhas e envios dos pixels ([[Painel admin]]).

Ver também: [[Landing e cadastro]].

## Utmify — implementada, ainda desligada
- Aviso separado de compras novas/reembolsos confirmados; não altera pixels nem pagamentos.
- `utmify_order_events` (migration 0074), RLS sem policies; só service role. Sem dados do comprador ou corpo de resposta no log.
- Token salvo; habilitação, modo teste e taxa ainda não configurados. Nenhum envio, backfill ou deploy nesta etapa.
- 23 testes Deno + 9 Vitest; pendências e limites em [[Avisos Utmify isolados]] e [[Próximos passos]].
