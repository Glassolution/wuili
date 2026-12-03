import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { agenteLigadoPara, lerJanelaTeste, recusaDoTeste } from "./janelaTeste.ts";

const inicio = Date.parse("2026-12-03T04:00:00Z");
const janela = { email: "xavierluisfelipe12@gmail.com", user_id: "dono", ml_item_id: "MLB123",
  started_at: "2026-12-03T04:00:00Z", expires_at: "2026-12-03T06:00:00Z" };
const flag = JSON.stringify(janela);

Deno.test("janela libera somente o e-mail autorizado", () => {
  assertEquals(agenteLigadoPara(janela.email, flag, inicio), true);
  assertEquals(agenteLigadoPara("outra@conta.com", flag, inicio), false);
  assertEquals(agenteLigadoPara(null, flag, inicio), false);
});
Deno.test("janela desliga no limite exato de duas horas, inclusive confirmação pendente", () => {
  assertEquals(agenteLigadoPara(janela.email, flag, inicio + 7_199_999), true);
  assertEquals(agenteLigadoPara(janela.email, flag, inicio + 7_200_000), false);
  assertEquals(recusaDoTeste("dono", "pausar_anuncio", "MLB123", flag, inicio + 7_200_000) !== null, true);
  assertEquals(agenteLigadoPara(janela.email, flag, inicio - 1), false);
});
Deno.test("configuração superior a duas horas ou inválida falha fechada", () => {
  assertEquals(lerJanelaTeste(JSON.stringify({ ...janela, expires_at: "2026-12-03T06:00:01Z" })), null);
  assertEquals(agenteLigadoPara(janela.email, "{invalido", inicio), false);
  assertEquals(recusaDoTeste("dono", "pausar_anuncio", "MLB123", "{invalido", inicio) !== null, true);
});
Deno.test("janela aceita somente pausa e reativação", () => {
  for (const acao of ["pausar_anuncio", "reativar_anuncio"]) assertEquals(recusaDoTeste("dono", acao, "MLB123", flag, inicio), null);
  for (const acao of ["encerrar_anuncio", "editar_anuncio", "preparar_anuncio"]) assertEquals(recusaDoTeste("dono", acao, "MLB123", flag, inicio) !== null, true);
});
Deno.test("janela recusa outro anúncio e outro usuário", () => {
  assertEquals(recusaDoTeste("dono", "pausar_anuncio", "MLB999", flag, inicio) !== null, true);
  assertEquals(recusaDoTeste("outro", "pausar_anuncio", "MLB123", flag, inicio) !== null, true);
});