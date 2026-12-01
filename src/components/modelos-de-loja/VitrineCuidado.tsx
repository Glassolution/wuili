import { useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Plus, Search, ShoppingBag, User } from "lucide-react";

import type { ItemDoPalco } from "@/lib/palcoDoSite";
import { fotoDaCategoria, fotoDoAtalho, type SecaoDaModa } from "@/lib/variacoesDaVitrine";
import { Foto, LINKS_DO_RODAPE, useBaseDaVitrine, useFolhaDeFontes, type PropsDaVitrine } from "./baseDaVitrine";
import { clarearCor, coresDoElegante, escuroComCor, LETRA_DO_CUIDADO, preco, textoSobre, TITULO_DO_CUIDADO } from "./estiloDaVitrineModa";

/**
 * Loja fitness acolhedora, o modelo "cuidado" (27/11/2026). O dono pediu uma loja própria para cada
 * escolha do cliente e mandou esta referência como a "aconchegante". Só a estrutura e o desenho
 * dela, nada de nome, foto, texto, roleta de desconto, nota de satisfação, "aprovado por médicos",
 * depoimentos em vídeo, frete grátis ou parcelamento:
 * - faixa escura no alto com o aviso repetido; topo numa pílula de contorno por cima da foto;
 * - capa de foto cheia com os cantos de baixo arredondados, etiqueta numa pílula branca, título
 *   grande, a frase e o botão de contorno com seta; ou (metade das lojas) a 2ª capa, com a pessoa
 *   no centro, o título à esquerda e a frase à direita;
 * - categorias em cartões brancos arredondados ("nome" + "+", a peça embaixo), com setas;
 * - foto larga com três palavras espaçadas e o título enorme em letra de máquina, que desmancha
 *   num degradê na cor de apoio;
 * - vitrines com o título em letra de máquina, cartões cinza arredondados e "Comprar" escuro de
 *   ponta a ponta; uma foto grande e duas menores com o nome numa tarja de vidro;
 * - faixa escura com as categorias bem apagadas e um cartão branco com a frase e o botão;
 *   newsletter e rodapé escuros, com o degradê no fim.
 */

type Peca = { item: ItemDoPalco; i: number };

const VitrineCuidado = (props: PropsDaVitrine) => {
  const { dados, largura: L, conteudo, contagem, montagem, t } = props;
  useFolhaDeFontes(
    "velo-fontes-cuidado",
    "https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700&family=DM+Mono:wght@300;400;500&display=swap",
  );
  const { textos, p, comecou, txt, apareceu, naFonteDaMarca, marca, itens, tituloDaCapa } = useBaseDaVitrine(props);
  const LETRA = naFonteDaMarca(LETRA_DO_CUIDADO);
  const MONO = naFonteDaMarca(TITULO_DO_CUIDADO);
  const margem = Math.round(L * 0.032);
  // Cores da pessoa (depois da etapa de cores): o escuro ganha a principal; o acento (pêssego na
  // referência) é a principal clareada; o creme dos cartões é a segunda cor.
  const comCor = p("cores") > 0.5;
  const escuro = comCor ? escuroComCor(dados.destaque, 0.22) : "#1F2B25";
  const acento = comCor ? clarearCor(dados.destaque, 0.5) : "#F6A98F";
  const sobreAcento = textoSobre(acento);
  const creme = comCor ? coresDoElegante(dados.destaque, dados.fundo).painel : "#F1EFEA";
  const nomeDaLoja = comecou("marca.nome") ? dados.nome : "Sua marca";
  const terminou = t >= montagem.duracao;
  const fotosDaLoja = { ...dados, itens };
  const capa = p("capa.imagem");
  const pessoaAEsquerda = textos.variacoes.lado === "esquerda";
  const pessoaNoCentro = textos.variacoes.lado === "centro";
  const destinoDoAtalho = (i: number) => {
    const atalho = textos.atalhos[i];
    return atalho.legenda === "Fale com a gente" ? "contato" : textos.categorias.includes(atalho.titulo) ? `catalogo:${atalho.titulo}` : "catalogo";
  };
  const [paginas, setPaginas] = useState<Record<string, number>>({});

  /** Rótulo entre parênteses arredondados, em letra de máquina. */
  const parenteses = (texto: ReactNode, tamanho = 30, cor = "#1A1A1A") => (
    <span className="inline-flex items-center gap-3 uppercase" style={{ fontFamily: MONO, fontSize: tamanho, color: cor, letterSpacing: "0.04em" }}>
      <span className="block w-[14px] self-stretch rounded-l-full border-y-2 border-l-2" style={{ borderColor: cor }} />
      {texto}
      <span className="block w-[14px] self-stretch rounded-r-full border-y-2 border-r-2" style={{ borderColor: cor }} />
    </span>
  );

  /* ----- Topo: faixa escura com o aviso repetido; pílula de contorno por cima da foto ----- */
  const faixaDoAviso = (
    <div className="flex h-[38px] items-center overflow-hidden whitespace-nowrap text-[13px] uppercase tracking-[0.06em] text-white/85 transition-colors duration-500" style={{ background: escuro, fontFamily: MONO }}>
      {Array.from({ length: 6 }, (_, k) => (
        <span key={k} data-alvo={k === 0 ? "aviso" : undefined} className="px-8">
          {txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}
        </span>
      ))}
    </div>
  );
  const pilulaDoTopo = (
    <header data-alvo="topo" className="flex h-[78px] items-center gap-10 rounded-full border border-white/60 px-10 text-white" style={{ background: "rgba(0,0,0,0.06)" }}>
      {marca(
        "#FFFFFF",
        true,
        (nome) => (
          <span className="block max-w-[260px] text-[34px] font-normal leading-none tracking-[-0.02em]" style={{ fontFamily: LETRA }}>
            {nome}
          </span>
        ),
        42,
      )}
      <nav className="flex min-w-0 flex-1 flex-wrap items-center justify-end overflow-hidden text-[16px] font-medium uppercase tracking-[0.02em]" style={{ height: 24, columnGap: 34 }}>
        {dados.menu.slice(0, 6).map((item, i) => (
          <span key={i} data-alvo={`menu-${i}`} className="whitespace-nowrap">
            {txt(`menu.${i}`, i === 0 ? "Início" : "Categoria", item)}
          </span>
        ))}
      </nav>
      <div className="flex items-center gap-7">
        <Search data-ir="busca" className="h-[24px] w-[24px]" strokeWidth={1.7} />
        <User data-ir="conta" className="h-[24px] w-[24px]" strokeWidth={1.7} />
        <span data-ir="sacola" className="relative">
          <ShoppingBag className="h-[24px] w-[24px]" strokeWidth={1.7} />
          {(contagem?.sacola ?? 0) > 0 && (
            <span className="absolute -right-2 -top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[11px] font-semibold" style={{ background: acento, color: sobreAcento }}>
              {contagem?.sacola}
            </span>
          )}
        </span>
      </div>
    </header>
  );
  // Nas outras páginas (catálogo, sacola…) não há foto embaixo: a pílula fica num bloco escuro.
  const topo = (
    <div data-secao="topo" className="relative z-10" style={{ opacity: apareceu("topo"), fontFamily: LETRA }}>
      {faixaDoAviso}
      <div className={conteudo ? "pb-6 pt-6 transition-colors duration-500" : "absolute inset-x-0 top-[58px]"} style={{ paddingLeft: margem, paddingRight: margem, background: conteudo ? escuro : undefined }}>
        {pilulaDoTopo}
      </div>
    </div>
  );

  /* ----- Capa: foto cheia com cantos de baixo arredondados, texto do lado livre ----- */
  const alturaDaCapa = Math.round(Math.min(Math.max(L * 0.44, 600), 900));
  const capaDaLoja = () => (pessoaNoCentro ? capaNoCentro() : capaDeLado());
  const capaDeLado = () => {
    const { texto, digitando } = tituloDaCapa();
    const pronto = comecou("capa.titulo");
    const [l1, l2] = textos.capaLinhas;
    const linhas = pronto ? [texto.slice(0, l1.length), texto.slice(l1.length + 1)] : ["Título da", "coleção"];
    const tamanho = Math.round(Math.min(L * 0.06, (L * 0.42) / (Math.max(l1.length, l2.length, 4) * 0.56)));
    const cursor = <span className="ml-1 inline-block h-[0.8em] w-[3px] animate-pulse bg-white align-[-0.06em]" />;
    return (
      <section data-secao="capa" className="relative overflow-hidden rounded-b-[26px] bg-[#2E3A33]" style={{ height: alturaDaCapa, opacity: apareceu("capa"), fontFamily: LETRA }}>
        <div data-alvo="capa-foto" className="absolute inset-0">
          <Foto src={dados.capa} mostrar={capa} claro className="inset-0 h-full w-full object-cover" />
          <div
            className="absolute inset-0"
            style={{ background: `linear-gradient(${pessoaAEsquerda ? 270 : 90}deg, rgba(0,0,0,0.5), rgba(0,0,0,0.08) 60%), linear-gradient(0deg, rgba(0,0,0,0.25), rgba(0,0,0,0) 40%)`, opacity: capa }}
          />
        </div>
        <div className={`absolute bottom-[14%] flex w-[46%] flex-col text-white ${pessoaAEsquerda ? "right-[5%] items-end text-right" : "left-[5%] items-start text-left"}`} style={{ textShadow: "0 1px 18px rgba(0,0,0,0.25)" }}>
          <span data-alvo="capa-etiqueta" className="rounded-full bg-white px-5 py-2 text-[16px] uppercase tracking-[0.06em] text-[#1A1A1A]" style={{ fontFamily: MONO, textShadow: "none" }}>
            {txt("capa.etiqueta", "Coleção", textos.capaEtiqueta)}
          </span>
          <h1 data-alvo="capa-titulo" className="mt-7 font-semibold tracking-[-0.03em]" style={{ fontSize: tamanho, lineHeight: 0.98 }}>
            <span className="block whitespace-nowrap">
              {linhas[0]}
              {digitando && !linhas[1] && cursor}
            </span>
            <span className="block whitespace-nowrap font-light italic">
              {linhas[1] || " "}
              {digitando && linhas[1] && cursor}
            </span>
          </h1>
          <p data-alvo="capa-texto" className="mt-6 max-w-[88%] text-[22px] leading-[1.4] text-white/90" style={{ textWrap: "balance" }}>
            {txt("capa.texto", "Uma frase curta sobre a loja.", textos.capaTexto)}
          </p>
          <span data-alvo="capa-botao" data-ir="catalogo" className="mt-9 inline-flex h-[62px] items-center gap-4 rounded-full border border-white/80 px-8 text-[19px] font-medium uppercase tracking-[0.03em]" style={{ textShadow: "none" }}>
            {txt("capa.botao", "Botão", textos.botao)}
            <ArrowRight className="h-5 w-5" strokeWidth={1.8} />
          </span>
        </div>
      </section>
    );
  };

  /*
   * 2ª capa da referência (27/11/2026, o dono pediu para alternar): a pessoa no centro; à esquerda,
   * a etiqueta entre parênteses, o título numa linha (forte + itálico fino) e uma pílula de contorno
   * com a categoria e a bolinha na cor da loja; à direita, a frase grande; embaixo, à direita, o
   * botão de contorno com seta.
   */
  const capaNoCentro = () => {
    const { texto, digitando } = tituloDaCapa();
    const pronto = comecou("capa.titulo");
    const [l1, l2] = textos.capaLinhas;
    const partes = pronto ? [texto.slice(0, l1.length), texto.slice(l1.length + 1)] : ["Título da", "coleção"];
    // Título curto numa linha só (como a referência); comprido, em duas, para continuar grande.
    const umaLinha = l1.length + l2.length + 1 <= 16;
    const tamanho = Math.round(Math.min(L * 0.06, (L * 0.42) / (Math.max(umaLinha ? l1.length + l2.length + 1 : Math.max(l1.length, l2.length), 6) * 0.54)));
    const cursor = <span className="ml-1 inline-block h-[0.8em] w-[3px] animate-pulse bg-white align-[-0.06em]" />;
    const categoria = textos.categorias.find((c) => c !== textos.capaEtiqueta);
    const sombra = { textShadow: "0 1px 18px rgba(0,0,0,0.28)" };
    return (
      <section data-secao="capa" className="relative overflow-hidden rounded-b-[26px] bg-[#2E3A33]" style={{ height: alturaDaCapa, opacity: apareceu("capa"), fontFamily: LETRA }}>
        <div data-alvo="capa-foto" className="absolute inset-0">
          <Foto src={dados.capa} mostrar={capa} claro className="inset-0 h-full w-full object-cover" style={{ objectPosition: "50% 30%" }} />
          <div
            className="absolute inset-0"
            style={{ background: "linear-gradient(90deg, rgba(0,0,0,0.42), rgba(0,0,0,0.04) 38%, rgba(0,0,0,0.04) 62%, rgba(0,0,0,0.42)), linear-gradient(0deg, rgba(0,0,0,0.22), rgba(0,0,0,0) 35%)", opacity: capa }}
          />
        </div>
        <div className="absolute left-[4%] top-[34%] flex max-w-[46%] flex-col items-start text-white" style={sombra}>
          <span data-alvo="capa-etiqueta">{parenteses(txt("capa.etiqueta", "Coleção", textos.capaEtiqueta), 22, "#FFFFFF")}</span>
          <h1 data-alvo="capa-titulo" className="mt-5 whitespace-nowrap font-semibold tracking-[-0.03em]" style={{ fontSize: tamanho, lineHeight: 1 }}>
            {partes[0]}
            {digitando && !partes[1] && cursor}
            {partes[1] && <span className={`font-light italic ${umaLinha ? "" : "block"}`}>{umaLinha ? ` ${partes[1]}` : partes[1]}</span>}
            {digitando && partes[1] && cursor}
          </h1>
          {categoria && (
            <span
              data-ir={`catalogo:${categoria}`}
              className="mt-6 inline-flex items-center gap-4 self-end rounded-full border-2 border-white/85 py-2 pl-6 pr-3 text-[20px] uppercase tracking-[0.1em]"
              style={{ fontFamily: MONO, textShadow: "none", opacity: pronto ? 1 : 0.4 }}
            >
              {categoria}
              <span className="block h-[26px] w-[26px] rounded-full transition-colors duration-500" style={{ background: comCor ? dados.destaque : acento }} />
            </span>
          )}
        </div>
        <p
          data-alvo="capa-texto"
          className="absolute right-[4%] top-[40%] max-w-[36%] text-right font-normal leading-[1.12] tracking-[-0.02em] text-white"
          style={{ ...sombra, fontSize: Math.round(Math.min(L * 0.032, 52)), textWrap: "balance" }}
        >
          {txt("capa.texto", "Uma frase curta sobre a loja.", textos.capaTexto)}
        </p>
        <span
          data-alvo="capa-botao"
          data-ir="catalogo"
          className="absolute bottom-[8%] right-[4%] inline-flex h-[72px] items-center gap-5 rounded-full border-2 border-white/80 px-9 text-[22px] font-medium uppercase tracking-[0.02em] text-white"
          style={{ background: "rgba(255,255,255,0.12)" }}
        >
          {txt("capa.botao", "Botão", textos.botao)}
          <ArrowRight className="h-6 w-6" strokeWidth={1.8} />
        </span>
      </section>
    );
  };

  /* ----- Categorias: cartões brancos arredondados com o nome, o "+" e a peça ----- */
  const categoriasDaLoja = () => {
    const nomes = textos.categorias.slice(0, 4);
    if (nomes.length === 0) return <div key="categorias" data-secao="categorias" />;
    return (
      <section key="categorias" data-secao="categorias" className="py-[64px] transition-colors duration-500" style={{ opacity: apareceu("categorias"), background: creme, paddingLeft: margem, paddingRight: margem }}>
        <div className="flex items-center justify-between">
          {parenteses(nomeDaLoja)}
          <span className="text-[17px] text-[#2A2A2A]">{dados.etiqueta}</span>
        </div>
        <div className="mt-9 grid gap-[18px]" style={{ gridTemplateColumns: `repeat(${Math.max(3, nomes.length)}, minmax(0, 1fr))` }}>
          {nomes.map((nome, i) => {
            const pronto = p(`categoria.${i}`);
            const foto = fotoDaCategoria(fotosDaLoja, nome);
            return (
              <div key={i} data-alvo={`categoria-${i}`} data-ir={`catalogo:${nome}`} className="group overflow-hidden rounded-[16px] bg-white">
                <div className="flex items-center justify-between px-5 py-4 text-[18px] font-medium text-[#1A1A1A]">
                  {pronto > 0.3 ? nome : "Categoria"}
                  <Plus className="h-5 w-5" strokeWidth={1.6} />
                </div>
                <div className="relative aspect-[4/3.4] overflow-hidden bg-[#FAFAF8]">
                  {foto.gerada ? (
                    <Foto src={foto.src} mostrar={pronto} className="inset-0 h-full w-full object-cover" />
                  ) : (
                    <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
                      <Foto src={foto.src} mostrar={pronto} className="left-[8%] top-[6%] h-[88%] w-[84%] object-contain mix-blend-multiply" />
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  /* ----- Chamada: foto larga, três palavras espaçadas e o título enorme em letra de máquina ----- */
  const chamadaDaLoja = () => {
    const doAtalho = fotoDoAtalho(fotosDaLoja, 1);
    const foto = doAtalho.src && !doAtalho.produto ? doAtalho.src : dados.capa;
    const mostrar = comecou("chamada.titulo") || terminou ? 1 : 0;
    const palavras = [nomeDaLoja, dados.etiqueta, textos.capaEtiqueta === dados.etiqueta ? textos.novidades : textos.capaEtiqueta];
    return (
      <section key="chamada" data-secao="chamada" className="relative mt-[96px] overflow-hidden" style={{ opacity: apareceu("chamada"), height: Math.round(Math.min(Math.max(L * 0.42, 560), 860)), fontFamily: LETRA }}>
        <Foto src={foto} mostrar={mostrar} claro className="inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 transition-colors duration-500" style={{ background: `linear-gradient(0deg, ${acento} 0%, ${acento}cc 14%, rgba(0,0,0,0.12) 52%, rgba(0,0,0,0.05) 100%)` }} />
        <div className="absolute inset-x-0 bottom-[8%] flex flex-col items-center px-10 text-center text-white">
          <div className="grid w-full max-w-[1100px] grid-cols-3 text-[16px] uppercase tracking-[0.16em]" style={{ textShadow: "0 1px 12px rgba(0,0,0,0.25)" }}>
            {palavras.map((palavra, k) => (
              <span key={k} className={k === 0 ? "text-left" : k === 1 ? "text-center" : "text-right"}>
                {palavra}
              </span>
            ))}
          </div>
          <p data-alvo="chamada-titulo" className="mt-6 leading-none tracking-[-0.03em]" style={{ fontFamily: MONO, fontSize: Math.round(Math.min(L * 0.075, 120)), textShadow: "0 1px 18px rgba(0,0,0,0.18)" }}>
            {txt("chamada.titulo", "Título da chamada", textos.chamadaTitulo)}
          </p>
          <p data-alvo="chamada-texto" className="mt-6 max-w-[760px] text-[20px] leading-[1.45]" style={{ color: sobreAcento === "#FFFFFF" ? "#FFFFFF" : "#2A2A2A" }}>
            {txt("chamada.texto", "Uma frase curta sobre a loja.", textos.chamadaTexto)}
          </p>
          <span
            data-alvo="chamada-botao"
            data-ir={textos.categorias[0] ? `catalogo:${textos.categorias[0]}` : "catalogo"}
            className="mt-7 inline-flex h-[56px] items-center gap-3 rounded-full px-8 text-[16px] uppercase tracking-[0.06em] transition-colors duration-500"
            style={{ background: escuro, color: "#FFFFFF", fontFamily: MONO }}
          >
            {txt("chamada.botao", "Botão", textos.chamadaBotao)}
            <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
          </span>
        </div>
      </section>
    );
  };

  /* ----- Peças: cartão cinza arredondado, nome, preço e "Comprar" escuro de ponta a ponta ----- */
  const cartao = ({ item, i }: Peca, comAlvo: boolean) => {
    const foto = p(`produto.${i}`);
    const valor = item.preco != null && p(`preco.${i}`) > 0 ? preco.format(item.preco) : "";
    return (
      <div key={i} data-ir={`produto:${i}`} className="group flex min-w-0 flex-col" style={{ fontFamily: LETRA }}>
        <div data-alvo={comAlvo ? `produto-${i}` : undefined} className="relative aspect-[3/4] overflow-hidden rounded-[18px] bg-[#EDEDEB]">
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
        </div>
        <p className="mt-4 line-clamp-1 text-[17px] text-[#1A1A1A]">{foto > 0 ? item.titulo : "Nome do produto"}</p>
        <p data-alvo={comAlvo ? `preco-${i}` : undefined} className="mt-1.5 text-[17px] font-semibold text-[#1A1A1A]">
          {valor || " "}
        </p>
        <span className="mt-4 flex h-[50px] items-center justify-center gap-2.5 rounded-full text-[14px] uppercase tracking-[0.06em] text-white transition-colors duration-500" style={{ background: escuro, fontFamily: MONO }}>
          <ShoppingBag className="h-4 w-4" strokeWidth={1.8} />
          Comprar
        </span>
      </div>
    );
  };

  const semPecas = (
    <div className="mt-9 flex h-[120px] items-center justify-center rounded-[18px] bg-[#F3F2EF] text-[17px] text-[#7A7A7A]">As peças da loja aparecem aqui. Adicione no editor.</div>
  );

  /** Vitrine: título em letra de máquina à esquerda, "Ver tudo" à direita, 4 peças e as setas embaixo. */
  const vitrine = (chave: "novidades" | "essenciais", titulo: ReactNode, alvo: string, lista: Peca[], comAlvo: (i: number) => boolean) => {
    const total = Math.ceil(lista.length / 4);
    const pagina = Math.min(paginas[chave] ?? 0, Math.max(0, total - 1));
    const ir = (passo: number) => setPaginas((x) => ({ ...x, [chave]: (pagina + passo + total) % total }));
    return (
      <section key={chave} data-secao={chave} className="pt-[88px]" style={{ opacity: apareceu(chave), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
        <div className="flex items-end justify-between">
          <h2 data-alvo={alvo} className="text-[30px] leading-none text-[#1A1A1A]" style={{ fontFamily: MONO }}>
            {titulo}
          </h2>
          <span data-ir="catalogo" className="text-[17px] text-[#1A1A1A]" style={{ fontFamily: MONO }}>
            Ver tudo
          </span>
        </div>
        {lista.length === 0 ? (
          semPecas
        ) : (
          <>
            <div className="mt-9 grid grid-cols-4 gap-[18px]">{lista.slice(pagina * 4, pagina * 4 + 4).map((peca) => cartao(peca, comAlvo(peca.i)))}</div>
            {total > 1 && (
              <div className="mt-8 flex gap-6 text-[#1A1A1A]">
                <button type="button" aria-label="Peças anteriores" onClick={() => ir(-1)} className={pagina === 0 ? "opacity-30" : ""}>
                  <ArrowLeft className="h-7 w-7" strokeWidth={1.5} />
                </button>
                <button type="button" aria-label="Próximas peças" onClick={() => ir(1)}>
                  <ArrowRight className="h-7 w-7" strokeWidth={1.5} />
                </button>
              </div>
            )}
          </>
        )}
      </section>
    );
  };
  const novidadesDaLoja = () => vitrine("novidades", txt("secao.titulo", "Título da vitrine", textos.novidades), "secao-titulo", itens.map((item, i) => ({ item, i })), (i) => i < 4);
  const essenciaisDaLoja = () =>
    vitrine(
      "essenciais",
      txt("secao2.titulo", "Título da vitrine", textos.essenciais),
      "secao2-titulo",
      // Com mais de 4 peças, as próximas; com até 4, as mesmas de novo (como as lojas fazem entre vitrines).
      itens.length > 4 ? itens.slice(4, 8).map((item, k) => ({ item, i: 4 + k })) : itens.map((item, i) => ({ item, i })),
      (i) => i >= 4,
    );

  /* ----- Atalhos: uma foto grande e duas menores, arredondadas, com o nome numa tarja de vidro ----- */
  const tarja = (i: number, grande: boolean) => {
    const atalho = textos.atalhos[i];
    return (
      <div className={`absolute inset-x-4 bottom-4 flex items-end justify-between gap-4 rounded-[16px] px-6 text-white backdrop-blur-[10px] ${grande ? "py-5" : "py-3.5"}`} style={{ background: "rgba(20,20,20,0.24)" }}>
        <div className="min-w-0">
          <p className={`${grande ? "text-[30px]" : "text-[21px]"} font-medium leading-tight`}>{atalho.titulo}</p>
          {grande && <p className="mt-1 text-[16px] text-white/85">{textos.chamadaTexto}</p>}
        </div>
        <span className="shrink-0 text-[14px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO }}>
          ( {atalho.legenda} )
        </span>
      </div>
    );
  };
  const atalhosDaLoja = () => (
    <section key="atalhos" data-secao="atalhos" className="pt-[96px]" style={{ opacity: apareceu("atalhos"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
      <h2 className="text-[52px] font-normal leading-[1.05] tracking-[-0.025em] text-[#1A1A1A]">{textos.essenciaisSub}.</h2>
      <div className="mt-10 grid grid-cols-[1.5fr_1fr] gap-[18px]">
        {[0, 1, 2].map((i) => {
          const pronto = p(`destaque.${i}`);
          const foto = fotoDoAtalho(fotosDaLoja, i);
          const grande = i === 0;
          return (
            <div
              key={i}
              data-alvo={`destaque-${i}`}
              data-ir={destinoDoAtalho(i)}
              className={`group relative overflow-hidden rounded-[22px] bg-[#CFCBC2] ${grande ? "row-span-2 aspect-[1.3/1]" : ""}`}
            >
              <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.03]">
                <Foto
                  src={foto.src}
                  mostrar={pronto}
                  claro
                  className="inset-0 h-full w-full object-cover"
                  style={foto.src === dados.capa ? { objectPosition: pessoaNoCentro ? "50% 40%" : pessoaAEsquerda ? "15% 50%" : "85% 50%" } : undefined}
                />
              </span>
              <div style={{ opacity: pronto > 0.3 ? 1 : 0.4 }}>{tarja(i, grande)}</div>
            </div>
          );
        })}
      </div>
    </section>
  );

  /* ----- Frase: faixa escura com as categorias apagadas e um cartão branco com a frase ----- */
  const fraseDaLoja = () => {
    const palavras = [nomeDaLoja, ...textos.categorias.slice(0, 4), dados.etiqueta];
    return (
      <section key="frase" data-secao="frase" className="mt-[110px] overflow-hidden pb-[90px] pt-[80px] text-white transition-colors duration-500" style={{ opacity: apareceu("frase"), background: escuro, fontFamily: LETRA }}>
        <div className="flex gap-16 whitespace-nowrap text-[72px] font-medium leading-none tracking-[-0.02em] text-white/[0.14]" aria-hidden>
          {[...palavras, ...palavras].map((palavra, k) => (
            <span key={k}>{palavra}</span>
          ))}
        </div>
        <div className="mx-auto mt-16 max-w-[1080px] rounded-[22px] bg-white px-16 py-14 text-center text-[#1A1A1A]">
          <p className="text-[15px] uppercase tracking-[0.14em] text-[#5A5A5A]" style={{ fontFamily: MONO }}>
            Sobre a {nomeDaLoja}
          </p>
          <p data-alvo="frase" className="mx-auto mt-5 max-w-[860px] text-[38px] leading-[1.15] tracking-[-0.02em]" style={{ textWrap: "balance" }}>
            {txt("frase", "Uma frase que diz quem é a sua marca e chama para a loja.", textos.frase)}
          </p>
          <span data-alvo="frase-botao" data-ir="sobre" className="mt-9 inline-flex h-[58px] items-center gap-5 rounded-full px-10 text-[17px] uppercase tracking-[0.06em] transition-colors duration-500" style={{ background: acento, color: sobreAcento, fontFamily: MONO }}>
            {txt("frase.botao", "Botão", dados.botao)}
            <ArrowRight className="h-5 w-5" strokeWidth={1.8} />
          </span>
        </div>
      </section>
    );
  };

  /* ----- Newsletter: cartão escuro com o campo redondo e o botão no acento ----- */
  const newsletterDaLoja = () => (
    <section key="newsletter" data-secao="newsletter" className="transition-colors duration-500" style={{ opacity: apareceu("newsletter"), background: escuro, paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
      <div className="flex items-center justify-between gap-10 rounded-[22px] border border-white/15 px-12 py-10 text-white" style={{ background: "rgba(255,255,255,0.05)" }}>
        <div>
          <p className="text-[30px] font-medium tracking-[-0.02em]">Assine a newsletter</p>
          <p data-alvo="newsletter" className="mt-2 text-[17px] text-white/70">
            {txt("newsletter", "Receba as novidades", textos.newsletter)}
          </p>
        </div>
        <div className="flex gap-3">
          <span className="flex h-[58px] w-[360px] items-center rounded-full bg-white px-6 text-[16px] text-[#8A8A8A]">Seu e-mail</span>
          <span className="flex h-[58px] items-center rounded-full px-9 text-[16px] font-medium transition-colors duration-500" style={{ background: acento, color: sobreAcento }}>
            Enviar
          </span>
        </div>
      </div>
    </section>
  );

  const secoes: Record<SecaoDaModa, () => ReactNode> = {
    categorias: categoriasDaLoja,
    chamada: chamadaDaLoja,
    novidades: novidadesDaLoja,
    atalhos: atalhosDaLoja,
    essenciais: essenciaisDaLoja,
    frase: fraseDaLoja,
    newsletter: newsletterDaLoja,
    // A referência só tem nota e vídeos de clientes; aqui nada é inventado.
    avaliacoes: () => null,
  };

  return (
    <div className="bg-white" style={{ width: L, fontFamily: LETRA, color: "#1A1A1A" }}>
      {topo}
      {conteudo ?? (
        <>
          {capaDaLoja()}
          {textos.variacoes.pagina.ordem.map((secao) => secoes[secao]())}
        </>
      )}
      <footer data-secao="rodape" className="text-white transition-colors duration-500" style={{ opacity: apareceu("rodape"), background: `linear-gradient(180deg, ${escuro} 0%, ${escuro} 72%, ${acento} 130%)`, fontFamily: LETRA }}>
        <div className="flex items-end justify-between border-b border-white/15 pb-10 pt-[80px]" style={{ paddingLeft: margem, paddingRight: margem }}>
          <p className="max-w-[320px] text-[16px] text-white/75">{dados.etiqueta}</p>
          <p className="text-[96px] font-light leading-none tracking-[-0.04em]">{nomeDaLoja}</p>
        </div>
        <div className="grid grid-cols-3 gap-10 py-[56px]" style={{ paddingLeft: margem, paddingRight: margem }}>
          {LINKS_DO_RODAPE.map(([titulo, links]) => (
            <div key={titulo}>
              <p className="text-[15px] uppercase tracking-[0.08em]" style={{ fontFamily: MONO }}>
                {titulo}
              </p>
              <ul className="mt-6 space-y-4 text-[16px] uppercase tracking-[0.02em] text-white/75">
                {links.map(([nome, destino]) => (
                  <li key={nome} data-ir={destino}>
                    {nome}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="py-6 text-[13px] uppercase tracking-[0.06em] text-white/80" style={{ paddingLeft: margem, paddingRight: margem, fontFamily: MONO }}>
          <span data-alvo="rodape">{txt("rodape", "© Sua marca. Todos os direitos reservados.", textos.rodape)}</span>
        </div>
      </footer>
    </div>
  );
};

export default VitrineCuidado;
