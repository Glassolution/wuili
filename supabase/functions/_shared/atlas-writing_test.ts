import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { polirFalaDoTilo, polirRespostaDoTilo } from "./atlas-writing.ts";

Deno.test("a fala do Tilo não tem hífen nem travessão, inclusive em listas", () => {
  const limpo = polirFalaDoTilo("Passo 1 de 4 — seu nicho\n\n- **Pets**\n- Eletrônicos\n\nAzul-marinho");
  assertEquals(limpo, "Passo 1 de 4: seu nicho\n\n**Pets**  \nEletrônicos\n\nAzul marinho");
  assert(!/[-–—]/u.test(limpo));
});

Deno.test("a fala do Tilo mantém no máximo um emoji", () => {
  assertEquals(polirFalaDoTilo("Boa! 🎉 Vamos lá! 😄"), "Boa! 🎉 Vamos lá!");
});

Deno.test("a limpeza atinge toda resposta com mensagem e preserva as ações", () => {
  const resposta = polirRespostaDoTilo({ message: "Boa — vamos! 🎉😄", actions: [{ type: "open_showcase" }] });
  assertEquals(resposta.message, "Boa: vamos! 🎉");
  assertEquals(resposta.actions, [{ type: "open_showcase" }]);
});
