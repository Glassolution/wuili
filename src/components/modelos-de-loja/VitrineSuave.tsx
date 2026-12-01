import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Heart, Search, ShoppingCart, User, X } from "lucide-react";

import type { ItemDoPalco } from "@/lib/palcoDoSite";
import { categoriaDoProduto, fotoDaCategoria, fotoDoAtalho, type SecaoDaModa } from "@/lib/variacoesDaVitrine";
import { Foto, LINKS_DO_RODAPE, useBaseDaVitrine, useFolhaDeFontes, type PropsDaVitrine } from "./baseDaVitrine";
import { coresDoElegante, escuroComCor, LETRA_DO_SUAVE, MARCA_DO_SUAVE, preco } from "./estiloDaVitrineModa";

/**
 * Terceiro modelo de loja fitness, o "suave" (27/11/2026). O dono mandou mais uma loja de roupa
 * fitness como opção, além do esporte e do estúdio: clara, macia, cantos arredondados. Só a estrutura
 * e o desenho dela, nada de nome, foto, texto, "frete grátis", semana de desconto, combo com preço,
 * selo de desconto ou cupom:
 * - barra do aviso clara com setas e o X; topo com a marca em serifa fina, busca redonda grande,
 *   "Minha conta", favoritos e sacola com o número; menu numa segunda linha, categorias com a setinha;
 * - capa em dois painéis arredondados: à esquerda o título (negrito + fino, desencontrados) no claro;
 *   à direita a foto com o nome da linha fino no centro e "Descubra";
 * - vitrine com o título à esquerda e "Ver tudo" sublinhado à direita, cartões arredondados;
 * - três fotos altas lado a lado com o nome fino no centro e "Descubra";
 * - bloco da chamada: foto grande arredondada com texto, e ao lado o título, a frase e duas peças;
 * - segunda vitrine, "Sobre a marca" alinhado à esquerda, newsletter numa faixa escura e rodapé claro.
 */

/** Fundo da página (cinza bem claro, quente). */
const FUNDO = "#F6F6F6";
const TINTA = "#1A1A1A";

type Peca = { item: ItemDoPalco; i: number };

const VitrineSuave = (props: PropsDaVitrine) => {
  const { dados, largura: L, conteudo, contagem, montagem, t } = props;
  useFolhaDeFontes(
    "velo-fontes-suave",
    "https://fonts.googleapis.com/css2?family=Montserrat:wght@300;400;500;600;700&family=Cormorant+Garamond:wght@400;500&display=swap",
  );
  const { textos, p, comecou, txt, apareceu, naFonteDaMarca, marca, itens, tituloDaCapa } = useBaseDaVitrine(props);
  const LETRA = naFonteDaMarca(LETRA_DO_SUAVE);
  const margem = Math.round(L * 0.078);
  // Cores da pessoa: a segunda (clara) no aviso, no painel da capa e nos botões; a principal escurece a faixa da newsletter.
  const comCor = p("cores") > 0.5;
  const painel = comCor ? coresDoElegante(dados.destaque, dados.fundo).painel : "#E4DFD7";
  const faixa = comCor ? escuroComCor(dados.destaque, 0.18) : "#2F2F2F";
  const nomeDaLoja = comecou("marca.nome") ? dados.nome : "Sua marca";
  const terminou = t >= montagem.duracao;
  const fotosDaLoja = { ...dados, itens };
  const capa = p("capa.imagem");
  const destinoDoAtalho = (i: number) => {
    const atalho = textos.atalhos[i];
    return atalho.legenda === "Fale com a gente" ? "contato" : textos.categorias.includes(atalho.titulo) ? `catalogo:${atalho.titulo}` : "catalogo";
  };
  const [paginas, setPaginas] = useState<Record<string, number>>({});

  /* ----- Topo: aviso claro, marca, busca redonda, conta, favoritos e sacola; menu embaixo ----- */
  const topo = (
    <div data-secao="topo" className="relative z-10" style={{ opacity: apareceu("topo"), fontFamily: LETRA }}>
      <div className="relative flex h-[44px] items-center justify-center gap-24 text-[15px] text-[#2A2A2A] transition-colors duration-500" style={{ background: painel }}>
        <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={1.6} />
        <span data-alvo="aviso" className="font-medium">
          {txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}
        </span>
        <ChevronRight className="h-[18px] w-[18px]" strokeWidth={1.6} />
        <X className="absolute right-6 h-[18px] w-[18px]" strokeWidth={1.6} />
      </div>
      <header data-alvo="topo" className="grid h-[118px] grid-cols-[auto_1fr_auto] items-center gap-14 bg-[#F3F3F3]" style={{ paddingLeft: margem * 0.45, paddingRight: margem * 0.45 }}>
        {marca(
          TINTA,
          false,
          (nome) => (
            <span className="block max-w-[260px] text-[34px] uppercase leading-[0.95] tracking-[0.04em]" style={{ fontFamily: naFonteDaMarca(MARCA_DO_SUAVE) }}>
              {nome}
            </span>
          ),
          52,
        )}
        <div data-ir="busca" className="flex h-[60px] items-center gap-4 rounded-full bg-white px-6 text-[18px] text-[#8A8A8A]">
          <Search className="h-[22px] w-[22px] text-[#333]" strokeWidth={1.7} />
          Buscar produtos
        </div>
        <div className="flex items-center gap-10 text-[#1A1A1A]">
          <span data-ir="conta" className="flex flex-col items-center gap-1 text-[16px]">
            <User className="h-[28px] w-[28px]" strokeWidth={1.6} />
            Minha conta
          </span>
          <span data-ir="favoritos" className="relative">
            <Heart className="h-[32px] w-[32px]" strokeWidth={1.5} />
            <span className="absolute -right-2 -top-2 grid h-[20px] min-w-[20px] place-items-center rounded-full px-1 text-[11px] text-[#555] transition-colors duration-500" style={{ background: painel }}>
              {contagem?.favoritos ?? 0}
            </span>
          </span>
          <span data-ir="sacola" className="flex items-center gap-3">
            <span className="relative">
              <ShoppingCart className="h-[32px] w-[32px]" strokeWidth={1.5} />
              <span className="absolute -right-2 -top-2 grid h-[20px] min-w-[20px] place-items-center rounded-full px-1 text-[11px] text-[#555] transition-colors duration-500" style={{ background: painel }}>
                {contagem?.sacola ?? 0}
              </span>
            </span>
            <span className="text-[16px] font-medium">Sacola</span>
          </span>
        </div>
      </header>
      <nav className="flex h-[78px] items-center gap-[44px] overflow-hidden bg-[#F8F8F8] text-[20px] font-medium text-[#1A1A1A]" style={{ paddingLeft: margem * 0.45, paddingRight: margem * 0.45 }}>
        {dados.menu.slice(0, 8).map((item, i) => (
          <span key={i} data-alvo={`menu-${i}`} className="flex items-center gap-1.5 whitespace-nowrap">
            {txt(`menu.${i}`, i === 0 ? "Início" : "Categoria", item)}
            {textos.categorias.includes(item) && <ChevronDown className="h-[18px] w-[18px]" strokeWidth={1.8} />}
          </span>
        ))}
      </nav>
    </div>
  );

  /** Link sublinhado ("Ver tudo", "Veja mais"). */
  const link = (texto: ReactNode, ir: string, alvo?: string) => (
    <span data-alvo={alvo} data-ir={ir} className="text-[20px] font-semibold text-[#1A1A1A] underline decoration-[1.5px] underline-offset-[6px]">
      {texto}
    </span>
  );

  /* ----- Capa: dois painéis arredondados, título no claro e a foto com o nome da linha ----- */
  const alturaDaCapa = Math.round(Math.min(Math.max(L * 0.45, 520), 900));
  const capaDaLoja = () => {
    const { texto, digitando } = tituloDaCapa();
    const pronto = comecou("capa.titulo");
    const [l1, l2] = textos.capaLinhas;
    const linhas = pronto ? [texto.slice(0, l1.length), texto.slice(l1.length + 1)] : ["Título da", "coleção"];
    const meia = L / 2;
    const tamanho = Math.round(Math.min(L * 0.052, (meia * 0.7) / (Math.max(l1.length, l2.length, 5) * 0.62)));
    const cursor = <span className="ml-1 inline-block h-[0.8em] w-[3px] animate-pulse bg-[#1A1A1A] align-[-0.06em]" />;
    const atalho = textos.atalhos[0];
    return (
      <section data-secao="capa" className="grid grid-cols-2 gap-[8px]" style={{ height: alturaDaCapa, opacity: apareceu("capa"), fontFamily: LETRA }}>
        <div className="flex flex-col items-center justify-center rounded-b-[12px] px-12 text-[#111] transition-colors duration-500" style={{ background: painel }}>
          <p data-alvo="capa-etiqueta" className="mb-6 text-[15px] font-medium uppercase tracking-[0.3em] text-[#3A3A3A]">
            {txt("capa.etiqueta", "Coleção", textos.capaEtiqueta)}
          </p>
          <h1 data-alvo="capa-titulo" className="uppercase" style={{ fontSize: tamanho, lineHeight: 1.02 }}>
            {/* 1ª linha em negrito um pouco à esquerda; 2ª fina, empurrada para a direita. */}
            <span className="block whitespace-nowrap font-bold tracking-[-0.01em]" style={{ transform: `translateX(-${Math.round(tamanho * 0.5)}px)` }}>
              {linhas[0]}
              {digitando && !linhas[1] && cursor}
            </span>
            <span className="block whitespace-nowrap font-normal" style={{ transform: `translateX(${Math.round(tamanho * 0.5)}px)` }}>
              {linhas[1] || " "}
              {digitando && linhas[1] && cursor}
            </span>
          </h1>
          <p data-alvo="capa-texto" className="mt-10 max-w-[80%] text-center text-[21px] uppercase leading-[1.4] tracking-[0.01em] text-[#222]" style={{ textWrap: "balance" }}>
            {txt("capa.texto", "Uma frase curta sobre a loja.", textos.capaTexto)}
          </p>
        </div>
        <div data-alvo="capa-foto" data-ir={destinoDoAtalho(0)} className="relative overflow-hidden rounded-b-[12px] bg-[#CFC9C0]">
          <Foto src={dados.capa} mostrar={capa} claro className="inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-black/[0.2]" style={{ opacity: capa }} />
          <div className="absolute inset-x-8 top-1/2 flex -translate-y-1/2 flex-col items-center text-center text-white" style={{ textShadow: "0 1px 16px rgba(0,0,0,0.25)" }}>
            <p className="text-[56px] font-light uppercase leading-none tracking-[0.05em]">{atalho.titulo}</p>
            <span data-alvo="capa-botao" className="mt-6 text-[19px] font-semibold uppercase tracking-[0.06em]">
              {txt("capa.botao", "Botão", textos.botao)} ›
            </span>
          </div>
        </div>
      </section>
    );
  };

  /* ----- Peças: foto arredondada, botão claro ao passar o mouse, nome e preço no centro ----- */
  const cartao = ({ item, i }: Peca, comAlvo: boolean) => {
    const foto = p(`produto.${i}`);
    const valor = item.preco != null && p(`preco.${i}`) > 0 ? preco.format(item.preco) : "";
    return (
      <div key={i} data-ir={`produto:${i}`} className="group min-w-0 text-center" style={{ fontFamily: LETRA }}>
        <div data-alvo={comAlvo ? `produto-${i}` : undefined} className="relative aspect-[3/4] overflow-hidden rounded-[10px] bg-[#E9E7E3]">
          {item.imagem ? (
            <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.03]">
              <Foto src={item.imagem} mostrar={foto} className="inset-0 h-full w-full object-cover" />
            </span>
          ) : (
            foto > 0.5 && (
              <span className="absolute inset-0 grid place-items-center text-black/25">
                <ShoppingCart className="h-10 w-10" strokeWidth={1.2} />
              </span>
            )
          )}
          <span className="absolute inset-x-5 bottom-5 flex h-[54px] items-center justify-center rounded-full text-[18px] font-medium text-[#1A1A1A] opacity-0 transition-opacity group-hover:opacity-100" style={{ background: painel }}>
            Ver peça
          </span>
        </div>
        <p className="mt-4 line-clamp-1 text-[19px] font-medium text-[#1A1A1A]">{foto > 0 ? item.titulo : "Nome do produto"}</p>
        <p data-alvo={comAlvo ? `preco-${i}` : undefined} className="mt-2 text-[16px] font-semibold text-[#1A1A1A]">
          {valor || " "}
        </p>
      </div>
    );
  };

  /** Loja ainda sem peças: uma linha só, sem quadros vazios. */
  const semPecas = (
    <div className="mt-10 flex h-[120px] items-center justify-center rounded-[10px] bg-white text-[16px] text-[#7A7A7A]" style={{ fontFamily: LETRA }}>
      As peças da loja aparecem aqui. Adicione no editor.
    </div>
  );

  /** Vitrine: título à esquerda, "Ver tudo" à direita, 4 peças por vez (setas quando há mais). */
  const vitrine = (chave: "novidades" | "essenciais", titulo: ReactNode, alvo: string, lista: Peca[], comAlvo: (i: number) => boolean) => {
    const total = Math.ceil(lista.length / 4);
    const pagina = Math.min(paginas[chave] ?? 0, Math.max(0, total - 1));
    return (
      <section key={chave} data-secao={chave} className="pt-[84px]" style={{ opacity: apareceu(chave), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
        <div className="flex items-end justify-between">
          <h2 data-alvo={alvo} className="text-[44px] font-semibold leading-none tracking-[-0.015em] text-[#1A1A1A]">
            {titulo}
          </h2>
          {link("Ver tudo", "catalogo")}
        </div>
        {lista.length === 0 ? (
          semPecas
        ) : (
          <div className="relative mt-12">
            <div className="grid grid-cols-4 gap-[14px]">{lista.slice(pagina * 4, pagina * 4 + 4).map((peca) => cartao(peca, comAlvo(peca.i)))}</div>
            {total > 1 &&
              ([-1, 1] as const).map((passo) => (
                <button
                  key={passo}
                  type="button"
                  aria-label={passo < 0 ? "Peças anteriores" : "Próximas peças"}
                  onClick={() => setPaginas((x) => ({ ...x, [chave]: (pagina + passo + total) % total }))}
                  className="absolute top-[36%] grid h-[48px] w-[48px] place-items-center rounded-full bg-white text-[#1A1A1A] shadow-[0_2px_12px_rgba(0,0,0,0.12)]"
                  style={{ [passo < 0 ? "left" : "right"]: -24 }}
                >
                  {passo < 0 ? <ChevronLeft className="h-6 w-6" strokeWidth={1.6} /> : <ChevronRight className="h-6 w-6" strokeWidth={1.6} />}
                </button>
              ))}
          </div>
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

  /* ----- Três fotos altas lado a lado: o nome fino no centro e "Descubra" ----- */
  const atalhosDaLoja = () => (
    <section key="atalhos" data-secao="atalhos" className="grid grid-cols-3 gap-[8px] px-[6px] pt-[84px]" style={{ opacity: apareceu("atalhos"), fontFamily: LETRA }}>
      {[0, 1, 2].map((i) => {
        const atalho = textos.atalhos[i];
        const pronto = p(`destaque.${i}`);
        const foto = fotoDoAtalho(fotosDaLoja, i);
        return (
          <div key={i} data-alvo={`destaque-${i}`} data-ir={destinoDoAtalho(i)} className="group relative aspect-[2/3.1] overflow-hidden rounded-[10px] bg-[#CFC9C0]">
            <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.03]">
              <Foto src={foto.src} mostrar={pronto} claro className="inset-0 h-full w-full object-cover" />
            </span>
            <div className="absolute inset-0 bg-black/[0.18]" style={{ opacity: pronto }} />
            <div className="absolute inset-x-6 top-1/2 flex -translate-y-1/2 flex-col items-center text-center text-white" style={{ opacity: pronto > 0.3 ? 1 : 0.4, textShadow: "0 1px 16px rgba(0,0,0,0.25)" }}>
              <p className="text-[40px] font-light uppercase leading-none tracking-[0.05em]">{atalho.titulo}</p>
              <p className="mt-6 text-[18px] font-semibold uppercase tracking-[0.06em]">{atalho.legenda} ›</p>
            </div>
          </div>
        );
      })}
    </section>
  );

  /* ----- Chamada: foto grande arredondada com texto e, ao lado, o título, a frase e duas peças ----- */
  const chamadaDaLoja = () => {
    const categoria = textos.categorias[0] ?? null;
    // Foto da 1ª categoria (peça ou gerada, já enquadrada para retrato); sem ela, a capa, que é larga (16:9)
    // e tem a pessoa de um lado: num quadrado ela saía cortada no meio, com o texto em cima do corte.
    const fotoDaLinha = categoria ? fotoDaCategoria(fotosDaLoja, categoria) : null;
    const larga = !fotoDaLinha?.src;
    const foto = larga ? dados.capa : fotoDaLinha.src;
    const pessoaAEsquerda = textos.variacoes.lado === "esquerda";
    const daCategoria = itens.map((item, i) => ({ item, i })).filter(({ item }) => categoria && (item.categoria || categoriaDoProduto(item.titulo)) === categoria);
    const duas = (daCategoria.length > 0 ? daCategoria : itens.map((item, i) => ({ item, i }))).slice(0, 2);
    const mostrar = comecou("chamada.titulo") || terminou ? 1 : 0;
    return (
      <section key="chamada" data-secao="chamada" className="grid grid-cols-2 items-center gap-[42px] pt-[96px]" style={{ opacity: apareceu("chamada"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
        <div data-ir={categoria ? `catalogo:${categoria}` : "catalogo"} className={`relative overflow-hidden rounded-[12px] bg-[#CFC9C0] ${larga ? "aspect-[4/3]" : "aspect-square"}`}>
          {/* Foto larga: quadro 4:3, corte puxado para o lado da pessoa e o texto no lado livre. */}
          <Foto src={foto} mostrar={mostrar} claro className="inset-0 h-full w-full object-cover" style={larga ? { objectPosition: pessoaAEsquerda ? "0% 50%" : "100% 50%" } : undefined} />
          <div className="absolute inset-0 bg-black/[0.24]" style={{ opacity: mostrar }} />
          <div
            className={`absolute top-1/2 flex -translate-y-1/2 flex-col text-white ${larga ? (pessoaAEsquerda ? "right-[7%] items-end text-right" : "left-[7%] items-start text-left") : "inset-x-8 items-center text-center"}`}
            style={{ width: larga ? "44%" : undefined, textShadow: "0 1px 16px rgba(0,0,0,0.25)" }}
          >
            <p className="font-light uppercase leading-none tracking-[0.3em]" style={{ fontSize: larga ? 20 : 30 }}>
              {nomeDaLoja}
            </p>
            <p className="mt-4 font-light uppercase leading-none" style={{ fontSize: larga ? 44 : 60 }}>
              {categoria ?? "Coleção"}
            </p>
          </div>
        </div>
        <div>
          <p data-alvo="chamada-titulo" className="text-[44px] font-semibold leading-[1.05] tracking-[-0.015em] text-[#1A1A1A]">
            {txt("chamada.titulo", "Título da chamada", textos.chamadaTitulo)}
          </p>
          <p data-alvo="chamada-texto" className="mt-5 text-[20px] leading-[1.5] text-[#5A5A5A]">
            {txt("chamada.texto", "Uma frase curta sobre a loja.", textos.chamadaTexto)}
          </p>
          {duas.length > 0 && <div className="mt-10 grid grid-cols-2 gap-[28px]">{duas.map((peca) => cartao(peca, false))}</div>}
          <div className="mt-10 text-right">{link(txt("chamada.botao", "Botão", textos.chamadaBotao), categoria ? `catalogo:${categoria}` : "catalogo", "chamada-botao")}</div>
        </div>
      </section>
    );
  };

  /* ----- Sobre a marca: título em caixa alta à esquerda, a frase e "Veja mais" ----- */
  const fraseDaLoja = () => (
    <section key="frase" data-secao="frase" className="py-[110px]" style={{ opacity: apareceu("frase"), paddingLeft: Math.round(L * 0.14), paddingRight: Math.round(L * 0.14), fontFamily: LETRA }}>
      <p className="text-[40px] font-semibold uppercase leading-none tracking-[-0.02em] text-[#1A1A1A]">Sobre a {nomeDaLoja}</p>
      <p data-alvo="frase" className="mt-12 max-w-[1100px] text-[18px] font-semibold leading-[1.6] text-[#1A1A1A]">
        {txt("frase", "Uma frase que diz quem é a sua marca e chama para a loja.", textos.frase)}
      </p>
      <div className="mt-10">{link(txt("frase.botao", "Botão", dados.botao), "sobre", "frase-botao")}</div>
    </section>
  );

  /* ----- Newsletter: faixa escura, título à esquerda, campo redondo e botão claro ----- */
  const newsletterDaLoja = () => (
    <section key="newsletter" data-secao="newsletter" className="flex items-center justify-center gap-16 py-[66px] text-white transition-colors duration-500" style={{ opacity: apareceu("newsletter"), background: faixa, fontFamily: LETRA }}>
      <p className="max-w-[300px] text-center text-[40px] font-semibold leading-[1.15] tracking-[-0.015em]">Assine a newsletter</p>
      <div>
        <div className="flex gap-4">
          <span className="flex h-[68px] w-[300px] items-center rounded-full border border-white/70 px-7 text-[18px] text-white/60">Seu e-mail</span>
          <span className="flex h-[68px] w-[240px] items-center justify-center rounded-full text-[20px] font-semibold text-[#1A1A1A] transition-colors duration-500" style={{ background: painel }}>
            Enviar
          </span>
        </div>
        <p data-alvo="newsletter" className="mt-4 text-center text-[16px] text-white/85">
          {txt("newsletter", "Receba as novidades", textos.newsletter)}
        </p>
      </div>
    </section>
  );

  const secoes: Record<SecaoDaModa, () => ReactNode> = {
    novidades: novidadesDaLoja,
    atalhos: atalhosDaLoja,
    chamada: chamadaDaLoja,
    essenciais: essenciaisDaLoja,
    frase: fraseDaLoja,
    newsletter: newsletterDaLoja,
    // A referência não tem retratos de categoria nem avaliações na página inicial.
    categorias: () => null,
    avaliacoes: () => null,
  };

  return (
    <div style={{ width: L, fontFamily: LETRA, background: FUNDO, color: TINTA }}>
      {topo}
      {conteudo ?? (
        <>
          {capaDaLoja()}
          {textos.variacoes.pagina.ordem.map((secao) => secoes[secao]())}
        </>
      )}
      <footer data-secao="rodape" className="text-[#1A1A1A]" style={{ opacity: apareceu("rodape"), fontFamily: LETRA, background: FUNDO }}>
        <div className="grid grid-cols-3 gap-10 py-[84px]" style={{ paddingLeft: Math.round(margem * 0.45), paddingRight: Math.round(margem * 0.45) }}>
          {LINKS_DO_RODAPE.map(([titulo, links]) => (
            <div key={titulo}>
              <p className="text-[22px] font-medium">{titulo}</p>
              <ul className="mt-8 space-y-6 text-[20px] text-[#2A2A2A]">
                {links.map(([nome, destino]) => (
                  <li key={nome} data-ir={destino}>
                    {nome}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-black/10 py-6 text-center text-[13.5px] text-[#6A6A6A]">
          <span className="font-semibold uppercase tracking-[0.08em] text-[#1A1A1A]">{nomeDaLoja}</span>
          <span className="mx-2">·</span>
          <span data-alvo="rodape">{txt("rodape", "© Sua marca. Todos os direitos reservados.", textos.rodape)}</span>
        </div>
      </footer>
    </div>
  );
};

export default VitrineSuave;
