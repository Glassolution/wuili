import { describe, it, expect } from "vitest";
import { candidatosPara, chaveDeImagem, hashesDasFotos, imagensDaApi, imagensVelo, indexarFotos, ligarPorFoto, similaridadeNome, urlsParaHash } from "./c7Foto";

const CDN = "https://arquivos.c7drop.com.br/produtos-imagens";

describe("chave da imagem", () => {
  it("usa o nome do arquivo sem pasta, extensão e query", () => {
    expect(chaveDeImagem(`${CDN}/1d19890daa-1-4.png`)).toBe("1d19890daa-1-4");
    expect(chaveDeImagem("https://outro.cdn.com/x/y/1D19890DAA-1-4.webp?w=300")).toBe("1d19890daa-1-4");
  });
  it("ignora nomes genéricos e o que não é URL", () => {
    expect(chaveDeImagem("https://x.com/img/1.jpg")).toBeNull();
    expect(chaveDeImagem("https://x.com/img/foto-12.jpg")).toBeNull();
    expect(chaveDeImagem("1d19890daa-1-4.png")).toBeNull();
    expect(chaveDeImagem(null)).toBeNull();
  });
});

describe("imagens da API", () => {
  it("acha URLs em campos de imagem, inclusive objetos e variações", () => {
    const r = imagensDaApi({
      id: "cm1",
      imagens: [{ url: "https://cdn.c7.com/a/abc123def456.jpg" }, "https://cdn.c7.com/a/zzz999yyy888.png"],
      variacoes: [{ opcoes: [{ imagem: "https://cdn.c7.com/v/opcao-azul-001" }] }],
      descricao: "veja https://site.com/pagina",
    });
    expect(r.urls).toEqual([
      "https://cdn.c7.com/a/abc123def456.jpg",
      "https://cdn.c7.com/a/zzz999yyy888.png",
      "https://cdn.c7.com/v/opcao-azul-001",
    ]);
    expect(r.campos).toEqual(["imagens[]", "imagens[].url", "variacoes[].opcoes[].imagem"]);
  });
});

describe("nome parecido", () => {
  it("ignora acento, caixa e palavras vazias", () => {
    expect(similaridadeNome("Quebra-Cabeça Montessori de Madeira", "quebra cabeca montessori madeira")).toBe(1);
    expect(similaridadeNome("Pendrive SanDisk 32GB", "Pen drive Sandisk Ultra 32GB")).toBeGreaterThanOrEqual(0.5);
    expect(similaridadeNome("Gorro Papai Noel", "Fone Bluetooth")).toBe(0);
  });
});

const api = (id: string, nome: string, imgs: string[], preco = 20) => ({ id, nome, imagens: imgs, preco });
const velo = (id: string, title: string, imgs: string[], cost = 25) => ({ external_id: id, title, images: imgs, cost_price: cost });

describe("ligação por foto + nome", () => {
  it("liga quando a foto bate e o nome é parecido", () => {
    const r = ligarPorFoto(
      [velo("gorro", "Gorro Touca Natal Papai Noel Vermelho", [`${CDN}/1793231082847-6e0fe49f.webp`])],
      [api("cm-9", "Gorro Touca Papai Noel Vermelho Veludo", ["https://cdn.c7integra.com.br/p/1793231082847-6e0fe49f.jpg"])],
    );
    expect(r.ligados).toEqual([{ external_id: "gorro", c7_product_id: "cm-9", por: "arquivo", nome: expect.any(Number) }]);
  });
  it("foto igual com nome diferente não liga", () => {
    const r = ligarPorFoto([velo("a", "Kit 3 Panos de Prato", [`${CDN}/aaaa1111bbbb.png`])], [api("x", "Fone Bluetooth TWS", [`${CDN}/aaaa1111bbbb.png`])]);
    expect(r.ligados).toEqual([]);
    expect(r.motivos).toEqual({ foto_igual_nome_diferente: 1 });
  });
  it("foto igual em dois produtos da API com nomes parecidos vai para a tela", () => {
    const img = `${CDN}/cccc2222dddd.png`;
    const r = ligarPorFoto([velo("a", "Garrafa Térmica Inox 500ml", [img])], [api("x", "Garrafa Térmica Inox 500ml Azul", [img]), api("y", "Garrafa Térmica Inox 500ml Preta", [img])]);
    expect(r.motivos).toEqual({ foto_igual_em_varios_produtos: 1 });
  });
  it("produto da API disputado por dois produtos Velo não liga nenhum", () => {
    const img = `${CDN}/eeee3333ffff.png`;
    const r = ligarPorFoto([velo("a", "Mochila Escolar Infantil", [img]), velo("b", "Mochila Escolar Infantil Rosa", [img])], [api("x", "Mochila Escolar Infantil", [img])]);
    expect(r.ligados).toEqual([]);
    expect(r.motivos).toEqual({ produto_api_disputado: 2 });
  });
  it("hash do conteúdo liga quando o nome do arquivo é outro", () => {
    const u1 = `${CDN}/arquivo-original-01.png`;
    const u2 = "https://cdn.c7integra.com.br/p/renomeado-xyz-777.jpg";
    const hashes = new Map([[u1, "abc"], [u2, "abc"]]);
    const r = ligarPorFoto([velo("a", "Luminária LED de Mesa", [u1])], [api("x", "Luminária de Mesa LED", [u2])], hashes);
    expect(r.ligados[0]).toMatchObject({ c7_product_id: "x", por: "hash" });
  });
});

describe("candidatos para a tela", () => {
  it("põe a foto igual primeiro e corta os sem relação", () => {
    const img = `${CDN}/gggg4444hhhh.png`;
    const apis = [api("x", "Garrafa Térmica 1L", []), api("y", "Garrafa Térmica Inox 500ml", [img], 18), api("z", "Fone Bluetooth", [])];
    const c = candidatosPara(velo("a", "Garrafa Térmica Inox 500ml", [img]), apis, indexarFotos(apis));
    expect(c.map((x) => x.id)).toEqual(["y", "x"]);
    expect(c[0]).toMatchObject({ foto_bate: "arquivo", preco_proximo: true });
  });
});

describe("hashes das fotos (modo fotos da sync)", () => {
  it("imagensVelo aceita array ou JSON e descarta o que não é URL", () => {
    expect(imagensVelo(["https://a/1.jpg", "x", 3])).toEqual(["https://a/1.jpg"]);
    expect(imagensVelo('["http://a/2.png"]')).toEqual(["http://a/2.png"]);
    expect(imagensVelo("lixo")).toEqual([]);
  });
  it("usa só as 2 primeiras fotos de cada lado, sem repetir", () => {
    const urls = urlsParaHash(
      [{ external_id: "v", title: "t", images: ["u1", "u2", "u3"] }],
      [{ id: "a", nome: "n", imagens: ["u2", "u4", "u5"] }],
    );
    expect(urls).toEqual(["u1", "u2", "u4"]);
  });
  it("completo só quando todas as URLs foram tentadas (falha conta como tentada)", async () => {
    const r = await hashesDasFotos(["a", "b", "c"], Date.now() + 10_000, async (u) => (u === "b" ? null : "h" + u), 2);
    expect(r.completo).toBe(true);
    expect(r.falhas).toBe(1);
    expect([...r.hashes.keys()].sort()).toEqual(["a", "c"]);
  });
  it("prazo vencido: incompleto, para não ligar com comparação pela metade", async () => {
    const r = await hashesDasFotos(["a", "b"], Date.now() - 1, async () => "h");
    expect(r.completo).toBe(false);
    expect(r.hashes.size).toBe(0);
  });
});
