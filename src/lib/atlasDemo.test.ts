import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {}, withFreshSupabaseSession: vi.fn() }));
vi.mock("@/lib/briefingDaLoja", async (importar) => {
  const real = await importar<typeof import("@/lib/briefingDaLoja")>();
  const categorias = [
    { nome: "Casa e Utensílios Domésticos", quantidade: 30 },
    { nome: "Fones de Ouvido", quantidade: 12 },
    { nome: "Caixas de Som", quantidade: 7 },
  ];
  return {
    ...real,
    buscarNoCatalogo: vi.fn(async () => []),
    produtosParaALoja: vi.fn(async (b: { nicho?: string }) => b.nicho === "agro" ? [] : [
      { id: "prod-1", title: "Fone A", imagem: null, preco: 50, categoria: "Fones de Ouvido" },
      { id: "prod-2", title: "Fone B", imagem: null, preco: 60, categoria: "Fones de Ouvido" },
      { id: "prod-3", title: "Caixa C", imagem: null, preco: 70, categoria: "Caixas de Som" },
      { id: "prod-4", title: "Fone D", imagem: null, preco: 80, categoria: "Fones de Ouvido" },
    ]),
    listarCategoriasDoCatalogo: vi.fn(async () => categorias),
    contarProdutosDoCatalogo: vi.fn(async (escolhidas: string[]) =>
      escolhidas.length
        ? escolhidas.reduce((total, nome) => total + (categorias.find((c) => c.nome === nome)?.quantidade ?? 0), 0)
        : categorias.reduce((total, c) => total + c.quantidade, 0)
    ),
  };
});

import { respostaDemoDoAtlas } from "./atlasDemo";
import { corPrincipal, detectarTipoDeLoja, extrairNicho, fonteDaLoja, nomeDaFonte, temMarca, termosDoNicho } from "./briefingDaLoja";

type Msg = Parameters<typeof respostaDemoDoAtlas>[1][number];

/** Simula a conversa: cada fala da pessoa recebe a resposta do Tilo. */
async function conversar(falas: string[]) {
  const historico: Msg[] = [];
  let ultima: Awaited<ReturnType<typeof respostaDemoDoAtlas>> | null = null;
  for (const fala of falas) {
    ultima = await respostaDemoDoAtlas(fala, historico);
    historico.push({ role: "user", content: fala });
    historico.push({ role: "assistant", content: ultima.message, product_data: { actions: ultima.actions, briefing: ultima.briefing } });
  }
  return ultima!;
}

describe("briefing da loja", () => {
  it("reconhece o tipo de loja", () => {
    expect(detectarTipoDeLoja("Quero vender skins de Free Fire e diamantes")).toBe("jogo");
    expect(detectarTipoDeLoja("Sou professor e quero vender meus cursos")).toBe("curso");
    expect(detectarTipoDeLoja("Sou dentista e quero um catálogo dos meus serviços")).toBe("servico");
    expect(detectarTipoDeLoja("Quero uma loja de roupas femininas")).toBe("fisico");
  });

  it("tira o nicho e os termos de busca da frase", () => {
    expect(extrairNicho("Quero criar uma loja de roupas fitness")).toBe("roupas fitness");
    expect(extrairNicho("Quero criar uma loja de produtos do agro")).toBe("agro");
    expect(extrairNicho("me ajude a criar uma loja e comecar a vender")).toBe("produtos variados");
    expect(extrairNicho("quero vender fones de ouvido")).toBe("fones de ouvido");
    expect(termosDoNicho("roupas fitness")).toEqual(["roupa", "fitness"]);
    // Só letras e números: os termos entram num filtro do PostgREST.
    for (const termo of termosDoNicho("roupa,b),(category.eq.x%")) expect(termo).toMatch(/^[a-z0-9à-ÿ]+$/);
  });

  it("escolhe a cor principal pela primeira cor citada", () => {
    expect(corPrincipal("Verde e bege").nome).toBe("verde");
    expect(corPrincipal("Preto e dourado").nome).toBe("dourado");
    expect(corPrincipal("azul-marinho (#1e3a8a) e creme (#F5F0E6)")).toEqual({ hex: "#1E3A8A", nome: "azul-marinho" });
  });
});

describe("conversa de criar loja (demonstração)", () => {
  it("sem marca: nicho ausente no catálogo leva às categorias, não ao cadastro de produtos", async () => {
    const r = await conversar([
      "Quero uma loja de produtos do agro",
      "Ainda não tenho",
      "Raiz do Campo",
      "Produtores rurais que compram pelo celular",
      "Natural e rústico",
      "Escolhe por mim",
      "Verde e bege",
      "Pular",
      "Usar o catálogo da Velo",
    ]);
    expect(r.message).toContain("Ainda não temos agro no catálogo, mas tem estas opções prontas pra vender:");
    expect(r.message).toContain("Que tipos de produto do catálogo você quer na loja?");
    expect(r.message).not.toContain("não tem produtos de");
    expect(r.briefing?.produtos).toBe("catalogo");
    expect(r.briefing?.etapa).toBe("categorias");
    expect(r.actions.map((a) => "label" in a ? a.label : "")).toEqual(["Casa e Utensílios Domésticos", "Fones de Ouvido", "Caixas de Som", "De tudo um pouco"]);
    const selecao = await respostaDemoDoAtlas("De tudo um pouco", [{ role: "assistant", content: r.message, product_data: { actions: r.actions, briefing: r.briefing } }]);
    expect(selecao.briefing?.categorias).toEqual([]);
    expect(selecao.briefing?.nicho).toBe("produtos variados");
    expect(selecao.actions[0]?.type).toBe("store_products");
    const fim = await respostaDemoDoAtlas("Escolhe por mim", [{ role: "assistant", content: selecao.message, product_data: { actions: selecao.actions, briefing: selecao.briefing } }]);
    expect(fim.briefing?.produtosEscolhidos).toEqual([]);
    expect(fim.actions.some((a) => a.type === "create_store")).toBe(true);
  });

  it("escolher Fones de Ouvido guarda a categoria e não pergunta preço", async () => {
    const r = await conversar([
      "me ajude a criar uma loja e comecar a vender",
      "Ainda não tenho",
      "Som na Caixa",
      "Pessoas que gostam de música",
      "Minimalista",
      "Escolhe por mim",
      "Azul e branco",
      "Pular",
      "Usar o catálogo da Velo",
      "Fones de Ouvido",
    ]);
    expect(r.briefing?.categorias).toEqual(["Fones de Ouvido"]);
    expect(r.briefing?.nicho).toBe("fones de ouvido");
    expect(r.actions[0]?.type).toBe("store_products");
    expect(r.message).toContain("Separei produtos de Fones de Ouvido para a sua loja.");
    expect(r.message).not.toContain("com o preço");
    const fim = await respostaDemoDoAtlas("Escolhe por mim", [{ role: "assistant", content: r.message, product_data: { actions: r.actions, briefing: r.briefing } }]);
    expect(fim.briefing?.etapa).toBe("resumo");
    expect(fim.message).toContain("**Produtos:** Do catálogo da Velo (Fones de Ouvido)");
  });
  it("produtos próprios: lista pulada e botão de criar", async () => {
    const r = await conversar(["Quero uma loja de produtos do agro", "Ainda não tenho", "Raiz do Campo", "Ok", "Natural", "Escolhe por mim", "Verde e bege", "Pular", "Meus próprios produtos", "Pular"]);
    expect(r.actions.some((a) => a.type === "create_store")).toBe(true);
  });

  it("loja que não é de produto físico não pergunta sobre o catálogo", async () => {
    const r = await conversar(["Sou professor e quero vender meus cursos de violão", "Ainda não tenho", "Violão Fácil", "Ainda não sei", "Escolhe por mim", "Azul e branco", "Pular"]);
    expect(r.briefing?.etapa).toBe("oferta");
    expect(r.message).toContain("catálogo da Velo tem só produtos físicos");
    expect(r.message).toContain("Quais cursos você vai vender?");
  });

  it("mudar uma resposta volta direto ao resumo", async () => {
    const r = await conversar([
      "Quero um catálogo dos serviços do meu consultório odontológico",
      "Ainda não tenho",
      "Sorriso Bom",
      "Ainda não sei",
      "Elegante",
      "Preto e dourado",
      "Pular",
      "Pular",
      "Quero mudar algo",
      "Mudar as cores",
      "Azul e branco",
    ]);
    expect(r.briefing?.cores).toBe("Azul e branco");
    expect(r.briefing?.etapa).toBe("resumo");
  });
});

describe("separação entre loja e anúncio", () => {
  it("pedido de eletrônicos depois de O que você quer vender entra no roteiro da loja", async () => {
    const r = await respostaDemoDoAtlas("quero criar uma loja de produtos eletronicos", [
      { role: "assistant", content: "Bora vender no Mercado Livre!\n\nO que você quer vender?" },
    ]);
    expect(r.briefing?.nicho).toBe("produtos eletronicos");
    expect(r.briefing?.etapa).toBe("marca");
    expect(r.actions.some((a) => a.type === "open_showcase" || a.type === "ml_listing")).toBe(false);
  });

  it("marcar três produtos confirma os IDs na ordem e mostra o resumo antes de criar", async () => {
    const selecao = await conversar([
      "quero criar uma loja de produtos eletronicos",
      "Ainda não tenho",
      "Tech da Casa",
      "Pessoas que gostam de tecnologia",
      "Minimalista",
      "Escolhe por mim",
      "Azul e branco",
      "Pular",
      "Usar o catálogo da Velo",
      "Fones de Ouvido",
    ]);
    expect(selecao.actions[0]?.type).toBe("store_products");
    const r = await respostaDemoDoAtlas(
      "Escolhi estes produtos para a loja: Fone B, Fone D, Fone A",
      [{ role: "assistant", content: selecao.message, product_data: { actions: selecao.actions, briefing: selecao.briefing } }],
      null,
      ["prod-2", "prod-4", "prod-1"],
    );
    expect(r.briefing?.produtosEscolhidos).toEqual(["prod-2", "prod-4", "prod-1"]);
    expect(r.message).toContain("**Produtos:** os 3 que você escolheu");
    const criar = r.actions.find((a) => a.type === "create_store");
    expect(criar).toMatchObject({ briefing: { produtosEscolhidos: ["prod-2", "prod-4", "prod-1"] } });
  });
});

describe("quem já tem marca", () => {
  it("a primeira resposta pergunta se já tem marca, antes de qualquer estilo", async () => {
    const r = await conversar(["Quero uma loja de roupas masculinas"]);
    expect(r.briefing?.etapa).toBe("marca");
    expect(r.message).toMatch(/já tem uma marca/);
    expect(r.actions.map((a) => ("label" in a ? a.label : ""))).toEqual(["Já tenho uma marca", "Ainda não tenho"]);
  });

  it("com marca: cores da marca → fonte → estilo, sem paleta pronta, e o resumo diz que é a marca dela", async () => {
    const cores = await conversar(["Quero uma loja de roupas masculinas", "Já tenho uma marca", "Alfaiate", "Enviei a minha logo"]);
    expect(cores.briefing?.etapa).toBe("cores");
    expect(cores.message).toMatch(/cores da sua marca/);
    expect(cores.actions.map((a) => ("label" in a ? a.label : ""))).not.toContain("Azul e branco");

    const fonte = await conversar(["Quero uma loja de roupas masculinas", "Já tenho uma marca", "Alfaiate", "Enviei a minha logo", "Minhas cores: azul-marinho (#1E3A8A) e creme (#F5F0E6)"]);
    expect(fonte.briefing?.etapa).toBe("fonte");

    const r = await conversar([
      "Quero uma loja de roupas masculinas",
      "Já tenho uma marca",
      "Alfaiate",
      "Enviei a minha logo",
      "Minhas cores: azul-marinho (#1E3A8A) e creme (#F5F0E6)",
      "montserrat",
      "Homens de 30 a 45 que trabalham de social e querem conforto",
      "Elegante",
      "modelagem pensada para o corpo brasileiro",
      "Meus próprios produtos",
      "Camisa social slim\nCalça de alfaiataria",
    ]);
    expect(r.message).toMatch(/\*\*Pra quem:\*\* Homens de 30 a 45/);
    expect(r.message).toMatch(/\*\*Personalidade:\*\* Elegante \(discreta, sofisticada/);
    expect(r.message).toMatch(/\*\*Diferencial:\*\* Modelagem pensada para o corpo brasileiro\./);
    expect(r.briefing?.marca).toEqual({ tem: true, fonte: "Montserrat" });
    expect(r.briefing?.cores).toBe("azul-marinho (#1E3A8A) e creme (#F5F0E6)");
    expect(r.message).toMatch(/\*\*Marca:\*\* a sua \(logo, cores e fonte Montserrat\)/);
    expect(r.message).toMatch(/A \*\*Alfaiate\*\* vai ser uma loja de roupas masculinas/);
    expect(r.message).toMatch(/\*\*Logo:\*\* enviada/);
    expect(r.message).toMatch(/\*\*Produtos listados:\*\* 2/);
    expect(r.message).not.toMatch(/Só vou te pedir/);
    expect(r.message).toContain("Toque em **Criar meu site** e eu monto tudo aqui na sua frente.");
    const criar = r.actions.find((a) => a.type === "create_store") as { briefing: { nomeDaLoja?: string; temLogo?: boolean; oferta?: string[] } };
    expect(criar.briefing).toMatchObject({ nomeDaLoja: "Alfaiate", temLogo: true, oferta: ["Camisa social slim", "Calça de alfaiataria"] });
    expect(fonteDaLoja(r.briefing!)).toBe("Montserrat");
  });

  it("sem saber a fonte, a loja usa a do estilo", async () => {
    const r = await conversar(["Quero uma loja de bolsas", "Sim, já tenho", "Bolsa Nobre", "Não tenho logo", "preto e dourado", "Não sei a fonte", "Ainda não sei", "Elegante", "Escolhe por mim", "Pular", "Meus próprios produtos", "Pular"]);
    expect(r.briefing?.temLogo).toBe(false);
    expect(r.briefing?.oferta).toEqual([]);
    expect(r.briefing?.marca).toEqual({ tem: true, fonte: null });
    expect(fonteDaLoja(r.briefing!)).toBe("Georgia");
  });

  it("entende as respostas e limpa o nome da fonte", () => {
    expect(temMarca("Já tenho uma marca")).toBe(true);
    expect(temMarca("sim, a Botui")).toBe(true);
    expect(temMarca("Ainda não tenho")).toBe(false);
    expect(temMarca("vamos criar")).toBe(false);
    expect(temMarca("hmm")).toBeNull();
    expect(nomeDaFonte("a fonte é playfair display")).toBe("Playfair Display");
    expect(nomeDaFonte("Poppins")).toBe("Poppins");
    expect(nomeDaFonte("Não sei a fonte")).toBeNull();
    // Só letras, números e espaço: o nome vai na URL do Google Fonts.
    expect(nomeDaFonte("Inter&family=x<script>")).toMatch(/^[A-Za-zÀ-ÿ0-9 ]+$/);
  });
});

describe("personalidade da marca", () => {
  it("sem marca: pra quem → personalidade → cores → diferencial, e a pergunta da personalidade explica cada uma", async () => {
    const publico = await conversar(["Quero uma loja de roupas fitness", "Ainda não tenho", "Fit Mov"]);
    expect(publico.briefing?.etapa).toBe("publico");
    const nome = await conversar(["Quero uma loja de roupas fitness", "Ainda não tenho"]);
    expect(nome.briefing?.etapa).toBe("nome");
    expect(nome.briefing?.temLogo).toBe(false);
    const pers = await conversar(["Quero uma loja de roupas fitness", "Ainda não tenho", "Fit Mov", "Mulheres que treinam cedo"]);
    expect(pers.briefing?.etapa).toBe("estilo");
    expect(pers.message).toMatch(/se a sua marca fosse uma pessoa/i);
    expect(pers.message).toMatch(/\*\*Ousada:\*\*/);
    const cores = await conversar(["Quero uma loja de roupas fitness", "Ainda não tenho", "Fit Mov", "Mulheres que treinam cedo", "Cheia de energia"]);
    expect(cores.briefing?.etapa).toBe("cores");
    expect(cores.message).toMatch(/marca cheia de energia/);
    const dif = await conversar(["Quero uma loja de roupas fitness", "Ainda não tenho", "Fit Mov", "Mulheres que treinam cedo", "Cheia de energia", "Rosa e lilás"]);
    expect(dif.briefing?.etapa).toBe("diferencial");
  });

  it("texto livre vira a personalidade mais próxima; sem pista, pergunta de novo", async () => {
    const livre = await conversar(["Quero uma loja de roupas fitness", "Ainda não tenho", "Fit Mov", "Ainda não sei", "bem sofisticada e discreta"]);
    expect(livre.briefing?.estilo).toBe("Elegante (bem sofisticada e discreta)");
    const semPista = await conversar(["Quero uma loja de roupas fitness", "Ainda não tenho", "Fit Mov", "Ainda não sei", "hmm não sei explicar"]);
    expect(semPista.briefing?.etapa).toBe("estilo");
    expect(semPista.message).toMatch(/qual dessas chega mais perto/);
  });

  it("lê a personalidade e limpa o diferencial", async () => {
    const { personalidadeDe, fraseDoDiferencial } = await import("@/lib/personalidadeDaMarca");
    expect(personalidadeDe("Ousada")).toBe("ousada");
    expect(personalidadeDe("Elegante (fala alto)")).toBe("elegante");
    expect(personalidadeDe("Moderno e minimalista")).toBe("minimalista");
    expect(personalidadeDe("Colorido e divertido")).toBe("energia");
    expect(personalidadeDe("xyz")).toBeNull();
    expect(fraseDoDiferencial("o diferencial é zero transparência nas leggings")).toBe("Zero transparência nas leggings.");
    expect(fraseDoDiferencial("ok")).toBeNull();
  });
});

describe("nicho sem 'do quê'", () => {
  it("não vira a frase inteira", async () => {
    const { extrairNicho, NICHO_GERAL } = await import("@/lib/briefingDaLoja");
    expect(extrairNicho("Quero uma loja online")).toBe(NICHO_GERAL);
    expect(extrairNicho("quero criar um site")).toBe(NICHO_GERAL);
    expect(extrairNicho("Quero criar uma loja de roupas fitness")).toBe("roupas fitness");
    expect(extrairNicho("bijuterias artesanais")).toBe("bijuterias artesanais");
  });
});

describe("personalidade com texto livre", () => {
  it("não repete a descrição no resumo nem escreve 'que discreta'", async () => {
    const base = ["quero criar uma loja de moda masculina", "Ainda não tenho", "Linho", "homens de 30 a 45", "bem sofisticada, discreta"];
    expect((await conversar(base)).message).toMatch(/marca \*\*elegante\*\*: discreta/);
    const fim = await conversar([...base, "Escolhe por mim", "Pular", "Meus próprios produtos", "Pular"]);
    expect(fim.message).toContain("**Personalidade:** Elegante (bem sofisticada, discreta)\n");
  });
});

describe("tom das perguntas", () => {
  it("emoji no jeito do ChatGPT: ícone no começo da pergunta, nunca carinha nem enfeite no fim da frase", async () => {
    const falas = ["quero criar uma loja de roupa fitness", "Já tenho uma marca", "Fit Mov", "Enviei a minha logo", "preto e branco", "Não sei a fonte", "mulheres que treinam", "Minimalista", "tecido que não fica transparente", "Meus próprios produtos", "Legging"];
    for (let i = 1; i <= falas.length; i++) {
      const { message } = await conversar(falas.slice(0, i));
      // A lista de personalidades usa um ícone por item; fora dela, no máximo 2 por mensagem.
      const foraDaLista = message.split("\n").filter((l) => !/^- \p{Extended_Pictographic}/u.test(l)).join("\n");
      expect(foraDaLista.match(/\p{Extended_Pictographic}/gu)?.length ?? 0).toBeLessThanOrEqual(2);
      expect(message).not.toMatch(/[\u{1F600}-\u{1F64F}\u{1F910}-\u{1F92F}]/u);
    }
  });
});

describe("filtro de produtos da loja", () => {
  it("categorias escolhidas usam category IN e vencem o nicho geral", async () => {
    const cliente = await import("@/integrations/supabase/client");
    const consulta = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      gt: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
    };
    Object.assign(cliente.supabase, { from: vi.fn(() => consulta) });
    vi.mocked(cliente.withFreshSupabaseSession).mockImplementation(async (operacao) => operacao());
    const real = await vi.importActual<typeof import("@/lib/briefingDaLoja")>("@/lib/briefingDaLoja");
    await real.produtosParaALoja({ nicho: real.NICHO_GERAL, termos: [], categorias: ["Fones de Ouvido"] });
    expect(consulta.in).toHaveBeenCalledWith("category", ["Fones de Ouvido"]);
    expect(consulta.or).not.toHaveBeenCalled();
  });
});

describe("nome, logo e lista no chat (sem modal)", () => {
  it("sem marca não pergunta a logo e sugere três nomes", async () => {
    const sug = await conversar(["Quero criar uma loja de velas", "Ainda não tenho", "Me ajuda"]);
    expect(sug.briefing?.etapa).toBe("nome");
    expect(sug.actions.map((a) => ("label" in a ? a.label : ""))).toEqual(["Casa Vela", "Vela & Cia", "Ponto Vela"]);
    const r = await conversar(["Quero criar uma loja de velas", "Ainda não tenho", "Me ajuda", "Casa Vela"]);
    expect(r.briefing?.nomeDaLoja).toBe("Casa Vela");
    expect(r.briefing?.etapa).toBe("publico");
  });

  it("serviço pergunta a lista de serviços no lugar dos produtos, e Pular dá []", async () => {
    const base = ["Quero criar um site para minha barbearia", "Ainda não tenho", "Navalha", "Ainda não sei", "Elegante", "Preto e dourado", "Pular"];
    const oferta = await conversar(base);
    expect(oferta.briefing?.etapa).toBe("oferta");
    expect(oferta.message).toContain("Quais serviços você oferece?");
    expect(oferta.message).toContain("Corte masculino");
    const fim = await conversar([...base, "Pular"]);
    expect(fim.briefing?.oferta).toEqual([]);
    expect(fim.briefing?.etapa).toBe("resumo");
  });
});

describe("estilo da loja (demo)", () => {
  const base = ["Ainda não tenho", "Casa Som", "Ainda não sei", "Ousada"];
  it("fones recebe a pergunta depois da personalidade", async () => {
    const r = await conversar(["Quero uma loja de fones de ouvido", ...base]);
    expect(r.briefing?.etapa).toBe("modelo");
  });
  it("Minimalista grava; Escolhe por mim não grava", async () => {
    const m = await conversar(["Quero uma loja de fones de ouvido", ...base, "Minimalista"]);
    expect(m.briefing?.modeloDaLoja).toBe("minimalista");
    const p = await conversar(["Quero uma loja de fones de ouvido", ...base, "Escolhe por mim"]);
    expect(p.briefing?.modeloDaLoja).toBeUndefined();
    expect(p.briefing?.etapa).toBe("cores");
  });
  it("loja de roupa não recebe a pergunta", async () => {
    const r = await conversar(["Quero criar uma loja de roupas femininas", ...base]);
    expect(r.briefing?.etapa).toBe("cores");
  });
});

describe("eletrônicos e diferencial (demonstração)", () => {
  it("eletrônicos mostra as categorias parecidas sem dizer que não tem", async () => {
    const r = await conversar(["Quero uma loja de produtos eletronicos", "Ainda não tenho", "Volt Shop", "Jovens", "Moderno", "Escolhe por mim", "Azul", "Pular", "Usar o catálogo da Velo"]);
    expect(r.message).toContain("Separei as categorias de eletrônicos do catálogo");
    expect(r.message).not.toContain("Ainda não temos");
  });
  it("exemplo do diferencial segue o tipo de loja", async () => {
    const { exemploDoDiferencial } = await import("@/lib/atlasDemo");
    expect(exemploDoDiferencial({ tipo: "fisico", nicho: "eletrônicos" })).toBe("a garantia, a curadoria, o atendimento");
    expect(exemploDoDiferencial({ tipo: "fisico", nicho: "moda feminina" })).toContain("o tecido, o caimento");
    for (const n of ["eletrônicos", "maquiagem", "casa"]) {
      expect(exemploDoDiferencial({ tipo: "fisico", nicho: n })).not.toMatch(/tecido|frete|prazo|desconto|entrega/);
    }
  });
});

