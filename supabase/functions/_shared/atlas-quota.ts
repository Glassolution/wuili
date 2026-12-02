/**
 * Cota diária do Tilo, por usuário e por plano.
 *
 * Só conta o que realmente custou: linhas de `atlas_usage_logs` com
 * `origem = 'modelo'`. Resposta resolvida em código (FAQ, guia, recusa) não
 * gasta cota, porque não chamou modelo nenhum.
 *
 * O resumo progressivo de contexto também chama modelo, mas é custo interno da
 * plataforma e não uma resposta pedida pelo usuário — por isso a etapa
 * `resumo_contexto` fica de fora da contagem.
 */
/**
 * Só precisamos do `from()` do client. Tipar estruturalmente evita amarrar este
 * módulo à versão do SDK usada por quem chama.
 */
type Client = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- superfície mínima do client Supabase
  from: (table: string) => any;
} | null;

import { PLAN_LIMITS, normalizePlanKey } from "./plan-limits.ts";
import { ATLAS_ETAPA_MEMORIA } from "./atlas-memoria.ts";
import { readAccessPlan } from "./subscriptionAccess.ts";
import { brasiliaUsageDay } from "./usagePeriods.ts";

export const ATLAS_ETAPA_RESUMO = "resumo_contexto";

/** Ponto de partida. Vamos calibrar com dados reais de atlas_usage_logs. */
export const ATLAS_QUOTAS: Record<string, number | null> = {
  gratis: PLAN_LIMITS.gratis.atlasMessagesPerDay,
  base: PLAN_LIMITS.base.atlasMessagesPerDay,
  pro: PLAN_LIMITS.pro.atlasMessagesPerDay,
  business: PLAN_LIMITS.business.atlasMessagesPerDay,
};

/** Acima disso um usuário business vira log de alerta para revisarmos. */
const ALERTA_BUSINESS = 300;

export type AtlasQuota = {
  plano: string;
  limite: number | null;
  usadas: number;
  restantes: number | null;
  permitido: boolean;
};

export async function contarUsoDoTilo(supabase: NonNullable<Client>, userId: string, inicio: string): Promise<{
  count: number | null;
  error: { message: string } | null;
}> {
  return supabase
    .from("atlas_usage_logs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("origem", "modelo")
    .neq("etapa", ATLAS_ETAPA_RESUMO)
    // Atualizar a memória também é custo interno, não resposta pedida.
    .neq("etapa", ATLAS_ETAPA_MEMORIA)
    .gte("created_at", inicio);
}

const normalizarPlano = (valor: unknown): string => normalizePlanKey(valor);

/**
 * Estado da cota do usuário agora.
 *
 * Nunca lança: se o banco não responder, libera a conversa. Bloquear alguém por
 * causa de uma falha nossa de leitura é o pior dos dois erros possíveis.
 */
export const checarQuotaAtlas = async (supabase: Client, userId: string): Promise<AtlasQuota> => {
  const liberado = (plano = "gratis"): AtlasQuota => ({
    plano,
    limite: ATLAS_QUOTAS[plano] ?? null,
    usadas: 0,
    restantes: ATLAS_QUOTAS[plano] ?? null,
    permitido: true,
  });

  if (!supabase) return liberado();

  try {
    const plano = normalizarPlano(await readAccessPlan(supabase, userId));
    const limite = ATLAS_QUOTAS[plano] ?? null;

    const { count, error } = await contarUsoDoTilo(supabase, userId, brasiliaUsageDay().start);

    if (error) {
      console.error("atlas quota leitura falhou", error.message);
      return liberado(plano);
    }

    const usadas = count ?? 0;

    if (limite === null) {
      if (usadas >= ALERTA_BUSINESS) {
        console.warn("atlas quota alerta business", JSON.stringify({ userId, usadas }));
      }
      return { plano, limite: null, usadas, restantes: null, permitido: true };
    }

    return {
      plano,
      limite,
      usadas,
      restantes: Math.max(0, limite - usadas),
      permitido: usadas < limite,
    };
  } catch (e) {
    console.error("atlas quota falhou", e);
    return liberado();
  }
};

export const mensagemDeQuotaEsgotada = (quota: AtlasQuota) =>
  quota.plano === "gratis"
    ? `Você já usou as ${quota.limite} mensagens de hoje com o Tilo. 😄\n\nElas voltam amanhã. Se quiser conversar sem esse limite apertado, os planos pagos liberam bem mais mensagens por dia.`
    : `Você chegou ao limite de ${quota.limite} mensagens do Tilo por hoje no plano ${quota.plano}. Elas voltam amanhã.\n\nSe precisa conversar mais, o plano superior amplia esse limite — enquanto isso dá para seguir publicando e acompanhando seus anúncios normalmente.`;
