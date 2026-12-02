---
atualizado: 2026-12-02
fontes: [src/lib/planPricing.ts, src/lib/planLimits.ts]
---
# Planos e preços

O **plano grátis é utilizável** e inclui 1 publicação no Mercado Livre, uma única vez na vida da conta; pausar, excluir ou encerrar não libera outra. Na segunda tentativa, abre o modal de planos. Planos pagos: `base`, `pro`, `business` (há também `go`, com limites iguais ao base).

| Plano | Mensal | Vitalício | "De" (riscado) |
|---|---|---|---|
| Base | R$ 49,90 | R$ 89,90 | R$ 107,88 |
| Pro | R$ 89,90 | R$ 179,80 | R$ 215,76 |
| Business | R$ 189,90 | R$ 427,90 | R$ 513,48 |

- **Aumento de 29/11/2026 (pedido do dono):** mensal Base 39,90 → 49,90 e Pro 79,80 → 89,90; Business, anual e vitalício não mudaram. Trocado no site (`planPricing.ts`, `PricingSection`, Configurações, Planos, checkout, Termos), no `validapay-checkout` (`PLAN_AMOUNT`), em `_shared/planUpgradePolicy.ts` (diferença de upgrade: Base→Pro R$ 40, Pro→Business R$ 100, Base→Business R$ 140) e nos textos do Atlas/suporte. **O valor cobrado de verdade é o preço cadastrado na ValidaPay** (secrets `VALIDAPAY_PRICE_BASE`/`VALIDAPAY_PRICE_PRO`). Em 01/12/2026 os seis IDs foram conferidos por sessões sem pagamento: Base 49,90, Pro 89,90, Business 189,90; anuais 430,92/861,84/2.278,80. Base/Pro mensais e Business mensal/anual receberam preços novos e secrets trocados; preços antigos e assinaturas ativas preservados.
- Ciclo anual foi substituído pelo **vitalício** (pagamento único) → [[Vitalício com pagamento único]]. Assinaturas anuais antigas continuam como estão.
- **Vitalício fora da venda (teste de 2 semanas, desde 2026-11-20):** `LIFETIME_PLAN_ENABLED = false` em `src/lib/planPricing.ts` esconde o seletor Mensal/Vitalício no modal de planos, no `/checkout` e na `PricingSection`, além do card "Base Vitalício" que ocupava o lugar do Business. Links `?cycle=lifetime|annual` ou `?plan|plano=vitalicio` voltam para `/checkout` só com o mensal. Quem já comprou continua vitalício (`subscriptions.purchase_kind = 'lifetime'`, status `active`). Para voltar a vender: `true`.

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
