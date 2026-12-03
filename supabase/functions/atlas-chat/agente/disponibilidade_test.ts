import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { executarAcaoConfirmada, executarFerramenta, DEFINICOES_ACAO, type ContextoDaFerramenta } from "./ferramentas.ts";
import { agenteLigadoPara, recusaDoTeste } from "./janelaTeste.ts";

Deno.test("reativação removida da lista de ações disponíveis ao modelo", () => {
  assertEquals(DEFINICOES_ACAO.some(d => d.function.name === "reativar_anuncio"), false);
});

Deno.test("reativação inventada pelo modelo e clique antigo não consultam banco nem executam ML", async () => {
  let chamadas = 0;
  const db = { from: () => { chamadas++; throw new Error("não deve consultar"); } };
  const ctx: ContextoDaFerramenta = { db, userId: "dono", authHeader: "", acoes: [], memoriaAtualizada: false, quotaRestante: null };
  const r = await executarFerramenta("reativar_anuncio", '{"anuncio_id":"MLB5645053353"}', ctx, true) as { recusado: boolean };
  assertEquals(r.recusado, true);
  assertEquals(ctx.acoes.length, 0);
  const direto = await executarAcaoConfirmada(db, "dono", "", "reativar_anuncio", { anuncio_id: "MLB5645053353" });
  assertEquals(direto.ok, false);
  assertEquals(chamadas, 0);
});

Deno.test("desligamento global retorna ao antigo e recusa ações para todos os usuários", () => {
  for (const email of ["dono@exemplo.com", "cliente@exemplo.com"]) {
    assertEquals(agenteLigadoPara(email, "1"), true);
    for (const valor of ["", "0", "false"]) {
      assertEquals(agenteLigadoPara(email, valor), false);
      assertEquals(recusaDoTeste(email, "pausar_anuncio", "MLB123", valor) !== null, true);
      assertEquals(recusaDoTeste(email, "editar_anuncio", "MLB123", valor) !== null, true);
      assertEquals(recusaDoTeste(email, "encerrar_anuncio", "MLB123", valor) !== null, true);
    }
  }
});