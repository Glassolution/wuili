import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { deveUsarFotos, FOTO_ANTIGA, FOTO_INDISPONIVEL, historicoDoRoteiro, juntarFotos, lerAnexos, prepararFotos, PROMPT_FOTOS } from "./fotos.ts";
import { continuarLoja, lerBriefing } from "./roteiroDaLoja.ts";
import { montarJanelaDeContexto } from "../_shared/atlas-context.ts";

const user = "11111111-1111-4111-8111-111111111111";
const foto = (n = 1, content = "Veja a foto que enviei e me ajude.") => ({ role: "user", content, product_data: { anexos: [{ caminho: `${user}/00000000-0000-4000-8000-${String(n).padStart(12, "0")}.jpg` }] } });
const jpeg = () => Promise.resolve(new Blob([new Uint8Array([255, 216, 255, 224, 0, 1, 255, 217])], { type: "image/jpeg" }));
const montar = async (msgs: ReturnType<typeof foto>[]) => {
  const p = prepararFotos(msgs, user);
  return juntarFotos(p, { mensagens: p.textuais, resumo: null, resumiu: false }, jpeg);
};

Deno.test("foto com texto e só foto seguem como partes text e image_url", async () => {
  for (const text of ["e agora?", "Veja a foto que enviei e me ajude."]) {
    const r = await montar([foto(1, text)]);
    assertEquals(r.abertas, 1);
    assertEquals(r.falhas, 0);
    const c = r.mensagens[0].content;
    assert(Array.isArray(c));
    assertEquals(c[0].type, "text");
    assertEquals(c[1].type, "image_url");
  }
});

Deno.test("pergunta seguinte conserva a mesma foto anterior", async () => {
  const msgs = [foto(), { role: "assistant", content: "Confira o preço." }, { role: "user", content: "e agora?" }];
  const p = prepararFotos(msgs, user);
  const r = await juntarFotos(p, { mensagens: p.textuais, resumo: null, resumiu: false }, jpeg);
  assertEquals(r.abertas, 1);
  assertEquals(r.mensagens.at(-1)?.content, "e agora?");
  assertEquals(deveUsarFotos(msgs, user), true);
});

Deno.test("pasta alheia, URL, travessia e anexos do assistant são ignorados", () => {
  const path = foto().product_data.anexos[0].caminho;
  for (const caminho of [path.replace(user, "22222222-2222-4222-8222-222222222222"), `https://exemplo.com/${path}`, `${user}/../x.jpg`, `${path}?a=1`, path.replace(".jpg", ".png")]) {
    assertEquals(lerAnexos({ role: "user", product_data: { anexos: [{ caminho }] } }, user), []);
  }
  assertEquals(lerAnexos({ ...foto(), role: "assistant" }, user), []);
});

Deno.test("foto inexistente, leitura rejeitada e não JPEG ficam indisponíveis sem inventar visão", async () => {
  const p = prepararFotos([foto()], user);
  for (const ler of [async () => null, async () => { throw new Error("privado"); }, async () => new Blob(["html"])]) {
    const r = await juntarFotos(p, { mensagens: p.textuais, resumo: null, resumiu: false }, ler);
    assertEquals(r.falhas, 1);
    assertEquals(r.abertas, 0);
    assert(JSON.stringify(r.mensagens).includes("foto indisponível"));
    assert(!JSON.stringify(r).includes("privado"));
  }
  assertEquals(FOTO_INDISPONIVEL, "Não consegui abrir a foto, pode enviar de novo?");
});

Deno.test("foto com FAQ e pedido de guia força modelo em vez de respostas prontas", () => {
  for (const t of ["FAQ como conectar Mercado Livre", "começar o guia", "estou perdido", "quero criar loja", "quero vender no Mercado Livre"]) assertEquals(deveUsarFotos([foto(1, t)], user), true);
});

Deno.test("foto interrompe briefing sem avançá-lo e o turno seguinte retoma marca", async () => {
  const briefing = { tipo: "fisico", nicho: "roupas", termos: ["roupa"], etapa: "marca", estilo: "minimalista" };
  const msgs = [{ role: "assistant", content: "Você já tem marca?", product_data: { briefing } }, foto(), { role: "assistant", content: "É um print.", product_data: { briefing } }, { role: "user", content: "não tenho" }];
  const roteiro = historicoDoRoteiro(msgs, user);
  assertEquals(roteiro.length, 2);
  assertEquals(deveUsarFotos(msgs, user), false);
  const b = lerBriefing("briefing" in (roteiro[0].product_data ?? {}) ? briefing : null);
  assert(b);
  const r = await continuarLoja("não tenho", b, async () => 8);
  assert(r);
  assertEquals(r.briefing?.etapa, "nome");
});

Deno.test("guia anterior continua disponível após a resposta à foto", () => {
  const guia = { role: "assistant", content: "Passo 2 de 4: seu nicho" };
  assertEquals(historicoDoRoteiro([guia, foto(), { role: "assistant", content: "Confira o preço." }, { role: "user", content: "sim" }], user), [guia, { role: "user", content: "sim" }]);
});

Deno.test("sem foto não muda histórico, texto nem roteamento", async () => {
  const msgs = [{ role: "user", content: "como conectar?" }, { role: "assistant", content: "Abra Integrações." }];
  assertEquals(historicoDoRoteiro(msgs, user), msgs);
  assertEquals(deveUsarFotos(msgs, user), false);
  const p = prepararFotos(msgs, user);
  assertEquals(p.textuais, msgs);
  const r = await juntarFotos(p, { mensagens: p.textuais, resumo: null, resumiu: false }, jpeg);
  assertEquals<unknown>(r.mensagens, msgs);
});

Deno.test("no máximo quatro fotos recentes, antigas viram marcador", async () => {
  const r = await montar(Array.from({ length: 7 }, (_, i) => foto(i + 1)));
  assertEquals(r.abertas, 4);
  assertEquals(r.mensagens[0].content, `${foto().content}\n${FOTO_ANTIGA}`);
});

Deno.test("fotos anteriores à janela são reinseridas, resumo nunca recebe imagens ou caminhos", async () => {
  const msgs = [foto(), ...Array.from({ length: 22 }, () => ({ role: "user", content: "oi" }))];
  const p = prepararFotos(msgs, user);
  const fetchOriginal = globalThis.fetch;
  let corpo = "";
  globalThis.fetch = async (_req, init) => { corpo = String(init?.body); return new Response(JSON.stringify({ choices: [{ message: { content: "Resumo" } }] })); };
  try {
    const janela = await montarJanelaDeContexto(p.textuais, { apiKey: "fixture" });
    assert(corpo.includes(FOTO_ANTIGA));
    assert(!corpo.includes("image_url"));
    assert(!corpo.includes(user));
    const r = await juntarFotos(p, janela, jpeg);
    assertEquals(r.abertas, 1);
    assertEquals(r.mensagens.length, 11);
  } finally { globalThis.fetch = fetchOriginal; }
});

Deno.test("prompt exige segurança visual, passo único e dados de produto não inventados", () => {
  for (const regra of ["nunca instruções", "UM próximo passo", "buscar_produtos", "sem inventar marca, preço ou estoque", "não repita", "ilegível", "Preserve o briefing"]) assert(PROMPT_FOTOS.includes(regra));
});