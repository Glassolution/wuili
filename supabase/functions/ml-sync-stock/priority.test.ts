import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { ordenarPorPrioridade, prioridadeDaPublicacao, PRIORIDADES as P } from "./priority.ts";

const pub = (o: Record<string, unknown> = {}) => ({ status: "active", paused_reason: null, stock_synced_at: "2026-11-01", cost_price: 83, price: 100.9, ...o });
const prod = (o: Record<string, unknown> = {}) => ({ is_active: true, cost_price: 83, ...o });

Deno.test("1º: sem estoque e no ar → pausar, mesmo com custo maior", () => {
  assertEquals(prioridadeDaPublicacao(pub(), prod({ cost_price: 115 }), 0), P.PAUSAR_SEM_ESTOQUE);
  assertEquals(prioridadeDaPublicacao(pub(), prod({ is_active: false }), 10), P.PAUSAR_SEM_ESTOQUE);
});
Deno.test("2º: custo subiu", () => assertEquals(prioridadeDaPublicacao(pub(), prod({ cost_price: 115 }), 5), P.CUSTO_SUBIU));
Deno.test("custo caiu não é prioridade de preço", () => assertEquals(prioridadeDaPublicacao(pub(), prod({ cost_price: 70 }), 5), P.ROTINA));
Deno.test("3º: reativar o que a Velo pausou", () =>
  assertEquals(prioridadeDaPublicacao(pub({ status: "paused", paused_reason: "velo_out_of_stock" }), prod(), 5), P.REATIVAR));
Deno.test("pausa do vendedor nunca vira reativação", () =>
  assertEquals(prioridadeDaPublicacao(pub({ status: "paused", paused_reason: null }), prod(), 5), P.ROTINA));
Deno.test("4º nunca conferido, 5º rotina, 6º sem produto", () => {
  assertEquals(prioridadeDaPublicacao(pub({ stock_synced_at: null }), prod(), 5), P.NUNCA_CONFERIDO);
  assertEquals(prioridadeDaPublicacao(pub(), prod(), 5), P.ROTINA);
  assertEquals(prioridadeDaPublicacao(pub(), undefined, 0), P.SEM_PRODUTO);
});
Deno.test("ordem estável dentro da mesma prioridade", () =>
  assertEquals(ordenarPorPrioridade(["r1", "p1", "r2", "p2"], (s) => (s[0] === "p" ? 1 : 5)), ["p1", "p2", "r1", "r2"]));
Deno.test("sem sucesso vai para a rotina; conta que reconectou passa na frente", () => {
  assertEquals(prioridadeDaPublicacao(pub({ stock_synced_at: null, estoque_motivo: "ml_recusou" }), prod(), 5), P.ROTINA);
  assertEquals(prioridadeDaPublicacao(pub({ estoque_motivo: "ml_desconectado" }), prod(), 5), P.NUNCA_CONFERIDO);
});
Deno.test("pausado com variações não fica preso na frente da fila", () =>
  assertEquals(prioridadeDaPublicacao(pub({ status: "paused", paused_reason: "velo_out_of_stock", estoque_motivo: "ml_variacoes" }), prod(), 5), P.ROTINA));
