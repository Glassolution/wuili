/**
 * Texto dos planos para o Tilo, gerado das constantes do código
 * (planCatalog.ts + plan-limits.ts). Mudou preço ou limite lá, o Tilo já
 * fala o número novo; nada de tabela escrita à mão no prompt.
 */
import { PLAN_LIMITS, type PlanKey } from "./plan-limits.ts";
import { LIFETIME_PLAN_ENABLED, VELO_PLAN_PRICES } from "./planCatalog.ts";

const NOMES: Record<PlanKey, string> = { gratis: "Conta sem plano", base: "Base", pro: "Pro", business: "Business" };

export const formatarReais = (valor: number) =>
  `R$ ${valor.toFixed(2).replace(".", ",")}`;

const teto = (n: number | null, unidade: string) => (n === null ? `${unidade} sem limite` : `${n} ${unidade}`);

export const nomeDoPlano = (plano: PlanKey) => NOMES[plano];

/** Uma frase por plano, em prosa, para o prompt e para o contexto do lojista. */
export const descreverPlano = (plano: PlanKey): string => {
  const l = PLAN_LIMITS[plano];
  if (plano === "gratis") {
    return `${NOMES.gratis}: sem publicações no Mercado Livre (é preciso um plano pago para publicar), ${teto(l.aiImagesPerMonth, "imagens com IA por mês")} e ${teto(l.atlasMessagesPerDay, "mensagens do Tilo por dia")}.`;
  }
  const preco = VELO_PLAN_PRICES[plano].monthly;
  const recursos = [
    teto(l.mlActiveListings, "anúncios ativos"),
    teto(l.mlPublicationsPerMonth, "publicações por mês"),
    l.mlVariations ? "anúncios com variações" : "sem variações",
    l.mlAutoSync ? "ajuste automático de preço e estoque" : null,
    teto(l.aiImagesPerMonth, "imagens com IA por mês"),
    l.aiVideosPerMonth ? teto(l.aiVideosPerMonth, "vídeos com IA por mês") : "sem vídeos com IA",
    teto(l.atlasMessagesPerDay, "mensagens do Tilo por dia"),
  ].filter(Boolean);
  return `${NOMES[plano]} (${formatarReais(preco)} por mês): ${recursos.join(", ")}.`;
};

export const textoDosPlanos = (): string =>
  [
    ...(["gratis", "base", "pro", "business"] as PlanKey[]).map(descreverPlano),
    LIFETIME_PLAN_ENABLED ? "Também há o plano vitalício, com pagamento único." : "O plano vitalício não está à venda agora.",
    "Todos os planos pagos são mensais.",
  ].join("\n");
