import { describe, expect, it } from "vitest";
import { compraJaEnviada, foraDoNormal, jaDevolvidoAoSaldo, MSG_JA_ENVIADO, situacaoDaVenda, situacaoGuardada, verificarReembolso, type EntradaVerificacao } from "./c7Reembolso";

const agora = new Date("2026-12-19T12:00:00Z");
// C7 ainda não enviou (PAGO): é o caso em que o reembolso em dinheiro vale (0108).
const compra = { estado: "feita", valor_pago: 57.4, c7_status: "PAGO", devolvida_ao_saldo_em: null, c7_etiqueta: { status: "GERADA" }, guardado_ate: null };
const base: EntradaVerificacao = {
  compra,
  pedidoExistente: null,
  reembolsoPixAntigo: false,
  ml: [{ situacao: "cancelada", mudou_em: "2026-12-18T20:00:00.000Z" }],
  agora,
};

describe("situação da venda no ML", () => {
  it("cancelada usa a data do cancelamento", () => {
    expect(situacaoDaVenda({ status: "cancelled", cancel_detail: { date: "2026-12-18T10:00:00-03:00" }, last_updated: "2026-12-19T00:00:00Z" }))
      .toEqual({ situacao: "cancelada", mudou_em: "2026-12-18T13:00:00.000Z" });
  });
  it("pagamento devolvido = reembolsada, mesmo com a venda 'paid'", () => {
    const s = situacaoDaVenda({ status: "paid", payments: [{ status: "approved", transaction_amount_refunded: 30, date_last_modified: "2026-12-19T01:00:00Z" }] });
    expect(s.situacao).toBe("reembolsada");
    expect(s.mudou_em).toBe("2026-12-19T01:00:00.000Z");
  });
  it("venda paga e sem devolução = vendida", () => {
    expect(situacaoDaVenda({ status: "paid", payments: [{ status: "approved" }] }).situacao).toBe("vendida");
  });
  it("lista usa o status guardado quando o raw não tem nada", () => {
    expect(situacaoGuardada("cancelled", null)).toBe("cancelada");
    expect(situacaoGuardada("paid", {})).toBe("vendida");
  });
});

describe("verificar reembolso", () => {
  it("passa: cancelada há 16 h, valor = o pago", () => {
    const r = verificarReembolso(base);
    expect(r).toMatchObject({ ok: true, valor: 57.4, situacao: "cancelada", horas: 16 });
  });
  it("não paga pela Velo", () => {
    expect(verificarReembolso({ ...base, compra: null })).toMatchObject({ ok: false, motivo: "nao_paga_pela_velo" });
    expect(verificarReembolso({ ...base, compra: { ...compra, estado: "na_fila" } }).ok).toBe(false);
  });
  it("já devolvido sozinho (C7 cancelou, recusou, venda cancelada antes da compra)", () => {
    for (const c of [
      { ...compra, c7_status: "CANCELADO" },
      { ...compra, estado: "recusada" },
      { ...compra, estado: "cancelada" },
      { ...compra, devolvida_ao_saldo_em: "2026-12-18T00:00:00Z" },
    ]) {
      expect(jaDevolvidoAoSaldo(c)).toBe(true);
      expect(verificarReembolso({ ...base, compra: c })).toMatchObject({ ok: false, motivo: "ja_devolvido", ja_devolvido: true });
    }
  });
  it("um por venda", () => {
    expect(verificarReembolso({ ...base, pedidoExistente: "pendente" })).toMatchObject({ motivo: "pedido_aberto" });
    expect(verificarReembolso({ ...base, pedidoExistente: "aprovado" })).toMatchObject({ motivo: "ja_reembolsado" });
    expect(verificarReembolso({ ...base, reembolsoPixAntigo: true })).toMatchObject({ motivo: "ja_reembolsado" });
  });
  it("ML ainda mostra ativa, ou fora do ar", () => {
    expect(verificarReembolso({ ...base, ml: [{ situacao: "vendida", mudou_em: null }] })).toMatchObject({ motivo: "venda_ativa" });
    expect(verificarReembolso({ ...base, ml: null })).toMatchObject({ motivo: "ml_fora" });
  });
  it("carrinho cancelado só em parte não passa", () => {
    const r = verificarReembolso({ ...base, ml: [{ situacao: "cancelada", mudou_em: "2026-12-19T00:00:00Z" }, { situacao: "vendida", mudou_em: null }] });
    expect(r).toMatchObject({ ok: false, motivo: "venda_ativa" });
    if (!r.ok) expect(r.mensagem).toMatch(/parte/);
  });
  it("mais de 48 horas não passa", () => {
    expect(verificarReembolso({ ...base, ml: [{ situacao: "reembolsada", mudou_em: "2026-12-17T11:00:00Z" }] })).toMatchObject({ motivo: "fora_do_prazo" });
  });
  it("sem data do cancelamento não passa", () => {
    expect(verificarReembolso({ ...base, ml: [{ situacao: "cancelada", mudou_em: null }] })).toMatchObject({ motivo: "sem_data" });
  });
});

describe("0108: produto já enviado não vira reembolso em dinheiro", () => {
  it("ENVIADO, ENTREGUE, DEVOLVIDO, etiqueta UTILIZADA ou guardado → bloqueia com a mensagem do botão Devolução", () => {
    for (const c of [
      { ...compra, c7_status: "ENVIADO" },
      { ...compra, c7_status: "entregue" },
      { ...compra, c7_status: "DEVOLVIDO" },
      { ...compra, c7_etiqueta: { status: "UTILIZADA" } },
      { ...compra, guardado_ate: "2027-02-20" },
    ]) {
      expect(compraJaEnviada(c)).toBe(true);
      expect(verificarReembolso({ ...base, compra: c })).toEqual({ ok: false, motivo: "ja_enviado", mensagem: MSG_JA_ENVIADO });
    }
    expect(MSG_JA_ENVIADO).toBe("O produto já foi enviado. Use o botão Devolução ou reembolso no pedido.");
  });
  it("NOVO, PAGO e EM_PROCESSAMENTO com etiqueta não usada continuam valendo", () => {
    for (const s of ["NOVO", "PAGO", "EM_PROCESSAMENTO", null]) {
      expect(verificarReembolso({ ...base, compra: { ...compra, c7_status: s } }).ok).toBe(true);
    }
  });
});

describe("0108: reembolso parcial", () => {
  it("devolvido menor que o pago pelo comprador = parcial", () => {
    const s = situacaoDaVenda({
      status: "paid",
      payments: [{ status: "approved", total_paid_amount: 120, transaction_amount_refunded: 30, refunds: [{ date_created: "2026-12-19T01:00:00Z" }] }],
    });
    expect(s).toEqual({ situacao: "reembolsada", mudou_em: "2026-12-19T01:00:00.000Z", parcial: true });
  });
  it("devolvido inteiro (ou 'refunded' sem valor) não é parcial", () => {
    expect(situacaoDaVenda({ status: "paid", payments: [{ status: "refunded", total_paid_amount: 120, transaction_amount_refunded: 120, date_last_modified: "2026-12-19T01:00:00Z" }] }).parcial).toBeUndefined();
    expect(situacaoDaVenda({ status: "paid", payments: [{ status: "refunded", transaction_amount: 100, shipping_cost: 20, date_last_modified: "2026-12-19T01:00:00Z" }] }).parcial).toBeUndefined();
  });
  it("venda cancelada nunca é parcial", () => {
    expect(situacaoDaVenda({ status: "cancelled", cancel_detail: { date: "2026-12-19T01:00:00Z" }, payments: [{ status: "approved", total_paid_amount: 120, transaction_amount_refunded: 30 }] }).parcial).toBeUndefined();
  });
  it("passa na verificação com parcial = true (o aprovar sozinho recusa)", () => {
    const r = verificarReembolso({ ...base, ml: [{ situacao: "reembolsada", mudou_em: "2026-12-19T01:00:00Z", parcial: true }] });
    expect(r).toMatchObject({ ok: true, parcial: true });
    expect(verificarReembolso(base)).toMatchObject({ ok: true, parcial: false });
  });
});

describe("0108: prazo pela data do cancelamento / do reembolso, nunca last_updated", () => {
  it("cancelada sem cancel_detail.date: sem data (não usa last_updated)", () => {
    expect(situacaoDaVenda({ status: "cancelled", last_updated: "2026-12-19T11:00:00Z" })).toEqual({ situacao: "cancelada", mudou_em: null });
  });
  it("reembolso usa a data do reembolso, mesmo com o pedido atualizado depois", () => {
    const s = situacaoDaVenda({
      status: "paid",
      last_updated: "2026-12-19T11:00:00Z",
      payments: [{ status: "refunded", total_paid_amount: 50, transaction_amount_refunded: 50, date_last_modified: "2026-12-19T10:00:00Z", refunds: [{ date_created: "2026-12-16T09:00:00Z" }] }],
    });
    expect(s.mudou_em).toBe("2026-12-16T09:00:00.000Z");
    // 75 h antes de "agora": fora do prazo (com last_updated passaria).
    expect(verificarReembolso({ ...base, ml: [s] })).toMatchObject({ motivo: "fora_do_prazo" });
  });
  it("reembolsada sem data no pagamento cai na data do cancelamento", () => {
    expect(situacaoDaVenda({ status: "cancelled", cancel_detail: { date: "2026-12-18T10:00:00Z" }, last_updated: "2026-12-19T11:00:00Z", payments: [{ status: "refunded" }] }).mudou_em)
      .toBe("2026-12-18T10:00:00.000Z");
  });
});

describe("0108: alerta fora do normal (no lugar do teto)", () => {
  it("mesmo vendedor com 3 ou mais no dia", () => {
    expect(foraDoNormal({ do_vendedor_hoje: 2, total_hoje: 50, media_14d: 100 }).vendedor).toBe(false);
    expect(foraDoNormal({ do_vendedor_hoje: 3, total_hoje: 50, media_14d: 100 }).vendedor).toBe(true);
  });
  it("total do dia acima do dobro da média dos 14 dias (com piso de R$ 100)", () => {
    expect(foraDoNormal({ total_hoje: 200, media_14d: 100 }).total).toBe(false);
    expect(foraDoNormal({ total_hoje: 201, media_14d: 100 }).total).toBe(true);
    expect(foraDoNormal({ total_hoje: 60, media_14d: 0 }).total).toBe(false);
    expect(foraDoNormal({ total_hoje: 100, media_14d: 0 }).total).toBe(true);
  });
});
