import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Heart, Search, ShoppingBag, User } from "lucide-react";

import type { ItemDoPalco } from "@/lib/palcoDoSite";
import { inverterNoTopo } from "@/lib/recorteDaLogo";
import { categoriaDoProduto, fotoDaCategoria, fotoDoAtalho, type SecaoDaModa } from "@/lib/variacoesDaVitrine";
import { Foto, LINKS_DO_RODAPE, useBaseDaVitrine, useFolhaDeFontes, type PropsDaVitrine } from "./baseDaVitrine";
import { coresDoElegante, corLegivel, LETRA_DO_ELEGANTE, preco, SERIFA_DO_ELEGANTE, textoSobre } from "./estiloDaVitrineModa";

/**
 * Modelo de loja elegante (27/11/2026). O dono mandou a referência de uma loja de moda
 * feminina elegante: a página é organizada por coleções contadas com fotos, não por
 * vitrines empilhadas (o oposto da loja de esporte). Só a estrutura e o desenho dela,
 * nada de nome, foto, texto, desconto, cupom, frete ou parcelamento:
 * - barra cinza-clara com o aviso; topo branco alto com o menu centralizado e espaçado;
 * - capa em carrossel com as fotos de campanha da loja em preto e branco (a capa e as
 *   dos atalhos), texto dos dois lados da pessoa, botão só de contorno, setas e bolinhas;
 * - retratos altos das linhas (categorias) com o nome da marca, a linha e "Confira";
 * - título centralizado em caixa alta e a vitrine com margem, setas fora das fotos;
 * - foto larga de uma categoria com a vitrine só dela embaixo;
 * - faixa areia com o título em serifa; mosaico de 4 peças com uma foto grande;
 * - "sobre a marca", newsletter espaçada e rodapé centralizado.
 * Loja sem peças: as fotos seguram a página e cada vitrine vira uma linha só, sem quadros vazios.
 */

const PRETO = "#111111";
/** Fundo das fotos de peça (estúdio bege quente). */
const BEGE = "#EEE9E2";
/** Faixas e painéis de texto. */
const AREIA = "#F4F0EA";
/** Fotos de campanha em preto e branco. */
const PB = "grayscale(1) contrast(1.06)";
/** Quanto da cor da loja entra nas fotos P&B (27/11/2026: o dono pediu os banners no tom da loja). */
const OPACIDADE_DO_TOM = 0.6;

type Peca = { item: ItemDoPalco; i: number };

const VitrineElegante = (props: PropsDaVitrine) => {
  const { dados, largura: L, conteudo, contagem, montagem, t } = props;
  useFolhaDeFontes(
    "velo-fontes-elegante",
    "https://fonts.googleapis.com/css2?family=Montserrat:wght@300;400;500;600;700&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400&display=swap",
  );
  const { logo, textos, variacoes, p, comecou, txt, apareceu, naFonteDaMarca, marca, itens, tituloDaCapa } = useBaseDaVitrine(props);
  const LETRA = naFonteDaMarca(LETRA_DO_ELEGANTE);
  const SERIFA = naFonteDaMarca(SERIFA_DO_ELEGANTE);
  const borda = Math.round(L * 0.025);
  const respiro = Math.round(L * 0.07);
  /*
    Cores da pessoa (27/11/2026: o dono escolheu verde e bege e a loja saiu preta e bege).
    A principal vai nos títulos, botões, linhas, setas, bolinhas, no aviso e no fim do rodapé;
    a segunda (fundo) nos painéis e no fundo das fotos de peça. Sem a segunda (ou escura demais
    para painel), um claro com um pouco da principal. Antes da etapa de cores, preto e areia.
  */
  const comCor = p("cores") > 0.5;
  const cor = comCor ? dados.destaque : PRETO;
  const daPessoa = coresDoElegante(dados.destaque, dados.fundo);
  const tinta = comCor ? daPessoa.tinta : PRETO;
  const areia = comCor ? daPessoa.painel : AREIA;
  const bege = comCor ? daPessoa.estudio : BEGE;
  /** Fotos de campanha (P&B) no tom da cor principal da loja, depois da etapa de cores. */
  const tomDaMarca = (mostrar: number) => (comCor ? <div className="pointer-events-none absolute inset-0" style={{ background: dados.destaque, mixBlendMode: "color", opacity: OPACIDADE_DO_TOM * mostrar }} /> : null);
  const nomeDaLoja = comecou("marca.nome") ? dados.nome : "Sua marca";
  const terminou = t >= montagem.duracao;
  const fotosDaLoja = { ...dados, itens };
  const capa = p("capa.imagem");
  const destinoDoAtalho = (i: number) => {
    const atalho = textos.atalhos[i];
    return atalho.legenda === "Fale com a gente" ? "contato" : textos.categorias.includes(atalho.titulo) ? `catalogo:${atalho.titulo}` : "catalogo";
  };

  // Capa em carrossel: a capa e as fotos geradas dos atalhos (foto de peça não entra).
  const slides = [0, ...[1, 2].filter((i) => {
    const f = fotoDoAtalho(fotosDaLoja, i);
    return !!f.src && !f.produto;
  })];
  const [slide, setSlide] = useState(0);
  const atual = slide % slides.length;
  // Só gira depois que o Tilo termina de montar (durante a montagem fica na capa).
  useEffect(() => {
    if (!terminou || slides.length < 2) return;
    const id = window.setInterval(() => setSlide((s) => s + 1), 6500);
    return () => window.clearInterval(id);
  }, [terminou, slides.length]);
  const [paginas, setPaginas] = useState<Record<string, number>>({});

  /* ----- Topo: barra cinza-clara com o aviso e topo branco alto, menu no centro ----- */
  const contador = (icone: ReactNode, quantos: number) => (
    <span className="relative">
      {icone}
      {quantos > 0 && <span className="absolute -right-2 -top-1.5 grid h-[17px] min-w-[17px] place-items-center rounded-full px-1 text-[10px] font-semibold" style={{ background: tinta, color: textoSobre(tinta) }}>{quantos}</span>}
    </span>
  );
  const topo = (
    <div data-secao="topo" className="relative z-10" style={{ opacity: apareceu("topo") }}>
      <div className="flex h-[38px] items-center justify-center text-[12.5px] uppercase tracking-[0.08em] transition-colors duration-500" style={{ fontFamily: LETRA, background: comCor ? dados.destaque : "#EFEFEF", color: comCor ? textoSobre(dados.destaque) : "#222" }}>
        <span data-alvo="aviso">{txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}</span>
      </div>
      <header data-alvo="topo" className="grid h-[92px] grid-cols-[auto_1fr_auto] items-center gap-10 bg-white text-[#111]" style={{ paddingLeft: borda, paddingRight: borda }}>
        {marca(
          PRETO,
          false,
          (nome) => (
            <span className="whitespace-nowrap text-[27px] font-semibold uppercase leading-none tracking-[0.02em]" style={{ fontFamily: LETRA }}>
              {nome}
            </span>
          ),
          44,
        )}
        <nav className="flex min-w-0 items-center justify-center gap-[38px] overflow-hidden text-[14.5px] tracking-[0.1em]" style={{ fontFamily: LETRA }}>
          {dados.menu.slice(0, 7).map((item, i) => {
            const ultimo = i === Math.min(dados.menu.length, 7) - 1 && i > 0;
            return (
              <span
                key={i}
                data-alvo={`menu-${i}`}
               
                className={`whitespace-nowrap transition-colors duration-500 ${i === 0 ? "uppercase" : ""}`}
                style={ultimo ? { color: corLegivel(cor, false) } : undefined}
              >
                {txt(`menu.${i}`, i === 0 ? "Todos os produtos" : "Categoria", item)}
              </span>
            );
          })}
        </nav>
        <div className="flex items-center gap-7">
          <Search data-ir="busca" className="h-[22px] w-[22px]" strokeWidth={1.5} />
          {contador(<Heart data-ir="favoritos" className="h-[22px] w-[22px]" strokeWidth={1.5} />, contagem?.favoritos ?? 0)}
          <User data-ir="conta" className="h-[22px] w-[22px]" strokeWidth={1.5} />
          {contador(<ShoppingBag data-ir="sacola" className="h-[22px] w-[22px]" strokeWidth={1.5} />, contagem?.sacola ?? 0)}
        </div>
      </header>
    </div>
  );

  /* ----- Capa: carrossel de fotos de campanha em P&B, texto dos dois lados da pessoa ----- */
  const alturaDaCapa = Math.round(Math.min(Math.max(L * 0.46, 540), 780));
  const sombra: CSSProperties = { textShadow: "0 1px 18px rgba(0,0,0,0.22)" };
  const botaoDeContorno = (texto: ReactNode, extra: { alvo?: string; ir: string; claro?: boolean }) => (
    <span
      data-alvo={extra.alvo}
      data-ir={extra.ir}
      className="inline-flex h-[48px] items-center border px-14 text-[13px] font-medium uppercase tracking-[0.3em] transition-colors duration-500"
      style={{ fontFamily: LETRA, textShadow: "none", borderColor: extra.claro ? "#FFFFFF" : tinta, color: extra.claro ? "#FFFFFF" : tinta }}
    >
      {texto}
    </span>
  );
  const capaDaLoja = () => {
    const { texto, digitando } = tituloDaCapa();
    const pronto = comecou("capa.titulo");
    const [l1, l2] = textos.capaLinhas;
    const linhas = pronto ? [texto.slice(0, l1.length), texto.slice(l1.length + 1)] : ["Título da", "coleção"];
    const maior = Math.max(l1.length, l2.length, 6);
    const tamanho = Math.round(Math.min(L * 0.046, (L * 0.34) / (maior * 0.68)));
    const cursor = <span className="ml-1 inline-block h-[0.8em] w-[3px] animate-pulse bg-white align-[-0.06em]" />;
    const ladoEsquerdo: CSSProperties = { left: Math.round(L * 0.05), width: Math.round(L * 0.36) };
    return (
      <section data-secao="capa" className="relative overflow-hidden bg-[#BDBDBD]" style={{ height: alturaDaCapa, opacity: apareceu("capa") }}>
        <div data-alvo="capa-foto" className="absolute inset-0" />
        {slides.map((qual, k) => {
          const visivel = k === atual;
          const foto = qual === 0 ? dados.capa : fotoDoAtalho(fotosDaLoja, qual).src;
          return (
            <div key={qual} className="absolute inset-0 transition-opacity duration-700" style={{ opacity: visivel ? 1 : 0, pointerEvents: visivel ? "auto" : "none" }}>
              {foto ? (
                <>
                  <Foto src={foto} mostrar={qual === 0 ? capa : 1} claro className="inset-0 h-full w-full object-cover" style={{ filter: PB }} />
                  {tomDaMarca(qual === 0 ? capa : 1)}
                </>
              ) : (
                <div className="absolute inset-0 transition-colors duration-500" style={{ background: cor, opacity: capa }} />
              )}
              <div className="absolute inset-0 bg-black/[0.16]" style={{ opacity: qual === 0 ? capa : 1 }} />
              {qual === 0 ? (
                <>
                  <div className="absolute top-1/2 flex -translate-y-1/2 flex-col items-center text-center text-white" style={{ ...ladoEsquerdo, ...sombra, fontFamily: LETRA }}>
                    <p data-alvo="capa-etiqueta" className="text-[15px] font-semibold uppercase tracking-[0.06em] underline decoration-1 underline-offset-[6px]">
                      {txt("capa.etiqueta", "Coleção", textos.capaEtiqueta)}
                    </p>
                    <h1 data-alvo="capa-titulo" className="mt-4 uppercase" style={{ fontSize: tamanho, lineHeight: 1.06, letterSpacing: "0.01em" }}>
                      <span className="block whitespace-nowrap font-bold">
                        {linhas[0]}
                        {digitando && !linhas[1] && cursor}
                      </span>
                      <span className="block whitespace-nowrap font-light">
                        {linhas[1] || " "}
                        {digitando && linhas[1] && cursor}
                      </span>
                    </h1>
                    <div className="mt-9">{botaoDeContorno(txt("capa.botao", "Botão", textos.botao), { alvo: "capa-botao", ir: "catalogo", claro: true })}</div>
                  </div>
                  {/* Do outro lado da pessoa: a frase da loja em serifa. */}
                  <p
                    data-alvo="capa-texto"
                    className="absolute top-1/2 -translate-y-1/2 text-center text-[38px] font-medium uppercase leading-[1.12] tracking-[0.02em] text-white"
                    style={{ right: Math.round(L * 0.05), width: Math.round(L * 0.3), fontFamily: SERIFA, textWrap: "balance", ...sombra }}
                  >
                    {txt("capa.texto", "Uma frase curta sobre a loja.", textos.capaTexto)}
                  </p>
                </>
              ) : (
                <div className="absolute top-1/2 flex -translate-y-1/2 flex-col items-center text-center text-white" style={{ ...ladoEsquerdo, ...sombra, fontFamily: LETRA }}>
                  <p className="text-[15px] font-semibold uppercase tracking-[0.06em] underline decoration-1 underline-offset-[6px]">{nomeDaLoja}</p>
                  <p className="mt-4 text-[52px] font-bold uppercase leading-[1.06] tracking-[0.01em]">{textos.atalhos[qual].titulo}</p>
                  <div className="mt-9">{botaoDeContorno(textos.atalhos[qual].legenda, { ir: destinoDoAtalho(qual), claro: true })}</div>
                </div>
              )}
            </div>
          );
        })}
        {slides.length > 1 && (
          <>
            {[
              ["Foto anterior", -1, <ChevronLeft key="e" className="h-11 w-11" strokeWidth={1.1} />, { left: borda }],
              ["Próxima foto", 1, <ChevronRight key="d" className="h-11 w-11" strokeWidth={1.1} />, { right: borda }],
            ].map(([rotulo, passo, icone, lado]) => (
              <button
                key={rotulo as string}
                type="button"
                aria-label={rotulo as string}
                onClick={() => setSlide((s) => (s % slides.length) + slides.length + (passo as number))}
                className="absolute top-1/2 grid -translate-y-1/2 place-items-center text-white"
                style={{ ...(lado as CSSProperties), filter: "drop-shadow(0 1px 6px rgba(0,0,0,0.3))" }}
              >
                {icone as ReactNode}
              </button>
            ))}
            <div className="absolute bottom-8 flex gap-3" style={{ right: Math.round(L * 0.12) }}>
              {slides.map((qual, k) => (
                <button
                  key={qual}
                  type="button"
                  aria-label={`Foto ${k + 1}`}
                  onClick={() => setSlide(k)}
                  className={`h-[13px] w-[13px] rounded-full border-2 border-white ${k === atual ? "bg-white" : ""}`}
                />
              ))}
            </div>
          </>
        )}
      </section>
    );
  };

  /* ----- Peças: foto alta no bege, coração, nome, preço e uma linha fina ----- */
  const cartao = ({ item, i }: Peca, comAlvo: boolean) => {
    const foto = p(`produto.${i}`);
    const valor = item.preco != null && p(`preco.${i}`) > 0 ? preco.format(item.preco) : "";
    return (
      <div key={i} data-ir={`produto:${i}`} className="group min-w-0" style={{ fontFamily: LETRA }}>
        <div data-alvo={comAlvo ? `produto-${i}` : undefined} className="relative aspect-[3/4.25] overflow-hidden" style={{ background: bege }}>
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
          <Heart className="absolute right-4 top-4 h-[24px] w-[24px] text-[#1A1A1A]" strokeWidth={1.3} />
          <ShoppingBag className="absolute bottom-4 right-4 h-[20px] w-[20px] text-[#1A1A1A] opacity-0 transition-opacity group-hover:opacity-100" strokeWidth={1.4} />
        </div>
        <p className="mt-3 line-clamp-1 text-[15.5px] text-[#1A1A1A]">{foto > 0 ? item.titulo : "Nome do produto"}</p>
        <p data-alvo={comAlvo ? `preco-${i}` : undefined} className="mt-2.5 border-b border-black/10 pb-3 text-[16px] font-bold text-[#111]">
          {valor || " "}
        </p>
      </div>
    );
  };

  /** Vitrine com margem: 4 peças por vez, setas fora das fotos e bolinhas quando há mais. */
  const fileira = (chave: string, lista: Peca[], comAlvo: boolean) => {
    const total = Math.ceil(lista.length / 4);
    const pagina = Math.min(paginas[chave] ?? 0, Math.max(0, total - 1));
    const ir = (passo: number) => setPaginas((x) => ({ ...x, [chave]: (pagina + passo + total) % total }));
    return (
      <div className="relative mt-9" style={{ paddingLeft: respiro, paddingRight: respiro }}>
        {/* Menos de 4 peças: ficam no centro, do mesmo tamanho. */}
        <div className="flex justify-center gap-[10px]">
          {lista.slice(pagina * 4, pagina * 4 + 4).map((peca) => (
            <div key={peca.i} style={{ width: "calc((100% - 30px) / 4)" }}>
              {cartao(peca, comAlvo)}
            </div>
          ))}
        </div>
        {total > 1 && (
          <>
            <button type="button" aria-label="Peças anteriores" onClick={() => ir(-1)} className="absolute top-[38%] grid place-items-center" style={{ left: Math.round(respiro / 2) - 20, color: tinta }}>
              <ChevronLeft className="h-10 w-10" strokeWidth={1.2} />
            </button>
            <button type="button" aria-label="Próximas peças" onClick={() => ir(1)} className="absolute top-[38%] grid place-items-center" style={{ right: Math.round(respiro / 2) - 20, color: tinta }}>
              <ChevronRight className="h-10 w-10" strokeWidth={1.2} />
            </button>
            <div className="mt-8 flex justify-center gap-2.5">
              {Array.from({ length: total }, (_, k) => (
                <button key={k} type="button" aria-label={`Página ${k + 1}`} onClick={() => setPaginas((x) => ({ ...x, [chave]: k }))} className="h-[9px] w-[9px] rounded-full border" style={{ borderColor: tinta, background: k === pagina ? tinta : undefined }} />
              ))}
            </div>
          </>
        )}
      </div>
    );
  };

  /** Loja ainda sem peças: uma linha só, sem quadros vazios. */
  const semPecas = (
    <div className="mt-9" style={{ paddingLeft: respiro, paddingRight: respiro }}>
      <div className="flex h-[120px] items-center justify-center border border-black/[0.12] text-[14px] tracking-[0.04em] text-[#7A7A7A]" style={{ fontFamily: LETRA }}>
        As peças da loja aparecem aqui. Adicione no editor.
      </div>
    </div>
  );

  const tituloDaSecao = (titulo: ReactNode, alvo?: string) => (
    <h2 data-alvo={alvo} className="text-center text-[30px] font-bold uppercase leading-none tracking-[0.08em] transition-colors duration-500" style={{ fontFamily: LETRA, color: tinta }}>
      {titulo}
    </h2>
  );

  /* ----- Linhas da loja: retratos altos, o nome da marca e a linha embaixo ----- */
  const categoriasDaLoja = () => {
    const nomes = textos.categorias.slice(0, 4);
    // Sem categorias, nada de quadro vazio: a seção fica de fora.
    if (nomes.length === 0) return <div key="categorias" data-secao="categorias" />;
    const colunas = Math.max(2, nomes.length);
    return (
      <section key="categorias" data-secao="categorias" className="grid gap-[10px] pt-[10px]" style={{ opacity: apareceu("categorias"), gridTemplateColumns: `repeat(${colunas}, minmax(0, 1fr))` }}>
        {nomes.map((nome, i) => {
          const pronto = p(`categoria.${i}`);
          const foto = fotoDaCategoria(fotosDaLoja, nome);
          const rotulo = pronto > 0.3 ? nome : "Categoria";
          if (!foto.src)
            // Sem foto: retrato só de letra, no areia.
            return (
              <div key={i} data-alvo={`categoria-${i}`} data-ir={`catalogo:${nome}`} className="grid aspect-[7/8] place-items-center text-center" style={{ background: areia, fontFamily: LETRA, color: tinta }}>
                <div>
                  <p className="text-[44px] font-medium leading-none" style={{ fontFamily: SERIFA }}>
                    {rotulo}
                  </p>
                  <span className="mx-auto mt-6 block h-px w-[80px] bg-current" />
                  <p className="mt-3 text-[13px] font-medium tracking-[0.12em]">Confira</p>
                </div>
              </div>
            );
          return (
            <div key={i} data-alvo={`categoria-${i}`} data-ir={`catalogo:${nome}`} className="group relative aspect-[7/8] overflow-hidden" style={{ background: "#D9D6D1" }}>
              <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
                <Foto src={foto.src} mostrar={pronto} claro className="inset-0 h-full w-full object-cover" style={foto.gerada ? { filter: PB } : undefined} />
                {foto.gerada && tomDaMarca(pronto)}
              </span>
              <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" style={{ opacity: pronto }} />
              <div className="absolute bottom-9 left-8 right-8 text-white" style={{ fontFamily: LETRA }}>
                <p className="inline-block">
                  <span className="block text-[24px] font-semibold uppercase leading-none tracking-[0.01em]">{nomeDaLoja}</span>
                  <span className="mt-1 block text-right text-[17px] lowercase tracking-[0.14em] opacity-90">{rotulo}</span>
                </p>
                <span className="mt-6 block h-px w-[96px] bg-white/80" />
                <p className="mt-3 text-[13px] font-medium tracking-[0.12em]">Confira</p>
              </div>
            </div>
          );
        })}
      </section>
    );
  };

  /* ----- Novidades: título centralizado e a vitrine em carrossel com todas as peças ----- */
  const novidadesDaLoja = () => {
    const lista = itens.map((item, i) => ({ item, i }));
    return (
      <section key="novidades" data-secao="novidades" className="pt-[88px]" style={{ opacity: apareceu("novidades") }}>
        {tituloDaSecao(txt("secao.titulo", "Título da vitrine", textos.novidades), "secao-titulo")}
        {lista.length > 0 ? fileira("novidades", lista, true) : semPecas}
      </section>
    );
  };

  /** Peças de uma categoria (a do produto ou a tirada do nome dele). */
  const pecasDa = (categoria: string) => itens.map((item, k) => ({ item, i: k })).filter(({ item }) => (item.categoria || categoriaDoProduto(item.titulo)) === categoria);

  /** Foto larga de uma categoria (em preto e branco) com o texto de um dos lados; sem foto, faixa de letra no areia. */
  const faixaDaCategoria = (extra: { foto: { src: string | null; produto: boolean }; pronto: number; titulo: ReactNode; legenda: ReactNode; ir: string; alvo?: string; lado: "esquerda" | "direita" }) => {
    const { foto, pronto, titulo, legenda, ir, alvo, lado } = extra;
    if (!foto.src)
      return (
        <div data-alvo={alvo} data-ir={ir} className="flex flex-col items-center justify-center text-center" style={{ height: Math.round(L * 0.15), background: areia, color: tinta, fontFamily: LETRA, opacity: pronto > 0.3 ? 1 : 0.35 }}>
          <p className="text-[14px] font-semibold uppercase tracking-[0.16em]">{nomeDaLoja}</p>
          <p className="mt-2 text-[68px] font-medium leading-[0.95]" style={{ fontFamily: SERIFA }}>
            {titulo}
          </p>
          <span className="mt-4 block h-px w-[80px] bg-current opacity-80" />
          <p className="mt-3 text-[12.5px] font-medium uppercase tracking-[0.24em]">{legenda}</p>
        </div>
      );
    return (
      <div data-alvo={alvo} data-ir={ir} className="relative overflow-hidden" style={{ height: Math.round(L * 0.25), background: foto.produto ? bege : "#C9C9C9" }}>
        <Foto src={foto.src} mostrar={pronto} claro={!foto.produto} className="inset-0 h-full w-full object-cover" style={foto.produto ? undefined : { filter: PB }} />
        {!foto.produto && tomDaMarca(pronto)}
        {!foto.produto && <div className="absolute inset-0 bg-black/[0.18]" style={{ opacity: pronto }} />}
        <div className={`absolute inset-y-0 flex flex-col items-center justify-center text-center ${foto.produto ? "text-[#111]" : "text-white"}`} style={{ [lado === "direita" ? "right" : "left"]: Math.round(L * 0.12), width: Math.round(L * 0.4), opacity: pronto > 0.3 ? 1 : 0.35, fontFamily: LETRA, ...(foto.produto ? {} : sombra) }}>
          <p className="text-[15px] font-semibold uppercase tracking-[0.16em]">{nomeDaLoja}</p>
          <p className="mt-2 text-[92px] font-medium leading-[0.95]" style={{ fontFamily: SERIFA }}>
            {titulo}
          </p>
          <span className="mt-5 block h-px w-[90px] bg-current opacity-80" />
          <p className="mt-3 text-[12.5px] font-medium uppercase tracking-[0.24em]">{legenda}</p>
        </div>
      </div>
    );
  };

  /* ----- Vitrines por categoria: a foto larga da categoria e, embaixo, o carrossel só dela ----- */
  const atalhosDaLoja = () => {
    const i = 1;
    const atalho = textos.atalhos[i];
    const pronto = p(`destaque.${i}`);
    const daCategoria = pecasDa(atalho.titulo);
    // Outras categorias com peças ganham a própria faixa e vitrine (até 3 vitrines no total).
    const outras = textos.categorias
      .map((nome, k) => ({ nome, k }))
      .filter(({ nome }) => nome !== atalho.titulo && pecasDa(nome).length > 0)
      .slice(0, 2);
    return (
      <section key="atalhos" data-secao="atalhos" className="pt-[88px]" style={{ opacity: apareceu("atalhos") }}>
        {faixaDaCategoria({ foto: fotoDoAtalho(fotosDaLoja, i), pronto, titulo: atalho.titulo, legenda: atalho.legenda, ir: destinoDoAtalho(i), alvo: `destaque-${i}`, lado: "direita" })}
        {daCategoria.length > 0 && fileira("atalho", daCategoria, false)}
        {outras.map(({ nome, k }, n) => {
          // Só a foto gerada da categoria: a de produto já aparece na vitrine logo embaixo.
          const gerada = dados.fotos?.categorias?.[nome] ?? null;
          const prontoDela = Math.max(k < 4 ? p(`categoria.${k}`) : 0, terminou ? 1 : 0);
          return (
            <div key={nome} className="pt-[88px]">
              {faixaDaCategoria({ foto: { src: gerada, produto: false }, pronto: prontoDela, titulo: nome, legenda: "Confira", ir: `catalogo:${nome}`, lado: n % 2 === 0 ? "esquerda" : "direita" })}
              {fileira(`categoria:${nome}`, pecasDa(nome), false)}
            </div>
          );
        })}
      </section>
    );
  };

  /* ----- Chamada: faixa areia, título em serifa e botão de contorno ----- */
  const chamadaDaLoja = () => (
    <section key="chamada" data-secao="chamada" className="mt-[88px] px-10 py-[76px] text-center" style={{ opacity: apareceu("chamada"), background: areia, fontFamily: LETRA }}>
      <p data-alvo="chamada-titulo" className="mx-auto max-w-[900px] text-[48px] font-medium uppercase leading-[1.04] tracking-[0.02em]" style={{ fontFamily: SERIFA, textWrap: "balance", color: tinta }}>
        {txt("chamada.titulo", "Título da chamada", textos.chamadaTitulo)}
      </p>
      <p data-alvo="chamada-texto" className="mx-auto mt-5 max-w-[560px] text-[16px] leading-[1.65] text-[#3A3A3A]">
        {txt("chamada.texto", "Uma frase curta sobre a loja.", textos.chamadaTexto)}
      </p>
      <div className="mt-9">{botaoDeContorno(txt("chamada.botao", "Botão", textos.chamadaBotao), { alvo: "chamada-botao", ir: "catalogo" })}</div>
    </section>
  );

  /* ----- Essenciais: mosaico de 4 peças ao lado de uma foto grande ----- */
  const essenciaisDaLoja = () => {
    const i = 2;
    const atalho = textos.atalhos[i];
    const pronto = p(`destaque.${i}`);
    const foto = fotoDoAtalho(fotosDaLoja, i);
    const lista = itens.slice(4, 8).map((item, k) => ({ item, i: 4 + k }));
    const altura = Math.round(L * 0.5);
    return (
      <section key="essenciais" data-secao="essenciais" className="pt-[88px]" style={{ opacity: apareceu("essenciais") }}>
        {tituloDaSecao(txt("secao2.titulo", "Título da vitrine", textos.essenciais), "secao2-titulo")}
        <div className="mt-9 grid gap-[10px]" style={{ paddingLeft: borda, paddingRight: borda, height: altura, gridTemplateColumns: "2fr 3fr" }}>
          {lista.length > 0 ? (
            <div className="grid grid-cols-2 grid-rows-2 gap-[10px]">
              {[0, 1, 2, 3].map((k) => {
                const peca = lista[k];
                if (!peca) return <div key={k} style={{ background: bege }} />;
                const mostrar = p(`produto.${peca.i}`);
                return (
                  <div key={k} data-ir={`produto:${peca.i}`} data-alvo={`produto-${peca.i}`} className="group relative overflow-hidden" style={{ background: bege, fontFamily: LETRA }}>
                    {peca.item.imagem && (
                      <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
                        <Foto src={peca.item.imagem} mostrar={mostrar} className="inset-0 h-full w-full object-cover" />
                      </span>
                    )}
                    <Heart className="absolute right-3.5 top-3.5 h-[22px] w-[22px] text-[#1A1A1A]" strokeWidth={1.3} />
                    <div className="absolute inset-x-3 bottom-3 bg-white/90 px-3 py-2">
                      <p className="line-clamp-1 text-[13px] text-[#1A1A1A]">{mostrar > 0 ? peca.item.titulo : "Nome do produto"}</p>
                      <p data-alvo={`preco-${peca.i}`} className="mt-0.5 text-[13.5px] font-bold text-[#111]">
                        {peca.item.preco != null && p(`preco.${peca.i}`) > 0 ? preco.format(peca.item.preco) : " "}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            // Sem peças: o texto da vitrine no areia, ao lado da foto.
            <div className="flex flex-col items-center justify-center px-10 text-center" style={{ background: areia, fontFamily: LETRA }}>
              <p className="text-[40px] font-medium leading-[1.05]" style={{ fontFamily: SERIFA, textWrap: "balance", color: tinta }}>
                {textos.essenciaisSub}
              </p>
              <span className="mx-auto mt-6 block h-px w-[80px]" style={{ background: tinta }} />
              <p className="mt-5 max-w-[320px] text-[14px] leading-[1.6] text-[#6A6A6A]">As peças da loja aparecem aqui. Adicione no editor.</p>
            </div>
          )}
          <div data-alvo={`destaque-${i}`} data-ir={destinoDoAtalho(i)} className="relative overflow-hidden" style={{ background: foto.produto ? bege : "#C9C9C9" }}>
            <Foto src={foto.src} mostrar={pronto} claro={!foto.produto} className="inset-0 h-full w-full object-cover" style={foto.produto ? undefined : { filter: PB }} />
            {!foto.produto && tomDaMarca(pronto)}
            {!foto.produto && <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/10 to-transparent" style={{ opacity: pronto }} />}
            <div className={`absolute inset-x-10 bottom-14 flex flex-col items-center text-center ${foto.produto ? "text-[#111]" : "text-white"}`} style={{ opacity: pronto > 0.3 ? 1 : 0.35, fontFamily: LETRA, ...(foto.produto ? {} : sombra) }}>
              <p className="text-[50px] font-bold uppercase leading-none tracking-[0.01em]">{atalho.titulo}</p>
              <p className="mt-3 text-[30px] font-medium uppercase leading-none tracking-[0.04em]" style={{ fontFamily: SERIFA }}>
                {nomeDaLoja}
              </p>
              <div className="mt-8">{botaoDeContorno(atalho.legenda, { ir: destinoDoAtalho(i), claro: !foto.produto })}</div>
            </div>
          </div>
        </div>
      </section>
    );
  };

  /* ----- Sobre a marca: a logo (ou o nome) no areia e a frase da marca ----- */
  const fraseDaLoja = () => (
    <section key="frase" data-secao="frase" className="pt-[104px]" style={{ opacity: apareceu("frase") }}>
      <div className="mx-auto grid max-w-[1120px] grid-cols-2 items-center gap-16" style={{ paddingLeft: respiro, paddingRight: respiro, fontFamily: LETRA }}>
        <div className="grid aspect-[4/3] place-items-center transition-colors duration-500" style={{ background: areia }}>
          {logo && p("marca.logo") > 0 ? (
            <img src={logo.src} alt={dados.nome} className="max-h-[38%] max-w-[62%] object-contain" style={{ filter: inverterNoTopo(logo.tom, false) ? "invert(1)" : undefined }} />
          ) : (
            <p className="px-8 text-center text-[64px] font-medium uppercase leading-none tracking-[0.02em]" style={{ fontFamily: SERIFA, color: tinta }}>
              {nomeDaLoja}
            </p>
          )}
        </div>
        <div className="text-center">
          <p className="text-[13px] font-medium uppercase tracking-[0.24em] text-[#6A6A6A]">Sobre a marca</p>
          <p className="mt-3 text-[24px] font-bold uppercase tracking-[0.1em]" style={{ color: tinta }}>{nomeDaLoja}</p>
          <span className="mx-auto mt-7 block h-[2px] w-12" style={{ background: tinta }} />
          <p data-alvo="frase" className="mx-auto mt-7 max-w-[440px] text-[16.5px] leading-[1.75] tracking-[0.02em] text-[#2A2A2A]">
            {txt("frase", "Uma frase que diz quem é a sua marca e chama para a loja.", textos.frase)}
          </p>
          <div className="mt-9">{botaoDeContorno(txt("frase.botao", "Botão", dados.botao), { alvo: "frase-botao", ir: "catalogo" })}</div>
        </div>
      </div>
    </section>
  );

  /* ----- Newsletter: palavra espaçada, campos só com a linha de baixo ----- */
  const newsletterDaLoja = () => (
    <section key="newsletter" data-secao="newsletter" className="px-10 pb-[64px] pt-[110px] text-center" style={{ opacity: apareceu("newsletter"), fontFamily: LETRA }}>
      <p className="text-[44px] font-light uppercase leading-none tracking-[0.5em]" style={{ paddingLeft: "0.5em", color: tinta }}>
        Newsletter
      </p>
      <p data-alvo="newsletter" className="mt-6 text-[17px] text-[#2A2A2A]">
        {txt("newsletter", "Receba as novidades", textos.newsletter)}
      </p>
      <div className="mx-auto mt-10 grid max-w-[1000px] grid-cols-[1fr_1fr_auto] items-end gap-6">
        <span className="border-b border-[#9A9A9A] pb-3 text-left text-[15px] text-[#8A8A8A]">Nome</span>
        <span className="border-b border-[#9A9A9A] pb-3 text-left text-[15px] text-[#8A8A8A]">E-mail</span>
        <span className="inline-flex h-[52px] w-[230px] items-center justify-center border text-[16px] font-semibold" style={{ borderColor: comCor ? tinta : "#BDBDBD", color: comCor ? tinta : "#555" }}>
          Cadastrar
        </span>
      </div>
      <p className="mt-4 text-[12px] text-[#8A8A8A]">Ao enviar, você concorda com a política de privacidade da loja.</p>
    </section>
  );

  const secoes: Record<SecaoDaModa, () => ReactNode> = {
    categorias: categoriasDaLoja,
    novidades: novidadesDaLoja,
    atalhos: atalhosDaLoja,
    chamada: chamadaDaLoja,
    essenciais: essenciaisDaLoja,
    frase: fraseDaLoja,
    newsletter: newsletterDaLoja,
    // A referência não tem avaliações na página inicial; fica de fora da ordem.
    avaliacoes: () => null,
  };

  return (
    <div style={{ width: L, fontFamily: LETRA, background: "#FFFFFF", color: "#111111" }}>
      {topo}
      {conteudo ?? (
        <>
          {capaDaLoja()}
          {variacoes.pagina.ordem.map((secao) => secoes[secao]())}
        </>
      )}
      <footer data-secao="rodape" className="bg-white text-[#111]" style={{ opacity: apareceu("rodape"), fontFamily: LETRA }}>
        <div className="border-t border-black/10 pt-12" style={{ marginLeft: Math.round(L * 0.065), marginRight: Math.round(L * 0.065) }}>
          <div className="grid grid-cols-3 gap-10 pb-14 text-center">
            {LINKS_DO_RODAPE.map(([titulo, links]) => (
              <div key={titulo}>
                <p className="text-[14.5px] font-bold uppercase tracking-[0.08em]" style={{ color: tinta }}>
                  {titulo}
                </p>
                <ul className="mt-7 space-y-4 text-[15px] text-[#333]">
                  {links.map(([nome, destino]) => (
                    <li key={nome} data-ir={destino}>
                      {nome}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="py-6 text-center text-[12.5px] transition-colors duration-500" style={comCor ? { background: dados.destaque, color: textoSobre(dados.destaque) } : { borderTop: "1px solid rgba(0,0,0,0.1)", color: "#6A6A6A" }}>
          <span className="font-semibold uppercase tracking-[0.1em]" style={{ color: comCor ? undefined : "#111" }}>
            {nomeDaLoja}
          </span>
          <span className="mx-2">·</span>
          <span data-alvo="rodape">{txt("rodape", "© Sua marca. Todos os direitos reservados.", textos.rodape)}</span>
        </div>
      </footer>
    </div>
  );
};

export default VitrineElegante;
