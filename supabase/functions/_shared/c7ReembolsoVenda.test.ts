import { beforeEach, describe, expect, it, vi } from "vitest";

// O ML e o banco de envios são simulados: o que importa é o caminho do pedido.
const avisos: string[] = [];
vi.mock("./c7CompraBanco.ts", () => ({
  avisarAdmins: vi.fn(async (_s: unknown, _k: string, _h: number, titulo: string, msg: string) => { avisos.push(`${titulo}: ${msg}`); }),
  etqDaCompra: () => "ETQ1",
}));
let ml: Array<{ ml_order_id: string; situacao: string; mudou_em: string | null; status: string | null; parcial?: boolean }> | null = [];
vi.mock("./c7Envio.ts", () => ({
  carregarEnvios: async (_s: unknown, userId: string, ids: string[]) => new Map([[ids[0], { chave: "k1", userId, mlOrderIds: ids }]]),
  situacoesNoMl: async () => ml,
}));
let naC7 = "pode";
vi.mock("./c7PedidoAgora.ts", () => ({ conferirPedidoNaC7: async () => ({ situacao: naC7, c7_status: "PAGO" }) }));
import { abrirReembolsoVenda, avisarAprovado, avisarColchaoBaixo } from "./c7ReembolsoVenda";

const U = "11111111-1111-1111-1111-111111111111";
function fakeSupa(o: { c7_status?: string; auto?: boolean; colchao?: boolean; numeros?: Record<string, number> }) {
  const inseridos: Record<string, unknown[]> = { c7_reembolsos_venda: [], notifications: [] };
  const rpcs: string[] = [];
  const compra = { id: "c1", user_id: U, estado: "feita", valor_pago: 50, c7_status: o.c7_status ?? "PAGO", devolvida_ao_saldo_em: null, ml_order_ids: ["900"], c7_pedido_id: "p1", c7_etiqueta: { codigo: "ETQ1", status: "GERADA" }, guardado_ate: null };
  const q = (t: string) => {
    const b: Record<string, unknown> = {};
    const fim = { data: null as unknown, count: 0 };
    b.select = () => b; b.eq = () => b; b.in = () => b; b.neq = () => b; b.limit = () => b;
    b.maybeSingle = async () => ({ data: t === "c7_compras" ? compra : null });
    b.insert = (linha: unknown) => {
      inseridos[t]?.push(linha);
      return { select: () => ({ single: async () => ({ data: { id: "r1", status: "pendente", valor: 50, created_at: "x" }, error: null }) }), then: (r: (v: unknown) => void) => r({ error: null }) };
    };
    b.then = (r: (v: unknown) => void) => r(fim);
    return b;
  };
  return {
    inseridos,
    rpcs,
    from: q,
    rpc: async (nome: string) => {
      rpcs.push(nome);
      if (nome === "c7_reembolso_venda_aprovar_auto") return { data: o.auto ? { ok: true, valor: 50, pago_pelo_colchao: o.colchao === true } : { ok: false, erro: "desligado" } };
      if (nome === "c7_reembolsos_venda_numeros") return { data: o.numeros ?? { do_vendedor_hoje: 1, total_hoje: 50, media_14d: 100 } };
      return { data: null };
    },
  };
}
const agora = new Date().toISOString();

describe("avisos do colchão (0112: saldo da conta configurada)", () => {
  beforeEach(() => { avisos.length = 0; });
  const supa = (resumo: unknown) => ({ rpc: async () => ({ data: resumo }), from: () => ({ insert: async () => ({ error: null }) }) });

  it("avisa abaixo de R$ 100, e só com conta configurada", async () => {
    await avisarColchaoBaixo(supa({ conta_user_id: U, disponivel: 100, minimo: 100 }));
    await avisarColchaoBaixo(supa({ conta_user_id: null, disponivel: 0, minimo: 100 }));
    expect(avisos).toHaveLength(0);
    await avisarColchaoBaixo(supa({ conta_user_id: U, disponivel: 99.99, minimo: 100 }));
    expect(avisos.join()).toMatch(/abaixo do mínimo.*R\$ 99,99/);
  });

  it("não pagou: explica o motivo; venda da própria conta não gera alerta", async () => {
    const p = { userId: U, valor: 50, pagoPeloColchao: false, reembolsoId: "r1" };
    await avisarAprovado(supa(null), { ...p, colchaoErro: "propria_conta" });
    expect(avisos).toHaveLength(0);
    await avisarAprovado(supa(null), { ...p, colchaoErro: "sem_conta_colchao" });
    expect(avisos.join()).toMatch(/nenhuma conta está configurada/);
  });
});

describe("abrir pedido de reembolso (0108)", () => {
  beforeEach(() => { avisos.length = 0; naC7 = "pode"; ml = [{ ml_order_id: "900", situacao: "cancelada", mudou_em: agora, status: "cancelled" }]; });

  it("produto já enviado: recusa sem consultar nem gravar", async () => {
    const s = fakeSupa({ c7_status: "ENVIADO" });
    const r = await abrirReembolsoVenda(s, U, "900");
    expect(r).toMatchObject({ ok: false, motivo: "ja_enviado", mensagem: "O produto já foi enviado. Use o botão Devolução ou reembolso no pedido." });
    expect(s.inseridos.c7_reembolsos_venda).toHaveLength(0);
  });

  it("parcial no ML: grava parcial, não tenta aprovar sozinho e avisa o admin", async () => {
    ml = [{ ml_order_id: "900", situacao: "reembolsada", mudou_em: agora, status: "paid", parcial: true }];
    const s = fakeSupa({ auto: true });
    const r = await abrirReembolsoVenda(s, U, "900");
    expect(r).toMatchObject({ ok: true, reembolso: { estado: "pendente" } });
    expect(s.inseridos.c7_reembolsos_venda[0]).toMatchObject({ parcial: true });
    expect(s.rpcs).not.toContain("c7_reembolso_venda_aprovar_auto");
    expect(avisos.join("\n")).toMatch(/reembolso parcial no ML/);
  });

  it("automático, colchão cobre: cai na hora no Saldo Velo", async () => {
    const s = fakeSupa({ auto: true, colchao: true });
    const r = await abrirReembolsoVenda(s, U, "900");
    expect(r).toMatchObject({ ok: true, reembolso: { estado: "aprovado" } });
    expect(s.inseridos.notifications[0]).toMatchObject({ title: "Reembolso aprovado: R$ 50,00 no seu Saldo Velo" });
    expect(JSON.stringify(s.inseridos.notifications)).not.toMatch(/a entrar/);
    expect(avisos.join()).not.toMatch(/Colchão/);
  });

  it("automático, colchão não cobre: a entrar e o admin é avisado para aportar", async () => {
    const s = fakeSupa({ auto: true });
    const r = await abrirReembolsoVenda(s, U, "900");
    expect(r).toMatchObject({ ok: true, reembolso: { estado: "aprovado" } });
    expect(JSON.stringify(s.inseridos.notifications)).toMatch(/a entrar/);
    expect(avisos.join()).toMatch(/Colchão da Velo não pagou/);
  });

  it("C7 despachou agora: recusa sem gravar nem pagar", async () => {
    naC7 = "despachado";
    const s = fakeSupa({ auto: true, colchao: true });
    expect(await abrirReembolsoVenda(s, U, "900")).toMatchObject({ ok: false, motivo: "ja_enviado" });
    expect(s.inseridos.c7_reembolsos_venda).toHaveLength(0);
    expect(s.rpcs).not.toContain("c7_reembolso_venda_aprovar_auto");
  });

  it("C7 sem resposta: não paga sozinho, fica para o admin", async () => {
    naC7 = "sem_resposta";
    const s = fakeSupa({ auto: true, colchao: true });
    expect(await abrirReembolsoVenda(s, U, "900")).toMatchObject({ ok: true, reembolso: { estado: "pendente" } });
    expect(s.rpcs).not.toContain("c7_reembolso_venda_aprovar_auto");
    expect(avisos.join()).toMatch(/a C7 não respondeu/);
  });

  it("aberto pela Velo (acompanhamento): marca e avisa o vendedor que o pedido foi feito por ele", async () => {
    const s = fakeSupa({ auto: false });
    const r = await abrirReembolsoVenda(s, U, "900", { pelaVelo: true });
    expect(r.ok).toBe(true);
    expect(s.inseridos.c7_reembolsos_venda[0]).toMatchObject({ aberto_pela_velo: true });
    expect(JSON.stringify(s.inseridos.notifications)).toMatch(/a Velo pediu o reembolso por você/);
  });

  it("fora do normal: alerta os admins na hora", async () => {
    const s = fakeSupa({ auto: true, numeros: { do_vendedor_hoje: 3, total_hoje: 500, media_14d: 50 } });
    await abrirReembolsoVenda(s, U, "900");
    expect(avisos.filter((a) => a.startsWith("Reembolsos fora do normal"))).toHaveLength(2);
  });
});
