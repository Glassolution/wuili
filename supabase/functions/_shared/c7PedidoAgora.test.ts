import { describe, expect, it } from "vitest";
import { conferirPedidoNaC7, pedidoDespachado } from "./c7PedidoAgora";

const compra = { id: "c1", c7_pedido_id: "p1", c7_etiqueta: { codigo: "ETQ1", status: "GERADA" } };
function banco(erro: { message: string } | null = null) {
  const gravou: Array<Record<string, unknown>> = [];
  return { gravou, from: () => ({ update: (m: Record<string, unknown>) => ({ eq: async () => { gravou.push(m); return { error: erro }; } }) }) };
}
const c7 = (status: string, etiqueta: string | null = "GERADA") => async () =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- só os campos usados
  ({ ok: true as const, dados: { status, etiqueta: etiqueta ? { codigo: "ETQ1", status: etiqueta, url: null } : null } as any });

describe("consulta à C7 antes de pagar o reembolso (0110)", () => {
  it("regra do despachado", () => {
    for (const s of ["ENVIADO", "ENTREGUE", "DEVOLVIDO"]) expect(pedidoDespachado(s, "GERADA")).toBe(true);
    expect(pedidoDespachado("PAGO", "UTILIZADA")).toBe(true);
    for (const s of ["NOVO", "PAGO", "EM_PROCESSAMENTO", "CANCELADO"]) expect(pedidoDespachado(s, "GERADA")).toBe(false);
  });
  it("não despachado: pode, e grava a consulta", async () => {
    const b = banco();
    expect(await conferirPedidoNaC7(b, compra, c7("EM_PROCESSAMENTO"))).toEqual({ situacao: "pode", c7_status: "EM_PROCESSAMENTO" });
    expect(b.gravou[0]).toMatchObject({ c7_status: "EM_PROCESSAMENTO" });
    expect(b.gravou[0].ultima_consulta_em).toBeTruthy();
  });
  it("despachado agora: não pode e a consulta não libera pagamento", async () => {
    const b = banco();
    expect((await conferirPedidoNaC7(b, compra, c7("ENVIADO"))).situacao).toBe("despachado");
    expect(b.gravou[0]).not.toHaveProperty("ultima_consulta_em");
    expect((await conferirPedidoNaC7(banco(), compra, c7("PAGO", "UTILIZADA"))).situacao).toBe("despachado");
  });
  it("etiqueta que a C7 não devolveu: vale a guardada", async () => {
    const usada = { ...compra, c7_etiqueta: { codigo: "ETQ1", status: "UTILIZADA" } };
    expect((await conferirPedidoNaC7(banco(), usada, c7("PAGO", null))).situacao).toBe("despachado");
  });
  it("cancelado ou devolvido: o status fica para o acompanhamento", async () => {
    const b = banco();
    expect((await conferirPedidoNaC7(b, compra, c7("CANCELADO"))).situacao).toBe("pode");
    await conferirPedidoNaC7(b, compra, c7("DEVOLVIDO"));
    for (const g of b.gravou) expect(g).not.toHaveProperty("c7_status");
  });
  it("C7 fora, erro ou sem pedido: não paga", async () => {
    expect((await conferirPedidoNaC7(banco(), compra, async () => ({ ok: false }))).situacao).toBe("sem_resposta");
    expect((await conferirPedidoNaC7(banco(), compra, async () => { throw new Error("rede"); })).situacao).toBe("sem_resposta");
    expect((await conferirPedidoNaC7(banco(), { ...compra, c7_pedido_id: null }, c7("PAGO"))).situacao).toBe("sem_resposta");
    expect((await conferirPedidoNaC7(banco({ message: "x" }), compra, c7("PAGO"))).situacao).toBe("sem_resposta");
  });
});
