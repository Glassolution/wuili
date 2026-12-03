import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { confirmarProposta, propostaPodeExecutar, type Proposta } from "./confirmacoes.ts";
import { calcularSobraLiquida } from "./preco.ts";

const proposta = (): Proposta & { user_id: string } => ({ id: "p1", user_id: "u1", publication_id: "a1", action: "pausar_anuncio", params: {}, snapshot: {}, state: "pending", expires_at: new Date(Date.now() + 900000).toISOString(), result: null });
const banco = (linha: ReturnType<typeof proposta>) => ({ from: () => {
  const filtros: Array<(r: typeof linha) => boolean> = [];
  let update: Record<string, unknown> | null = null;
  const run = () => {
    if (!filtros.every((f) => f(linha))) return { data: null, error: null };
    if (update) Object.assign(linha, update);
    return { data: { ...linha }, error: null };
  };
  const q = {
    select: (_?: string) => q,
    eq: (k: string, v: unknown) => (filtros.push((r) => (r as unknown as Record<string, unknown>)[k] === v), q),
    gt: (k: string, v: string) => (filtros.push((r) => String((r as unknown as Record<string, unknown>)[k]) > v), q),
    update: (v: Record<string, unknown>) => (update = v, q),
    maybeSingle: () => Promise.resolve(run()),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(run()).then(resolve),
  };
  return q;
} });

Deno.test("confirmação de outra conta não executa alteração", async () => {
  let n = 0;
  const r = await confirmarProposta(banco(proposta()), "outro", "p1", async () => (n++, { ok: true, message: "ok" }));
  assertEquals(r.ok, false); assertEquals(n, 0);
});
Deno.test("proposta expira em quinze minutos e precisa de nova confirmação", () => {
  const p = proposta(); const agora = Date.now(); p.expires_at = new Date(agora + 900000).toISOString();
  assertEquals(propostaPodeExecutar(p, agora + 899999), true);
  assertEquals(propostaPodeExecutar(p, agora + 900000), false);
});
Deno.test("confirmação duplicada executa uma vez e lê o resultado salvo", async () => {
  const db = banco(proposta()); let n = 0;
  const executar = async () => (n++, { ok: true, message: "pausado" });
  assertEquals((await confirmarProposta(db, "u1", "p1", executar)).ok, true);
  assertEquals((await confirmarProposta(db, "u1", "p1", executar)).ok, true);
  assertEquals(n, 1);
});
Deno.test("resultado incerto bloqueia reenvio da alteração", async () => {
  const p = proposta(); const db = banco(p); let n = 0;
  const executar = async () => { n++; throw new Error("conexão terminou sem resposta"); };
  await confirmarProposta(db, "u1", "p1", executar);
  await confirmarProposta(db, "u1", "p1", executar);
  assertEquals(n, 1); assertEquals(p.state, "uncertain");
});
Deno.test("sobra considera custo tarifa e frete sem inventar valores", () => {
  assertEquals(calcularSobraLiquida(60, 50, 12, 0), -2);
  assertEquals(calcularSobraLiquida(89.9, 50, 10, 8), 21.9);
  assertEquals(calcularSobraLiquida(90, 50, NaN, 0), null);
});
Deno.test("proposta cancelada do teste não executa nem volta a pending", async () => {
  const p = proposta();
  p.state = "rejected";
  p.result = { ok: false, message: "Esta proposta do teste foi cancelada. Nenhuma alteração foi enviada." };
  let chamadas = 0;
  const r = await confirmarProposta(banco(p), "u1", "p1", async () => {
    chamadas++;
    return { ok: true, message: "não deveria executar" };
  });
  assertEquals(r.ok, false);
  assertEquals(chamadas, 0);
  assertEquals(p.state, "rejected");
});
