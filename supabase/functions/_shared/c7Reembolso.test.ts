import { describe, expect, it } from "vitest";
import { jaDevolvidoAoSaldo, situacaoDaVenda, situacaoGuardada, verificarReembolso, type EntradaVerificacao } from "./c7Reembolso";

const agora = new Date("2026-12-19T12:00:00Z");
const compra = { estado: "feita", valor_pago: 57.4, c7_status: "ENVIADO", devolvida_ao_saldo_em: null };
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
