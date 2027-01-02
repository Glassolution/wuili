# Pix Automático — etapa 1 (02/01/2027)

## Estado da entrega
Somente preparação. Nenhuma função publicada, migration aplicada, cobrança criada, contrato cancelado, secret/crons/interruptores alterados ou conta de cliente usada em teste. Código de execução continua igual ao repositório: as alterações existem apenas no patch. O patch é uma proposta testada com fixtures, não uma confirmação de que o Pix Automático já está liberado para a Velo.

## 1A — confirmações
### Conta PJ e disponibilidade
**Não confirmado.** Não há credenciais específicas de sandbox configuradas, e Felipe confirmou que não as tem. Não usei as de produção no sandbox, nem criei sessão de produção. A documentação diz que Pix Automático exige conta PJ, preço recorrente e mínimo de R$4,99, mas isso não comprova o cadastro/habilitação desta conta.
Pergunta à ValidaPay: "Nossa conta de produção está cadastrada como PJ e habilitada para pix_automatico? Como obter credenciais e preços de sandbox para testar adesão, renovação e cancelamento sem dinheiro real?"

### Primeiro QR e eventos
**Não confirmado** se o primeiro QR sem trial cobra a primeira mensalidade junto com a adesão ou apenas autoriza. Está documentado que a assinatura fica PENDING enquanto o banco não confirma a autorização. Autorização não é prova de pagamento.
A sequência geral documentada de renovação é charge.created → payment.success → subscription.renewed; não se pode depender da ordem de chegada. Para liberar, o patch reconfere uma cobrança PAID na API, não o status de uma sessão nem uma autorização. subscription.activated documenta ciclo PAID, mas também é reconferido.
Pergunta: "Na adesão mensal pix_automatico, sem trial, o primeiro QR paga o mês 1 ou só autoriza? Qual é o payload completo e a sequência esperada dos eventos de adesão, autorização e primeiro pagamento? Qual campo identifica a cobrança paga e a autorização?"

### Falhas e novas tentativas
**Não confirmado** o número de tentativas, dias e horário, nem quando transita exatamente para PAST_DUE/DEFAULT. O exemplo de 13 tentativas é de cartão, não prova a régua de Pix Automático.
Documentado: retry.nextRetryAt indica se existe próxima tentativa; null significa nenhuma próxima. Depois de esgotar a régua, sai subscription.expired. dueDate da cobrança e cycle.dueDate acompanham o dia útil efetivo; chargeDate/nextCycleChargeDate continuam no calendário.
Pergunta: "Qual a régua de Pix Automático da nossa conta: total de tentativas, dias/horários e transições PAST_DUE, DEFAULT, EXPIRED? Como o GET da assinatura expõe um débito já instruído, processando ou uma nova tentativa agendada, inclusive fim de semana/feriado?"

### Autorização cancelada no banco
**Não confirmado** qual evento/status é enviado, como a autorização aparece no GET ou como isso afeta um débito já instruído.
Documentado: um débito agendado só pode ser impedido até o dia anterior; no dia do débito, cancelar a assinatura não garante impedir a saída.
Pergunta: "Quando o pagador revoga a autorização no banco, qual evento e payload chegam, qual status fica na assinatura e o que acontece com débito já agendado? Como verificar essa revogação por GET e obter nova autorização sem dois contratos?"

### Contagens da API de produção — somente GET
Lista completa consultada com paginação, sem nomes/e-mails/IDs:
| Situação do contrato Pix comum | Contratos |
|---|---:|
| ACTIVE (ativos no provedor) |90|
| DEFAULT |160|
| PAST_DUE |17|
| EXPIRED |1552|
| CANCELED |170|
| PENDING |9|
| Total |1998|
Resumo por status: 90 ativos, 177 atrasados ainda abertos, 1722 encerrados, 9 pendentes. Não é contagem de pessoas nem prova separada de dueDate dos 90 ACTIVE. PIX_AUTOMATICO: 0 contratos retornados na lista.
O banco local contém também sessões cs_ abandonadas, portanto não é o mesmo universo de contratos da API. Não corrigi nenhum dado local.

## 1B — artefatos preparados
- Patch: `.lovable/reviews/pix-automatico-etapa-1.patch` (23 arquivos, sem arquivos de src/).
- SQL não aplicado: `.lovable/reviews/pix-automatico-etapa-1.sql`.
- Testes SQL locais: `.lovable/reviews/pix-automatico-sql-tests.py`.
- Inventário e hashes: `.lovable/reviews/pix-automatico-manifest.json`.

O patch inclui normalizador único; oferta de pix_automatico apenas mensal com interruptor servidor; descontos por meio apenas ciclo 1, sem religar descontos; registro atômico de pagamentos entre webhook/reconciliação/consulta da própria pessoa; tratamento de payment.retry; acesso limitado pelas datas do provedor; recuperação da fatura existente sem cardToken; adesão voluntária NEXT_CYCLE da própria pessoa logada; avisos de cancelamento e textos mensais por meio. Não há migração automática/em massa de clientes.
O interruptor nasce false em uma tabela nova, exclusiva do servidor. SQL inclui ledger de cobranças, reserva de operações e campos de evidência de tentativa, com RLS ligado nas tabelas novas e sem policies de cliente; não altera policies existentes. assinatura_situacao mantém assinatura/permissões e os ramos dos provedores antigos. assinatura-encerramento passa a receber a situação pelo mesmo RPC, sem alteração em sua implementação.

### Limite de acesso sem novo pagamento — proposta, não aplicado
Máximo 10 dias corridos após o fim do período pago; dentro desse teto, usa o maior entre a tolerância atual de 3 dias e dueDate/nextRetryAt do provedor + 1 dia. Não avança o período pago, não libera autorização inicial e não mantém acesso após cancelamento/reembolso. Depende de aprovação e de confirmação da régua real.

### Verificações
- 35 testes Deno novos: normalização, interruptor, desconto, autorização sem pagamento, dia útil informado pelo banco, tentativa, teto, upgrade, troca voluntária, duas abas, vínculo do dono, link seguro, contrato anual, sessão abandonada e resultado incerto.
- 33 Deno existentes: 29 recompra + 3 desconto/cupons + 1 aviso mensal.
- 42 Vitest existentes: acesso, cancelamento, auditoria e reembolso (sem enviar dinheiro).
- 24 testes PostgreSQL local: primeiro pagamento, renovação, repetição, ordem, concorrência real, falha→pago, acesso, RLS/grants e liberação de operação.
Total: **134 testes**, sem banco/API de produção nos testes. Os tipos das 7 funções diretamente afetadas passaram em deno check. O patch aplica limpo em dry-run numa cópia do repositório.
A revisão independente encontrou trava de checkout abandonado e interferência no anual; os dois pontos foram corrigidos e receberam testes. Resultado incerto após enviar uma mutação continua protegido: não pode ser reenviado por tempo/falta de resposta.

## Pendências antes de publicar/ligar
1. Sandbox indisponível: adesão, primeiro QR, débito real, retries reais e revogação no banco **não exercitados**. Testes de feriado/fim de semana usam dueDate fornecido em fixture, não calendário bancário real.
2. A documentação diz que a troca retorna link de autorização, mas não descreve o nome/caminho desse campo no retorno de Pix Automático. O patch só aceita checkoutUrl seguro; se o retorno for outro, reserva a operação para revisão e não repete a troca. Pergunta: "Qual é o JSON completo de payment-method com pix_automatico/NEXT_CYCLE, incluindo URL de adesão e estado da autorização?"
3. Confirmar no sandbox que obter e pagar a fatura vencida evita um débito Pix já instruído. PROCESSING e nextRetryAt futuro bloqueiam o novo checkout; estados sem confirmação permanecem conservadores.
4. A Utmify atual aceita apenas pix/credit_card. O patch registra motivo específico e não envia pix_automatico com classificação inventada. Confirmar o enum aceito antes de ligar. Envios de renovações continuam desligados.
5. O admin hoje rotula pix_automatico como "Pix". Nenhum visual foi mudado; Claude fará o rótulo, os novos estados/links e o aviso de débito agendado. O frontend ainda precisa tratar o link de fatura devolvido no 409 como recuperação, não nova assinatura.
6. Leituras de acesso existentes em src/ não incluem campos de tentativa; alinhar o consumo na etapa visual para não exibir vencimento enquanto o servidor permite tolerância. Não alterei AuthContext.
7. Operações de criação/troca com timeout após envio seguem bloqueadas até evidência do provedor; não são liberadas por um cron arbitrário. Falha antes de enviar e sessão comprovadamente encerrada têm liberação segura.

## Funções para uma futura publicação
7 diretamente alteradas: validapay-checkout, validapay-webhook, payments-reconcile, subscription-sync-self, expire-pending-charges, cancel-subscription e validapay-pix-automatico (nova).
Os módulos compartilhados também são empacotados por outras funções: o inventário aponta **38 consumidoras**. Publicar só as 7 deixaria versões diferentes de acesso/avisos nos demais caminhos. A lista deve entrar na autorização da etapa 2; nada foi publicado agora:
- `admin-cancel-subscription`
- `admin-refund-action`
- `admin-refund-post-cancel`
- `ai-page-create`
- `aliexpress-products`
- `assinatura-encerramento`
- `atlas-chat`
- `atlas-search`
- `auto-publish-pending`
- `c7-carteira-admin`
- `c7-compra`
- `c7-compras-cron`
- `cancel-subscription`
- `chat`
- `check-pending-refunds`
- `create-referral`
- `delete-account`
- `expire-pending-charges`
- `generate-ai-character`
- `generate-product-image`
- `generate-sales-report`
- `generate-store-banner`
- `ml-connect`
- `ml-publish`
- `ml-update-listing`
- `mp-webhook`
- `payments-reconcile`
- `request-refund`
- `send-verification-email`
- `shopify-authorize`
- `subscription-sync-self`
- `support-assistant`
- `utmify-backfill`
- `validapay-cancel-sweep`
- `validapay-checkout`
- `validapay-pix-automatico`
- `validapay-refund-status`
- `validapay-webhook`

## Volta atrás
Agora: não aplicar patch/SQL mantém tudo como está. Após eventual publicação: desligar enabled na tabela do interruptor volta a ofertar Pix comum para novas sessões sem nova publicação; não cancela autorizações existentes. Reverter as funções publicadas para os artefatos anteriores preservando verify_jwt. Não apagar ledger/evidências/contratos nem desfazer pagamentos. A política SQL de acesso também precisaria retornar à definição anterior de forma coordenada. Nenhuma reversão financeira automática.

## Fontes lidas
- https://docs.validapay.com.br/referencia/post-criar-sessao-de-pagamento.md
- https://docs.validapay.com.br/referencia/put-trocar-cartao-ou-metodo-de-pagamento.md
- https://docs.validapay.com.br/referencia/assinaturas/overview.md
- https://docs.validapay.com.br/webhooks/eventos/assinaturas.md
- https://docs.validapay.com.br/referencia/simular-pagamentos/overview.md
- https://docs.validapay.com.br/openapi.json
