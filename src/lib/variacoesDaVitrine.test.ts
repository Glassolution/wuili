import { describe, expect, it } from "vitest";

import { montarMontagem, textosDaVitrineModa } from "@/lib/montagemDaVitrine";
import type { DadosDoPalco } from "@/lib/palcoDoSite";
import type { Personalidade } from "@/lib/personalidadeDaMarca";
import {
  atalhosDoDesenho,
  capaComFrase,
  familiaDaModa,
  REFERENCIAS_DA_LOJA,
  referenciaDaLoja,
  categoriaDoProduto,
  categoriasDosItens,
  cenaDaCapa,
  pessoasDaCapa,
  cenaDaCategoria,
  DIRECAO_DOS_DETALHES,
  cenasDosAtalhos,
  fotoDaCategoria,
  fotoDoAtalho,
  pecaDaCategoria,
  DIRECAO_DE_ARTE,
  dadosDaCapa,
  LIMITE_DA_CENA,
  menuDaLojaDeModa,
  modelosDaFoto,
  VARIACOES_DA_CAPA,
  VARIACOES_DO_TOPO,
  TOPOS_DA_PERSONALIDADE,
  LETREIROS_DA_PERSONALIDADE,
  ESTRUTURAS_DA_PAGINA,
  ESTRUTURAS_DA_PERSONALIDADE,
  variacoesDaVitrine,
} from "@/lib/variacoesDaVitrine";

describe("variações da Vitrine moda", () => {
  it("a mesma loja sempre sai igual", () => {
    const a = variacoesDaVitrine({ nome: "Colt", etiqueta: "Roupas masculinas" });
    expect(variacoesDaVitrine({ nome: "Colt", etiqueta: "Roupas masculinas" })).toEqual(a);
  });

  it("lojas antigas (sem variante) passam pelos seis topos de antes", () => {
    const nomes = ["Colt", "Oki", "Unson", "Maré", "Atelier Sol", "Brisa", "Nara", "Lumi", "Vento", "Kora", "Tiê", "Aurora", "Modok", "Corre", "Linho", "Amove", "Duna", "Raiz", "Fio", "Trama"];
    const vistos = new Set(nomes.map((nome) => variacoesDaVitrine({ nome, etiqueta: "Roupas" }).topo));
    // O "mínimo" é só da capa revista, que não existia.
    expect(vistos.size).toBe(VARIACOES_DO_TOPO.length - 1);
  });

  it("a mesma loja com a mesma variante sai igual", () => {
    const a = variacoesDaVitrine({ nome: "Founder", etiqueta: "Roupas", personalidade: "elegante", variante: 7 });
    expect(variacoesDaVitrine({ nome: "Founder", etiqueta: "Roupas", personalidade: "elegante", variante: 7 })).toEqual(a);
  });

  it("o tipo de loja escolhe a referência; a personalidade só desempata a roupa em geral", () => {
    expect(familiaDaModa("Roupas elegantes")).toBe("alfaiataria");
    expect(familiaDaModa("Roupa fitness")).toBe("esporte");
    expect(familiaDaModa("Streetwear")).toBe("rua");
    expect(familiaDaModa("Roupas")).toBe("casual");
    const todas = ["ousada", "energia", "elegante", "minimalista", "acolhedora", null] as const;
    for (const p of todas) {
      expect(["esporte", "estudio", "suave", "solar", "cuidado"]).toContain(referenciaDaLoja("esporte", p));
      expect(referenciaDaLoja("alfaiataria", p)).toBe("editorial");
      expect(referenciaDaLoja("rua", p)).toBe("noite");
    }
    // Roupa em geral (27/11/2026): cada escolha do cliente com a sua loja.
    expect(referenciaDaLoja("casual", "elegante")).toBe("editorial");
    expect(referenciaDaLoja("casual", "minimalista")).toBe("grafite");
    expect(referenciaDaLoja("casual", "ousada")).toBe("noite");
    expect(referenciaDaLoja("casual", "energia")).toBe("vibrante");
    expect(referenciaDaLoja("casual", "acolhedora")).toBe("terra");
    expect(["editorial", "noite", "vibrante", "terra", "grafite"]).toContain(referenciaDaLoja("casual", null));
  });

  it("casos do dono: fitness elegante ≠ roupas elegante; fitness ousada sai de esporte e a sofisticada, editorial", () => {
    for (let v = 0; v < 200; v++) {
      const fitness = variacoesDaVitrine({ nome: "founder", etiqueta: "Roupa fitness", personalidade: "ousada", variante: v });
      // Fitness elegante: o modelo suave, nunca o mesmo da loja de roupa elegante.
      const fitnessElegante = variacoesDaVitrine({ nome: "founder", etiqueta: "Roupa fitness", personalidade: "elegante", variante: v });
      expect(fitnessElegante.modelo).toBe("suave");
      expect(fitnessElegante.capa).toBe("dividida");
      const roupas = variacoesDaVitrine({ nome: "founder", etiqueta: "Roupas", personalidade: "elegante", variante: v });
      const elegantes = variacoesDaVitrine({ nome: "founder", etiqueta: "Roupas elegantes", personalidade: "ousada", variante: v });
      expect(fitness.pagina.id).toBe("esportiva");
      expect(["cheia", "rodape"]).toContain(fitness.capa);
      expect(["gigante", "selo"]).toContain(fitness.letreiro);
      expect(roupas.pagina.id).toBe("editorial");
      expect(roupas.capa).toBe("revista");
      expect(roupas.topo).toBe("minimo");
      expect(elegantes.capa).toBe("revista");
      // A letra segue a referência: esporte com letra de impacto, editorial com serifa.
      expect(fitness.letra).toBe("ousada");
      expect(roupas.letra).toBe("elegante");
      expect(elegantes.letra).toBe("elegante");
    }
  });

  it("cada referência tem o seu desenho de atalhos com foto (nada de moldura repetida)", () => {
    const desenhos = Object.values(REFERENCIAS_DA_LOJA).map((r) => r.atalhos);
    expect(new Set(desenhos).size).toBe(desenhos.length);
    expect(atalhosDoDesenho("cartoes")).toEqual([0, 1, 2]);
    expect(atalhosDoDesenho("trio")).toEqual([0, 1, 2]);
    expect(atalhosDoDesenho("vitrais")).toEqual([0, 1, 2]);
    expect(atalhosDoDesenho("painel")).toEqual([0, 1, 2]);
    expect(atalhosDoDesenho("legenda")).toEqual([1, 2]);
    // Loja antiga: o desenho de antes (duas fotos ou três cartões).
    const antigas = new Set(["Colt", "Oki", "Unson", "Maré", "Brisa", "Nara"].map((nome) => variacoesDaVitrine({ nome, etiqueta: "Roupas" }).atalhos));
    for (const d of antigas) expect(["faixa", "colada", "cartoes"]).toContain(d);
  });

  it("a capa, o topo e o lado seguem a referência", () => {
    for (const etiqueta of ["Roupas", "Roupa fitness", "Roupas elegantes", "Streetwear"])
      for (const personalidade of ["ousada", "energia", "elegante", "minimalista", "acolhedora", null] as const)
        for (let v = 0; v < 40; v++) {
          const x = variacoesDaVitrine({ nome: "Loja", etiqueta, personalidade, variante: v });
          const ref = REFERENCIAS_DA_LOJA[referenciaDaLoja(familiaDaModa(etiqueta), personalidade, x.semente)];
          expect(ref.paginas).toContain(x.pagina.id);
          expect(ref.capas).toContain(x.capa);
          if (x.capa === "revista") expect(x.topo).toBe("minimo");
          else expect(ref.topos).toContain(x.topo);
          if (x.topo === "sobre-a-capa") expect(["cartao", "dividida", "mosaico"]).not.toContain(x.capa);
          if (x.modelo !== "cuidado") expect(x.lado === "centro").toBe(x.capa === "marca" || x.capa === "revista");
        }
  });

  it("o cuidado alterna as duas capas da referência e põe as peças logo depois da capa", () => {
    const lados = new Set<string>();
    for (let v = 0; v < 40; v++) {
      const x = variacoesDaVitrine({ nome: "Loja", etiqueta: "Roupa fitness", personalidade: "acolhedora", variante: v });
      expect(x.modelo).toBe("cuidado");
      lados.add(x.lado === "centro" ? "centro" : "lado");
      expect(x.pagina.ordem[0]).not.toBe("chamada");
      expect(x.pagina.ordem.indexOf("novidades")).toBeLessThan(x.pagina.ordem.indexOf("chamada"));
    }
    expect([...lados].sort()).toEqual(["centro", "lado"]);
  });

  it("as cenas das capas novas cabem no limite e terminam na direção de arte", () => {
    for (const capa of ["rodape", "dividida", "mosaico", "revista"] as const)
      for (let s = 0; s < 60; s++) {
        const c = cenaDaCapa({ capa, lado: capa === "revista" ? "centro" : "direita", nicho: "moda fitness feminina", semente: s });
        expect(c.texto.length).toBeLessThanOrEqual(600);
        expect(c.texto.endsWith("never stock or catalogue.")).toBe(true);
      }
  });

  it("o topo segue a personalidade e varia entre os dois dela", () => {
    const nomes = ["Colt", "Oki", "Unson", "Maré", "Atelier Sol", "Brisa", "Nara", "Lumi", "Vento", "Kora", "Tiê", "Aurora"];
    for (const personalidade of Object.keys(TOPOS_DA_PERSONALIDADE) as (keyof typeof TOPOS_DA_PERSONALIDADE)[]) {
      const topos = nomes.map((nome) => variacoesDaVitrine({ nome, etiqueta: "Roupas", personalidade }));
      for (const v of topos) {
        expect(TOPOS_DA_PERSONALIDADE[personalidade]).toContain(v.topo);
        // O vidro precisa de foto embaixo.
        if (v.capa === "cartao") expect(v.topo).not.toBe("sobre-a-capa");
      }
      expect(new Set(topos.map((v) => v.topo)).size).toBe(2);
    }
  });

  it("o letreiro da capa segue a personalidade", () => {
    const nomes = ["Colt", "Oki", "Unson", "Maré", "Atelier Sol", "Brisa", "Nara", "Lumi", "Vento", "Kora", "Tiê", "Aurora"];
    for (const personalidade of Object.keys(LETREIROS_DA_PERSONALIDADE) as (keyof typeof LETREIROS_DA_PERSONALIDADE)[]) {
      const vistos = new Set(nomes.map((nome) => variacoesDaVitrine({ nome, etiqueta: "Roupas", personalidade }).letreiro));
      expect([...vistos].sort()).toEqual([...LETREIROS_DA_PERSONALIDADE[personalidade]].sort());
    }
  });

  it("lojas diferentes passam por todas as estruturas de página; com personalidade, pelas dela", () => {
    const nomes = ["Colt", "Oki", "Unson", "Maré", "Atelier Sol", "Brisa", "Nara", "Lumi", "Vento", "Kora", "Tiê", "Aurora", "Modok", "Corre", "Linho", "Amove", "Duna", "Raiz", "Fio", "Trama"];
    const vistas = new Set(nomes.map((nome) => variacoesDaVitrine({ nome, etiqueta: "Roupas" }).pagina.id));
    expect(vistas.size).toBe(ESTRUTURAS_DA_PAGINA.length);
    for (const personalidade of Object.keys(ESTRUTURAS_DA_PERSONALIDADE) as (keyof typeof ESTRUTURAS_DA_PERSONALIDADE)[]) {
      const dela = new Set(nomes.map((nome) => variacoesDaVitrine({ nome, etiqueta: "Roupas", personalidade }).pagina.id));
      expect([...dela].sort()).toEqual([...ESTRUTURAS_DA_PERSONALIDADE[personalidade]].sort());
    }
  });

  it("toda estrutura fecha com a newsletter, sem seção repetida, e a montagem segue a ordem dela", () => {
    for (const e of ESTRUTURAS_DA_PAGINA) {
      expect(e.ordem[e.ordem.length - 1]).toBe("newsletter");
      expect(new Set(e.ordem).size).toBe(e.ordem.length);
    }
    const nomes = ["Colt", "Oki", "Unson", "Maré", "Atelier Sol", "Brisa", "Nara", "Lumi"];
    for (const nome of nomes) {
      const d = loja(nome);
      const m = montarMontagem(d);
      const ordem = variacoesDaVitrine(d).pagina.ordem;
      expect(Object.keys(m.secoes)).toEqual(["topo", "capa", ...ordem, "rodape"]);
      // As etapas andam pela página de cima para baixo.
      const secoesDasEtapas = m.etapas.filter((x) => x.fase === "personalizacao").map((x) => x.secao);
      const posicao = (s: string) => ["topo", "capa", ...ordem, "rodape"].indexOf(s);
      expect(secoesDasEtapas.map(posicao)).toEqual([...secoesDasEtapas.map(posicao)].sort((a, b) => a - b));
    }
  });

  it("a personalidade não muda a capa", () => {
    const sem = variacoesDaVitrine({ nome: "Colt", etiqueta: "Roupas" });
    const com = variacoesDaVitrine({ nome: "Colt", etiqueta: "Roupas", personalidade: "energia" });
    expect([com.capa, com.lado, com.semente]).toEqual([sem.capa, sem.lado, sem.semente]);
  });
});

describe("categorias e menu da loja de moda", () => {
  it("tira a categoria do produto da pessoa, no plural", () => {
    expect(categoriaDoProduto("Camisa de linho")).toBe("Camisas");
    expect(categoriaDoProduto("Blazer azul")).toBe("Blazers");
    expect(categoriaDoProduto("Calça chino")).toBe("Calças");
    expect(categoriaDoProduto("Calção de banho")).toBe("Calções");
    expect(categoriaDoProduto("Tênis branco")).toBe("Tênis");
    expect(categoriaDoProduto("Moletom")).toBe("Moletons");
    expect(categoriaDoProduto("Kit")).toBe("Kits");
  });

  it("usa a categoria do catálogo quando existe e não repete", () => {
    const itens = [
      { titulo: "Camisa de linho", categoria: null },
      { titulo: "Camisa xadrez", categoria: null },
      { titulo: "Fone bluetooth", categoria: "Fones de Ouvido" },
    ];
    expect(categoriasDosItens(itens)).toEqual(["Camisas", "Fones de Ouvido"]);
  });

  it("menu: todos os produtos + categorias, ou o padrão sem categoria", () => {
    expect(menuDaLojaDeModa(["Camisas", "Calças"], ["Início"])).toEqual(["Todos os produtos", "Camisas", "Calças"]);
    expect(menuDaLojaDeModa([], ["Início", "Produtos"])).toEqual(["Início", "Produtos"]);
  });
});

const NOMES = ["Colt", "Oki", "Unson", "Maré", "Atelier Sol", "Brisa", "Nara", "Lumi", "Vento", "Kora", "Tiê", "Aurora", "Sena", "Lis", "Bento"];
const loja = (nome: string): DadosDoPalco => ({
  nome,
  logo: null,
  capa: null,
  destaque: "#2563EB",
  fundo: null,
  fonte: "Inter",
  etiqueta: "Roupas",
  subtitulo: "Tudo de roupas em um só lugar.",
  menu: ["Todos os produtos", "Camisas"],
  botao: "Ver produtos",
  tituloDaSecao: "Produtos",
  itens: [{ titulo: "Camisa de linho", imagem: null, preco: 89.9, categoria: "Camisas" }],
  moda: true,
});

describe("capas e textos variados", () => {
  it("lojas antigas passam pelas 4 capas de antes", () => {
    expect(new Set(NOMES.map((nome) => variacoesDaVitrine({ nome, etiqueta: "Roupas" }).capa)).size).toBe(4);
  });

  it("os textos mudam de loja para loja, sem prometer frete, desconto ou prazo", () => {
    const titulos = new Set(NOMES.map((nome) => textosDaVitrineModa(loja(nome)).capaTitulo));
    expect(titulos.size).toBeGreaterThan(2);
    for (const nome of NOMES) {
      const tudo = JSON.stringify(textosDaVitrineModa(loja(nome)));
      expect(tudo).not.toMatch(/fr[eê]te|gr[aá]tis|desconto|% ?off|entrega em|\bdias\b/i);
    }
  });

  it("a montagem escreve o texto e o 2º botão só nas capas que têm", () => {
    for (const nome of NOMES) {
      const d = loja(nome);
      const v = variacoesDaVitrine(d);
      const capa = dadosDaCapa(v.capa);
      const m = montarMontagem(d);
      // Letreiro de campanha: frase em todos, menos no "gigante"; a marca no centro segue a capa.
      expect(!!m.trocas["capa.texto"]).toBe(capa.id === "marca" ? capa.comTexto : v.letreiro !== "gigante");
      expect(!!m.trocas["capa.botao2"]).toBe(capa.doisBotoes);
    }
  });

  it("quem aparece na foto segue o nicho", () => {
    expect(modelosDaFoto("roupas masculinas")).toBe("male models");
    expect(modelosDaFoto("moda feminina")).toBe("female models");
    expect(modelosDaFoto("roupas")).toBe("models (men and women)");
  });
});

describe("cena da capa", () => {
  const nichos = ["roupas masculinas", "moda feminina", "moda infantil", "roupas", "moda fitness feminina", "roupas de academia"];
  const lados = ["direita", "esquerda", "centro"] as const;

  it("modelos com fotos próprias: a cena cabe no limite sem cortar a direção", () => {
    for (const modelo of ["solar", "cuidado", "vibrante", "terra", "grafite", "elegante"] as const)
      for (const { id } of VARIACOES_DA_CAPA)
        for (const lado of ["direita", "esquerda", "centro", "pontas"] as const)
          for (const nicho of ["roupas femininas", "moda masculina", "moda fitness feminina"])
            for (let s = 0; s < 40; s++) {
              const { texto } = cenaDaCapa({ capa: id, lado, nicho, semente: s * 7919, modelo });
              expect(texto.length).toBeLessThanOrEqual(LIMITE_DA_CENA);
              expect(texto.endsWith("never stock or catalogue.")).toBe(true);
            }
  });

  it("sempre cabe no limite da função e leva um look", () => {
    for (const { id } of VARIACOES_DA_CAPA)
      for (const lado of lados)
        for (const nicho of nichos)
          for (let semente = 0; semente < 60; semente++) {
            const { texto } = cenaDaCapa({ capa: id, lado, nicho, semente: semente * 7919 });
            expect(texto.length).toBeLessThanOrEqual(LIMITE_DA_CENA);
            expect(texto).toContain("Styling:");
            // A direção de arte nunca pode ser cortada pelo limite.
            expect(texto.endsWith(DIRECAO_DE_ARTE)).toBe(true);
          }
  });

  it("varia o lado, quantas pessoas e a pose entre lojas (e é igual para a mesma loja)", () => {
    const nomes = Array.from({ length: 80 }, (_, i) => `Loja ${i}`);
    const lados = new Set<string>();
    const pessoas = new Set<number>();
    const poses = new Set<string>();
    for (const nome of nomes) {
      const v = variacoesDaVitrine({ nome, etiqueta: "Roupas masculinas" });
      const cena = cenaDaCapa({ capa: v.capa, lado: v.lado, nicho: "roupas masculinas", semente: v.semente });
      lados.add(v.lado);
      pessoas.add(cena.pessoas);
      poses.add(cena.pose);
      if (v.capa === "marca") expect(v.lado).toBe("centro");
      expect(cenaDaCapa({ capa: v.capa, lado: v.lado, nicho: "roupas masculinas", semente: v.semente })).toEqual(cena);
    }
    expect([...lados].sort()).toEqual(["centro", "direita", "esquerda"]);
    expect([...pessoas].sort()).toEqual([1, 2, 3]);
    expect(poses.size).toBeGreaterThanOrEqual(8);
  });

  it("o lado pedido à IA é o da capa", () => {
    expect(cenaDaCapa({ capa: "cheia", lado: "esquerda", nicho: "roupas", semente: 3 }).texto).toContain("on the left; the same lit background continues unbroken to the right edge");
    expect(cenaDaCapa({ capa: "marca", lado: "centro", nicho: "roupas", semente: 3 }).texto).toContain("centered");
  });

  it("loja fitness ganha pose e roupa de treino; infantil, criança com adulto", () => {
    const fit = Array.from({ length: 30 }, (_, i) => cenaDaCapa({ capa: "cartao", lado: "direita", nicho: "moda fitness feminina", semente: i * 101 }).texto);
    expect(fit.some((t) => /dumbbell|stretch/.test(t))).toBe(true);
    expect(fit.every((t) => /sports bra|leggings|activewear|training|trainers/.test(t))).toBe(true);
    expect(cenaDaCapa({ capa: "estudio", lado: "esquerda", nicho: "moda infantil", semente: 9 }).texto).toMatch(/A child/);
  });

  it("não pede texto nem marca na foto", () => {
    for (const { id } of VARIACOES_DA_CAPA)
      expect(cenaDaCapa({ capa: id, lado: "direita", nicho: "roupas", semente: 1 }).texto).not.toMatch(/\b(logo|text|brand)\b/i);
  });
});

describe("o que não pode sair na capa", () => {
  it("nenhuma pose enfileira o grupo nem afasta a pessoa de corpo inteiro pequeno", () => {
    for (const { id } of VARIACOES_DA_CAPA)
      for (const nicho of ["roupas masculinas", "moda feminina", "roupas", "moda fitness"])
        for (let semente = 0; semente < 80; semente++) {
          const { texto } = cenaDaCapa({ capa: id, lado: "esquerda", nicho, semente: semente * 131 });
          expect(texto).not.toMatch(/formation|in a row|line up|, full body/i);
        }
  });

  it("cenário não traz objeto solto (objeto só quando a pose usa)", () => {
    for (const { cenarios } of VARIACOES_DA_CAPA) for (const c of cenarios) expect(c.cena).not.toMatch(/plinth|chair|props|block|stool/i);
  });
});

describe("estilo criativo e imagens dos cards", () => {
  const cena = cenaDaCapa({ capa: "cheia", lado: "direita", nicho: "roupas masculinas", semente: 42 });

  it("o estilo tem nome em português e os cards repetem o cenário e o look da capa", () => {
    expect(cena.estilo.nome).toMatch(/[a-záéíóúç]/i);
    const [produtos, contato] = cenasDosAtalhos(cena.estilo);
    for (const c of [produtos, contato]) expect(c).toContain(cena.estilo.look);
    // Card de categoria: mesmo cenário, mas a peça manda no styling (o look da capa punha blazer por cima da camisa).
    expect(cenaDaCategoria(cena.estilo, "Camisas")).not.toContain(cena.estilo.look);
    for (const c of [produtos, contato, cenaDaCategoria(cena.estilo, "Camisas")]) expect(c.startsWith(cena.estilo.cenario)).toBe(true);
  });

  it("nenhuma cena de detalhe é cortada no limite (sempre termina na direção dos detalhes)", () => {
    const categorias = ["Camisas", "Calças", "Vestidos", "Tênis", "Bolsas", "Blazers", "Bermudas", "Coisas raras"];
    for (const { id, cenarios } of VARIACOES_DA_CAPA)
      for (const nicho of ["roupas masculinas", "moda feminina", "moda infantil", "moda fitness", "roupas"])
        for (let semente = 0; semente < 40; semente++) {
          const { estilo } = cenaDaCapa({ capa: id, lado: "direita", nicho, semente });
          for (const c of [...cenasDosAtalhos(estilo), ...categorias.map((k) => cenaDaCategoria(estilo, k))]) {
            expect(c.length).toBeLessThanOrEqual(LIMITE_DA_CENA);
            expect(c.endsWith(DIRECAO_DOS_DETALHES)).toBe(true);
          }
          expect(cenarios.length).toBeGreaterThan(0);
        }
  });

  it("a categoria vira peça em inglês, sem o nome em português nem aspas (evita a IA desenhar uma página de loja)", () => {
    for (const categoria of ["Calças", "Camisas", "Camisetas", "Vestidos", "Tênis", "Bolsas", "Bermudas", "Coisas raras"]) {
      const c = cenaDaCategoria(cena.estilo, categoria);
      expect(c).not.toContain('"');
      expect(c.toLowerCase()).not.toContain(categoria.toLowerCase());
      expect(c).toMatch(/never a web page/);
      expect(c.length).toBeLessThanOrEqual(LIMITE_DA_CENA);
    }
    expect(pecaDaCategoria("Calças")).toEqual({ peca: "trousers", parte: "baixo" });
    expect(pecaDaCategoria("Calçados")).toEqual({ peca: "shoes", parte: "pes" });
    expect(pecaDaCategoria("Camisetas").peca).toBe("t-shirt");
    expect(pecaDaCategoria("Camisas").peca).toBe("shirt");
  });

  it("os detalhes mantêm o público da loja", () => {
    expect(cenaDaCategoria(cena.estilo, "Camisas")).toMatch(/one male model/);
    for (const c of cenasDosAtalhos(cena.estilo)) expect(c).toMatch(/male model/);
    const fem = cenaDaCapa({ capa: "estudio", lado: "esquerda", nicho: "moda feminina", semente: 3 });
    expect(cenaDaCategoria(fem.estilo, "Vestidos")).toMatch(/one female model/);
  });

  it("calçado e acessório ganham enquadramento próprio", () => {
    expect(cenaDaCategoria(cena.estilo, "Tênis")).toMatch(/feet/);
    expect(cenaDaCategoria(cena.estilo, "Bolsas")).toMatch(/Close detail/);
    expect(cenaDaCategoria(cena.estilo, "Calças")).toMatch(/hero piece/);
  });

  it("card de categoria: foto do produto real vem antes da gerada", () => {
    const fotos = { categorias: { Camisas: "gerada.webp", Calças: "calca.webp" } };
    const dados = { capa: "capa.webp", itens: [{ titulo: "Camisa de linho", imagem: "real.jpg" }, { titulo: "Calça chino", imagem: null }], fotos };
    expect(fotoDaCategoria(dados, "Camisas")).toEqual({ src: "real.jpg", gerada: false });
    expect(fotoDaCategoria(dados, "Calças")).toEqual({ src: "calca.webp", gerada: true });
    expect(fotoDaCategoria(dados, "Bermudas")).toEqual({ src: null, gerada: false });
  });

  it("atalhos: capa, depois as geradas; sem elas, a foto de um produto", () => {
    const base = { capa: "capa.webp", itens: [{ titulo: "Camisa", imagem: "p1.jpg" }, { titulo: "Calça", imagem: null }] };
    expect(fotoDoAtalho({ ...base, fotos: { atalhos: [null, "a1.webp", "a2.webp"] } }, 1)).toEqual({ src: "a1.webp", produto: false });
    expect(fotoDoAtalho(base, 0)).toEqual({ src: "capa.webp", produto: false });
    expect(fotoDoAtalho(base, 1)).toEqual({ src: "p1.jpg", produto: true });
    expect(fotoDoAtalho(base, 2)).toEqual({ src: null, produto: false });
  });
});

describe("pessoas da capa", () => {
  it("o número pedido à IA é sempre o da cena", () => {
    for (const nicho of ["roupas fitness", "moda feminina", "roupas masculinas", "roupas"])
      for (let semente = 0; semente < 80; semente++) {
        const cena = cenaDaCapa({ capa: "estudio", lado: "direita", nicho, semente: semente * 977 });
        const pessoas = pessoasDaCapa(cena, nicho);
        expect(pessoas).toMatch(new RegExp(`^exactly ${["one", "two", "three"][cena.pessoas - 1]} `));
        expect(pessoas).toContain("nobody else");
      }
    expect(pessoasDaCapa({ pessoas: 1, estilo: { nome: "", cenario: "", look: "", modelo: "model" } }, "roupas fitness")).toBe("exactly one model (nobody else)");
    expect(pessoasDaCapa({ pessoas: 2, estilo: { nome: "", cenario: "", look: "", modelo: "model" } }, "roupas")).toBe("exactly two models (nobody else)");
    expect(pessoasDaCapa({ pessoas: 2, estilo: { nome: "", cenario: "", look: "", modelo: "female model" } }, "moda feminina")).toBe("exactly two female models (nobody else)");
  });
});


describe("modelo inteiro da loja (27/11/2026)", () => {
  const de = (etiqueta: string, personalidade: Personalidade | null = null, variante: number | null = 7) => variacoesDaVitrine({ nome: "Loja", etiqueta, personalidade, variante });

  it("loja fitness muda de estilo pela personalidade: esporte (ousada), solar (energia), estúdio (minimalista), suave (elegante) ou cuidado (acolhedora)", () => {
    expect(de("Roupa fitness", "ousada").modelo).toBe("esporte");
    const solar = de("Roupa fitness", "energia");
    expect(solar.modelo).toBe("solar");
    expect(solar.pagina.ordem).toEqual(["novidades", "chamada", "essenciais", "frase", "atalhos", "avaliacoes", "newsletter"]);
    expect(solar.atalhos).toBe("painel");
    expect(solar.capa).toBe("cheia");
    expect(solar.letra).toBe("energia");
    expect(["direita", "esquerda", "pontas"]).toContain(solar.lado);
    expect(capaComFrase(solar)).toBe(true);
    const estudio = de("Roupa fitness", "minimalista");
    expect(estudio.modelo).toBe("estudio");
    expect(estudio.pagina.ordem).toEqual(["categorias", "chamada", "novidades", "essenciais", "atalhos", "avaliacoes", "frase", "newsletter"]);
    expect(estudio.atalhos).toBe("trio");
    expect(capaComFrase(estudio)).toBe(true);
    const suave = de("Roupa fitness", "elegante");
    expect(suave.modelo).toBe("suave");
    expect(suave.pagina.ordem).toEqual(["novidades", "atalhos", "chamada", "essenciais", "frase", "newsletter"]);
    expect(suave.atalhos).toBe("vitrais");
    expect(capaComFrase(suave)).toBe(true);
    const cuidado = de("Roupa fitness", "acolhedora");
    expect(cuidado.modelo).toBe("cuidado");
    expect(cuidado.pagina.ordem).toEqual(["categorias", "novidades", "chamada", "atalhos", "essenciais", "frase", "newsletter"]);
    expect(cuidado.atalhos).toBe("vidro");
    expect(cuidado.topo).toBe("sobre-a-capa");
    expect(capaComFrase(cuidado)).toBe(true);
    // A capa do solar é clara e de verão, nunca os cenários de rua do esporte (o dono viu a mesma rua à noite de novo).
    const lados = new Set<string>();
    for (let k = 0; k < 60; k++) {
      const v = de("Roupa fitness feminina", "energia", k);
      lados.add(v.lado);
      const cena = cenaDaCapa({ capa: v.capa, lado: v.lado, nicho: "Roupa fitness feminina", semente: v.semente, modelo: v.modelo });
      expect(cena.texto.length).toBeLessThanOrEqual(600);
      expect(cena.texto).not.toMatch(/night|wet asphalt|city street|hard sun|Hard light/i);
      expect(cena.texto.endsWith("never stock or catalogue.")).toBe(true);
      // Uma pessoa em cada ponta: sempre duas, com o meio livre para o título.
      if (v.lado === "pontas") {
        expect(cena.pessoas).toBe(2);
        expect(cena.texto).toContain("wide center");
      }
    }
    expect(lados).toEqual(new Set(["direita", "esquerda", "pontas"]));
    // Os outros modelos nunca recebem "pontas".
    for (let k = 0; k < 40; k++) expect(de("Roupa fitness", "ousada", k).lado).not.toBe("pontas");
    // "Escolhe por mim": a variante sorteia entre os cinco, e os cinco aparecem.
    const sorteados = new Set(Array.from({ length: 60 }, (_, k) => de("Roupa fitness", null, k).modelo));
    expect(sorteados).toEqual(new Set(["esporte", "estudio", "suave", "solar", "cuidado"]));
  });

  it("loja premium e streetwear ganham o modelo premium, com página clara e a vitrine logo depois da capa", () => {
    for (const etiqueta of ["Roupas premium", "Roupas tecnológicas", "Streetwear"]) {
      const v = de(etiqueta);
      expect(v.modelo).toBe("premium");
      expect(v.pagina.escura).toBe(false);
      expect(v.pagina.ordem[0]).toBe("novidades");
    }
  });

  it("loja elegante ganha o modelo elegante, organizado por coleções", () => {
    for (const v of [de("Roupas elegantes"), de("Roupas", "elegante"), de("Moda festa"), de("Alfaiataria")]) {
      expect(v.modelo).toBe("elegante");
      expect(v.pagina.ordem).toEqual(["categorias", "novidades", "atalhos", "chamada", "essenciais", "frase", "newsletter"]);
      // Capa com a pessoa no centro e a frase dela do outro lado.
      expect(v.lado).toBe("centro");
      expect(capaComFrase(v)).toBe(true);
    }
  });

  it("loja de roupa comum (que não é fitness) muda de loja pela personalidade", () => {
    const esperado: [Personalidade, string][] = [
      ["elegante", "elegante"],
      ["ousada", "premium"],
      ["energia", "vibrante"],
      ["acolhedora", "terra"],
      ["minimalista", "grafite"],
    ];
    for (const [p, modelo] of esperado)
      for (const etiqueta of ["Roupas", "Moda feminina", "Roupa masculina", "Moda praia"]) expect(de(etiqueta, p).modelo).toBe(modelo);
    // "Escolhe por mim": sorteia entre os cinco, e os cinco aparecem.
    const sorteados = new Set(Array.from({ length: 60 }, (_, k) => de("Roupas", null, k).modelo));
    expect(sorteados).toEqual(new Set(esperado.map(([, m]) => m)));
  });

  it("os modelos novos de 27/11/2026 têm ordem, atalhos e fotos próprias", () => {
    const vibrante = de("Roupas", "energia");
    expect(vibrante.pagina.ordem).toEqual(["categorias", "novidades", "essenciais", "chamada", "atalhos", "newsletter", "frase"]);
    expect(vibrante.atalhos).toBe("tiras");
    const terra = de("Roupas", "acolhedora");
    expect(terra.pagina.ordem).toEqual(["novidades", "atalhos", "categorias", "frase", "newsletter"]);
    expect(terra.atalhos).toBe("letreiro");
    const grafite = de("Roupas", "minimalista");
    expect(grafite.pagina.ordem).toEqual(["categorias", "novidades", "chamada", "essenciais", "atalhos", "frase", "avaliacoes", "newsletter"]);
    expect(grafite.atalhos).toBe("lista");
    for (const [etiqueta, p] of [["Roupa fitness", "acolhedora"], ["Roupas", "energia"], ["Roupas", "acolhedora"], ["Roupas", "minimalista"]] as [string, Personalidade][])
      for (let k = 0; k < 40; k++) {
        const v = de(etiqueta, p, k);
        expect(v.capa).toBe("cheia");
        const cena = cenaDaCapa({ capa: v.capa, lado: v.lado, nicho: etiqueta, semente: v.semente, modelo: v.modelo });
        expect(cena.texto.length).toBeLessThanOrEqual(600);
        expect(cena.texto.endsWith("never stock or catalogue.")).toBe(true);
        // Nenhum dos novos usa as ruas do modelo esporte.
        expect(cena.texto).not.toMatch(/wet asphalt|city street at night/i);
        // Nada de três pessoas abraçadas (o dono achou ruim); o cuidado é uma pessoa, com o corpo em foco.
        expect(cena.pessoas).toBeLessThanOrEqual(2);
        if (v.modelo === "cuidado") {
          expect(cena.pessoas).toBe(1);
          expect(cena.texto).toMatch(/face out of frame/);
          expect(cena.texto).not.toMatch(/garden|armchair/i);
        }
      }
    // A capa do cuidado nunca é cortada no limite, em nenhum público.
    for (const nicho of ["Roupa fitness feminina", "Roupa fitness masculina", "Roupa fitness"])
      for (let k = 0; k < 200; k++) {
        const v = de(nicho, "acolhedora", k);
        expect(cenaDaCapa({ capa: v.capa, lado: v.lado, nicho, semente: v.semente, modelo: v.modelo }).texto.endsWith("never stock or catalogue.")).toBe(true);
      }
  });

  it("loja criada antes (sem variante) fica no modelo clássico", () => {
    expect(de("Roupa fitness", "energia", null).modelo).toBe("classico");
    expect(de("Roupas premium", null, null).modelo).toBe("classico");
  });
});
