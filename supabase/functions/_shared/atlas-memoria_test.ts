import { assertEquals } from "jsr:@std/assert";
import { limparMemoria, MEMORIA_MAX_CARACTERES, mensagemDaMemoria, mensagemTemConteudo } from "./atlas-memoria.ts";

Deno.test("memória vazia ou (vazia) vira texto vazio", () => {
  assertEquals(limparMemoria(""), "");
  assertEquals(limparMemoria("(vazia)"), "");
  assertEquals(limparMemoria(null), "");
  assertEquals(mensagemDaMemoria(""), null);
});

Deno.test("memória vira tópicos e respeita o teto", () => {
  assertEquals(limparMemoria("```\n* Vende roupa fitness\nPúblico: mulheres de 25 a 40\n```"), "- Vende roupa fitness\n- Público: mulheres de 25 a 40");
  const longa = Array.from({ length: 80 }, (_, i) => `- fato número ${i} com bastante texto para encher a memória`).join("\n");
  const limpa = limparMemoria(longa);
  assertEquals(limpa.length <= MEMORIA_MAX_CARACTERES, true);
  assertEquals(limpa.startsWith("- fato número 0"), true);
});

Deno.test("saudação e confirmação curta não atualizam a memória", () => {
  assertEquals(mensagemTemConteudo("oi"), false);
  assertEquals(mensagemTemConteudo("bom dia tilo"), false);
  assertEquals(mensagemTemConteudo("obrigado"), false);
  assertEquals(mensagemTemConteudo("Quero vender roupa fitness para mulheres"), true);
});
