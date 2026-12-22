---
atualizado: 2026-12-22
fontes: [supabase/functions/_shared/validapay.ts, supabase/functions/_shared/chavePix.ts, AGENTS.md, roadmap.md]
---
# ValidaPay

Gateway de pagamento atual (cartão e Pix) das assinaturas da Velo. Substituiu Mercado Pago e Stripe → [[Integrações legadas]].

- Auth OAuth2 `client_credentials` (`VALIDAPAY_CLIENT_ID`/`_SECRET`), token em cache no isolate. Cliente: `_shared/validapay.ts`.
- **Webhook** `validapay-webhook`: exige token (`VALIDAPAY_WEBHOOK_TOKEN`, `?token=` ou header); recusa ativação sem `chargeId` confirmado; dispara Purchase do TikTok.
- **Sem webhook** para: cobrança ONE_TIME (vitalício) e conclusão de estorno. Por isso existem:
  - `subscription-sync-self` (tela de confirmação consulta na hora), `expire-pending-charges`, `lifetimeCharge.ts` → [[Vitalício com pagamento único]]
  - `check-pending-refunds` (cron 30 min; estorno fica em PROCESSING mesmo pago — a cobrança é a prova).
- `payments-reconcile` (cron 5 min): reprocessa webhooks falhos e consulta pendentes.
- Auditoria de validade preparada (sem deploy): `subscriptionExpiryAudit.ts`, apenas no ramo horário existente. Consulta contratos ativos além da tolerância, listagem completa de cobranças, identidade e outros contratos da conta; protege PAID dos últimos 35 dias e vitalícios, não corrige casos inconclusivos. Até 100 candidatos por hora em grupos rotativos; backup antes de atualizar com compare-and-set. Não cancela, cobra, estorna nem envia aviso.
- `validapay-cancel-sweep`: encerra no gateway recorrências canceladas do nosso lado (dry-run padrão).
- Estorno: `POST /v1/wallet/refunds` (em `admin-refund-action`). Cartão pode levar até 30 dias.
- **v2 (01/12/2026):** seis preços confirmados por sessões descartáveis: Base R$ 49,90 / R$ 430,92; Pro R$ 89,90 / R$ 861,84; Business R$ 189,90 / R$ 2.278,80 (mensal/anual). Base/Pro mensais e Business mensal/anual usam preços recém-criados; os antigos permanecem para os contratos existentes. `APP_URL` confirmado pelo retorno real do checkout. O cupom PRIMEIROACESSO exige `paymentMethod` em cada desconto; `validapay-checkout` envia um para Pix e outro para cartão. Dois testes e Deno check passaram; após republicar só essa função, o checkout real respondeu 200 e ambos os meios mostraram R$ 49,90 na primeira cobrança e R$ 89,90/mês depois, sem pagamento.

- **Voucher Base (02/12/2026):** republicada somente `validapay-checkout`, única importadora de `_shared/coupons.ts`. Quatro sessões reais, todas HTTP 200, confirmaram no Pix e cartão: Base R$ 34,93 na primeira cobrança e R$ 49,90/mês depois; Pro R$ 49,90 e R$ 89,90/mês depois. Desconto apenas no ciclo 1, sem anual/Business e até 30/06/2027. Dez testes passaram (3 Vitest e 7 Deno); nenhuma cobrança concluída, quatro assinaturas pendentes de teste removidas. Preços e secrets preservados.

Ver também: [[Assinatura e checkout]], [[Cancelamento confirmado no provedor]], [[Tabelas - Assinaturas e pagamentos]].

## PIX de saída (saque), lido na documentação em 22/12/2026
- Endpoint certo: **POST `/v1/wallet/withdraw`** (escopo `wallet/write`), corpo `{ amount (reais), pixKey, pixKeyType: CPF|CNPJ|EMAIL|PHONE|EVP }`. `/v1/wallet/transfers` **não existe** na documentação. O 403 do teste de 22/12 veio daí e/ou da credencial sem o escopo; o único 403 documentado é "escopo fora da credencial".
- Formatos: CPF/CNPJ só dígitos; telefone `+55` + DDD + número, sem espaços; e-mail; aleatória = UUID. Normalização em `_shared/chavePix.ts` (`paraValidaPay`), usado também pela tela da chave Pix (`PixKeyModal`).
- Resposta `CONFIRMED` ou `PROCESSING` (não é falha: confere em GET `/v1/wallet/withdrawals/:id`, final `CONFIRMED`|`ERROR`). Sem webhook e sem chave de idempotência: mesmo valor para a mesma conta em 5 min = `DUPLICATE_OUTBOUND_TRANSACTION` (tratado como incerto).
- **Bloqueio em produção:** "só é possível sacar para contas de mesma titularidade" (`OWNERSHIP_MISMATCH`): o saque só vai para chave do mesmo CPF/CNPJ da conta ValidaPay. Pagar vendedor (terceiro) depende de a ValidaPay liberar PIX para terceiros ou outro produto (perguntar ao suporte). Taxa R$ 0,47 por saque; limite diário padrão R$ 3.000.
- Usado em `sacarPix`/`consultarSaquePix` (`c7-carteira-admin`). O `sendPixPayout` antigo (afiliados, `admin-pay-seller`) ainda usa os endpoints que não existem → [[Próximos passos]].

## Saque para terceiros: não existe (22/12/2026)
- A ValidaPay confirmou: PIX de saída só para a **própria conta da Velo** (mesma titularidade), sem split nem pagamento a terceiros. Saques e reembolsos do Saldo Velo viraram **manuais** (admin paga no banco e marca com o E2E) → [[Compra pela API da C7]]. O `sacarPix` fica para a **retirada semanal** da ValidaPay para a conta bancária da Velo (secret `VALIDAPAY_SAQUE_CHAVE_PIX`, ação `validapay_retirar` da `c7-carteira-admin`) e para um serviço futuro de PIX para terceiros (`C7_PIX_TERCEIROS`).

## Preços integrais restaurados (03/12/2026)
- Base mensal R$39,90, Pro mensal R$79,90, Business preservado R$189,90; dois produtos/preços novos, sem alterar produtos ou contratos anteriores. Configuração compartilhada em `_shared/planPriceConfig.ts` com secrets novos `VALIDAPAY_PRICE_BASE_20261203`/`VALIDAPAY_PRICE_PRO_20261203`.
- Cupons e descontos de indicação/boas-vindas retirados; anual de boas-vindas deixa de ser oferecido. Republicadas validapay-checkout, atlas-chat, support-assistant, validapay-webhook e payments-reconcile (consumidores dos preços/upgrade). Nenhuma flag do Tilo alterada.
- GET de produtos confirmou MONTHLY e valores exatos. Duas sessões diretas sem comprador/sem pagamento confirmaram os valores integrais na página hospedada. Não geradas cobranças nem assinaturas de teste no banco. A conta disponível tem plano ativo e o checkout do app recusou recompra (409), comportamento preservado.
