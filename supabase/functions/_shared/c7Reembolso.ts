// Regras do "Pedir reembolso" da carteira do vendedor (rodada 5, 19/12/2026).
// Funções puras: a c7-compra lê o banco e o Mercado Livre e decide aqui.
//
// Vale para venda cancelada ou reembolsada ao comprador no Mercado Livre, pedida
// em até 48 horas, paga pela Velo (compra na C7 feita e cobrada), uma por venda
// (envio), e no máximo o que o vendedor pagou na C7 (produto + FLEX).

export const PRAZO_REEMBOLSO_HORAS = 48;

export type SituacaoMl = "vendida" | "cancelada" | "reembolsada";

// deno-lint-ignore no-explicit-any -- pedido cru do Mercado Livre
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type MlPedido = any;

const dataValida = (v: unknown): string | null => {
  if (typeof v !== "string" || !v) return null;
  return Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null;
};
const maisRecente = (datas: Array<string | null>): string | null =>
  datas.filter((d): d is string => !!d).sort().at(-1) ?? null;

/**
 * Situação da venda para o comprador: reembolsada (pagamento devolvido, inteiro
 * ou em parte), cancelada, ou vendida. `mudou_em` = quando cancelou/reembolsou.
 */
export function situacaoDaVenda(o: MlPedido): { situacao: SituacaoMl; mudou_em: string | null } {
  const pagamentos = Array.isArray(o?.payments) ? o.payments : [];
  const devolvidos = pagamentos.filter((p: MlPedido) =>
    ["refunded", "charged_back"].includes(String(p?.status ?? "").toLowerCase()) || Number(p?.transaction_amount_refunded ?? 0) > 0
  );
  const ultimaAtualizacao = dataValida(o?.last_updated) ?? dataValida(o?.date_last_updated);
  if (devolvidos.length > 0) {
    return {
      situacao: "reembolsada",
      mudou_em: maisRecente(devolvidos.map((p: MlPedido) => dataValida(p?.date_last_modified) ?? dataValida(p?.date_last_updated))) ?? ultimaAtualizacao,
    };
  }
  if (String(o?.status ?? "").toLowerCase() === "cancelled") {
    return { situacao: "cancelada", mudou_em: dataValida(o?.cancel_detail?.date) ?? ultimaAtualizacao };
  }
  return { situacao: "vendida", mudou_em: null };
}

/** Situação gravada no banco (orders.status / raw) — para a lista, sem ir ao ML. */
export function situacaoGuardada(status: string | null | undefined, raw: MlPedido): SituacaoMl {
  const s = situacaoDaVenda(raw ?? { status });
  if (s.situacao !== "vendida") return s.situacao;
  return String(status ?? "").toLowerCase() === "cancelled" ? "cancelada" : "vendida";
}

export type CompraParaReembolso = {
  estado: string;
  valor_pago: number | null;
  c7_status: string | null;
  devolvida_ao_saldo_em: string | null;
};

export type EntradaVerificacao = {
  compra: CompraParaReembolso | null;
  /** Pedido de reembolso desta compra já aberto (pendente) ou aprovado. */
  pedidoExistente: "pendente" | "aprovado" | null;
  /** Reembolso por PIX do fluxo antigo (tipo 'pedido') em andamento ou enviado. */
  reembolsoPixAntigo: boolean;
  /** Consulta ao ML na hora, uma por venda do envio. null = ML não respondeu. */
  ml: Array<{ situacao: SituacaoMl; mudou_em: string | null }> | null;
  agora: Date;
};

export type ResultadoVerificacao =
  | { ok: true; valor: number; situacao: "cancelada" | "reembolsada"; mudou_em: string; horas: number }
  | { ok: false; motivo: string; mensagem: string; ja_devolvido?: boolean };

const ESTADOS_DEVOLVIDOS = new Set(["recusada", "cancelada", "ja_paga_fora"]);
const C7_SEM_ENVIO = new Set(["CANCELADO", "ESTORNADO", "REEMBOLSADO"]);

/** A compra desta venda já voltou (ou nunca saiu) do Saldo Velo sozinha. */
export function jaDevolvidoAoSaldo(c: CompraParaReembolso | null): boolean {
  if (!c) return false;
  return !!c.devolvida_ao_saldo_em || ESTADOS_DEVOLVIDOS.has(c.estado) || (c.estado === "feita" && C7_SEM_ENVIO.has(String(c.c7_status ?? "").toUpperCase()));
}

/** As 5 conferências do "Verificar reembolso", na ordem, com o motivo em linguagem simples. */
export function verificarReembolso(e: EntradaVerificacao): ResultadoVerificacao {
  const c = e.compra;
  if (jaDevolvidoAoSaldo(c)) {
    // Pedido feito na C7 e cancelado lá (ou crédito já aberto): o valor está "a entrar" até a C7 creditar.
    const aEntrar = c?.estado === "feita";
    return {
      ok: false,
      motivo: "ja_devolvido",
      ja_devolvido: true,
      mensagem: aEntrar
        ? "O valor desta venda já está voltando para o seu Saldo Velo (a entrar, até a C7 creditar). Não precisa pedir."
        : "O pedido desta venda não chegou a sair na C7: o valor ficou no seu Saldo Velo. Não precisa pedir.",
    };
  }
  if (!c || c.estado !== "feita" || !(Number(c.valor_pago) > 0)) {
    const andando = c && ["aguardando_pix", "na_fila", "enviando"].includes(c.estado);
    return {
      ok: false,
      motivo: "nao_paga_pela_velo",
      mensagem: andando
        ? "O pagamento desta venda ainda está em andamento. Espere terminar para pedir reembolso."
        : "Esta venda não foi paga pela Velo. O reembolso vale só para pedidos pagos aqui.",
    };
  }
  if (e.reembolsoPixAntigo) {
    return { ok: false, motivo: "ja_reembolsado", mensagem: "Esta venda já tem um reembolso por PIX em andamento ou concluído." };
  }
  if (e.pedidoExistente === "aprovado") {
    return { ok: false, motivo: "ja_reembolsado", mensagem: "O reembolso desta venda já foi aprovado: o valor está a entrar no seu Saldo Velo." };
  }
  if (e.pedidoExistente === "pendente") {
    return { ok: false, motivo: "pedido_aberto", mensagem: "Você já pediu o reembolso desta venda. Ele está em análise." };
  }
  if (!e.ml) {
    return { ok: false, motivo: "ml_fora", mensagem: "Não deu para consultar o Mercado Livre agora. Tente de novo em alguns minutos." };
  }
  if (e.ml.length === 0 || e.ml.some((v) => v.situacao === "vendida")) {
    return {
      ok: false,
      motivo: "venda_ativa",
      mensagem: e.ml.length > 1 && e.ml.some((v) => v.situacao !== "vendida")
        ? "Só uma parte deste carrinho foi cancelada no Mercado Livre. Fale com o suporte para ver o reembolso."
        : "O Mercado Livre mostra esta venda como ativa. O reembolso vale só para vendas canceladas ou reembolsadas.",
    };
  }
  const quando = maisRecente(e.ml.map((v) => v.mudou_em));
  if (!quando) {
    return { ok: false, motivo: "sem_data", mensagem: "Não deu para ver no Mercado Livre quando a venda foi cancelada. Fale com o suporte." };
  }
  const horas = (e.agora.getTime() - Date.parse(quando)) / 3_600_000;
  if (horas > PRAZO_REEMBOLSO_HORAS) {
    return { ok: false, motivo: "fora_do_prazo", mensagem: "Passaram mais de 48 horas desde o cancelamento no Mercado Livre. O reembolso precisa ser pedido em até 48 horas." };
  }
  const situacao = e.ml.some((v) => v.situacao === "reembolsada") ? "reembolsada" : "cancelada";
  return { ok: true, valor: Math.round(Number(c.valor_pago) * 100) / 100, situacao, mudou_em: quando, horas: Math.max(0, Math.round(horas * 10) / 10) };
}
