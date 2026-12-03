import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { criarPolidorIncremental, polirFalaDoTilo, polirRespostaDoTilo } from "./atlas-writing.ts";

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

Deno.test("o agente limita a resposta completa a 3 frases mesmo entre rodadas de streaming", () => {
  const polir = criarPolidorIncremental({ maxFrases: 3, semNegrito: true });
  const texto = ["Uma frase. ", "Segunda frase.\n\n", "Terceira frase. ", "Quarta frase."].map(polir).join("");
  assertEquals((texto.match(/[.!?](?=\s|$)/g) ?? []).length, 3);
});

Deno.test("o limite de frases não conta casas decimais de um preço", () => {
  const texto = polirFalaDoTilo("Valor 1.936,98. Segunda frase. Terceira frase. Quarta frase.", { maxFrases: 3 });
  assertEquals((texto.match(/[.!?](?=\s|$)/g) ?? []).length, 3);
  assertEquals((texto.match(/1\.936,98/g) ?? []).length, 1);
});
