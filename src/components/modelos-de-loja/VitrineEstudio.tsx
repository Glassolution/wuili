import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Heart, Search, ShoppingBag, Star, User } from "lucide-react";

import type { ItemDoPalco } from "@/lib/palcoDoSite";
import { fotoDaCategoria, fotoDoAtalho, type SecaoDaModa } from "@/lib/variacoesDaVitrine";
import { Foto, LINKS_DO_RODAPE, useBaseDaVitrine, useFolhaDeFontes, type PropsDaVitrine } from "./baseDaVitrine";
import { escuroComCor, LETRA_DO_ESTUDIO, preco, textoSobre, TITULO_DO_ESTUDIO } from "./estiloDaVitrineModa";

/**
 * Segundo modelo de loja fitness, o "estúdio" (27/11/2026). O dono gostou do modelo de esporte
 * (impacto, itálico, traços), mas ele não pode ir para toda loja fitness: dentro do mesmo segmento
 * o estilo muda pelo que o cliente escolhe. Este é o da referência que ele mandou, mais limpo.
 * Só a estrutura e o desenho dela, nada de nome, foto, texto, desconto, cronômetro, frete,
 * "envios", cupom ou avaliação inventada:
 * - barra do aviso na cor da loja; topo escuro com o menu espalhado e os ícones brancos;
 * - capa dividida: texto grande no lado escuro, foto P&B do outro com uma fita na cor da loja;
 * - categorias em quadros cinza-claros com a peça no meio e o nome pequeno embaixo;
 * - faixa escura com título condensado, frase e botão branco redondo;
 * - vitrines com título e subtítulo centralizados, peça no cinza, nome em caixa alta e preço forte;
 * - três cartões de foto com a legenda pequena e o título grande;
 * - avaliações (só as reais; sem elas, o aviso), frase da marca na faixa clara com botão escuro,
 *   foto larga, newsletter clara e rodapé escuro.
 * Loja sem peças: cada vitrine vira uma linha só, sem quadros vazios.
 */

/** Quadros das categorias, cartões de foto, frase e newsletter. */
const CINZA = "#F6F6F6";
/** Fundo das fotos de peça. */
const FOTO = "#ECECEC";
const ESCURO = "#212121";
/** Foto da capa em preto e branco (a cor da loja fica na fita). */
const PB = "grayscale(1) contrast(1.05)";

type Peca = { item: ItemDoPalco; i: number };

const VitrineEstudio = (props: PropsDaVitrine) => {
  const { dados, largura: L, conteudo, contagem, montagem, t } = props;
  useFolhaDeFontes(
    "velo-fontes-estudio",
    "https://fonts.googleapis.com/css2?family=Fira+Sans:wght@300;400;500;600;700&family=Roboto+Condensed:ital,wght@0,400;0,500;0,600;0,700;1,600;1,700&display=swap",
  );
  const { textos, p, comecou, txt, apareceu, naFonteDaMarca, marca, itens, tituloDaCapa } = useBaseDaVitrine(props);
  const LETRA = naFonteDaMarca(LETRA_DO_ESTUDIO);
  const TITULO = naFonteDaMarca(TITULO_DO_ESTUDIO);
  const borda = Math.round(L * 0.035);
  // Cor da loja (depois da etapa de cores): aviso, fita da capa, contador e bolinha; o escuro ganha um pouco dela.
  const comCor = p("cores") > 0.5;
  const cor = comCor ? dados.destaque : "#1A1A1A";
  const sobreCor = textoSobre(cor);
  const escuro = comCor ? escuroComCor(dados.destaque, 0.04) : ESCURO;
  const nomeDaLoja = comecou("marca.nome") ? dados.nome : "Sua marca";
  const terminou = t >= montagem.duracao;
  const fotosDaLoja = { ...dados, itens };
  const capa = p("capa.imagem");
  const destinoDoAtalho = (i: number) => {
    const atalho = textos.atalhos[i];
    return atalho.legenda === "Fale com a gente" ? "contato" : textos.categorias.includes(atalho.titulo) ? `catalogo:${atalho.titulo}` : "catalogo";
  };

  // Capa em carrossel: a capa e as fotos geradas dos atalhos (foto de peça não entra).
  const slides = [
    0,
    ...[1, 2].filter((i) => {
      const f = fotoDoAtalho(fotosDaLoja, i);
      return !!f.src && !f.produto;
    }),
  ];
  const [slide, setSlide] = useState(0);
  const atual = slide % slides.length;
  // Só gira depois que o Tilo termina de montar (durante a montagem fica na capa).
  useEffect(() => {
    if (!terminou || slides.length < 2) return;
    const id = window.setInterval(() => setSlide((s) => s + 1), 6500);
    return () => window.clearInterval(id);
  }, [terminou, slides.length]);
  const [paginas, setPaginas] = useState<Record<string, number>>({});

  /* ----- Topo: aviso na cor da loja e topo escuro com o menu espalhado ----- */
  const contador = (icone: ReactNode, quantos: number) => (
    <span className="relative">
      {icone}
      {quantos > 0 && (
        <span className="absolute -right-2 -top-1.5 grid h-[17px] min-w-[17px] place-items-center rounded-full px-1 text-[10px] font-semibold" style={{ background: cor, color: sobreCor }}>
          {quantos}
        </span>
      )}
    </span>
  );
  const topo = (
    <div data-secao="topo" className="relative z-10" style={{ opacity: apareceu("topo") }}>
      <div className="flex h-[46px] items-center transition-colors duration-500" style={{ background: cor, color: sobreCor, paddingLeft: borda * 2, paddingRight: borda * 2, fontFamily: LETRA }}>
        <span data-alvo="aviso" className="text-[15px] font-medium">
          {txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}
        </span>
      </div>
      <header data-alvo="topo" className="flex h-[96px] items-center gap-12 text-white transition-colors duration-500" style={{ background: escuro, paddingLeft: borda * 2, paddingRight: borda * 2 }}>
        {marca(
          "#FFFFFF",
          true,
          (nome) => (
            <span className="whitespace-nowrap text-[30px] font-semibold leading-none tracking-[-0.01em]" style={{ fontFamily: LETRA }}>
              {nome}
            </span>
          ),
          46,
        )}
        <nav className="flex min-w-0 flex-1 items-center gap-[44px] overflow-hidden text-[17px] text-white/90" style={{ fontFamily: LETRA }}>
          {dados.menu.slice(0, 7).map((item, i) => (
            <span key={i} data-alvo={`menu-${i}`} className="whitespace-nowrap">
              {txt(`menu.${i}`, i === 0 ? "Todos os produtos" : "Categoria", item)}
            </span>
          ))}
        </nav>
        <div className="flex items-center gap-8">
          <Search data-ir="busca" className="h-[26px] w-[26px]" strokeWidth={1.5} />
          {contador(<Heart data-ir="favoritos" className="h-[26px] w-[26px]" strokeWidth={1.5} />, contagem?.favoritos ?? 0)}
          <User data-ir="conta" className="h-[26px] w-[26px]" strokeWidth={1.5} />
          {contador(<ShoppingBag data-ir="sacola" className="h-[26px] w-[26px]" strokeWidth={1.5} />, contagem?.sacola ?? 0)}
        </div>
      </header>
    </div>
  );

  /** Botão redondo (branco na faixa escura, escuro na clara). */
  const botaoRedondo = (texto: ReactNode, extra: { alvo?: string; ir: string; claro: boolean; alto?: number }) => (
    <span
      data-alvo={extra.alvo}
      data-ir={extra.ir}
      className="inline-flex items-center rounded-full px-11 text-[18px] font-medium uppercase tracking-[0.04em] transition-colors duration-500"
      style={{ height: extra.alto ?? 58, fontFamily: LETRA, background: extra.claro ? "#FFFFFF" : escuro, color: extra.claro ? "#141414" : "#FFFFFF" }}
    >
      {texto}
    </span>
  );

  /* ----- Capa dividida: texto no lado escuro, foto P&B com a fita na cor da loja ----- */
  const alturaDaCapa = Math.round(Math.min(Math.max(L * 0.5, 560), 860));
  const capaDaLoja = () => {
    const { texto, digitando } = tituloDaCapa();
    const pronto = comecou("capa.titulo");
    const [l1, l2] = textos.capaLinhas;
    const linhas = pronto ? [texto.slice(0, l1.length), texto.slice(l1.length + 1)] : ["Título da", "coleção"];
    const meia = L / 2;
    // A 1ª linha média, a 2ª enorme em itálico (letra condensada: cada letra ~0,5 do tamanho).
    const tamanho1 = Math.round(Math.min(L * 0.048, (meia * 0.78) / (Math.max(l1.length, 4) * 0.5)));
    const tamanho2 = Math.round(Math.min(L * 0.105, (meia * 0.8) / (Math.max(l2.length, 3) * 0.52)));
    const cursor = <span className="ml-1 inline-block h-[0.8em] w-[3px] animate-pulse bg-white align-[-0.06em]" />;
    const qual = slides[atual];
    return (
      <section data-secao="capa" className="relative grid grid-cols-2 overflow-hidden" style={{ height: alturaDaCapa, opacity: apareceu("capa") }}>
        <div className="relative flex flex-col items-center justify-center px-12 text-center text-white transition-colors duration-500" style={{ background: escuro }}>
          {qual === 0 ? (
            <>
              <p data-alvo="capa-etiqueta" className="text-[15px] font-semibold uppercase tracking-[0.3em] text-white/75" style={{ fontFamily: LETRA }}>
                {txt("capa.etiqueta", "Coleção", textos.capaEtiqueta)}
              </p>
              <h1 data-alvo="capa-titulo" className="mt-6 uppercase" style={{ fontFamily: TITULO }}>
                <span className="block whitespace-nowrap font-medium leading-[1.02]" style={{ fontSize: tamanho1 }}>
                  {linhas[0]}
                  {digitando && !linhas[1] && cursor}
                </span>
                <span className="block whitespace-nowrap font-bold italic leading-[0.92] tracking-[-0.01em]" style={{ fontSize: tamanho2 }}>
                  {linhas[1] || " "}
                  {digitando && linhas[1] && cursor}
                </span>
              </h1>
              <p data-alvo="capa-texto" className="mt-7 max-w-[82%] text-[20px] leading-[1.45] text-white/85" style={{ fontFamily: LETRA, textWrap: "balance" }}>
                {txt("capa.texto", "Uma frase curta sobre a loja.", textos.capaTexto)}
              </p>
              <div className="mt-10">{botaoRedondo(txt("capa.botao", "Botão", textos.botao), { alvo: "capa-botao", ir: "catalogo", claro: true })}</div>
            </>
          ) : (
            <>
              <p className="text-[15px] font-semibold uppercase tracking-[0.3em] text-white/75" style={{ fontFamily: LETRA }}>
                {nomeDaLoja}
              </p>
              <p className="mt-6 whitespace-nowrap font-bold uppercase italic leading-[0.92]" style={{ fontFamily: TITULO, fontSize: Math.round(Math.min(L * 0.095, (meia * 0.8) / (Math.max(textos.atalhos[qual].titulo.length, 3) * 0.52))) }}>
                {textos.atalhos[qual].titulo}
              </p>
              <div className="mt-10">{botaoRedondo(textos.atalhos[qual].legenda, { ir: destinoDoAtalho(qual), claro: true })}</div>
            </>
          )}
        </div>
        <div data-alvo="capa-foto" className="relative overflow-hidden bg-[#3A3A3A]">
          {slides.map((q, k) => {
            const foto = q === 0 ? dados.capa : fotoDoAtalho(fotosDaLoja, q).src;
            const visivel = k === atual;
            return (
              <div key={q} className="absolute inset-0 transition-opacity duration-700" style={{ opacity: visivel ? 1 : 0 }}>
                <Foto src={foto} mostrar={q === 0 ? capa : 1} claro className="inset-0 h-full w-full object-cover" style={{ filter: PB }} />
              </div>
            );
          })}
          {/* A fita na cor da loja, levemente torta, com o nome e o segmento. */}
          <div
            className="absolute flex h-[60px] items-center gap-12 overflow-hidden whitespace-nowrap transition-colors duration-500"
            style={{ top: "74%", left: "-4%", right: "-4%", background: cor, color: sobreCor, transform: "rotate(1.3deg)", fontFamily: TITULO, opacity: capa }}
          >
            {Array.from({ length: 8 }, (_, k) => (
              <span key={k} className="pl-6 text-[23px] font-semibold uppercase tracking-[0.02em]">
                {nomeDaLoja} · {dados.etiqueta}
              </span>
            ))}
          </div>
          {slides.length > 1 && (
            <div className="absolute bottom-7 right-7 flex gap-3">
              {(
                [
                  ["Foto anterior", -1, <ChevronLeft key="e" className="h-7 w-7" strokeWidth={1.4} />],
                  ["Próxima foto", 1, <ChevronRight key="d" className="h-7 w-7" strokeWidth={1.4} />],
                ] as [string, number, ReactNode][]
              ).map(([rotulo, passo, icone]) => (
                <button
                  key={rotulo}
                  type="button"
                  aria-label={rotulo}
                  onClick={() => setSlide((s) => (s % slides.length) + slides.length + passo)}
                  className="grid h-[56px] w-[56px] place-items-center border border-white/60 bg-black/25 text-white"
                >
                  {icone}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    );
  };

  /* ----- Peças: foto no cinza, coração, "Ver mais" ao passar o mouse, nome e preço ----- */
  const cartao = ({ item, i }: Peca, comAlvo: boolean) => {
    const foto = p(`produto.${i}`);
    const valor = item.preco != null && p(`preco.${i}`) > 0 ? preco.format(item.preco) : "";
    return (
      <div key={i} data-ir={`produto:${i}`} className="group min-w-0" style={{ fontFamily: LETRA }}>
        <div data-alvo={comAlvo ? `produto-${i}` : undefined} className="relative aspect-[4/5] overflow-hidden" style={{ background: FOTO }}>
          {item.imagem ? (
            <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.03]">
              <Foto src={item.imagem} mostrar={foto} className="inset-0 h-full w-full object-cover" />
            </span>
          ) : (
            foto > 0.5 && (
              <span className="absolute inset-0 grid place-items-center text-black/25">
                <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
              </span>
            )
          )}
          <Heart className="absolute right-4 top-4 h-[24px] w-[24px] text-[#2A2A2A]" strokeWidth={1.4} />
          <span className="absolute inset-x-0 bottom-0 flex h-[52px] items-center justify-center bg-white/85 text-[17px] uppercase tracking-[0.04em] text-[#2A2A2A] opacity-0 transition-opacity group-hover:opacity-100">
            Ver mais
          </span>
        </div>
        <p className="mt-5 line-clamp-1 text-[18px] uppercase text-[#1A1A1A]">{foto > 0 ? item.titulo : "Nome do produto"}</p>
        <p data-alvo={comAlvo ? `preco-${i}` : undefined} className="mt-3 text-[24px] font-semibold text-[#141414]">
          {valor || " "}
        </p>
      </div>
    );
  };

  /** Vitrine: 4 peças por vez; com mais, setas em quadrado escuro nas pontas. */
  const fileira = (chave: string, lista: Peca[], comAlvo: (i: number) => boolean) => {
    const total = Math.ceil(lista.length / 4);
    const pagina = Math.min(paginas[chave] ?? 0, Math.max(0, total - 1));
    const ir = (passo: number) => setPaginas((x) => ({ ...x, [chave]: (pagina + passo + total) % total }));
    const seta = (lado: "esquerda" | "direita") => (
      <button
        type="button"
        aria-label={lado === "esquerda" ? "Peças anteriores" : "Próximas peças"}
        onClick={() => ir(lado === "esquerda" ? -1 : 1)}
        className="absolute top-[34%] grid h-[56px] w-[56px] place-items-center text-white transition-colors duration-500"
        style={{ [lado === "esquerda" ? "left" : "right"]: borda - 12, background: escuro }}
      >
        {lado === "esquerda" ? <ChevronLeft className="h-7 w-7" strokeWidth={1.6} /> : <ChevronRight className="h-7 w-7" strokeWidth={1.6} />}
      </button>
    );
    return (
      <div className="relative mt-12" style={{ paddingLeft: borda * 2, paddingRight: borda * 2 }}>
        {/* Menos de 4 peças: ficam no centro, do mesmo tamanho. */}
        <div className="flex justify-center gap-[28px]">
          {lista.slice(pagina * 4, pagina * 4 + 4).map((peca) => (
            <div key={peca.i} style={{ width: "calc((100% - 84px) / 4)" }}>
              {cartao(peca, comAlvo(peca.i))}
            </div>
          ))}
        </div>
        {total > 1 && (
          <>
            {pagina > 0 && seta("esquerda")}
            {seta("direita")}
          </>
        )}
      </div>
    );
  };

  /** Loja ainda sem peças: uma linha só, sem quadros vazios. */
  const semPecas = (
    <div className="mt-12" style={{ paddingLeft: borda * 2, paddingRight: borda * 2 }}>
      <div className="flex h-[120px] items-center justify-center text-[16px] text-[#7A7A7A]" style={{ background: CINZA, fontFamily: LETRA }}>
        As peças da loja aparecem aqui. Adicione no editor.
      </div>
    </div>
  );

  const cabecalho = (titulo: ReactNode, sub: ReactNode, alvo?: string) => (
    <div className="text-center">
      <h2 data-alvo={alvo} className="text-[46px] font-medium uppercase leading-none text-[#1A1A1A]" style={{ fontFamily: TITULO }}>
        {titulo}
      </h2>
      {sub && (
        <p className="mt-3 text-[20px] text-[#3A3A3A]" style={{ fontFamily: LETRA }}>
          {sub}
        </p>
      )}
    </div>
  );

  /* ----- Categorias: quadros cinza-claros, a peça no meio e o nome pequeno embaixo ----- */
  const categoriasDaLoja = () => {
    const nomes = textos.categorias.slice(0, 4);
    // Sem categorias, nada de quadro vazio: a seção fica de fora.
    if (nomes.length === 0) return <div key="categorias" data-secao="categorias" />;
    return (
      <section key="categorias" data-secao="categorias" className="pt-[28px]" style={{ opacity: apareceu("categorias") }}>
        <div className="grid gap-[28px]" style={{ gridTemplateColumns: `repeat(${Math.max(3, nomes.length)}, minmax(0, 1fr))`, paddingLeft: borda, paddingRight: borda }}>
          {nomes.map((nome, i) => {
            const pronto = p(`categoria.${i}`);
            const foto = fotoDaCategoria(fotosDaLoja, nome);
            return (
              <div key={i} data-alvo={`categoria-${i}`} data-ir={`catalogo:${nome}`} className="group flex aspect-[5/6] flex-col" style={{ background: CINZA, fontFamily: LETRA }}>
                <div className="relative flex-1 overflow-hidden">
                  {foto.gerada ? (
                    <Foto src={foto.src} mostrar={pronto} className="inset-0 h-full w-full object-cover" />
                  ) : (
                    <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
                      <Foto src={foto.src} mostrar={pronto} className="left-[7%] top-[7%] h-[88%] w-[86%] object-contain mix-blend-multiply" />
                    </span>
                  )}
                </div>
                <p className="pb-9 pt-5 text-center text-[14px] font-medium uppercase tracking-[0.18em] text-[#2A2A2A]">{pronto > 0.3 ? nome : "Categoria"}</p>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  /* ----- Chamada: faixa escura, título condensado, frase e botão branco redondo ----- */
  const chamadaDaLoja = () => (
    <section key="chamada" data-secao="chamada" className="mt-[72px] px-10 py-[84px] text-center text-white transition-colors duration-500" style={{ opacity: apareceu("chamada"), background: escuro }}>
      <p data-alvo="chamada-titulo" className="mx-auto max-w-[1000px] text-[56px] font-bold uppercase leading-none" style={{ fontFamily: TITULO, textWrap: "balance" }}>
        {txt("chamada.titulo", "Título da chamada", textos.chamadaTitulo)}
      </p>
      <p data-alvo="chamada-texto" className="mx-auto mt-5 max-w-[640px] text-[21px] leading-[1.4] text-white/90" style={{ fontFamily: LETRA }}>
        {txt("chamada.texto", "Uma frase curta sobre a loja.", textos.chamadaTexto)}
      </p>
      <div className="mt-10">{botaoRedondo(txt("chamada.botao", "Botão", textos.chamadaBotao), { alvo: "chamada-botao", ir: "catalogo", claro: true, alto: 64 })}</div>
    </section>
  );

  /* ----- Vitrines: título e subtítulo no centro, 4 peças por vez ----- */
  const novidadesDaLoja = () => {
    const lista = itens.map((item, i) => ({ item, i }));
    return (
      <section key="novidades" data-secao="novidades" className="pt-[96px]" style={{ opacity: apareceu("novidades") }}>
        {cabecalho(txt("secao.titulo", "Título da vitrine", textos.novidades), textos.novidadesSub, "secao-titulo")}
        {lista.length > 0 ? fileira("novidades", lista, (i) => i < 4) : semPecas}
      </section>
    );
  };
  const essenciaisDaLoja = () => {
    // Com mais de 4 peças, as próximas; com até 4, as mesmas de novo (como as lojas fazem entre vitrines).
    const lista = (itens.length > 4 ? itens.slice(4, 8).map((item, k) => ({ item, i: 4 + k })) : itens.map((item, i) => ({ item, i })));
    return (
      <section key="essenciais" data-secao="essenciais" className="pt-[96px]" style={{ opacity: apareceu("essenciais") }}>
        {cabecalho(txt("secao2.titulo", "Título da vitrine", textos.essenciais), textos.essenciaisSub, "secao2-titulo")}
        {lista.length > 0 ? fileira("essenciais", lista, (i) => i >= 4) : semPecas}
      </section>
    );
  };

  /* ----- Três cartões de foto: legenda pequena e título grande embaixo ----- */
  const atalhosDaLoja = () => (
    <section key="atalhos" data-secao="atalhos" className="pt-[96px]" style={{ opacity: apareceu("atalhos") }}>
      <div className="grid grid-cols-3 gap-[28px]">
        {[0, 1, 2].map((i) => {
          const atalho = textos.atalhos[i];
          const pronto = p(`destaque.${i}`);
          const foto = fotoDoAtalho(fotosDaLoja, i);
          return (
            <div key={i} className="p-[36px]" style={{ background: CINZA }}>
              <div data-alvo={`destaque-${i}`} data-ir={destinoDoAtalho(i)} className="group relative aspect-[5/6] overflow-hidden transition-colors duration-500" style={{ background: foto.src ? FOTO : escuro }}>
                <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
                  <Foto src={foto.src} mostrar={pronto} claro className="inset-0 h-full w-full object-cover" />
                </span>
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" style={{ opacity: foto.src ? pronto : 0 }} />
                <div className="absolute bottom-10 left-10 right-8 text-white" style={{ fontFamily: LETRA, opacity: pronto > 0.3 ? 1 : 0.4 }}>
                  <p className="text-[16px]">{atalho.legenda}</p>
                  <p className="mt-2 text-[40px] font-medium uppercase leading-none tracking-[0.03em]">{atalho.titulo}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );

  /* ----- Avaliações: só as dos clientes; sem elas, o aviso ----- */
  const avaliacoesDaLoja = () => (
    <section key="avaliacoes" data-secao="avaliacoes" className="pt-[96px]" style={{ opacity: apareceu("avaliacoes") }}>
      {cabecalho("Avaliações", null)}
      <div data-alvo="avaliacoes" className="mt-10" style={{ paddingLeft: borda * 3, paddingRight: borda * 3 }}>
        <div className="flex flex-col items-center gap-4 px-8 py-10 text-center" style={{ background: CINZA, fontFamily: LETRA }}>
          <div className="flex gap-1 text-[#CFCFCF]">
            {[0, 1, 2, 3, 4].map((k) => (
              <Star key={k} className="h-6 w-6 fill-current" />
            ))}
          </div>
          <p className="text-[17px] text-[#5A5A5A]">{p("avaliacoes") > 0.5 ? "As avaliações dos seus clientes aparecem aqui depois das primeiras compras." : "Avaliações dos clientes"}</p>
        </div>
      </div>
    </section>
  );

  /* ----- Frase da marca: faixa clara com uma linha, a frase e o botão escuro; depois, a foto larga ----- */
  const fraseDaLoja = () => {
    const foto = fotoDoAtalho(fotosDaLoja, 2);
    return (
      <section key="frase" data-secao="frase" className="mt-[96px]" style={{ opacity: apareceu("frase") }}>
        <div className="py-[64px] text-center" style={{ background: CINZA, paddingLeft: borda * 2, paddingRight: borda * 2 }}>
          <div className="border-t border-black/15 pt-[56px]">
            <p data-alvo="frase" className="mx-auto max-w-[920px] text-[32px] leading-[1.4] text-[#1A1A1A]" style={{ fontFamily: LETRA, textWrap: "balance" }}>
              {txt("frase", "Uma frase que diz quem é a sua marca e chama para a loja.", textos.frase)}
            </p>
            <div className="mt-9">{botaoRedondo(txt("frase.botao", "Botão", dados.botao), { alvo: "frase-botao", ir: "catalogo", claro: false, alto: 56 })}</div>
          </div>
        </div>
        {/* Foto larga de campanha (só a gerada no estilo da loja; foto de peça não). */}
        {foto.src && !foto.produto && (
          <div className="relative overflow-hidden bg-[#3A3A3A]" style={{ height: Math.round(L * 0.42) }}>
            <Foto src={foto.src} mostrar={terminou ? 1 : p("destaque.2")} claro className="inset-0 h-full w-full object-cover" />
          </div>
        )}
      </section>
    );
  };

  /* ----- Newsletter: faixa clara, título condensado e campos brancos ----- */
  const newsletterDaLoja = () => (
    <section key="newsletter" data-secao="newsletter" className="px-10 py-[96px] text-center" style={{ opacity: apareceu("newsletter"), background: CINZA, fontFamily: LETRA }}>
      <p className="text-[46px] font-medium uppercase leading-none text-[#1A1A1A]" style={{ fontFamily: TITULO }}>
        Fique por dentro
      </p>
      <p data-alvo="newsletter" className="mt-4 text-[20px] uppercase tracking-[0.02em] text-[#2A2A2A]">
        {txt("newsletter", "Receba as novidades", textos.newsletter)}
      </p>
      <div className="mx-auto mt-10 grid max-w-[1160px] grid-cols-[1fr_1fr_210px] gap-7">
        <span className="flex h-[62px] items-center bg-white px-7 text-[19px] text-[#8A8A8A]">Seu e-mail</span>
        <span className="flex h-[62px] items-center bg-white px-7 text-[19px] text-[#8A8A8A]">Seu nome</span>
        <span className="flex h-[62px] items-center justify-center bg-white text-[20px] text-[#1A1A1A]">Enviar</span>
      </div>
      <p className="mt-6 text-[15px] text-[#3A3A3A]">Ao enviar, você concorda com a política de privacidade da loja.</p>
    </section>
  );

  const secoes: Record<SecaoDaModa, () => ReactNode> = {
    categorias: categoriasDaLoja,
    chamada: chamadaDaLoja,
    novidades: novidadesDaLoja,
    essenciais: essenciaisDaLoja,
    atalhos: atalhosDaLoja,
    avaliacoes: avaliacoesDaLoja,
    frase: fraseDaLoja,
    newsletter: newsletterDaLoja,
  };

  const rodapeEstilo: CSSProperties = { opacity: apareceu("rodape"), fontFamily: LETRA, background: escuro };
  return (
    <div style={{ width: L, fontFamily: LETRA, background: "#FFFFFF", color: "#1A1A1A" }}>
      {topo}
      {conteudo ?? (
        <>
          {capaDaLoja()}
          {textos.variacoes.pagina.ordem.map((secao) => secoes[secao]())}
        </>
      )}
      <footer data-secao="rodape" className="text-white transition-colors duration-500" style={rodapeEstilo}>
        <div className="grid grid-cols-3 gap-10 py-[72px]" style={{ paddingLeft: Math.round(borda * 2.4), paddingRight: Math.round(borda * 2.4) }}>
          {LINKS_DO_RODAPE.map(([titulo, links]) => (
            <div key={titulo}>
              <p className="text-[24px]">{titulo}</p>
              <ul className="mt-7 space-y-5 text-[19px] text-white/85">
                {links.map(([nome, destino]) => (
                  <li key={nome} data-ir={destino}>
                    {nome}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-white/10 py-6 text-center text-[13.5px] text-white/60">
          <span className="font-semibold uppercase tracking-[0.08em] text-white">{nomeDaLoja}</span>
          <span className="mx-2">·</span>
          <span data-alvo="rodape">{txt("rodape", "© Sua marca. Todos os direitos reservados.", textos.rodape)}</span>
        </div>
      </footer>
    </div>
  );
};

export default VitrineEstudio;
