# Aprovação parcial de pagamentos — 02/01/2027

## Parte 1 — publicação separada bloqueada

SHA-1 do patch separado confirmado: `0812d729000525bfa787c27155161855f6c557bf`. O arquivo não foi modificado. Aplicação limpa em cópia isolada da main, quatro testes e deno check de payments-reconcile passaram.

Não publiquei nem apliquei o patch à main executável: o download de payments-reconcile atualmente publicada foi recusado por falta de autenticação do CLI. Não consegui salvar essa versão nem confirmar o verify_jwt publicado para a reversão exigida. A configuração local não contém override para essa função, o que não prova a configuração publicada. Não substituí a versão publicada nem usei uma cópia local como se fosse a versão remota.

Duas execuções pós-publicação não se aplicam, porque a publicação não aconteceu. Não houve pagamento de teste, cancelamento, SQL, mudança de dados, crons ou secrets.

## Parte 2 — contagem somente leitura, últimos 60 dias

Recorte: eventos de pagamento mensal PAID, criados nos últimos 60 dias, com attempts > 0 (reprocessamento registrado).

| Medida | Total |
|---|---:|
| Eventos mensais PAID que passaram pela repetição | 2 |
| Com assinatura local para comparar pagamento e fim do período | 0 |
| Sem assinatura local | 2 |
| Quantos não avançaram o período | Não mensurável |
| Quantos desses estão sem acesso hoje | Não mensurável |

Os dois eventos trazem a anotação de revisão manual anterior de contrato órfão/conta excluída, com instrução explícita de não reprocessar. Não são dois casos comprovados do bug de validade; não estimei nem transformei ausência de vínculo em zero pessoas afetadas. Attempts/last_attempt_at também não mantêm snapshots de cada execução: não comprovam o período que existia naquele instante. A comparação com o período atual só pode identificar candidatos quando existe vínculo local.

### Proposta, sem executar

Não reenfileirar esses dois órfãos e não recriar contas. Para uma futura recuperação de casos com vínculo confirmado, preparar uma lista congelada somente leitura, consultar a cobrança/contrato no provedor e comparar paidAt, período, último chargeId, cancelamento e reembolso. Após aprovação explícita dessa lista, corrigir apenas as datas de casos pagos, ainda elegíveis e com snapshot inalterado; não criar cobrança, cancelar contrato ou devolver dinheiro como parte da correção. O patch separado previne novos casos na fila, não é uma limpeza retroativa.

## Parte 3 — patch automático revisado, NÃO publicado

1. subscriptionAllowedPaymentMethods só é enviado quando a oferta automática está ligada. Desligada, o corpo completo de Pix/cartão é igual ao atual. A inserção comum também não acrescenta pix_auto_checkout:false.
2. Configuração ausente, leitura com erro ou exceção desliga a oferta e registra log sanitizado; não derruba o checkout comum.
3. Antes de criar outra sessão mensal, consulta a operação automática mesmo desligada/ilegível. Operação executando ou incerta bloqueia; sessão aberta com link confiável é reutilizada. Somente ausência explícita da tabela de operações pode ser ignorada; leitura incerta bloqueia. Não usa falha da configuração como licença para abrir outro pagamento.
4. payment.retry de Pix/cartão volta ao evento não tratado atual. Não ativa plano nem muda status como novidade desse patch. Só contratos automáticos seguem o ramo novo.
5. subscription-sync-self mantém o retorno atual para active/trialing de Pix/cartão, inclusive vencido. A checagem adicional de validade fica só no automático.
6. past_due de Pix/cartão continua fora das duas conferências, como na base; a validação nova de paymentType no upgrade foi removida. Classificação de Pix/cartão vencido conserva a regra original quando desligado. Mensagem de cancelamento legado, inclusive sem data de fim, foi preservada.

### O que ainda muda com a oferta desligada

| Caminho | Mudança remanescente | Justificativa |
|---|---|---|
| Checkout mensal | Leitura/log de configuração e consulta de operação | Desligar a oferta não apaga uma operação incerta nem autoriza segundo pagamento. |
| Checkout comum e cartão | Nenhum campo extra no corpo do provedor; mesmas regras de vencido/past_due/upgrade | Preservação conferida com corpos completos e base atual. |
| payment.retry, sync-self e cancelamento legados | Comportamento e textos mantidos | Não precisam mudar para introduzir o automático. |
| Contratos automáticos já existentes | Confirmação de ciclo pago, retry, expiração, cancelamento e avisos continuam ativos | O interruptor controla NOVAS adesões; não pode ignorar pagamento de quem aderiu antes. Exige contrato e cobrança confirmados. |
| expire-pending-charges | Leitura paginada de todas as pendências, em vez do corte de 200 | Uma fila automática grande não pode impedir a limpeza das pendências comuns. Datas e critérios comuns mantidos; teste de 200 automáticas + 1 comum. |
| Consultas compartilhadas | Leem as novas colunas automáticas | Necessárias para proteger contratos automáticos existentes. Isso ainda exige SQL antes de implantar o patch automático, mesmo desligado; não autoriza o SQL. |
| Textos e Utmify | Alterações somente para método automático explícito | Pix/cartão comuns preservados; automático não é enviado à Utmify enquanto enum não confirmado. |
| payments-reconcile | Correção independente de período já aprovada separadamente | Não depende de oferta automática nem SQL; continua não publicada pelo bloqueio da parte 1. |

### Verificações

176 testes desta revisão passaram: 131 Deno, 42 Vitest e 3 formato/hash. Os 131 incluem os quatro de reconciliação; esses quatro foram executados adicionalmente com só o patch separado aplicado. Seis corpos completos e três casos past_due também passaram na main atual sem automático. Os sete deno check passaram. Aplicação isolada sequencial e comparação byte a byte passaram. O SQL não mudou; seus 26 testes locais anteriores não foram repetidos.

A main executável e todas as funções publicadas ficaram intactas. O pacote não contém SQL para aplicação. Pix Automático, SQL e teto de 10 dias continuam NÃO aprovados. Cofre atualizado: Assinatura e checkout e Próximos passos. Parei sem executar a proposta histórica.

### Revisão independente desta revisão
Apontou uma falha alta: a inclusão de past_due para Pix/cartão estava diferente da base. Corrigida na preparação: oferta desligada consulta somente active/trialing; ligada, past_due só entra para método automático nas duas conferências. Três testes da base comprovam que Pix/cartão em past_due continuam podendo abrir pagamento, com período futuro ou vencido, sem consultar/cancelar o contrato antigo. Os 131 testes Deno finais e deno check passaram após a correção. Sem segunda revisão independente, conforme orientação da ferramenta.


## Nova conferência — 02/01/2027, a partir de 13:10 UTC
- SHA-1 autorizado permanece 0812d729000525bfa787c27155161855f6c557bf. Novo download da função publicada falhou por ausência de autenticação do CLI. Sem backup remoto/verify_jwt confirmado, não apliquei à main nem publiquei; acompanhamento pós-publicação não iniciado.
- Patch separado reaplicou limpo em cópia isolada: 4 testes e deno check passaram. Patch automático aplicado somente nessa cópia: 131 testes Deno passaram; 3 testes de formato/hash passaram. Não repeti Vitest nem SQL nesta conferência.
- Contagem atual de 60 dias: 1 evento de pagamento reprocessado com evidência PAID (status do evento OU payload.status OU currentCycle.status), 0 com assinatura mensal local, 1 sem vínculo. Inclui payment.success, oneoff.payment.success, subscription.activated e subscription.renewed; exclui notificações de cancelamento mesmo quando carregam um ciclo anterior PAID. Há 5 notificações de cancelamento com ciclo PAID, que não são novos eventos de pagamento. Esta consulta substitui a contagem anterior de 2 para este critério explícito, não afirma mudança nos pagamentos.
- Quantos não avançaram o período e quantos estão sem acesso: não mensurável, porque não há assinatura local comparável nem snapshot do período na tentativa. Proposta permanece somente leitura: não recriar contas nem reenfileirar órfãos; preparar lista de casos vinculados com cobrança confirmada e snapshot antes de pedir autorização para qualquer correção.
- Pix Automático e SQL continuam não aprovados; teto de 10 dias não aprovado. Artefatos mantidos sem modificação dos patches.
