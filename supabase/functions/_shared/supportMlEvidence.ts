import { MOTIVO_MERCADO_ENVIOS, PASSOS_MERCADO_ENVIOS_TEXTO } from "./mercadoEnvios.ts";

export const SUPPORT_ML_EVIDENCE_PROMPT = `Diagnóstico de anúncios e envios:
- Para anúncio pausado, em revisão ou com problema, consulte verificar_conta_mercado_livre antes de responder. A permissão da conta para publicar não explica a pausa de um anúncio.
- mercadoenvios, inclusive not_accepted, não comprova que Mercado Envios esteja ligado ou desligado, que falte etiqueta ou que tenha causado pausa. A Velo não bloqueia publicação por esse campo.
- Use anuncios_pausados_registrados para explicar somente o motivo registrado na Velo, deixando claro que não é uma consulta ao estado atual do anúncio no Mercado Livre. Se houver vários, pergunte qual produto; se faltar motivo ou a consulta falhar, peça o nome ou código do anúncio e a mensagem do Mercado Livre, sem inventar causas.
- Campos de telefone, endereço e documento omitidos na resposta não comprovam cadastro incompleto. Só informe uma pendência quando houver código explícito correspondente.
- Anúncio publicado com "Entrega a combinar" ou sem Mercado Envios: explique que ${MOTIVO_MERCADO_ENVIOS.charAt(0).toLowerCase()}${MOTIVO_MERCADO_ENVIOS.slice(1)} Passo a passo: ${PASSOS_MERCADO_ENVIOS_TEXTO} Diga que o aviso na Velo some sozinho em até algumas horas depois de ativar. Se a pessoa já tentou e não conseguiu, chame "acionar_suporte_humano".
- Nunca recomende criar um anúncio de teste para ativar Mercado Envios nem prometa ativação. Não use respostas anteriores da IA ou artigos como prova do estado da conta; corrija orientações anteriores que contradigam estas regras.`;

type MlAccount = { nickname?: string; user_type?: string; status?: {
  list?: { allow?: boolean; codes?: unknown[] }; sell?: { allow?: boolean; codes?: unknown[] }; mercadoenvios?: string;
} };
export function accountEvidence(me: MlAccount, translate: Record<string, string>) {
  const st = me.status ?? {};
  const codes = [...new Set([...(Array.isArray(st.list?.codes) ? st.list.codes : []),
    ...(Array.isArray(st.sell?.codes) ? st.sell.codes : [])].map(String))];
  return {
    pode_publicar: st.list?.allow === true && st.sell?.allow === true,
    apelido_conta: me.nickname ?? null, tipo_conta: me.user_type ?? null,
    mercadoenvios: typeof st.mercadoenvios === "string" ? st.mercadoenvios : null,
    mercado_envios_ativo: null,
    bloqueios: codes.map(c => translate[c] ?? `código do Mercado Livre não reconhecido: ${c}`),
    observacao: SUPPORT_ML_EVIDENCE_PROMPT,
  };
}

type Publication = { ml_item_id: string | null; title: string | null; status: string | null;
  paused_reason: string | null; updated_at: string | null };
const PAUSE_REASONS: Record<string, string> = {
  velo_out_of_stock: "A Velo registrou pausa por falta de estoque na fornecedora.",
  velo_fora_do_catalogo: "A Velo pausou porque o produto saiu do catálogo (não volta sozinho).",
  assinatura_encerrada: "A Velo pausou porque o plano acabou. Assinando de novo e com o Mercado Livre conectado, volta sozinho se tiver estoque.",
};
export function publicationEvidence(rows: Publication[]) {
  return rows.filter(row => row.status === "paused").map(row => ({
    anuncio: row.ml_item_id, produto: row.title, registrado_em: row.updated_at,
    fonte: "registro da Velo, não é o estado atual consultado no Mercado Livre",
    motivo_registrado: PAUSE_REASONS[row.paused_reason ?? ""] ?? null,
  }));
}