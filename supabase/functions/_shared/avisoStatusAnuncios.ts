// Aviso ao vendedor quando a conferência de status acha anúncio que mudou no Mercado Livre.
// Um aviso por vendedor: com mais de uma mudança, vira resumo.

export const ORIGEM_STATUS = "ml-sync-listings-status";
export type Mudanca = { id: string; ml_item_id: string; title: string | null; antes: string; agora: string };

const PAROU = ["paused", "inactive", "under_review"];
const VOLTOU = ["active", "published"];

export function avisoDasMudancas(mudancas: Mudanca[]): { type: string; title: string; message: string; metadata: Record<string, unknown> } | null {
  const pausados = mudancas.filter((m) => PAROU.includes(m.agora.toLowerCase()));
  const ativos = mudancas.filter((m) => VOLTOU.includes(m.agora.toLowerCase()));
  const total = pausados.length + ativos.length;
  if (total === 0) return null;
  const type = pausados.length > 0 ? "product_paused" : "product_activated";
  if (total === 1) {
    const m = pausados[0] ?? ativos[0];
    return {
      type, title: pausados.length ? "Produto pausado" : "Produto ativado",
      message: `${m.title?.trim() || m.ml_item_id} ${pausados.length ? "foi pausado" : "voltou a ficar ativo"}.`,
      metadata: { origem: ORIGEM_STATUS, publication_id: m.id, ml_item_id: m.ml_item_id, previous_status: m.antes, current_status: m.agora },
    };
  }
  const partes = [
    pausados.length ? `${pausados.length} ${pausados.length === 1 ? "foi pausado" : "foram pausados"}` : "",
    ativos.length ? `${ativos.length} ${ativos.length === 1 ? "voltou a ficar ativo" : "voltaram a ficar ativos"}` : "",
  ].filter(Boolean);
  return {
    type, title: "Seus anúncios mudaram no Mercado Livre",
    message: `Dos seus anúncios, ${partes.join(" e ")}. Veja em Publicações.`,
    metadata: { origem: ORIGEM_STATUS, resumo: true, pausados: pausados.length, ativos: ativos.length },
  };
}
