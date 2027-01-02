# Pix Automático — revisão de 02/01/2027

## Estado atual — aprovação parcial de 02/01/2027
Felipe aprovou apenas a publicação do patch separado. SHA-1 confirmado: `0812d729000525bfa787c27155161855f6c557bf`. Quatro testes e deno check passaram em cópia isolada. **Não foi publicado nem aplicado à main executável:** não consegui salvar a versão publicada e confirmar seu verify_jwt para a reversão exigida. A tentativa de download foi recusada por falta de autenticação do CLI. Não houve publicação; não há duas rodadas pós-deploy para acompanhar.

O patch automático foi revisado somente como artefato: payload mensal comum idêntico ao atual; configuração ausente/ilegível desliga com log; operação existente protegida mesmo desligado; retry e sync-self legados preservados. 176 testes desta revisão passaram (131 Deno, 42 Vitest, 3 formato/hash), além de quatro execuções independentes e nove comparações com a base (seis corpos completos e três past_due). Os 26 testes SQL locais anteriores não foram repetidos, pois o SQL não mudou. Nenhum SQL, dados, secrets, crons ou funções de produção foram alterados.

Nos últimos 60 dias há 2 eventos mensais PAID com repetição, ambos sem assinatura local para comparação; zero comparáveis. Não é possível medir quantos ficaram sem avanço ou sem acesso nesses registros, nem afirmar que sejam zero. A revisão manual anterior dos próprios registros manda não reprocessar os órfãos. Contagem e proposta sem execução: `pix-automatico-aprovacao-parcial.md`.

Felipe confirmou `git apply --check` fora deste ambiente para separado → automático; aqui os dois reaplicaram limpos em cópia isolada, com bytes iguais à preparação. Pix Automático e SQL continuam NÃO aprovados; teto de 10 dias continua NÃO aprovado.

## Registro anterior à aprovação parcial
### Estado então: NÃO aprovado para publicar
Só artefatos de preparação foram alterados. Nenhum arquivo executável do site ou de `supabase/functions` foi alterado no projeto. Não houve publicação, SQL em Lovable Cloud, mudança de dados de produção, cobrança, cancelamento, crons ou secrets. O SQL foi exercitado exclusivamente no PostgreSQL local de testes.

O limite de 10 dias CONTINUA NÃO APROVADO. Ele permanece identificado como proposta no código/SQL de preparação, portanto esses artefatos NÃO são uma autorização nem uma versão pronta para produção. É necessário decidir a política e confirmar a régua da ValidaPay antes de qualquer implantação.

## Os dois patches
1. `payments-reconcile-plano-atrasado.patch`: independente do Pix Automático. Altera a reconciliação de pagamento confirmado para atualizar também assinatura já active quando há novo pagamento, sem repetir o avanço de uma cobrança registrada. Usa `paidAt` após fim do acesso, preserva calendário quando pago dentro dos três dias atuais, e verifica conflito na gravação. Inclui helper puro sem tabelas novas e quatro testes. Não depende do SQL automático.
2. `pix-automatico-etapa-1.patch`: aplicar SOBRE o patch separado, nesta ordem. Inclui o tratamento automático da reconciliação; não incorpora a correção independente como dependência oculta de tabelas. Foi gerado com `git diff --no-index`, não pela concatenação de diffs sem quebra de linha.

Base registrada no manifesto: 18a416aa77cb7a20c1478c00752b4145082f0151. Se a main tiver mudanças posteriores, conferir aplicação novamente; não substituir arquivos inteiros nem ignorar conflitos.

## Correções da revisão
| Item | Correção e verificação |
|---|---|
| 1 — pagamento atrasado | Após o fim efetivo do acesso, o mês começa em paidAt. Exemplo: fatura 05/12 paga 10/01 → 10/01 a 10/02. Dentro da tolerância, preserva data do ciclo. Testes do helper, escritor automático e reconciliação independente. |
| 2 — sessão | Normaliza status reais active/completed/expired. active/completed não liberam; expired só libera com leitura completa que não encontre cobrança/contrato ainda cobrando. |
| 3 — Base → Pro com sessão aberta | Devolve HTTP 200 com o link existente, plan=base, requestedPlan=pro e canChangePlan=false. A tela pode oferecer continuar no Base, mas este patch não altera telas. Não cria um segundo contrato nem promete trocar o preço da sessão. |
| 4 — falha sem nextRetryAt | Grava evidência de falha e motivo pagamento_falhou_pix_automatico, mesmo permanecendo active. Aviso informa falha e regularização pelo suporte sem prometer três dias; mostra a data real quando existir. Testes de aviso e SQL. |
| 5 — payment.failed com cs_ | Sem sub_ confirmado, o registrador de retry retorna false, não lança. Pix comum/cartão mantêm past_due e tratamento anterior. |
| 6 — limpeza | Percorre páginas por id, não apenas as 200 mais antigas. Pendências automáticas incertas não impedem expirar as demais. Sessão terminal sem pagamento libera sua reserva por RPC; não expira sessão aberta por tempo local. Teste com 200 automáticas + 1 comum. |
| 7 — fatura via PUT | existingInvoiceLink removido, assim como os chamados para alterar meio a fim de obter uma fatura. Cartão/fatura continuam no caminho atual de bloqueio e suporte. A única troca de meio mantida é a adesão voluntária NEXT_CYCLE, não uma consulta. |
| 8 — subscription.expired | Pix comum e cartão mantêm evento não tratado como hoje, sem cortar datas/acesso. Para automático exige contrato EXPIRED confirmado e respeita período pago e tolerância atual antes de encerrar. |
| 9 — formato | Dois patches com cabeçalhos Git e separação correta; dry-run e aplicação sequencial em cópia isolada passaram, bytes finais iguais à preparação. Três testes de formato/hash. |
| 10 — textos | Nenhum texto atual de src muda: chamadas sem meio preservam frase anterior. Só quem recebe explicitamente pix_automatico passa a ler o aviso de débito Pix autorizado. |

## Preservação com interruptor desligado
Os mesmos 41 testes de checkout/webhook foram executados contra o código atual intocado e contra a preparação revisada. Incluem Pix e cartão: primeiro pagamento, renovação, atraso, falha com cs_, subscription.expired e fatura vencida. Ambos passaram. Os testes do escritor comprovam que Pix/cartão não acessam o ledger automático e que uma cobrança marcada automática com contrato comum não grava ciclo automático.

O escritor de ciclo consulta e confirma o contrato PIX_AUTOMATICO antes de usar a nova RPC. Autorização não é pagamento. Só mensal; anual/vitalício preservados. Testes não usam cliente real nem credenciais reais; chamadas financeiras dos simuladores são interceptadas.

## Limite da validação de patch
`git apply --check` foi solicitado, mas o ambiente recusou o próprio comando. Não tentei contornar essa restrição e não afirmo que ele foi executado. Alternativa realizada: `patch --dry-run`, aplicação em cópia isolada e comparação byte a byte. A checagem Git específica continua não confirmada e deve ser feita em ambiente que a permita antes da implantação.

## Textos consumidos por src
Todos os consumidores atuais continuam recebendo exatamente:
“Esta assinatura renova automaticamente todo mês no mesmo cartão, até você cancelar. Você pode cancelar a qualquer momento.”

- `src/pages/EscolherPlanoPage.tsx`
- `src/pages/dashboard/MeuPlanoPage.tsx`
- `src/components/MonthlyRenewalNotice.tsx` (inclui os três pontos de CheckoutPage)
- `src/components/PlansUpgradeModal.tsx`
- `src/components/planos/CardsDosPlanos.tsx`

Nenhum desses consumidores passa o meio escolhido; nenhum arquivo src foi alterado. Não apresento isso como uma interface pronta de adesão ou recuperação de fatura. O aviso novo, apenas com meio automático explícito, é:
“Esta assinatura renova automaticamente todo mês por débito Pix autorizado no seu banco, até você cancelar. Você pode cancelar a qualquer momento.”

## Sessão aberta: o que está confirmado
A [visão geral oficial](https://docs.validapay.com.br/referencia/links-pagamento/overview) documenta que sessões expiram em 30 dias e não têm endpoint de atualização. O OpenAPI lido contém POST para criar e GET para consultar sessões; não lista DELETE/encerrar. Assim, NÃO está confirmado que a ValidaPay permita encerrar uma sessão aberta. Este patch não tenta encerrar, trocar seu plano nem liberar por prazo arbitrário. Até confirmar outra saída, devolve o link e o plano original.

## O que segue sem confirmar
- Credenciais/habilitação PJ e sandbox; Felipe informou não ter credenciais específicas.
- Primeiro QR: paga a primeira mensalidade ou apenas autoriza.
- Régua real de tentativas, débito já instruído, feriados e revogação bancária.
- Campo real da URL de autorização na troca NEXT_CYCLE.
- Endpoint/efeito para encerrar sessão aberta ou recuperar fatura SOMENTE por leitura.
- Enum de Pix Automático aceito pela Utmify (continua bloqueado nesse envio).
- Política de tolerância: teto de 10 dias não aprovado.
- Trabalho visual para oferecer adesão, continuar no plano da sessão e orientar pagamento falho.
- Validação real de pagamentos/cancelamentos: não realizada e não substituída por testes em produção.

## Ordem exata futura — não executar agora
0. Resolver pendências externas, aprovar política de acesso e obter autorização nova. Revalidar patches contra a main então vigente. Salvar versões publicadas, verify_jwt e definição atual da RPC de situação de assinatura. Não mover dinheiro para obter uma evidência de teste.
1. Aplicar primeiro o patch independente e depois o patch automático no código. Rodar testes. Volta atrás deste passo: retirar apenas os diffs da preparação; não há estado financeiro a reverter.
2. Aplicar o SQL revisado ANTES de qualquer função automática. Configuração nasce enabled=false. Só seguir se terminar sem erro e grants/RLS/funções forem conferidos. Volta atrás: antes de haver contratos automáticos, restaurar a definição anterior da RPC de acesso salva no passo 0; manter colunas/tabelas de evidência, não apagar dados. Se houver contratos automáticos, não restaurar cegamente uma política que possa cortar acesso pago.
3. Publicar funções na lista abaixo, cada uma preservando verify_jwt/configuração já registrada. A função nova precisa de JWT validado no handler; não inferir autorização só pela configuração. Parar no primeiro erro. Volta atrás: com oferta desligada, restaurar individualmente os artefatos anteriores; se já existir adesão automática, preservar handlers e evidências até reconciliar com GET, não voltar a uma função que ignore esses contratos.
4. Verificar com oferta desligada o comportamento legado; alinhar o visual separadamente antes de habilitar. Sem autorização adicional, não criar contrato/cobrança real. Volta atrás do visual: restaurar somente o visual, mantendo suporte e processamento de contratos existentes.
5. SOMENTE com confirmação externa, testes adequados e aprovação, ligar oferta. Volta atrás: desligar enabled para novas sessões; isso não cancela autorizações nem contratos existentes. Manter processamento das cobranças existentes. Não estornar/cancelar automaticamente como “rollback”.

### Lista exata de publicação do passo 3
1. `validapay-webhook`
2. `payments-reconcile`
3. `subscription-sync-self`
4. `expire-pending-charges`
5. `validapay-pix-automatico`
6. `cancel-subscription`
7. `admin-cancel-subscription`
8. `admin-refund-action`
9. `admin-refund-post-cancel`
10. `ai-page-create`
11. `aliexpress-products`
12. `assinatura-encerramento`
13. `atlas-chat`
14. `atlas-search`
15. `auto-publish-pending`
16. `c7-carteira-admin`
17. `c7-compra`
18. `c7-compras-cron`
19. `chat`
20. `check-pending-refunds`
21. `create-referral`
22. `delete-account`
23. `generate-ai-character`
24. `generate-product-image`
25. `generate-sales-report`
26. `generate-store-banner`
27. `ml-connect`
28. `ml-publish`
29. `ml-sync-stock`
30. `ml-update-listing`
31. `mp-webhook`
32. `request-refund`
33. `send-verification-email`
34. `shopify-authorize`
35. `support-assistant`
36. `utmify-backfill`
37. `validapay-cancel-sweep`
38. `validapay-refund-status`
39. `validapay-checkout`

A correção independente pode ser avaliada/publicada separadamente, apenas em payments-reconcile, sem SQL automático, mediante aprovação própria. Nesta preparação nenhuma função foi publicada.

## Revisão independente
Encontrou uma falha alta: o primeiro pagamento automático podia continuar pending quando a função recebia cs_ em vez de sub_. Corrigido com leitura completa, vínculo único da sessão ao contrato e confirmação de cobrança PAID. A sessão completed sem chargeId também pode ser recuperada por esse vínculo; nunca libera só pelo status da sessão. Quatro testes novos cobrem cs_ com cobrança, completed sem cobrança, webhook perdido e múltiplos contratos ambíguos. Não houve segunda revisão independente; a correção foi exercitada por esses testes.

## Resultado dos testes
182 testes finais: 111 Deno, 42 Vitest, 26 PostgreSQL local e 3 formato/hash. Sete entrypoints conferidos por deno check (seis existentes e um novo). Os 41 casos também passaram contra a base e os quatro da reconciliação com SOMENTE o patch independente; são execuções comparativas adicionais, não novos casos na soma. Mais detalhes no resumo de testes entregue junto aos patches.
