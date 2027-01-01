---
atualizado: 2027-01-01
fontes: [src/lib/planPricing.ts, src/lib/planLimits.ts]
---
# Planos e preços

> 28/12/2026: a trava `FREE_PUBLICATION_USED` não existe mais no código; quem não tem plano pago conta como sem plano.

**Não existe plano grátis** (30/12/2026): sem plano pago a pessoa conhece o painel e o catálogo, mas não publica nem usa IA (desde 01/01/2027; de 30/12 a 01/01 o painel ficou trancado) → [[Painel só com plano pago]]. No código, `gratis` quer dizer "sem plano". Planos pagos: `base`, `pro`, `business` (há também `go`, com limites iguais ao base).

| Plano | Mensal | Vitalício | "De" (riscado) |
|---|---|---|---|
| Base | R$ 39,90 | R$ 89,90 | R$ 107,88 |
| Pro | R$ 79,90 | R$ 179,80 | R$ 215,76 |
| Business | R$ 189,90 | R$ 427,90 | R$ 513,48 |

- **Aumento de 29/11/2026 (pedido do dono):** mensal Base 39,90 → 49,90 e Pro 79,80 → 89,90; Business, anual e vitalício não mudaram. Trocado no site (`planPricing.ts`, `PricingSection`, Configurações, Planos, checkout, Termos), no `validapay-checkout` (`PLAN_AMOUNT`), em `_shared/planUpgradePolicy.ts` (diferença de upgrade: Base→Pro R$ 40, Pro→Business R$ 100, Base→Business R$ 140) e nos textos do Atlas/suporte. **O valor cobrado de verdade é o preço cadastrado na ValidaPay** (secrets `VALIDAPAY_PRICE_BASE`/`VALIDAPAY_PRICE_PRO`). Em 01/12/2026 os seis IDs foram conferidos por sessões sem pagamento: Base 49,90, Pro 89,90, Business 189,90; anuais 430,92/861,84/2.278,80. Base/Pro mensais e Business mensal/anual receberam preços novos e secrets trocados; preços antigos e assinaturas ativas preservados.
- Ciclo anual foi substituído pelo **vitalício** (pagamento único) → [[Vitalício com pagamento único]]. Assinaturas anuais antigas continuam como estão.
- **Vitalício fora da venda (teste de 2 semanas, desde 2026-11-20):** `LIFETIME_PLAN_ENABLED = false` em `src/lib/planPricing.ts` esconde o seletor Mensal/Vitalício no modal de planos, no `/checkout` e na `PricingSection`, além do card "Base Vitalício" que ocupava o lugar do Business. Links `?cycle=lifetime|annual` ou `?plan|plano=vitalicio` voltam para `/checkout` só com o mensal. Quem já comprou continua vitalício (`subscriptions.purchase_kind = 'lifetime'`, status `active`). Para voltar a vender: `true`.

## Decisão vigente em 03/12/2026
- Mensal Base R$39,90, Pro R$79,90, Business R$189,90. Sem descontos em novas compras: cupons, oferta anual de boas-vindas e indicação desligados, inclusive prévia Sandbox e links de convite antigos.
- Dois preços MONTHLY novos cadastrados e conferidos na ValidaPay, sem compareAtPrice; `_shared/planPriceConfig.ts` seleciona `VALIDAPAY_PRICE_BASE_20261203`/`VALIDAPAY_PRICE_PRO_20261203` no checkout e upgrade explícito. Secrets e contratos históricos preservados.
- Diferenças atuais: Base→Pro R$40, Pro→Business R$110, Base→Business R$150; preservadas as guardas que recusam contratos históricos com valor diferente da matriz atual.
- 27 testes Vitest e 3 Deno passaram. Modal e checkout conferidos com sessão; chamada de compra da conta disponível recusada por plano já ativo (409), sem nova assinatura. Duas sessões descartáveis diretamente na ValidaPay mostraram R$39,90 e R$79,90 sem desconto, sem pagamento e sem linhas de teste no banco.

## Limites principais
| | Base/Go | Pro | Business |
|---|---|---|---|
| Anúncios ativos e novos/mês no ML | 50 | 300 | ilimitado |
| Publicação em massa, variações, sync automático | não | sim | sim |
| Imagens IA/mês | 20 | 100 | 300 |
| Vídeos IA/mês | 0 | 10 | 30 |
| Mensagens Atlas/dia | 40 | 150 | 400 |

- O bloqueio **real** é no servidor: `supabase/functions/_shared/plan-limits.ts`. O `src/lib/planLimits.ts` só espelha para a UI — mudou um, mude o outro.

## Onde está no código
`src/lib/planPricing.ts`, `src/lib/planLimits.ts`, `src/hooks/usePlan.ts`, `src/hooks/usePlanLimits.ts`, `src/components/PlansUpgradeModal.tsx`, `_shared/lifetimePlans.ts`.

Ver também: [[Assinatura e checkout]], [[ValidaPay]].
