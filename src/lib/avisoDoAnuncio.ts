import { MOTIVO_MERCADO_ENVIOS } from "../../supabase/functions/_shared/mercadoEnvios";

export type AnuncioComAviso = {
  status: string | null;
  paused_reason?: string | null;
  price?: number | null;
  preco_recusado_custo?: number | null;
  preco_sugerido?: number | null;
  sem_mercado_envios_em?: string | null;
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** O que a pessoa precisa saber deste anúncio: preço a ajustar ou pausa pelo fim do plano. */
export function avisoDoAnuncio(a: AnuncioComAviso): { curto: string; completo: string; sugerido: number | null; ativarEnvio?: boolean } | null {
  if (a.status === "paused" && a.paused_reason === "assinatura_encerrada") {
    return {
      curto: "Pausado: o plano acabou",
      completo: "Este anúncio foi pausado porque o seu plano acabou. Assine de novo e conecte o Mercado Livre: se ainda tiver estoque, ele volta sozinho.",
      sugerido: null,
    };
  }
  const custo = Number(a.preco_recusado_custo ?? 0), sugerido = Number(a.preco_sugerido ?? 0);
  if (custo > 0 && sugerido > 0 && (a.status === "active" || a.status === "paused")) {
    return {
      curto: `Ajuste o preço: sugerido ${brl(sugerido)}`,
      completo: `O custo deste produto subiu para ${brl(custo)} e o Mercado Livre não aceitou o novo preço. Para manter a sua margem, o preço sugerido é ${brl(sugerido)}.`,
      sugerido,
    };
  }
  if (a.sem_mercado_envios_em && (a.status === "active" || a.status === "paused")) {
    return {
      curto: "Ative o Mercado Envios",
      completo: `A entrega deste anúncio ficou como “a combinar”. ${MOTIVO_MERCADO_ENVIOS}`,
      sugerido: null,
      ativarEnvio: true,
    };
  }
  return null;
}
