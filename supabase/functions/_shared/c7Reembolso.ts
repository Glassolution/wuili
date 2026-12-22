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
const r2 = (v: number) => Math.round(v * 100) / 100;

const PAGAMENTO_DEVOLVIDO = new Set(["refunded", "charged_back"]);
const PAGAMENTO_SEM_VALOR = new Set(["rejected", "cancelled"]);

/** Data do reembolso de um pagamento: o reembolso em si, nunca a última atualização do pedido. */
function dataDoReembolso(p: MlPedido): string | null {
  const refunds = Array.isArray(p?.refunds) ? p.refunds : [];
  return maisRecente(refunds.map((r: MlPedido) => dataValida(r?.date_created)))
    ?? dataValida(p?.date_refunded)
    ?? dataValida(p?.date_last_modified)
    ?? dataValida(p?.date_last_updated);
}

/**
 * Situação da venda para o comprador: reembolsada (pagamento devolvido, inteiro
 * ou em parte), cancelada, ou vendida. `mudou_em` = quando cancelou/reembolsou:
 * cancel_detail.date ou a data do reembolso do pagamento. last_updated do pedido NÃO
 * serve (qualquer atualização do pedido mexe nela e reiniciaria o prazo de 48 h).
 * `parcial`: o comprador recebeu de volta menos do que pagou (venda não cancelada).
 */
export function situacaoDaVenda(o: MlPedido): { situacao: SituacaoMl; mudou_em: string | null; parcial?: boolean } {
  const pagamentos = (Array.isArray(o?.payments) ? o.payments : []) as MlPedido[];
  const devolvidos = pagamentos.filter((p) =>
    PAGAMENTO_DEVOLVIDO.has(String(p?.status ?? "").toLowerCase()) || Number(p?.transaction_amount_refunded ?? 0) > 0
  );
  const cancelada = String(o?.status ?? "").toLowerCase() === "cancelled";
  const dataCancelamento = dataValida(o?.cancel_detail?.date);
  if (devolvidos.length > 0) {
    let pago = 0;
    let devolvido = 0;
    for (const p of pagamentos) {
      const st = String(p?.status ?? "").toLowerCase();
      if (PAGAMENTO_SEM_VALOR.has(st)) continue;
      const valor = Number(p?.total_paid_amount ?? (Number(p?.transaction_amount ?? 0) + Number(p?.shipping_cost ?? 0)));
      const volta = Number(p?.transaction_amount_refunded ?? 0);
      pago += Number.isFinite(valor) ? valor : 0;
      // "refunded" sem o valor informado: devolvido inteiro.
      devolvido += volta > 0 ? volta : PAGAMENTO_DEVOLVIDO.has(st) ? (Number.isFinite(valor) ? valor : 0) : 0;
    }
    const parcial = !cancelada && pago > 0 && r2(devolvido) < r2(pago) - 0.01;
    return {
      situacao: "reembolsada",
      mudou_em: maisRecente(devolvidos.map(dataDoReembolso)) ?? dataCancelamento,
      ...(parcial ? { parcial: true } : {}),
    };
  }
  if (cancelada) return { situacao: "cancelada", mudou_em: dataCancelamento };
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
  c7_etiqueta?: { status?: string | null } | null;
  guardado_ate?: string | null;
};

/** Status da C7 em que o produto já saiu (ou voltou): aí é devolução, não reembolso em dinheiro. */
export const C7_JA_ENVIADO = new Set(["ENVIADO", "ENTREGUE", "DEVOLVIDO"]);
export const MSG_JA_ENVIADO = "O produto já foi enviado. Use o botão Devolução ou reembolso no pedido.";

/** O produto já saiu da C7 (status, etiqueta UTILIZADA) ou voltou guardado. Mesma regra da 0108. */
export function compraJaEnviada(c: CompraParaReembolso | null): boolean {
  if (!c) return false;
  return C7_JA_ENVIADO.has(String(c.c7_status ?? "").toUpperCase())
    || String(c.c7_etiqueta?.status ?? "").toUpperCase() === "UTILIZADA"
    || !!c.guardado_ate;
}

export type EntradaVerificacao = {
  compra: CompraParaReembolso | null;
  /** Pedido de reembolso desta compra já aberto (pendente) ou aprovado. */
  pedidoExistente: "pendente" | "aprovado" | null;
  /** Reembolso por PIX do fluxo antigo (tipo 'pedido') em andamento ou enviado. */
  reembolsoPixAntigo: boolean;
  /** Consulta ao ML na hora, uma por venda do envio. null = ML não respondeu. */
  ml: Array<{ situacao: SituacaoMl; mudou_em: string | null; parcial?: boolean }> | null;
  agora: Date;
};

export type ResultadoVerificacao =
  | { ok: true; valor: number; situacao: "cancelada" | "reembolsada"; mudou_em: string; horas: number; parcial: boolean }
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
  // Produto já saiu (ou voltou): pela regra da C7 é devolução (sem defeito = guardado), não dinheiro.
  if (compraJaEnviada(c)) return { ok: false, motivo: "ja_enviado", mensagem: MSG_JA_ENVIADO };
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
  // Reembolso parcial no ML: passa na verificação, mas nunca é aprovado sozinho (vai para o admin).
  const parcial = e.ml.some((v) => v.parcial === true);
  return { ok: true, valor: Math.round(Number(c.valor_pago) * 100) / 100, situacao, mudou_em: quando, horas: Math.max(0, Math.round(horas * 10) / 10), parcial };
}

// ── Fora do normal (0108: no lugar do teto diário) ──────────────────────────
export const ALERTA_VENDEDOR_POR_DIA = 3;
/** Sem histórico a média é zero: abaixo deste total do dia não alerta (evita alarme no 1º reembolso). */
export const ALERTA_TOTAL_PISO = 100;

export function foraDoNormal(n: { do_vendedor_hoje?: number; total_hoje?: number; media_14d?: number }): { vendedor: boolean; total: boolean } {
  const total = Number(n.total_hoje ?? 0);
  const media = Number(n.media_14d ?? 0);
  return {
    vendedor: Number(n.do_vendedor_hoje ?? 0) >= ALERTA_VENDEDOR_POR_DIA,
    total: total >= ALERTA_TOTAL_PISO && total > 2 * media,
  };
}
