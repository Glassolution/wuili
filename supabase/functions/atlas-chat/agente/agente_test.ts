import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { agenteLigadoPara } from "./agente.ts";
import { executarFerramenta, validarAcao, type ContextoDaFerramenta } from "./ferramentas.ts";
import { textoDosPlanos } from "../../_shared/atlas-planos.ts";
import { criarPolidorIncremental } from "../../_shared/atlas-writing.ts";

/** Banco falso: devolve sempre a mesma linha e guarda as escritas. */
const bancoFalso = (linha: Record<string, unknown> | null, escritas: unknown[] = []) => {
  const consulta: Record<string, unknown> = {};
  for (const m of ["select", "eq", "neq", "in", "gt", "or", "ilike", "order", "limit"]) consulta[m] = () => consulta;
  consulta.maybeSingle = () => Promise.resolve({ data: linha, error: null });
  consulta.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: linha ? [linha] : [], error: null }).then(ok);
  return {
    from: () => ({
      ...consulta,
      update: (v: unknown) => (escritas.push(v), consulta),
      upsert: (v: unknown) => (escritas.push(v), Promise.resolve({ error: null })),
    }),
  };
};

const anuncio = { id: "8a2c1b4e-0000-4000-8000-000000000001", ml_item_id: "MLB123", title: "Fone sem fio", status: "active", paused_reason: null, price: 79.9, cost_price: 50, catalog_product_id: null };

Deno.test("a flag do agente fica desligada por padrão e liga só para os e-mails listados", () => {
  assertEquals(agenteLigadoPara("a@b.com", ""), false);
  assertEquals(agenteLigadoPara("a@b.com", "0"), false);
  assertEquals(agenteLigadoPara("A@B.com", "a@b.com,c@d.com"), true);
  assertEquals(agenteLigadoPara("x@y.com", "a@b.com"), false);
  assertEquals(agenteLigadoPara("x@y.com", "1"), true);
});

Deno.test("editar_anuncio recusa preço que deixa a venda no prejuízo", async () => {
  const r = await validarAcao(bancoFalso(anuncio), "u1", "editar_anuncio", { anuncio_id: anuncio.id, preco: 40 });
  assertEquals(r.ok, false);
});

Deno.test("editar_anuncio com preço válido mostra antes e depois, sem mudar nada", async () => {
  const escritas: unknown[] = [];
  const db = bancoFalso(anuncio, escritas);
  const ctx: ContextoDaFerramenta = { db, userId: "u1", authHeader: "", acoes: [], memoriaAtualizada: false, quotaRestante: null };
  const saida = await executarFerramenta("editar_anuncio", JSON.stringify({ anuncio_id: anuncio.id, preco: 89.9 }), ctx, true) as Record<string, unknown>;
  assertEquals(saida.aguardando_confirmacao, true);
  const card = ctx.acoes.find((a) => a.type === "confirm_action") as Record<string, unknown>;
  assert(card, "card de confirmação");
  const mudancas = card.mudancas as Array<{ campo: string; antes: string; depois: string }>;
  assertEquals(mudancas[0], { campo: "Preço", antes: "R$ 79,90", depois: "R$ 89,90" });
  assertEquals(escritas.length, 0);
});

Deno.test("reativar recusa quando o fornecedor está sem estoque", async () => {
  const r = await validarAcao(bancoFalso({ ...anuncio, status: "paused" }), "u1", "reativar_anuncio", { anuncio_id: anuncio.id });
  assertEquals(r.ok, false);
});

Deno.test("ferramentas de ação não rodam quando desligadas", async () => {
  const ctx: ContextoDaFerramenta = { db: bancoFalso(anuncio), userId: "u1", authHeader: "", acoes: [], memoriaAtualizada: false, quotaRestante: null };
  const saida = await executarFerramenta("pausar_anuncio", JSON.stringify({ anuncio_id: anuncio.id }), ctx, false) as Record<string, unknown>;
  assert(String(saida.erro).includes("desconhecida"));
  assertEquals(ctx.acoes.length, 0);
});

Deno.test("planos do Tilo saem do código: 1 publicação incluída e preços mensais atuais", () => {
  const t = textoDosPlanos();
  assert(t.includes("1 publicação no Mercado Livre incluída na vida da conta"));
  assert(t.includes("Base (R$ 49,90 por mês)"));
  assert(t.includes("Pro (R$ 89,90 por mês)"));
  assert(t.includes("Business (R$ 189,90 por mês)"));
  assert(!/gr[aá]tis/i.test(t));
  assert(!/anual/i.test(t));
});

Deno.test("texto em streaming sai sem hífen nem travessão e com um emoji só", () => {
  const polir = criarPolidorIncremental();
  const saida = ["Boa 🎉 ", "— tudo certo", " azul-marinho 😄"].map(polir).join("");
  assert(!/[-–—]/.test(saida));
  assertEquals((saida.match(/\p{Extended_Pictographic}/gu) ?? []).length, 1);
});
