---
atualizado: 2027-01-02
---

> **01/12/2026: Velo v2 publicada na `main`** (merge `e48529605`, pedido do dono). A v2 ficou como base, então a volta da main para `d3129bb` (Lucas, 29/11) **não** vale mais; por cima entraram tudo o que a main ganhou depois (Utmify, `visitor_origins`/origem entre navegadores, conferência de anúncios, prévia de variações, 1ª compra no webhook) e as escolhas da volta (contato nos reembolsos, opções da fornecedora, guia pós-venda, Ver tutorial). Falta no Supabase: publicar as functions da v2 (`validapay-checkout`, `funil-numeros --no-verify-jwt`, `atlas-search`, `atlas-chat`, `support-chat`, `support-assistant`, `generate-product-image`, `generate-store-banner`, `ml-publish`, `admin-sandbox-subscription`), conferir os preços da ValidaPay (`VALIDAPAY_PRICE_BASE` = R$ 49,90, `VALIDAPAY_PRICE_PRO` = R$ 89,90; o voucher de 44,4939% só dá R$ 49,90 em cima de R$ 89,90) e as URLs de retorno do Auth.
# Próximos passos

## Fotos no Tilo — 02/01/2027
- [x] Bucket privado e migration 0135, somente atlas-chat publicada; 103 testes e duas chamadas reais com print passaram → [[Atlas]].
- [ ] Dono publicar o frontend externo e conferir upload autenticado ponta a ponta; src não alterado nesta entrega.


## Aprovação parcial de pagamentos — 02/01/2027
- [x] Patch separado autorizado e SHA-1 conferido; quatro testes e deno check em cópia isolada passaram.
- [x] Publicar somente payments-reconcile: backup remoto dispensado por Felipe; reversão pelo commit d33aef28158159c983c960b8241b0ea31a00d143, verify_jwt=false. Patch exato aprovado, quatro testes e deno check passaram; deploy em 02/01/2027 às 13:18 UTC. POST sem Authorization/x-internal-cron: 401 com {"error":"Não autorizado"}.
- [x] Duas próximas execuções automáticas confirmadas em 13:19:01.321 e 13:20:03.340 UTC: POST 200, seis contadores zerados e nenhum erro novo. Commit publicado bef143fb9824451f7f98c8391694944288eca664. Sem chamadas autenticadas manuais nem pagamento de teste.
- [x] Recontar às 13:10 UTC: 1 evento de pagamento repetido com evidência PAID, 0 com assinatura mensal local; notificações de cancelamento excluídas. Sem acesso e validade não mensuráveis; sem correção de dados.
- [x] Revisar oferta desligada no patch automático: corpos completos idênticos, configuração ilegível desliga sem derrubar Pix/cartão, operação existente impede nova cobrança; retry e sync-self legados mantidos. 176 testes passaram; revisão independente em past_due corrigida e comparada com a base.
- [ ] Pix Automático, SQL e limite de 10 dias continuam sem aprovação; nenhuma implantação automática.

## Pix Automático — preparação revisada, NÃO aprovado
- [x] Corrigir os dez itens da revisão do dono; entregar dois patches (reconciliação independente + automático por cima), SQL local, relatório/ordem/reversão e testes. 182 testes finais passaram; 41 casos também passaram na base e 4 apenas com o patch independente. Ver [[Assinatura e checkout]].
- [x] Remover PUT para buscar fatura, devolver link/plano da sessão aberta, normalizar status e limpar pendências com paginação sem liberar operações incertas.
- [ ] Confirmar sandbox, primeiro QR, régua/revogação no banco e URL de adesão com ValidaPay; dono não tem credenciais de sandbox.
- [ ] Confirmar se existe encerramento de sessão e recuperação de fatura SOMENTE por leitura; sem confirmação, manter sessão/link original e suporte.
- [ ] Confirmar Utmify e alinhar visual com Claude; textos atuais de src não mudam nesta revisão.
- [ ] Aprovar a política de acesso: teto de 10 dias NÃO aprovado; não implantar SQL/patch até decisão e aprovação nova.
- [x] Felipe confirmou git apply --check fora deste ambiente, separado → automático. Reaplicação isolada/dry-run/bytes conferidos aqui. Nada publicado/aplicado em produção.

## Painel só com plano pago (desfeito em 01/01/2027) → [[Painel só com plano pago]]
- [x] Publicar no site a volta do painel aberto (01/01/2027).
- [ ] Decidir se o Tilo e a IA voltam a ter uma amostra para quem está sem plano (hoje o servidor responde 402); se sim, prompt para a Lovable.
- [x] (02/01/2027) A lousa passa a contar todas as telas: `0136_lousa_todas_as_telas` aplicada → [[Painel admin]].
- [ ] Abrir a lousa com a conta de administrador em 7 e 90 dias e conferir os números (a Lovable mediu pelo mesmo cálculo, sem sessão de admin).
- [x] (02/01/2027) **Plano vencido volta a conseguir pagar:** `validapay-checkout` publicada pela Lovable em 02/01 às 00:51 de Brasília → [[Assinatura e checkout]].
- [ ] (02/01/2027) **Pix Automático (cobrança mensal sozinha):** pedido do dono; prompt da etapa 1 entregue para a Lovable, nada aplicado. A ValidaPay aceita `pix_automatico` na mesma `checkout-sessions` (conta PJ, mínimo R$ 4,99) e troca o meio de quem já assina em `PUT /v1/subscriptions/:id/payment-method`. Sem ajuste, o webhook gravaria `pix_automatico` como `pix` e a `assinatura_situacao` encerraria o plano. Depois do servidor: avisos e botão "Ativar renovação automática" no app → [[Assinatura e checkout]].
- [ ] Depois de 03/01/2027 às 00:51: pedir à Lovable as contagens de 24 h (vencidos que tentaram, abriram, pagaram e foram bloqueados, por motivo) e conferir se o plano de quem pagou ficou ativo.
- [ ] Avisar quem venceu em dezembro que já dá para pagar de novo (texto e envio dependem do dono).
- [ ] (01/01/2027) **Decidir o acesso das 138 contas antigas vencidas:** pela regra de legado seguem com acesso só pelo status; só 10 entraram nos últimos 30 dias. Nada foi cortado.
- [ ] Lista "Cobrança dupla" em Reembolsos: etapa separada da correção do checkout.
- [x] `payments-reconcile`: correção separada da renovação paga reprocessada publicada em 02/01/2027 às 13:18 UTC; acompanhamento das duas rodadas acima.
- [ ] Fazer um pagamento real de ponta a ponta: produto → Publicar → planos → ValidaPay → volta ao mesmo produto.
- [ ] `chat` e `aliexpress-products` não conferem login no `index.ts`: ver se dá para chamar sem conta.

## Publicação no ML (29/12) → [[Publicação no Mercado Livre]]
- [ ] Aplicar a 0121 e publicar as funções; em 1 dia conferir `ml_dimension_fixes` dos 55 anúncios sem medidas de vendedor conectado e o `pausa_erro` dos 4 sem estoque que o ML não deixou pausar.
- [ ] `ml-sync-listings-status` lê só as primeiras 1.000 publicações de cada rodada (limite do banco): decidir se passa a percorrer todas, sabendo que isso gera muitos avisos de "Produto pausado" de uma vez.
- [ ] Um dia depois de publicar a `auto-publish-pending`: conferir quantos da fila da conta saíram, quantos viraram `needs_review` e se algum vendedor sem plano recebeu aviso (não pode).
- [ ] Aplicar a 0120 e publicar `ml-publish` e `auto-publish-pending`; em 1 dia conferir se a fila de fotos esvaziou e se `IMAGE_COMPLIANCE_UNAVAILABLE` caiu.
- [ ] Confirmar numa publicação real (vendedor `0d8d13ae`) as medidas separadas e uma foto criada com Gemini.

## Aplicativo de celular (25/12) → [[Aplicativo de celular]]
- [x] (25/12) Visual novo (molde do Walmart) aberto no simulador do iPhone com conta real: Início, Catálogo, Pedidos, detalhe e Notificações.
- [ ] Conferir com conta real: aplicar filtros e aba Minha loja.
- [ ] Decidir se o chat do Tilo entra no app.
- [ ] Compilar e abrir no Android (só o iPhone foi testado).
- [ ] Criar um repositório Git para `velo_app/` (hoje só existe neste Mac).
- [ ] Dono: pagar as licenças da Apple e do Google antes de enviar às lojas.

## Catálogo pela API da C7 (18/12) → [[C7Drop]]
- [ ] (29/12) Conferir em Admin › Ligação C7 as 12 ligações com aumento >60% e os produtos com variações no mesmo item da C7 (29 com estoque): até lá não compram pela API → [[Ligação suspeita não compra pela API]].
- [ ] (29/12) Depois de publicar a `c7-ligacao-admin`: conferir as sugestões reais (aqui só houve ensaio com a lista pública da C7) e perguntar à C7 se a WS-887 vai em cor sortida ou só preta.
- [ ] (29/12) Depois de publicar a `c7-sync-catalogo`: conferir `variacoes_religadas` e `variacoes_sem_opcao_na_api` no `ultimo_resumo` e os 88 anúncios de produto zerado → [[Bugs conhecidos]].
- [ ] (29/12) Depois de 1 dia da `avaliacoes-ml`: conferir `ml_avaliacoes_itens.erro` → [[Vendas e avaliações reais no cartão]].
- [x] (18/12) Rodada A, 1ª volta: migration aplicada (`0093_c7_api_catalogo`), scraper gravou `c7drop_id` em 1.398 e `gtin` em 1.289 produtos. Ligação por id = 0: os ids da C7 Drop e da API são diferentes.
- [x] (18/12) Rodada A, 2ª volta: 1.163 ligados (gtin 763, gtin_sku 380, sku 20), 235 em revisão, 0 duplicados; ids diferentes, SKU/GTIN iguais, preço da API = faixa GRUPO_VIP; 66 produtos com custo >30% diferente.
- [ ] Rodada B (código pronto em 18/12): Lovable aplicar `0095_c7_sync`, publicar `c7-sync-catalogo`, `ml-sync-stock` e `scrape-c7drop`, criar os crons (10 min e completo diário). Conferir o `ultimo_resumo` da 1ª rodada completa (liga os 1.163 e manda ~66 custos para revisão).
- [ ] Depois da 1ª semana: conferir se a hipótese do prazo do `ml-sync-stock` (contava só depois de carregar os anúncios) explica os 90% sem conferência há mais de 7 dias.
- [ ] Tela admin para revisar custos >30% (hoje é por SQL, pedindo à Lovable).
- [ ] Rodada C: Lovable aplicar a 0097, publicar e rodar `c7-sync-catalogo` `{"modo":"fotos"}` (esperado ~84 ligados) e agendar o cron diário dele. Os que sobrarem dos 235: ligar à mão em **Catálogo → Ligação C7** (`/admin/catalogo-c7`).
- [ ] Se o diagnóstico de fotos for bom: decidir se a sync passa a ligar sozinha por foto + nome (precisaria do método `foto` no CHECK de `c7_link_method`) ou se fica só como sugestão na tela.
- [ ] **Ligação por variação** (código pronto em 18/12): Lovable aplicar a 0098, publicar `c7-sync-catalogo`, `c7-ligacao-admin` e `c7-api-diagnostico` e rodar o modo "fotos" (liga por variação os sem disputa). Depois, na tela **Ligação C7**: Cabo HDMI e Ponteira de Estrela na aba "Escolher por variação"; conferir SanDisk, brush pen, caneta que apaga, kit álbum etc. na aba "Ligados" → [[C7Drop]].
- [ ] **API como fonte de produtos novos**: decidido em 18/12 fazer **junto com a Etapa 2** e com o `usar_preco_vip` (até lá o produto só da API não tem link de compra na C7 Drop). `external_id` = `c7-<id da API>`; mesmas checagens do scraper; categoria e marca pelo título quando a API não traz (marca vem vazia); depois o scraper fica só de reserva → [[Custo DROPSHIPPING até a Etapa 2]].
- [ ] **Etapa 2, compra pela API** → [[Compra pela API da C7]]. Rodadas 1 e 2 no ar (18/12). Rodada 3 (código pronto em 18/12): Lovable aplicar a 0102, publicar `c7-carteira-admin` e criar o cron diário `c7-carteira-conferencia`. Falta: teste real com `compra_api = 'admin'` (precisa de uma venda do dono), depois rodada 4 (lançamento). Pendente: devolução ML com código diário (resolver na primeira devolução real).
- [ ] (19/12) Preparo da Rodada 4 pronto: Lovable publicar `c7-compra`, `support-assistant` e `atlas-chat` (podem ir já; só mudam para quem tem a API liberada). **Na Rodada 4:** mover `drizzle/rodada4/c7_faq_fluxo_api.sql` para `drizzle/migrations` com o próximo número e aplicar (14 artigos). **Antes de `compra_api = todos`: desligar o bot de compra** (Admin → Bot de compra), porque com a API liberada Pedidos esconde a conta C7 Drop que o bot usa nos pedidos mistos. Loja própria continua no fluxo antigo (decisão do dono, 19/12) → [[Compra pela API da C7]].
- [ ] (19/12) **Rodada 5** pronta no código (carteira do vendedor, pagar automaticamente, reembolso de venda 48 h, modo de teste, aba Lançamento): Lovable aplicar a migration `0103_c7_carteira_vendedor` (vai renumerar) e publicar `c7-compra`, `c7-compras-cron`, `c7-webhook`, `c7-carteira-admin`, `c7-sync-catalogo`, `scrape-c7drop`. Depois seguir o checklist da aba **Lançamento** da Carteira C7. Pendentes: criar produtos **com variação** pela API (ficam de fora nesta etapa) e rodar o modo `criar` sozinho no completo diário → [[Compra pela API da C7]].
- [ ] Ligar `c7_sync_state.usar_preco_vip` só quando a Etapa 2 (pagar dentro da Velo) estiver pronta → [[Custo DROPSHIPPING até a Etapa 2]].
- [x] (20/12) **Ajuste final do reembolso** aplicado pela Lovable como `0103_0104_c7_lote_creditos`.
- [ ] (28/12) **Colchão = saldo do dono (0112), marca no título e pergunta do reembolso:** Lovable aplicar a 0112 e depois publicar as funções. Lojistas com anúncio já no ar e a marca do aparelho no começo: decidir se a Velo avisa (36 anúncios em 28/12) → [[Publicação no Mercado Livre]].
- [ ] (24/12) **Colchão da Velo (0110)** pronto no código: Lovable aplicar `0110_c7_colchao` e publicar `c7-webhook`, `c7-compra`, `c7-compras-cron`, `c7-carteira-admin`, `support-assistant`, `atlas-chat`. Dono: decidir sobre `reembolso_automatico`; uma vez por mês, mandar os Adiantados da Velo à C7 → [[Compra pela API da C7]].
- [ ] (22/12) **0108 (público da compra, reembolso sem teto, auditoria):** migration aplicada pela Lovable como `0108_0108_c7_publico_reembolso`; falta confirmar a publicação de `c7-carteira-admin`, `c7-compra`, `c7-compras-cron`, `support-assistant`, `atlas-chat` → [[Compra pela API da C7]].
- [ ] (22/12) **Bot de compra removido:** pedir à Lovable para tirar os crons e apagar as 9 funções do bot (`dropship-worker` e cia., `c7drop-account`) e publicar `c7-carteira-admin`; tabelas e dados ficam → [[Pedidos e dropshipping]].
- [ ] (22/12) **Lançamento da compra pela API (Rodada 4):** véspera: Lovable publicar `c7-carteira-admin`, `support-assistant`, `atlas-chat`. No dia, seguir [[Roteiro do lançamento da compra pela API]] (FAQ só no dia, logo antes de marcar os três planos em Quem vê a compra pela API). `reembolso_automatico` fica desligado até decisão do dono → [[Compra pela API da C7]].
- [ ] (22/12) **Saque manual + travas + automações** pronto no código: Lovable aplicar `0107_c7_saque_manual` e publicar `c7-carteira-admin`, `c7-compra`, `c7-compras-cron`. Dono: (opcional) secret `VALIDAPAY_SAQUE_CHAVE_PIX` com a chave Pix da conta bancária da Velo; ligar `reembolso_automatico` e "C7 creditou automático" só quando quiser (antes, marcar à mão os créditos já feitos) → [[Compra pela API da C7]].
- [ ] (22/12) **Saque em saque + PIX certo da ValidaPay** pronto no código: Lovable aplicar `0106_c7_saque_em_saque` (devolve sozinho os R$ 10 do teste) e publicar `c7-carteira-admin`, `c7-compras-cron`, `c7-compra`. Dono: na ValidaPay (Integração → API) dar o escopo **wallet/write** à credencial (ou criar outra e trocar `VALIDAPAY_CLIENT_ID`/`SECRET`) e perguntar ao suporte sobre PIX para **terceiros** (o saque só vai para chave da mesma titularidade) e o limite diário. Depois: trocar o `sendPixPayout` dos afiliados (`admin-pay-seller`) para `sacarPix` → [[ValidaPay]].
- [ ] (21/12) **Antes do lançamento** pronto no código (rodízio de chaves de recarga, pausa dos anúncios fora do catálogo, saque semanal, textos miúdos): Lovable aplicar `0105_c7_chaves_saque` e publicar `c7-compra`, `c7-compras-cron`, `c7-webhook`, `c7-carteira-admin`, `ml-sync-stock`, `scrape-c7drop`, `support-assistant`, `atlas-chat`. Dono: criar as chaves extras no painel da C7 e cadastrar `C7_API_KEY_2..5` (feito em 21/12) + `C7_WEBHOOK_SECRET_2..5`. Pagar os saques toda sexta em **Saques e PIX** → [[Compra pela API da C7]].
- [ ] Depois do ajuste final: **reuso da unidade guardada na C7** (vender de novo o produto devolvido sem defeito antes dos 60 dias) → [[Compra pela API da C7]].
- [ ] O scraper grava a variação falsa de faixa ("Compra: Atacado…") quando a C7 cadastra assim; conferir se isso chega ao ML como variação.

## Fotos principais e títulos variados (09/12)
- [ ] Publicar somente `ml-publish` e `chat` após autorização explícita; migration 0083 já aplicada e testes locais passaram. Nenhuma geração paga real nem anúncio foi feito.
- [ ] Na primeira publicação real elegível, conferir no log o modelo, créditos, reutilização em nova tentativa e aprovação visual da foto antes de ampliar; não repetir resultado incerto.

## Pixel da Meta no BM 2 (05/12)
- [x] (05/12/2026, feito: secret salvo, commit `7fb745ef`, deploy confirmado pela Lovable) Salvar o secret `META_CAPI_ACCESS_TOKEN_BM2` (token gerado no PX Velo BM 2) pela Lovable, publicar o código na `main` e reimplantar `validapay-webhook` e `meta-capi-test` pela Lovable. Sem isso o BM 2 recebe o Purchase só pelo navegador. Ver [[Pixels e medição]].
- [ ] (30/12/2026, código na `main`: `client_user_agent` lido de `user_sessions`) Falta o deploy de `validapay-webhook` e `meta-capi-test` pela Lovable. Depois, conferir em ~1 semana se a nota da Compra no PX Velo BM 2 subiu de 4,8/10. Ver [[Pixels e medição]].

## Fluxo da página de vendas no Rastreio (03/12)
- [x] (03/12/2026, feito) Lovable liberar `vender_etapa`, `vender_vsl` e `vender_plano` na lista de eventos da `rpc_signup_track` (sem isso a aba "Página de vendas" fica zerada).
- [ ] Depois de ~1 semana no ar (30+ pessoas por tela), revisar as telas marcadas "candidata a sair" e testar o funil sem elas.

## Tilo agente geral sem reativação (03/12)
- [x] Publicar retirada de reativar_anuncio, bloquear cards antigos e cancelar duas propostas pending do teste sem executar. Liberar TILO_AGENTE=1 somente depois; 65 testes locais passaram.
- [x] Conferir retorno ao antigo com flag ausente e orientação Vendas > Anúncios com agente ligado, sem card nem alteração ML.
- [ ] Auditoria das primeiras 24h, de 03/12 04:37 a 04/12 04:37 UTC: conversas distintas, pausas/preços/encerramentos confirmados, incertos, erros e respostas >3 frases. Logs sanitizados adicionados; contagem de frases aproximada. Assistente não acompanha continuamente fora do turno; falta observador persistente/alerta ou novo turno para relatório e reação fora da conversa. Não afirmar monitoramento automático existente.
- [ ] Se aparecer execução sem confirmação ou em outra conta, desligar TILO_AGENTE imediatamente e avisar Felipe; sem incidente observado na conferência inicial.
- [ ] Reativação desligada por decisão do dono. Para religar, falta teste autorizado em anúncio com produto ativo do catálogo e mensagem que explique motivo real em vez de “esse produto não está disponível para alterar pela conversa”. Não realizar outro teste agora.
- Comparação de custo estimado: agente ~0,0376 créditos/mensagem contra antigo leve ~0,00633 (5,9x) e robusto ~0,0279 (1,35x), sem memória/resumo/Cloud; detalhes e evidências em [[Atlas]].

## Nota de atualização da v2 (01/12)
- [ ] Antes de publicar: dono confirmar os textos de "O que mudou" e "Em breve" em `src/lib/novidadesDaV2.ts` e acertar `DATA_DA_V2` para o dia da publicação (contas criadas antes veem a nota uma vez) → [[Frontend]]

## Página "Seu plano" sem rota (01/12)
- [ ] Apagar `src/pages/dashboard/MeuPlanoPage.tsx` (e, se ninguém mais usar, `CardsDosPlanos` pode virar a única cópia dos cards) quando a outra conversa que mexia nela tiver terminado: `/dashboard/seu-plano` agora abre o modal de planos. Ver [[Assinatura e checkout]].

## Nome Tilo no servidor (29/11)
- [ ] Implantar `atlas-chat`, `atlas-search` e as funções que usam `_shared/atlas-knowledge.ts`, `atlas-context.ts`, `atlas-quota.ts`, `atlas-faq.ts` e `supportNavigation.ts`, para a IA se apresentar como Tilo. Até lá o site diz Tilo e a IA ainda pode dizer "sou o Atlas".

## Preços restaurados dos planos (03/12)
- [x] Base R$39,90 e Pro R$79,90 cadastrados na ValidaPay em preços novos; descontos retirados e funções publicadas. Contratos antigos preservados.
- [ ] Publicar o site para levar os novos valores e retirada de ofertas à interface pública.
- [ ] Só depois: publicar o site e implantar `validapay-checkout`, `admin-sandbox-subscription`, `support-assistant`, `support-chat`, `atlas-search` e as funções que usam `_shared/atlas-knowledge.ts`/`planUpgradePolicy.ts`. Ver [[Planos e preços]].

## Atlas: vender no ML (28/11)
- [ ] Implantar a função `atlas-chat` (trava de loja só para admins + sequência nova). Sem isso, produção segue com o guia antigo.
- [ ] Descrição da IA leva ~20 s (prompt de 300+ palavras em `gerarDescricaoComIa`, o mesmo do catálogo). Avaliar uma versão mais curta só para o anúncio do Atlas.
- [ ] Catálogo fraco em Pets (7), Roupas (5), Esportivos (4), Calçados/Perfumaria/Jardinagem (1): esses nichos não aparecem nos botões.

## Utmify (27/11)
- [x] Correção 28/11: somente Meta Ads com origem/meio pago/campanha, filtro compartilhado com dry-run; seis funções publicadas, 31 Deno + 8 Vitest passaram; nenhum envio ou reenvio nesta correção.
- [ ] Registros anteriores na Utmify: 35 dos 37 envios reais sem atribuição Meta Ads (R$ 1.396,50), além do teste sem atribuição. Exclusão/correção externa depende de autorização de Felipe e confirmação de suporte do provedor; histórico local preservado.
- [x] Código e migration 0074 aprovados/implementados; log protegido, testes simulados e token salvo.
- [x] Taxa fixa R$ 0,67 aplicada (95195ea3, 26 testes Deno) e parágrafo aprovado da política incluído (98abc951, print 393 px); publicação confirmada por Felipe.
- [x] Único teste com evidência real: 21abe785, HTTP 200, `sent`, modo teste; função temporária removida.
- [x] Dry-run e backfill de sete dias concluídos: 37 envios reais HTTP 200, 6 pulos por evidência de reembolso incompleta, zero falhas/incertos. Compras novas ativas; renovações desligadas.
- [ ] Idempotência oficial segue sem nova confirmação documental; índice de sucesso sozinho não evita POSTs concorrentes/entrega incerta. Nunca reenviar incerto sem decisão de Felipe.
- [ ] Cobertura de vitalícios sem webhook exige evidência específica e nova aprovação de integração; não alterar reconciliação. Ver [[Avisos Utmify isolados]].

## Loja de qualquer coisa + Atlas da landing (25/11)
- [x] Modo demonstração do Atlas para ver a conversa (`src/lib/atlasDemo.ts`, só no dev) → [[Atlas]]
- [ ] Testar de verdade: apagar `VITE_ATLAS_DEMO` (e o `localhost:8000` do `.env.local`) e conferir landing → login → Atlas respondendo
- [ ] Celular: o painel do Atlas não existe lá (o Atlas é a página `/dashboard/atlas`), então a ideia da landing é consumida e se perde; levar a ideia para essa página no celular
- [x] Criar loja pelo chat: roteiro, botão "Criar meu site", modal e construção passo a passo (front pronto; testado no modo demonstração) → [[Atlas]]
- [ ] **Pedido à Lovable em 26/11/2026** (prompt no chat do Claude: publicar a função, salvar a imagem no Storage no bucket público `store-banners` e devolver a URL, exigir login, registrar modelo/tamanho/tempo nos logs, testar as 4 cenas) — Publicar `generate-store-banner` com o modo `layout: "tela-cheia"` (capa de ponta a ponta nas cores da pessoa, 16:9, modelo de imagem Pro em 2K; com `scene` e `people` por variação de capa, 26/11/2026) — precisa de aprovação do dono; a função é gerida pela Lovable (o conector Supabase daqui não lê nem publica)
- [ ] Capa da loja a partir de foto de banco com licença comercial (Pexels/Unsplash) + IA só ajustando cores/proporção → [[Imagem do tema gerada por IA]]; precisa de chave da API (secret)
- [ ] Vitrine editorial virar template de verdade ("loja-3"): editor `GeneratedStoreEditorPage`, loja pública, página de produto e conta; e a loja criada pelo Atlas gravar com ele
- [ ] Chat de baixo do `AtlasEditorAoVivo` pedir mudanças na loja (hoje o enviar fica desligado)
- [x] Páginas da loja de moda do Atlas (26/11/2026): catálogo, busca, produto, entrar/conta, sacola, favoritos, sobre e contato, navegáveis na prévia (`LojaModa`) → [[Atlas]]
- [ ] Loja de moda do Atlas na rota pública `/loja/:slug` (hoje só a prévia em Projetos mostra as páginas novas)
- [ ] Conta de cliente de verdade nas lojas (hoje fica só no navegador: e-mail + nome, sem senha nem confirmação; decidir como o cliente final entra sem misturar com as contas dos sellers) e pedidos reais na "Minha conta"
- [ ] "Finalizar compra" da sacola ligada ao checkout da loja publicada (com várias peças; o `SalesCheckoutPage` de hoje é de uma peça)
- [ ] Canais de atendimento da loja (e-mail, WhatsApp, Instagram) cadastráveis no editor para a página Contato
- [x] **Lovable (26/11/2026, feito em c70f3782):** `atlas-chat` segue o roteiro de criar loja (marca, fonte, público, personalidade, cores, diferencial, produtos, resumo + `create_store`), em `supabase/functions/atlas-chat/roteiroDaLoja.ts`.
- [x] **Lovable (26/11/2026, feito em f1f633b9):** no `roteiroDaLoja.ts`, o `pedeLoja` só pode abrir o roteiro com pedido de criar loja nova ("quero mudar o banner da minha loja" hoje vira "loja de: mudar o banner…"); e copiar do `atlasDemo.ts` as correções de 26/11 ("uma marca **elegante**: discreta…" e o resumo sem repetir a descrição quando a personalidade veio em texto livre) — prompt colado no chat do Claude.
- [x] **Lovable (26/11/2026, feito):** publicar a `generate-store-banner` com o Gemini direto (`GEMINI_API_KEY`, gateway de reserva) e confirmar que a chave tem cobrança ativada para imagem; conferir `provedor: "gemini"` numa imagem de teste — prompt colado no chat do Claude.
- [ ] Lovable: copiar para `supabase/functions/atlas-chat/roteiroDaLoja.ts` os textos novos do roteiro (com emoji e linguagem simples) de `src/lib/atlasDemo.ts` e o `emoji` de cada personalidade — prompt colado no chat do Claude.
- [ ] Loja por tipo de verdade: entrega digital (infoproduto), área do aluno (curso), campos de nick/ID no checkout (jogo), agendamento (serviço) — hoje o editor só tem os modelos de loja física
- [ ] Banco de fotos com licença (Pexels/Unsplash) como alternativa à imagem gerada por IA

## Oferta de boas-vindas no anual (24/11)
- [x] Frontend pronto (ligado em 02/12; antes `OFERTA_BOAS_VINDAS.ativa = false`, `src/lib/ofertaBoasVindas.ts`) → [[Frontend]]
- [x] Cupom `BOASVINDAS` no código (02/12/2026): **15%** (pedido do dono; era 30%), só anual, 1ª cobrança, em `src/lib/coupons.ts` e `_shared/coupons.ts` (`contaNovaHoras: 48`); a `validapay-checkout` confere conta < 48h e sem plano pago (`contaNovaSemPagamento`) e, fora disso, ignora o cupom
- [x] Banner azul "Plano Gratuito" só depois que a oferta acaba sem assinar (`DashboardLayout.tsx`, pedido do dono 02/12/2026)
- [x] Feito em 02/12/2026: testes passaram e `ativa: true`. Lovable: publicar a `validapay-checkout` (agora o anual só passa com `BOASVINDAS` válido; antes a linha 132 recusava todo anual e a oferta não tinha como funcionar), testar o anual com `BOASVINDAS` numa conta nova (15%: Base R$ 366,28, Pro R$ 732,56, Business R$ 1.936,98 na 1ª cobrança; preço cheio na renovação), numa conta antiga (400 no anual) e o `PRIMEIROACESSO` numa conta que já pagou (ignorado), e só então virar `ativa` para `true` em `src/lib/ofertaBoasVindas.ts`

## Teste sem Vitalício (20/11 → ~04/12)
- [x] Vitalício escondido da venda com `LIFETIME_PLAN_ENABLED = false` → [[Planos e preços]]
- [ ] Em ~04/12, comparar a conversão com as 2 semanas anteriores e decidir: manter fora ou voltar para `true`

## Purchase da Meta pelo servidor (18/11)
- [x] Navegador usa `purchase_<sid>` e guarda o clique (`velo_meta_click`) → [[Pixels e medição]]
- [x] Lovable sincronizou as colunas `meta_*` em `types.ts` (merge c62356b0)
- [x] Gravar `velo_meta_click` no perfil na criação da conta (só se vazio)
- [ ] Conferir numa conta real criada por `?fbclid=` que as colunas `meta_*` foram preenchidas (RLS)
- [ ] Ligar o envio do Purchase no `validapay-webhook`
- [x] `/assinatura/confirmada` só dispara Purchase com a assinatura do `sid` em `active` (18/11)
- [ ] Pix que demora mais de 30 s: Purchase do navegador não sai; fica só o do servidor (quando ligado)

## Founder Mode — proposta da etapa 1 (09/11)
- [x] Reconferir histórico 0000–0050 e preparar recuperação seletiva, sem reaplicar
- [x] Propor acesso próprio, aquisição atômica e consultas agregadas fechadas → [[Founder Mode isolado]]
- [ ] Integrar ao design original — aguarda arquivos Founder Mode do Mac
- [ ] SQL completo, implementação e testes isolados após revisão da proposta; sem autorização de migration/deploy nesta etapa

## Publicar o novo fluxo de reembolso e da Central
- [x] Código na `main` do GitHub (08/11)
- [x] Coleções novas da Central aplicadas (`drizzle/migrations/0049`, Lovable)
- [x] Lovable aplicou a `0050` e publicou as 14 funções (incluindo `refund-assistant`)
- [ ] Publicar o site na Lovable (até lá, `/ajuda/reembolso` mostra "Artigo não encontrado" no endereço publicado)
- [ ] Conferir em produção: link no artigo, atendimento `/ajuda/reembolso` com IA real, envio, histórico, admin, respostas fixas do chat

## Atendimento de reembolso com IA (feito no local, 08/11)
- [x] Artigo completo de reembolso na migration `20261107120000` (marcador `[[atendimento-reembolso]]`)
- [x] Tela/rota `/ajuda/reembolso` (chat próprio, exige login), link discreto no artigo `pedir-reembolso`, `RefundRequestForm` removido
- [x] Função `refund-assistant` + `_shared/refundAssistant.ts` (8 testes); IA propõe, cliente confirma no cartão, `request-refund` envia
- [x] `refundPolicy.ts` e respostas fixas do `support-assistant` falam em atendimento, não formulário
- [x] Bullet de atualização do reembolso acrescentado no `AGENTS.md`
- [ ] Testar com o Gemini de verdade depois do deploy (no local foi testado com a função simulada)

## Pagamentos (auditoria out/2026)
- [ ] ETAPA 3: expiração em modo simulação + aviso de 7 dias para migrados — aguarda aprovação
- [ ] Monitorar se algum webhook real foi recusado com 401
- [ ] Resolver Stripe (2 ativas) e MP (2 preapprovals) → [[Bugs conhecidos]]
- [ ] Apagar `validapay-overdue-check` após o diagnóstico

## Produto
- [ ] Publicar a function dos números do `/vender`: `supabase functions deploy funil-numeros --no-verify-jwt` (sem ela a etapa de números só mostra lojistas e produtos) → [[Landing e cadastro]]
- [x] **Tilo sem botões e com memória (02/12/2026):** feito em 02/12 (migration + grants aplicados, `atlas-chat` publicada e testada). aplicar a migration `20261202120000_atlas_memoria.sql` e publicar a `atlas-chat` (usa `_shared/atlas-memoria.ts`, `atlas-knowledge.ts`, `atlas-quota.ts`, `atlas-chat/vendaNoMl.ts` e `roteiroDaLoja.ts`); conferir que a memória grava depois de uma conversa e aparece em "Memória do Tilo" → [[Atlas]]
- [x] **WhatsApp novo (02/12/2026):** feito em 02/12 (função republicada). republicar a `regularize-subscriptions` para o e-mail de regularização mostrar (11) 5297-0385 → [[Suporte com IA]]
- [x] **Voucher do Base de volta (02/12/2026):** `validapay-checkout` republicada (única função que importa `_shared/coupons.ts`). Quatro sessões reais HTTP 200: Base com `PRIMEIROACESSO` no Pix e cartão mostrou R$ 34,93 na 1ª cobrança e R$ 49,90/mês depois; Pro nos dois meios mostrou R$ 49,90 e R$ 89,90/mês depois. Nenhum pagamento concluído; quatro assinaturas pendentes removidas, sem incidentes, avisos ou permissões criados. Dez testes passaram. Preços, secrets e site intactos → [[Assinatura e checkout]]
- [ ] Ao publicar o `/vender`: implantar a `validapay-checkout` (e o resto das functions que usam `_shared/coupons.ts`) para o voucher `PRIMEIROACESSO` valer (só Plano Pro, R$ 49,90 na 1ª mensalidade); sem isso o cupom é ignorado e cobra o preço cheio. Nada a criar na ValidaPay, mas **conferir num checkout de teste** que a ValidaPay aceita porcentagem com casas decimais (44,4939%) e mostra R$ 49,90 no Pro. Passar o número do WhatsApp para `src/components/vender/contatoDoFunil.ts`. Conferir no Supabase (Auth → URL Configuration → Redirect URLs) que `https://www.velods.com.br/**` está liberado: o cadastro com Google do `/vender` volta para `/checkout?plan=…&step=payment&cupom=…`; se só `/dashboard` estiver liberado, a pessoa cai na página inicial em vez do checkout. Validade em 30/06/2027 → [[Landing e cadastro]]
- [ ] Página de vendas `/vender` (01/12/2026): VSL já no ar (`public/vender/vsl.mp4`); usar `/vender` no link dos anúncios do Meta e na bio do Instagram → [[Landing e cadastro]]
- [ ] Completar opções de anúncios antigos: preparar estratégia para itens `family_name` (recriar ou anúncios separados), preservando vendas e evitando duplicatas. A prévia de 10 em 29/11 encontrou 40 opções ausentes e nenhum item elegível para PUT direto; nenhum anúncio foi alterado
- [ ] Repor saldo pré-pago do Google da `GEMINI_API_KEY`: a reserva direta da validação de fotos respondeu 402 em 16/11; fila continua aguardando, sem trocar modelo nem publicar sem veredito
- [ ] Decidir se os lembretes de conta ML pendente também vão por e-mail → [[Pagamento antes da conta de vendedor]]
- [ ] Conferir conversa real e cartão de reembolso no suporte admin (faltou acesso de admin)
- [ ] Reconferir os achados de ago/2026 listados em [[Bugs conhecidos]]

## Documentação
- [x] Corrigir §1–2 do `CLAUDE.md` (Vite, não Next.js) — feito em 2026-11-08
- [ ] Completar notas com o que surgir: crons exatos (`cron.job`), policies RLS das tabelas centrais
- Reexecutar `admin-close-aliexpress-listings` (execute, `retry_failed: true`) para os 32 anúncios AliExpress de vendedores com conexão ML expirada quando reconectarem, e para os 49 em análise caso o ML os reative.
- [x] **Lovable (26/11/2026, feito no commit 75f572fc):** em `generate-store-banner`, tirar do `promptTelaCheia` as frases que fixam o título à esquerda ("The left side is simply more of that same background" e "(the left side, or around the center…)") para valer o lado que vem na `scene`; e trocar 4K por 2K. Com a pessoa à esquerda, o texto fixo às vezes faz a IA dividir a imagem.
- [x] **Lovable (26/11/2026, feito em f3746a49):** `generate-store-banner` aceitar `formato: "detalhe"` (imagens dos cards e atalhos no estilo criativo da loja): prompt próprio (foto de detalhe da mesma campanha, sem espaço para título), 4:3 em 1K no Pro com queda para o Flash. Até lá o campo é descartado pelo zod e o detalhe sai como capa 16:9 (prompt colado no chat do Claude; a Lovable fez só a parte do lado esquerdo e do 2K em 75f572fc — reenviar só este pedido).
- **Editar a loja criada pelo Atlas** (26/11/2026): a Vitrine moda/editorial já fica salva em Projetos e reabre como foi montada (`EditorDoProjeto`), mas só para ver; trocar texto, foto e preço dela no editor (e publicar) ainda não existe — o `GeneratedStoreEditorPage` só conhece os templates loja-1/loja-2.

- Valores/vouchers citados na nota histórica da v2 no topo foram substituídos pela decisão de 03/12: novas compras mensais Base R$39,90 e Pro R$79,90, sem descontos.

## Carteira com período personalizado (11/12)
- [ ] Pedir à Lovable o deploy de `admin-wallet-finance` (aceita `week` e `custom`). Até lá a Carteira do painel clássico usa o cálculo local para Semanal e Personalizado — números corretos, sem o extrato da ValidaPay nesses períodos. Ver [[Painel admin]].

## Página IA do suporte (11/12)
- [ ] Pedir à Lovable: aplicar `drizzle/migrations/0111_support_ai_usage.sql` e fazer deploy da `support-assistant` (só para medir o gasto; o FAQ já funciona sem isso). Ver [[Suporte com IA]].
- [ ] Janeiro/2027: conferir o preço do `gemini-3.8-flash` e atualizar `PRICE_*` em `AdminAiSupportPage.tsx` (as fontes divergem sobre o preço depois de 31/12/2026).
