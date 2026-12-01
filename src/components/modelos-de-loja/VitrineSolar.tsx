import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Heart, Search, ShoppingBag, Star, User } from "lucide-react";

import type { ItemDoPalco } from "@/lib/palcoDoSite";
import { fotoDaCategoria, fotoDoAtalho, type SecaoDaModa } from "@/lib/variacoesDaVitrine";
import { useTomDaFoto } from "@/hooks/useTomDaFoto";
import { Foto, LINKS_DO_RODAPE, useBaseDaVitrine, useFolhaDeFontes, type PropsDaVitrine } from "./baseDaVitrine";
import { coresDoElegante, escuroComCor, LETRA_DO_SOLAR, preco, textoSobre, TITULO_DO_SOLAR } from "./estiloDaVitrineModa";

/**
 * Quarto modelo de loja fitness, o "solar" (27/11/2026). Mais uma loja fitness que o dono mandou
 * como opção: alegre, de verão, letra redonda, títulos grandes centralizados e as peças de ponta
 * a ponta. Só a estrutura e o desenho dela, nada de nome, foto, texto, selo de desconto, "Pix",
 * parcelamento, prazo de entrega, troca, aplicativo ou avaliação inventada:
 * - barra do aviso branca com setas; topo branco com o menu em caixa alta espaçada e "Entrar";
 * - capa em carrossel de foto cheia: título fino grande num tom claro da cor da loja, a etiqueta
 *   espaçada, a frase e um botão redondo claro; setas redondas e tracinhos embaixo;
 * - vitrines com o título grande em caixa alta no centro, setas redondas dos lados, "Ver tudo"
 *   sublinhado, quatro peças de ponta a ponta com o coração e a sacolinha redonda na cor da loja,
 *   e a barrinha de progresso embaixo;
 * - faixa clara com o nome da loja bem apagado no fundo, o título à esquerda, a foto no meio e,
 *   à direita, a frase com o botão escuro;
 * - foto larga de ponta a ponta com um nome espaçado de um lado e a frase com botão branco do outro;
 * - três fotos altas de ponta a ponta; avaliações (só as reais; sem elas, o aviso); newsletter e rodapé.
 */

const TINTA = "#1A1A1A";
/** Títulos das vitrines (cinza bem escuro, como a referência). */
const TITULO_CINZA = "#3A3A3A";

type Peca = { item: ItemDoPalco; i: number };

/** Clareia a cor da pessoa (título e botão da capa, que ficam sobre a foto). */
function clarear(hex: string, quanto: number) {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  if (Number.isNaN(n)) return "#F6E7B0";
  const cor = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * quanto));
  return `#${cor.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const VitrineSolar = (props: PropsDaVitrine) => {
  const { dados, largura: L, conteudo, contagem, montagem, t } = props;
  useFolhaDeFontes(
    "velo-fontes-solar",
    "https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&family=Tenor+Sans&display=swap",
  );
  const { textos, p, comecou, txt, apareceu, naFonteDaMarca, marca, itens, tituloDaCapa } = useBaseDaVitrine(props);
  const LETRA = naFonteDaMarca(LETRA_DO_SOLAR);
  const TITULO = naFonteDaMarca(TITULO_DO_SOLAR);
  const margem = Math.round(L * 0.058);
  // Cores da pessoa (depois da etapa de cores): a principal na sacolinha, no título claro da capa e no
  // botão escuro; a segunda (clara) na faixa da chamada e no fundo das fotos de peça.
  const comCor = p("cores") > 0.5;
  const cor = comCor ? dados.destaque : "#F07A5A";
  const sobreCor = textoSobre(cor);
  const claroDaCapa = comCor ? clarear(dados.destaque, 0.62) : "#F6E7B0";
  const daPessoa = coresDoElegante(dados.destaque, dados.fundo);
  const painel = comCor ? daPessoa.painel : "#ECEAE8";
  const fundoDaPeca = comCor ? daPessoa.estudio : "#ECE7E0";
  const botaoEscuro = comCor ? escuroComCor(dados.destaque, 0.45) : "#5A1424";
  const nomeDaLoja = comecou("marca.nome") ? dados.nome : "Sua marca";
  const terminou = t >= montagem.duracao;
  const fotosDaLoja = { ...dados, itens };
  const capa = p("capa.imagem");
  // Onde a pessoa está na capa (o mesmo lado pedido à IA): de um lado, ou uma em cada ponta com o texto no meio.
  const pessoaAEsquerda = textos.variacoes.lado === "esquerda";
  const nasPontas = textos.variacoes.lado === "pontas";
  // Foto clara (estúdio bege, praia) no lugar do texto: letra escura, como a referência; escura: letra clara.
  const capaClara = useTomDaFoto(dados.capa, nasPontas ? "centro" : pessoaAEsquerda) === "clara" && capa > 0.5;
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

  /* ----- Topo: aviso branco com setas; marca, menu espaçado em caixa alta e os ícones ----- */
  const contador = (icone: ReactNode, quantos: number) => (
    <span className="relative">
      {icone}
      {quantos > 0 && (
        <span className="absolute -right-2 -top-2 grid h-[19px] min-w-[19px] place-items-center rounded-full px-1 text-[11px] font-semibold transition-colors duration-500" style={{ background: cor, color: sobreCor }}>
          {quantos}
        </span>
      )}
    </span>
  );
  const topo = (
    <div data-secao="topo" className="relative z-10 bg-white" style={{ opacity: apareceu("topo"), fontFamily: LETRA }}>
      <div className="flex h-[58px] items-center justify-between border-b border-black/[0.06] text-[18px] text-[#1A1A1A]" style={{ paddingLeft: margem * 1.4, paddingRight: margem * 1.4 }}>
        <ChevronLeft className="h-[22px] w-[22px]" strokeWidth={1.6} />
        <span data-alvo="aviso">{txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}</span>
        <ChevronRight className="h-[22px] w-[22px]" strokeWidth={1.6} />
      </div>
      <header data-alvo="topo" className="flex h-[104px] items-center gap-12" style={{ paddingLeft: margem, paddingRight: margem }}>
        {marca(
          TINTA,
          false,
          (nome) => (
            <span className="block max-w-[240px] text-[30px] font-semibold lowercase leading-[0.9] tracking-[-0.02em]">{nome}</span>
          ),
          48,
        )}
        {/* Menu que cabe na largura (sem cortar a palavra na ponta): até 6 itens, letra pela largura. */}
        <nav className="flex min-w-0 flex-1 flex-wrap items-center justify-center overflow-hidden font-semibold uppercase text-[#1A1A1A]" style={{ height: 30, columnGap: Math.round(L * 0.02), fontSize: L < 1440 ? 15 : 17, letterSpacing: "0.1em" }}>
          {dados.menu.slice(0, 6).map((item, i) => (
            <span key={i} data-alvo={`menu-${i}`} className="whitespace-nowrap">
              {txt(`menu.${i}`, i === 0 ? "Início" : "Categoria", item)}
            </span>
          ))}
        </nav>
        <div className="flex items-center gap-8 text-[#1A1A1A]">
          <Search data-ir="busca" className="h-[26px] w-[26px]" strokeWidth={1.6} />
          <span data-ir="favoritos">{contador(<Heart className="h-[27px] w-[27px]" strokeWidth={1.6} />, contagem?.favoritos ?? 0)}</span>
          <span data-ir="conta" className="flex items-center gap-2.5 text-[20px]">
            <User className="h-[26px] w-[26px]" strokeWidth={1.6} />
            Entrar
          </span>
          <span data-ir="sacola">{contador(<ShoppingBag className="h-[27px] w-[27px]" strokeWidth={1.6} />, contagem?.sacola ?? 0)}</span>
        </div>
      </header>
    </div>
  );

  /** Seta redonda clarinha (vitrines e capa). */
  const seta = (passo: -1 | 1, aoClicar: () => void, rotulo: string, escura = false) => (
    <button
      type="button"
      aria-label={rotulo}
      onClick={aoClicar}
      className={`grid h-[56px] w-[56px] place-items-center rounded-full ${escura ? "bg-black/25 text-white" : "bg-[#EFEFEF] text-[#9A9A9A]"}`}
    >
      {passo < 0 ? <ChevronLeft className="h-6 w-6" strokeWidth={1.8} /> : <ChevronRight className="h-6 w-6" strokeWidth={1.8} />}
    </button>
  );

  /** Botão redondo (pílula). */
  const pilula = (texto: ReactNode, { fundo, letra, alvo, ir, seta: comSeta = false }: { fundo: string; letra: string; alvo?: string; ir: string; seta?: boolean }) => (
    <span data-alvo={alvo} data-ir={ir} className="inline-flex h-[64px] items-center gap-4 rounded-[18px] px-9 text-[23px] font-medium transition-colors duration-500" style={{ background: fundo, color: letra }}>
      {texto}
      {comSeta && <ChevronDown className="h-6 w-6" strokeWidth={1.8} />}
    </span>
  );

  /* ----- Capa: foto cheia em carrossel, texto do lado livre, título fino num tom claro da cor ----- */
  const alturaDaCapa = Math.round(Math.min(Math.max(L * 0.39, 520), 840));
  const capaDaLoja = () => {
    const { texto, digitando } = tituloDaCapa();
    const pronto = comecou("capa.titulo");
    const [l1, l2] = textos.capaLinhas;
    const linhas = pronto ? [texto.slice(0, l1.length), texto.slice(l1.length + 1)] : ["Título da", "coleção"];
    const qual = slides[atual];
    const tamanho = Math.round(Math.min(L * 0.068, (L * 0.4) / (Math.max(l1.length, l2.length, 4) * 0.62)));
    // Na capa clara: título no escuro da cor da loja, texto cinza-escuro e botão na cor; sem sombra.
    const clara = capaClara && qual === 0;
    const corDoTitulo = clara ? botaoEscuro : claroDaCapa;
    const cursor = <span className="ml-1 inline-block h-[0.8em] w-[3px] animate-pulse align-[-0.06em]" style={{ background: corDoTitulo }} />;
    const tom = clara ? "255,255,255" : "0,0,0";
    const forca = clara ? 0.35 : 0.5;
    const sombra = nasPontas
      ? `radial-gradient(ellipse 45% 70% at 50% 50%, rgba(${tom},${forca}), rgba(${tom},0))`
      : `linear-gradient(${pessoaAEsquerda ? 270 : 90}deg, rgba(${tom},${forca}), rgba(${tom},0) 62%)`;
    const botao = clara ? { fundo: cor, letra: sobreCor } : { fundo: claroDaCapa, letra: "#4A4030" };
    return (
      <section data-secao="capa" className="relative overflow-hidden bg-[#3A3A3A]" style={{ height: alturaDaCapa, opacity: apareceu("capa"), fontFamily: LETRA }}>
        <div data-alvo="capa-foto" className="absolute inset-0">
          {slides.map((q, k) => {
            const foto = q === 0 ? dados.capa : fotoDoAtalho(fotosDaLoja, q).src;
            return (
              <div key={q} className="absolute inset-0 transition-opacity duration-700" style={{ opacity: k === atual ? 1 : 0 }}>
                <Foto src={foto} mostrar={q === 0 ? capa : 1} claro className="inset-0 h-full w-full object-cover" />
              </div>
            );
          })}
          <div className="absolute inset-0" style={{ background: sombra, opacity: capa }} />
        </div>
        <div
          className={`absolute top-1/2 flex -translate-y-1/2 flex-col ${clara ? "text-[#2E2E2E]" : "text-white"} ${nasPontas ? "left-1/2 w-[40%] -translate-x-1/2 items-center text-center" : pessoaAEsquerda ? "right-[8%] w-[44%] items-end text-right" : "left-[8%] w-[44%] items-start text-left"}`}
          style={{ textShadow: clara ? "none" : "0 1px 18px rgba(0,0,0,0.25)" }}
        >
          {qual === 0 ? (
            <>
              <h1 data-alvo="capa-titulo" className="uppercase transition-colors duration-500" style={{ fontFamily: TITULO, fontSize: tamanho, lineHeight: 0.98, color: corDoTitulo }}>
                <span className="block whitespace-nowrap">
                  {linhas[0]}
                  {digitando && !linhas[1] && cursor}
                </span>
                <span className="block whitespace-nowrap">
                  {linhas[1] || " "}
                  {digitando && linhas[1] && cursor}
                </span>
              </h1>
              <p data-alvo="capa-etiqueta" className="mt-6 text-[22px] font-semibold uppercase tracking-[0.55em]">
                {txt("capa.etiqueta", "Coleção", textos.capaEtiqueta)}
              </p>
              <p data-alvo="capa-texto" className="mt-7 max-w-[92%] text-[24px] font-light leading-[1.4]" style={{ textWrap: "balance" }}>
                {txt("capa.texto", "Uma frase curta sobre a loja.", textos.capaTexto)}
              </p>
              <div className="mt-10" style={{ textShadow: "none" }}>
                {pilula(txt("capa.botao", "Botão", textos.botao), { ...botao, alvo: "capa-botao", ir: "catalogo", seta: true })}
              </div>
            </>
          ) : (
            <>
              <p className="text-[22px] font-semibold uppercase tracking-[0.55em]">{nomeDaLoja}</p>
              <p className="mt-5 whitespace-nowrap uppercase" style={{ fontFamily: TITULO, color: claroDaCapa, fontSize: Math.round(Math.min(L * 0.068, (L * 0.4) / (Math.max(textos.atalhos[qual].titulo.length, 4) * 0.62))), lineHeight: 0.98 }}>
                {textos.atalhos[qual].titulo}
              </p>
              <div className="mt-10" style={{ textShadow: "none" }}>
                {pilula(textos.atalhos[qual].legenda, { ...botao, ir: destinoDoAtalho(qual), seta: true })}
              </div>
            </>
          )}
        </div>
        {slides.length > 1 && (
          <>
            <div className="absolute left-[3%] top-1/2 -translate-y-1/2">{seta(-1, () => setSlide((s) => (s % slides.length) + slides.length - 1), "Foto anterior", true)}</div>
            <div className="absolute right-[3%] top-1/2 -translate-y-1/2">{seta(1, () => setSlide((s) => (s % slides.length) + slides.length + 1), "Próxima foto", true)}</div>
            <div className="absolute bottom-8 left-1/2 flex -translate-x-1/2 gap-3">
              {slides.map((q, k) => (
                <span key={q} className="h-[3px] rounded-full transition-all duration-500" style={{ width: k === atual ? 56 : 30, opacity: k === atual ? 1 : 0.5, background: capaClara && slides[atual] === 0 ? "#3A3A3A" : "#FFFFFF" }} />
              ))}
            </div>
          </>
        )}
      </section>
    );
  };

  /* ----- Peças: de ponta a ponta, foto no tom claro, coração e sacolinha redonda na cor da loja ----- */
  const cartao = ({ item, i }: Peca, comAlvo: boolean, novidade: boolean) => {
    const foto = p(`produto.${i}`);
    const valor = item.preco != null && p(`preco.${i}`) > 0 ? preco.format(item.preco) : "";
    return (
      <div key={i} data-ir={`produto:${i}`} className="group min-w-0" style={{ fontFamily: LETRA }}>
        <div data-alvo={comAlvo ? `produto-${i}` : undefined} className="relative aspect-[3/4.6] overflow-hidden transition-colors duration-500" style={{ background: fundoDaPeca }}>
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
          {novidade && foto > 0 && <span className="absolute left-6 top-4 text-[17px] text-[#1A1A1A]">Novidade</span>}
          <span className="absolute right-3 top-3 grid h-[50px] w-[50px] place-items-center rounded-full bg-white/45 text-white">
            <Heart className="h-[24px] w-[24px]" strokeWidth={1.6} />
          </span>
          <span className="absolute bottom-3 right-3 grid h-[54px] w-[54px] place-items-center rounded-full transition-colors duration-500" style={{ background: cor, color: sobreCor, opacity: foto }}>
            <ShoppingBag className="h-[24px] w-[24px]" strokeWidth={1.6} />
          </span>
        </div>
        <p className="mt-5 line-clamp-2 px-8 text-[19px] leading-[1.45] tracking-[0.02em] text-[#1A1A1A]">{foto > 0 ? item.titulo : "Nome do produto"}</p>
        <p data-alvo={comAlvo ? `preco-${i}` : undefined} className="mt-3 px-8 text-[20px] font-semibold text-[#1A1A1A]">
          {valor || " "}
        </p>
      </div>
    );
  };

  /** Loja ainda sem peças: uma linha só, sem quadros vazios. */
  const semPecas = (
    <div className="mx-auto mt-10 flex h-[120px] items-center justify-center bg-[#F5F5F5] text-[17px] text-[#7A7A7A]" style={{ fontFamily: LETRA, marginLeft: margem, marginRight: margem }}>
      As peças da loja aparecem aqui. Adicione no editor.
    </div>
  );

  /** Título grande em caixa alta no centro, com as setas redondas dos lados e "Ver tudo" embaixo. */
  const cabecalho = (titulo: ReactNode, alvo: string, setas: ReactNode | null, verTudo: string | null) => (
    <div className="relative px-[110px] text-center">
      <h2 data-alvo={alvo} className="text-[50px] font-bold uppercase leading-[1.05] tracking-[-0.01em]" style={{ color: TITULO_CINZA }}>
        {titulo}
      </h2>
      {verTudo && (
        <span data-ir={verTudo} className="mt-7 inline-block text-[19px] font-semibold uppercase tracking-[0.12em] text-[#1A1A1A] underline decoration-[1.5px] underline-offset-[6px]">
          Ver tudo
        </span>
      )}
      {setas}
    </div>
  );

  /** Vitrine: 4 peças de ponta a ponta; setas e barrinha de progresso quando há mais. */
  const vitrine = (chave: "novidades" | "essenciais", titulo: ReactNode, alvo: string, lista: Peca[], comAlvo: (i: number) => boolean, novidade: boolean) => {
    const total = Math.ceil(lista.length / 4);
    const pagina = Math.min(paginas[chave] ?? 0, Math.max(0, total - 1));
    const ir = (passo: number) => setPaginas((x) => ({ ...x, [chave]: (pagina + passo + total) % total }));
    const setas =
      total > 1 ? (
        <>
          <div className="absolute left-[48px] top-0">{seta(-1, () => ir(-1), "Peças anteriores")}</div>
          <div className="absolute right-[48px] top-0">{seta(1, () => ir(1), "Próximas peças")}</div>
        </>
      ) : null;
    return (
      <section key={chave} data-secao={chave} className="pt-[96px]" style={{ opacity: apareceu(chave), fontFamily: LETRA }}>
        {cabecalho(titulo, alvo, setas, "catalogo")}
        {lista.length === 0 ? (
          semPecas
        ) : (
          <>
            <div className="mt-10 grid grid-cols-4 gap-[10px] px-[6px]">{lista.slice(pagina * 4, pagina * 4 + 4).map((peca) => cartao(peca, comAlvo(peca.i), novidade))}</div>
            {total > 1 && (
              <div className="relative mx-auto mt-12 h-[4px] w-[360px] rounded-full bg-[#E2E2E2]">
                <span className="absolute inset-y-0 rounded-full bg-[#1A1A1A] transition-all duration-500" style={{ width: `${100 / total}%`, left: `${(100 / total) * pagina}%` }} />
              </div>
            )}
          </>
        )}
      </section>
    );
  };
  const novidadesDaLoja = () => vitrine("novidades", txt("secao.titulo", "Título da vitrine", textos.novidades), "secao-titulo", itens.map((item, i) => ({ item, i })), (i) => i < 4, true);
  const essenciaisDaLoja = () =>
    vitrine(
      "essenciais",
      txt("secao2.titulo", "Título da vitrine", textos.essenciais),
      "secao2-titulo",
      // Com mais de 4 peças, as próximas; com até 4, as mesmas de novo (como as lojas fazem entre vitrines).
      itens.length > 4 ? itens.slice(4, 8).map((item, k) => ({ item, i: 4 + k })) : itens.map((item, i) => ({ item, i })),
      (i) => i >= 4,
      false,
    );

  /* ----- Chamada: faixa clara com o nome apagado no fundo, título, foto no meio, frase e botão escuro ----- */
  const chamadaDaLoja = () => {
    const categoria = textos.categorias[0] ?? null;
    const fotoDaLinha = categoria ? fotoDaCategoria(fotosDaLoja, categoria) : null;
    const larga = !fotoDaLinha?.src;
    const foto = larga ? dados.capa : fotoDaLinha.src;
    const mostrar = comecou("chamada.titulo") || terminou ? 1 : 0;
    const titulo = txt("chamada.titulo", "Título da chamada", textos.chamadaTitulo);
    return (
      <section key="chamada" data-secao="chamada" className="mt-[110px]" style={{ opacity: apareceu("chamada"), fontFamily: LETRA }}>
        <div className="relative grid grid-cols-[1fr_1.15fr_1fr] items-center overflow-hidden transition-colors duration-500" style={{ background: painel, height: Math.round(Math.min(Math.max(L * 0.31, 460), 680)) }}>
          {/* O nome da loja bem grande e apagado atrás de tudo. */}
          <p aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 whitespace-nowrap text-center font-semibold uppercase leading-none text-black/[0.05]" style={{ fontSize: Math.round(L * 0.17) }}>
            {nomeDaLoja}
          </p>
          <div className="relative pl-[18%]">
            {categoria && <p className="text-[24px] uppercase tracking-[0.16em] text-[#3A3A3A]">{categoria}</p>}
            <p data-alvo="chamada-titulo" className="mt-2 text-[52px] font-bold uppercase leading-[1.02] tracking-[0.02em] transition-colors duration-500" style={{ color: botaoEscuro }}>
              {titulo}
            </p>
          </div>
          <div data-ir={categoria ? `catalogo:${categoria}` : "catalogo"} className="relative h-full overflow-hidden">
            <Foto src={foto} mostrar={mostrar} claro className="inset-0 h-full w-full object-cover" style={larga ? { objectPosition: pessoaAEsquerda || nasPontas ? "0% 50%" : "100% 50%" } : undefined} />
          </div>
          <div className="relative pl-[12%] pr-[14%]">
            <p data-alvo="chamada-texto" className="text-[24px] leading-[1.45] text-[#3A3A3A]">
              {txt("chamada.texto", "Uma frase curta sobre a loja.", textos.chamadaTexto)}
            </p>
            <div className="mt-9">
              {pilula(txt("chamada.botao", "Botão", textos.chamadaBotao), { fundo: botaoEscuro, letra: "#FFFFFF", alvo: "chamada-botao", ir: categoria ? `catalogo:${categoria}` : "catalogo" })}
            </div>
          </div>
        </div>
      </section>
    );
  };

  /* ----- Frase da marca: foto larga de ponta a ponta, nome espaçado de um lado e a frase do outro ----- */
  const fraseDaLoja = () => {
    const doAtalho = fotoDoAtalho(fotosDaLoja, 2);
    const foto = doAtalho.src && !doAtalho.produto ? doAtalho.src : dados.capa;
    const mostrar = p("frase") > 0 || terminou ? 1 : 0;
    return (
      <section key="frase" data-secao="frase" className="relative mt-[110px] overflow-hidden bg-[#4A4A4A]" style={{ height: Math.round(Math.min(Math.max(L * 0.3, 440), 640)), opacity: apareceu("frase"), fontFamily: LETRA }}>
        <Foto src={foto} mostrar={mostrar} claro className="inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgba(0,0,0,0.45), rgba(0,0,0,0.08) 42%, rgba(0,0,0,0.08) 52%, rgba(0,0,0,0.6))", opacity: mostrar }} />
        <div className="absolute left-[7%] top-1/2 max-w-[34%] -translate-y-1/2 text-white" style={{ textShadow: "0 1px 16px rgba(0,0,0,0.25)" }}>
          <p className="text-[64px] font-semibold leading-[1.05] tracking-[0.12em]">{nomeDaLoja}</p>
          <p className="mt-2 text-[48px] font-light leading-[1.05] tracking-[0.12em]">{dados.etiqueta}</p>
        </div>
        <div className="absolute right-[7%] top-1/2 flex max-w-[36%] -translate-y-1/2 flex-col items-start text-white" style={{ textShadow: "0 1px 16px rgba(0,0,0,0.25)" }}>
          <p data-alvo="frase" className="text-[34px] font-medium leading-[1.25]">
            {txt("frase", "Uma frase que diz quem é a sua marca e chama para a loja.", textos.frase)}
          </p>
          <div className="mt-8" style={{ textShadow: "none" }}>
            {pilula(txt("frase.botao", "Botão", dados.botao), { fundo: "#FFFFFF", letra: botaoEscuro, alvo: "frase-botao", ir: "sobre" })}
          </div>
        </div>
      </section>
    );
  };

  /* ----- Três fotos altas de ponta a ponta, com o nome e a seta redonda na cor da loja ----- */
  const atalhosDaLoja = () => (
    <section key="atalhos" data-secao="atalhos" className="pt-[96px]" style={{ opacity: apareceu("atalhos"), fontFamily: LETRA }}>
      {cabecalho(nomeDaLoja, "atalhos-titulo", null, null)}
      <div className="mt-10 grid grid-cols-3 gap-[6px]">
        {[0, 1, 2].map((i) => {
          const atalho = textos.atalhos[i];
          const pronto = p(`destaque.${i}`);
          const foto = fotoDoAtalho(fotosDaLoja, i);
          return (
            <div key={i} data-alvo={`destaque-${i}`} data-ir={destinoDoAtalho(i)} className="group relative aspect-[2/2.95] overflow-hidden bg-[#CFC9C0]">
              <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.03]">
                {/* A capa é larga, com a pessoa de um lado: no quadro alto, o corte vai para o lado dela. */}
                <Foto
                  src={foto.src}
                  mostrar={pronto}
                  claro
                  className="inset-0 h-full w-full object-cover"
                  style={foto.src === dados.capa ? { objectPosition: pessoaAEsquerda || nasPontas ? "8% 50%" : "85% 50%" } : undefined}
                />
              </span>
              <div className="absolute inset-x-0 bottom-0 h-[34%]" style={{ background: "linear-gradient(0deg, rgba(0,0,0,0.45), rgba(0,0,0,0))", opacity: pronto }} />
              <div className="absolute bottom-7 left-8 right-24 text-white" style={{ opacity: pronto > 0.3 ? 1 : 0.4 }}>
                <p className="text-[30px] font-semibold uppercase leading-[1.05] tracking-[0.04em]">{atalho.titulo}</p>
                <p className="mt-2 text-[18px] underline underline-offset-[5px]">{atalho.legenda}</p>
              </div>
              <span className="absolute bottom-6 right-6 grid h-[58px] w-[58px] place-items-center rounded-full transition-colors duration-500" style={{ background: cor, color: sobreCor, opacity: pronto }}>
                <ChevronRight className="h-7 w-7" strokeWidth={1.8} />
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );

  /* ----- Avaliações: só as dos clientes; sem elas, o aviso ----- */
  const avaliacoesDaLoja = () => (
    <section key="avaliacoes" data-secao="avaliacoes" className="pt-[96px]" style={{ opacity: apareceu("avaliacoes"), fontFamily: LETRA }}>
      {cabecalho("Avaliações", "avaliacoes-titulo", null, null)}
      <div data-alvo="avaliacoes" className="mx-auto mt-10 flex max-w-[760px] flex-col items-center gap-4 border border-black/[0.08] px-8 py-10 text-center">
        <div className="flex gap-1 text-[#D8D8D8]">
          {[0, 1, 2, 3, 4].map((k) => (
            <Star key={k} className="h-7 w-7 fill-current" strokeWidth={0} />
          ))}
        </div>
        <p className="text-[18px] text-[#5A5A5A]">{p("avaliacoes") > 0.5 ? "As avaliações dos seus clientes aparecem aqui depois das primeiras compras." : "Avaliações dos clientes"}</p>
      </div>
    </section>
  );

  /* ----- Newsletter: centralizada, campo e botão redondos ----- */
  const newsletterDaLoja = () => (
    <section key="newsletter" data-secao="newsletter" className="px-8 py-[110px] text-center" style={{ opacity: apareceu("newsletter"), fontFamily: LETRA }}>
      <p className="text-[34px] text-[#1A1A1A]">
        <span className="font-semibold">Assine</span> a newsletter
      </p>
      <p data-alvo="newsletter" className="mt-3 text-[19px] text-[#5A5A5A]">
        {txt("newsletter", "Receba as novidades", textos.newsletter)}
      </p>
      <div className="mt-9 flex justify-center gap-4">
        <span className="flex h-[64px] w-[420px] items-center rounded-[18px] border border-black/15 px-7 text-[18px] text-[#9A9A9A]">Seu e-mail</span>
        <span className="flex h-[64px] items-center rounded-[18px] px-10 text-[20px] font-medium transition-colors duration-500" style={{ background: cor, color: sobreCor }}>
          Enviar
        </span>
      </div>
    </section>
  );

  const secoes: Record<SecaoDaModa, () => ReactNode> = {
    novidades: novidadesDaLoja,
    chamada: chamadaDaLoja,
    essenciais: essenciaisDaLoja,
    frase: fraseDaLoja,
    atalhos: atalhosDaLoja,
    avaliacoes: avaliacoesDaLoja,
    newsletter: newsletterDaLoja,
    // A referência não tem retratos de categoria na página inicial.
    categorias: () => null,
  };

  return (
    <div className="bg-white" style={{ width: L, fontFamily: LETRA, color: TINTA }}>
      {topo}
      {conteudo ?? (
        <>
          {capaDaLoja()}
          {textos.variacoes.pagina.ordem.map((secao) => secoes[secao]())}
        </>
      )}
      <footer data-secao="rodape" className="border-t border-black/[0.08] bg-[#FAFAFA] text-[#1A1A1A]" style={{ opacity: apareceu("rodape"), fontFamily: LETRA }}>
        <div className="grid grid-cols-3 gap-10 py-[84px]" style={{ paddingLeft: margem * 1.4, paddingRight: margem * 1.4 }}>
          {LINKS_DO_RODAPE.map(([titulo, links]) => (
            <div key={titulo}>
              <p className="text-[20px] font-semibold uppercase tracking-[0.12em]">{titulo}</p>
              <ul className="mt-8 space-y-5 text-[19px] text-[#3A3A3A]">
                {links.map(([nome, destino]) => (
                  <li key={nome} data-ir={destino}>
                    {nome}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="py-6 text-center text-[14px] text-[#6A6A6A] transition-colors duration-500" style={{ background: cor, color: sobreCor }}>
          <span className="font-semibold lowercase">{nomeDaLoja}</span>
          <span className="mx-2">·</span>
          <span data-alvo="rodape">{txt("rodape", "© Sua marca. Todos os direitos reservados.", textos.rodape)}</span>
        </div>
      </footer>
    </div>
  );
};

export default VitrineSolar;
