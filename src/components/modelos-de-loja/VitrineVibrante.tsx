import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Package, Search, ShoppingBag, User } from "lucide-react";

import type { ItemDoPalco } from "@/lib/palcoDoSite";
import { fotoDaCategoria, fotoDoAtalho, type SecaoDaModa } from "@/lib/variacoesDaVitrine";
import { Foto, LINKS_DO_RODAPE, useBaseDaVitrine, useFolhaDeFontes, type PropsDaVitrine } from "./baseDaVitrine";
import { corLegivel, LETRA_DO_VIBRANTE, MARCA_DO_VIBRANTE, preco, textoSobre } from "./estiloDaVitrineModa";

/**
 * Loja de roupa comum cheia de energia, o modelo "vibrante" (27/11/2026). Estrutura e desenho de
 * uma loja de rua brasileira que o dono mandou de referência; nada de nome, foto, texto, frete
 * grátis, parcelamento, cupom ou "compre e ganhe":
 * - faixa preta fina no alto; topo branco com a marca em letra condensada, busca com borda,
 *   "Minha conta", "Meus pedidos" e a sacola; linha do menu com o último item numa pílula preta;
 * - capa de foto cheia com etiqueta, título grande e botão de contorno do lado livre;
 * - "Navegue por categorias" (uma palavra sublinhada na cor) com fotos redondas e setas;
 * - vitrine em grade de 4 colunas com etiqueta preta "Novidade" e o preço na cor da loja;
 * - segunda vitrine em carrossel; faixa cinza com foto e o título grande ao lado;
 * - três fotos com a tarja preta do nome; newsletter; a frase da marca mora no rodapé.
 */

type Peca = { item: ItemDoPalco; i: number };

const VitrineVibrante = (props: PropsDaVitrine) => {
  const { dados, largura: L, conteudo, contagem, montagem, t } = props;
  useFolhaDeFontes(
    "velo-fontes-vibrante",
    "https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&family=Oswald:wght@500;600;700&display=swap",
  );
  const { textos, p, comecou, txt, apareceu, naFonteDaMarca, marca, itens, tituloDaCapa } = useBaseDaVitrine(props);
  const LETRA = LETRA_DO_VIBRANTE;
  const MARCA = naFonteDaMarca(MARCA_DO_VIBRANTE);
  const margem = Math.round(L * 0.045);
  const comCor = p("cores") > 0.5;
  // Antes da etapa de cores, um vermelho de rua; depois, a cor da pessoa (legível no branco).
  const cor = comCor ? corLegivel(dados.destaque, false) : "#D7262E";
  const sobreCor = textoSobre(cor);
  const nomeDaLoja = comecou("marca.nome") ? dados.nome : "Sua marca";
  const terminou = t >= montagem.duracao;
  const fotosDaLoja = { ...dados, itens };
  const capa = p("capa.imagem");
  const pessoaAEsquerda = textos.variacoes.lado === "esquerda";
  const [paginaDoCarrossel, setPaginaDoCarrossel] = useState(0);
  const [inicioDasCategorias, setInicioDasCategorias] = useState(0);

  /** Título de seção: centralizado, letra pesada e um traço curto na cor embaixo. */
  const tituloDaSecao = (texto: ReactNode, alvo?: string) => (
    <div className="flex flex-col items-center">
      <h2 data-alvo={alvo} className="text-center text-[34px] font-extrabold uppercase leading-none tracking-[-0.01em] text-[#111]" style={{ fontFamily: MARCA }}>
        {texto}
      </h2>
      <span className="mt-4 block h-[4px] w-[56px] transition-colors duration-500" style={{ background: cor }} />
    </div>
  );

  /* ----- Topo ----- */
  const menu = dados.menu.slice(0, 7);
  const topo = (
    <div data-secao="topo" className="relative z-10 bg-white" style={{ opacity: apareceu("topo"), fontFamily: LETRA }}>
      <div className="flex h-[36px] items-center justify-center bg-[#111] text-[13px] font-medium uppercase tracking-[0.12em] text-white">
        <span data-alvo="aviso">{txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}</span>
      </div>
      <header data-alvo="topo" className="flex h-[96px] items-center gap-10" style={{ paddingLeft: margem, paddingRight: margem }}>
        {marca(
          "#111111",
          false,
          (nome) => (
            <span className="block max-w-[300px] truncate text-[40px] font-bold uppercase leading-none tracking-[-0.01em]" style={{ fontFamily: MARCA }}>
              {nome}
            </span>
          ),
          50,
        )}
        <div data-ir="busca" className="flex h-[50px] flex-1 items-center justify-between rounded-[4px] border-2 border-[#111] px-5 text-[15px] text-[#8A8A8A]">
          O que você procura?
          <Search className="h-5 w-5 text-[#111]" strokeWidth={2} />
        </div>
        <div className="flex items-center gap-8 text-[14px] font-semibold text-[#111]">
          <span data-ir="conta" className="flex items-center gap-2.5">
            <User className="h-6 w-6" strokeWidth={1.8} />
            <span className="leading-tight">
              Minha
              <br />
              conta
            </span>
          </span>
          <span data-ir="conta" className="flex items-center gap-2.5">
            <Package className="h-6 w-6" strokeWidth={1.8} />
            <span className="leading-tight">
              Meus
              <br />
              pedidos
            </span>
          </span>
          <span data-ir="sacola" className="relative">
            <ShoppingBag className="h-7 w-7" strokeWidth={1.8} />
            <span className="absolute -right-2.5 -top-2 grid h-[20px] min-w-[20px] place-items-center rounded-full px-1 text-[11px] font-bold transition-colors duration-500" style={{ background: cor, color: sobreCor }}>
              {contagem?.sacola ?? 0}
            </span>
          </span>
        </div>
      </header>
      <nav className="flex h-[54px] items-center justify-center gap-12 border-y border-[#E6E6E6] text-[14px] font-bold uppercase tracking-[0.04em] text-[#111]" style={{ paddingLeft: margem, paddingRight: margem }}>
        {menu.map((item, i) => {
          const ultimo = i === menu.length - 1 && menu.length > 2;
          return (
            <span
              key={i}
              data-alvo={`menu-${i}`}
             
              className={`whitespace-nowrap ${ultimo ? "rounded-full bg-[#111] px-5 py-2 text-white" : ""}`}
            >
              {txt(`menu.${i}`, i === 0 ? "Início" : "Categoria", item)}
            </span>
          );
        })}
      </nav>
    </div>
  );

  /* ----- Capa: foto cheia com o texto do lado livre ----- */
  const capaDaLoja = () => {
    const { texto, digitando } = tituloDaCapa();
    const pronto = comecou("capa.titulo");
    const [l1, l2] = textos.capaLinhas;
    const linhas = pronto ? [texto.slice(0, l1.length), texto.slice(l1.length + 1)] : ["Título da", "coleção"];
    const tamanho = Math.round(Math.min(L * 0.07, (L * 0.4) / (Math.max(l1.length, l2.length, 4) * 0.5)));
    const cursor = <span className="ml-1 inline-block h-[0.8em] w-[4px] animate-pulse bg-white align-[-0.06em]" />;
    return (
      <section data-secao="capa" className="relative overflow-hidden bg-[#2A2A2A]" style={{ height: Math.round(Math.min(Math.max(L * 0.4, 560), 820)), opacity: apareceu("capa"), fontFamily: LETRA }}>
        <div data-alvo="capa-foto" className="absolute inset-0">
          <Foto src={dados.capa} mostrar={capa} claro className="inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0" style={{ background: `linear-gradient(${pessoaAEsquerda ? 270 : 90}deg, rgba(0,0,0,0.55), rgba(0,0,0,0) 62%)`, opacity: capa }} />
        </div>
        <div className={`absolute top-1/2 flex w-[44%] -translate-y-1/2 flex-col text-white ${pessoaAEsquerda ? "right-[6%] items-end text-right" : "left-[6%] items-start text-left"}`}>
          <span data-alvo="capa-etiqueta" className="text-[17px] font-semibold uppercase tracking-[0.2em]">
            {txt("capa.etiqueta", "Coleção", textos.capaEtiqueta)}
          </span>
          <h1 data-alvo="capa-titulo" className="mt-5 font-bold uppercase" style={{ fontFamily: MARCA, fontSize: tamanho, lineHeight: 0.95 }}>
            <span className="block whitespace-nowrap">
              {linhas[0]}
              {digitando && !linhas[1] && cursor}
            </span>
            <span className="block whitespace-nowrap">
              {linhas[1] || " "}
              {digitando && linhas[1] && cursor}
            </span>
          </h1>
          <p data-alvo="capa-texto" className="mt-5 max-w-[86%] text-[20px] font-medium leading-[1.4] text-white/90">
            {txt("capa.texto", "Uma frase curta sobre a loja.", textos.capaTexto)}
          </p>
          <span data-alvo="capa-botao" data-ir="catalogo" className="mt-8 inline-flex h-[56px] items-center border-2 border-white px-10 text-[16px] font-bold uppercase tracking-[0.12em]">
            {txt("capa.botao", "Botão", textos.botao)}
          </span>
        </div>
      </section>
    );
  };

  /* ----- Categorias em fotos redondas ----- */
  const categoriasDaLoja = () => {
    const nomes = textos.categorias;
    if (nomes.length === 0) return <div key="categorias" data-secao="categorias" />;
    const porVez = 6;
    const inicio = Math.min(inicioDasCategorias, Math.max(0, nomes.length - porVez));
    const visiveis = nomes.slice(inicio, inicio + porVez);
    const seta = (lado: -1 | 1) => (
      <button
        type="button"
        aria-label={lado < 0 ? "Categorias anteriores" : "Próximas categorias"}
        onClick={() => setInicioDasCategorias(Math.min(Math.max(0, inicio + lado), Math.max(0, nomes.length - porVez)))}
        className={`grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full border-2 border-[#111] text-[#111] ${(lado < 0 ? inicio === 0 : inicio + porVez >= nomes.length) ? "opacity-25" : ""}`}
      >
        {lado < 0 ? <ChevronLeft className="h-5 w-5" strokeWidth={2.2} /> : <ChevronRight className="h-5 w-5" strokeWidth={2.2} />}
      </button>
    );
    return (
      <section key="categorias" data-secao="categorias" className="pt-[72px]" style={{ opacity: apareceu("categorias"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
        <h2 className="text-center text-[30px] font-bold uppercase text-[#111]" style={{ fontFamily: MARCA }}>
          Navegue por{" "}
          <span className="underline decoration-[5px] underline-offset-[10px] transition-colors duration-500" style={{ textDecorationColor: cor }}>
            categorias
          </span>
        </h2>
        <div className="mt-12 flex items-center gap-8">
          {seta(-1)}
          <div className="grid flex-1 gap-8" style={{ gridTemplateColumns: `repeat(${Math.max(4, visiveis.length)}, minmax(0, 1fr))` }}>
            {visiveis.map((nome, k) => {
              const i = inicio + k;
              const pronto = p(`categoria.${i}`);
              const foto = fotoDaCategoria(fotosDaLoja, nome);
              return (
                <div key={i} data-alvo={`categoria-${i}`} data-ir={`catalogo:${nome}`} className="group flex flex-col items-center">
                  <div className="relative aspect-square w-full overflow-hidden rounded-full bg-[#F1F1F1] ring-[3px] ring-transparent transition group-hover:ring-[#111]">
                    <Foto src={foto.src} mostrar={pronto} className={foto.gerada ? "inset-0 h-full w-full object-cover" : "left-[14%] top-[14%] h-[72%] w-[72%] object-contain mix-blend-multiply"} />
                  </div>
                  <p className="mt-5 text-center text-[16px] font-bold uppercase tracking-[0.04em] text-[#111]">{pronto > 0.3 ? nome : "Categoria"}</p>
                </div>
              );
            })}
          </div>
          {seta(1)}
        </div>
      </section>
    );
  };

  /* ----- Cartão da peça ----- */
  const cartao = ({ item, i }: Peca, comAlvo: boolean, novidade: boolean) => {
    const foto = p(`produto.${i}`);
    const valor = item.preco != null && p(`preco.${i}`) > 0 ? preco.format(item.preco) : "";
    return (
      <div key={i} data-ir={`produto:${i}`} className="group flex min-w-0 flex-col" style={{ fontFamily: LETRA }}>
        <div data-alvo={comAlvo ? `produto-${i}` : undefined} className="relative aspect-[3/4.3] overflow-hidden bg-[#F3F3F3]">
          {item.imagem ? (
            <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
              <Foto src={item.imagem} mostrar={foto} className="inset-0 h-full w-full object-cover" />
            </span>
          ) : (
            foto > 0.5 && (
              <span className="absolute inset-0 grid place-items-center text-black/20">
                <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
              </span>
            )
          )}
          {novidade && foto > 0.5 && <span className="absolute left-3 top-3 bg-[#111] px-3 py-1.5 text-[12px] font-bold uppercase tracking-[0.08em] text-white">Novidade</span>}
        </div>
        <p className="mt-4 line-clamp-2 min-h-[44px] text-[16px] font-medium leading-[1.4] text-[#222]">{foto > 0 ? item.titulo : "Nome do produto"}</p>
        <p data-alvo={comAlvo ? `preco-${i}` : undefined} className="mt-2 text-[20px] font-extrabold transition-colors duration-500" style={{ color: cor }}>
          {valor || " "}
        </p>
        <span className="mt-4 flex h-[46px] items-center justify-center bg-[#111] text-[14px] font-bold uppercase tracking-[0.1em] text-white opacity-0 transition-opacity group-hover:opacity-100">
          Comprar
        </span>
      </div>
    );
  };

  const semPecas = <div className="mt-10 flex h-[120px] items-center justify-center bg-[#F5F5F5] text-[17px] text-[#7A7A7A]">As peças da loja aparecem aqui. Adicione no editor.</div>;

  /* ----- Novidades: grade de 4 colunas, até duas linhas ----- */
  const novidadesDaLoja = () => (
    <section key="novidades" data-secao="novidades" className="pt-[88px]" style={{ opacity: apareceu("novidades"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
      {tituloDaSecao(txt("secao.titulo", "Título da vitrine", textos.novidades), "secao-titulo")}
      <p className="mt-5 text-center text-[17px] text-[#555]">{textos.novidadesSub}</p>
      {itens.length === 0 ? semPecas : <div className="mt-12 grid grid-cols-4 gap-x-6 gap-y-12">{itens.map((item, i) => cartao({ item, i }, i < 4, true))}</div>}
      {itens.length > 0 && (
        <div className="mt-12 flex justify-center">
          <span data-ir="catalogo" className="inline-flex h-[54px] items-center border-2 border-[#111] px-12 text-[15px] font-bold uppercase tracking-[0.12em] text-[#111]">
            Ver tudo
          </span>
        </div>
      )}
    </section>
  );

  /* ----- Essenciais: carrossel com setas ----- */
  const essenciaisDaLoja = () => {
    const lista: Peca[] = (itens.length > 4 ? itens.slice(4) : itens).map((item, k) => ({ item, i: itens.length > 4 ? 4 + k : k }));
    const total = Math.max(1, Math.ceil(lista.length / 4));
    const pagina = Math.min(paginaDoCarrossel, total - 1);
    const seta = (passo: number) => (
      <button
        type="button"
        aria-label={passo < 0 ? "Peças anteriores" : "Próximas peças"}
        onClick={() => setPaginaDoCarrossel((pagina + passo + total) % total)}
        className="absolute top-[36%] z-10 grid h-[48px] w-[48px] place-items-center rounded-full bg-white text-[#111] shadow-[0_4px_18px_rgba(0,0,0,0.15)]"
        style={passo < 0 ? { left: -24 } : { right: -24 }}
      >
        {passo < 0 ? <ChevronLeft className="h-5 w-5" strokeWidth={2.2} /> : <ChevronRight className="h-5 w-5" strokeWidth={2.2} />}
      </button>
    );
    return (
      <section key="essenciais" data-secao="essenciais" className="pt-[96px]" style={{ opacity: apareceu("essenciais"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
        {tituloDaSecao(txt("secao2.titulo", "Título da vitrine", textos.essenciais), "secao2-titulo")}
        <p className="mt-5 text-center text-[17px] text-[#555]">{textos.essenciaisSub}</p>
        {lista.length === 0 ? (
          semPecas
        ) : (
          <div className="relative mt-12">
            {total > 1 && seta(-1)}
            <div className="grid grid-cols-4 gap-6">{lista.slice(pagina * 4, pagina * 4 + 4).map((peca) => cartao(peca, peca.i >= 4, false))}</div>
            {total > 1 && seta(1)}
          </div>
        )}
      </section>
    );
  };

  /* ----- Chamada: faixa cinza, foto à esquerda e o título grande ao lado ----- */
  const chamadaDaLoja = () => {
    const doAtalho = fotoDoAtalho(fotosDaLoja, 1);
    const foto = doAtalho.src && !doAtalho.produto ? doAtalho.src : dados.capa;
    const mostrar = comecou("chamada.titulo") || terminou ? 1 : 0;
    return (
      <section key="chamada" data-secao="chamada" className="mt-[96px] grid grid-cols-2 bg-[#F2F2F2]" style={{ opacity: apareceu("chamada"), fontFamily: LETRA }}>
        <div className="relative aspect-[1.25/1] overflow-hidden bg-[#DADADA]">
          <Foto src={foto} mostrar={mostrar} claro className="inset-0 h-full w-full object-cover" />
        </div>
        <div className="flex flex-col items-start justify-center px-[9%]">
          <span className="text-[15px] font-bold uppercase tracking-[0.18em] transition-colors duration-500" style={{ color: cor }}>
            {nomeDaLoja}
          </span>
          <p data-alvo="chamada-titulo" className="mt-5 text-[60px] font-bold uppercase leading-[0.98] text-[#111]" style={{ fontFamily: MARCA }}>
            {txt("chamada.titulo", "Título da chamada", textos.chamadaTitulo)}
          </p>
          <p data-alvo="chamada-texto" className="mt-6 max-w-[520px] text-[19px] leading-[1.5] text-[#444]">
            {txt("chamada.texto", "Uma frase curta sobre a loja.", textos.chamadaTexto)}
          </p>
          <span
            data-alvo="chamada-botao"
            data-ir={textos.categorias[0] ? `catalogo:${textos.categorias[0]}` : "catalogo"}
            className="mt-9 inline-flex h-[58px] items-center px-12 text-[15px] font-bold uppercase tracking-[0.12em] transition-colors duration-500"
            style={{ background: cor, color: sobreCor }}
          >
            {txt("chamada.botao", "Botão", textos.chamadaBotao)}
          </span>
        </div>
      </section>
    );
  };

  /* ----- Atalhos: três fotos com a tarja preta do nome ----- */
  const atalhosDaLoja = () => (
    <section key="atalhos" data-secao="atalhos" className="grid grid-cols-3 gap-6 pt-[96px]" style={{ opacity: apareceu("atalhos"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
      {[0, 1, 2].map((i) => {
        const atalho = textos.atalhos[i];
        const pronto = p(`destaque.${i}`);
        const foto = fotoDoAtalho(fotosDaLoja, i);
        const destino = atalho.legenda === "Fale com a gente" ? "contato" : textos.categorias.includes(atalho.titulo) ? `catalogo:${atalho.titulo}` : "catalogo";
        return (
          <div key={i} data-alvo={`destaque-${i}`} data-ir={destino} className="group relative aspect-[3/4] overflow-hidden bg-[#DADADA]">
            <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
              <Foto
                src={foto.src}
                mostrar={pronto}
                claro
                className={foto.produto ? "left-[10%] top-[8%] h-[80%] w-[80%] object-contain" : "inset-0 h-full w-full object-cover"}
                style={foto.src === dados.capa ? { objectPosition: pessoaAEsquerda ? "18% 50%" : "82% 50%" } : undefined}
              />
            </span>
            <div className="absolute inset-x-0 bottom-8 flex justify-center" style={{ opacity: pronto > 0.3 ? 1 : 0.4 }}>
              <span className="bg-[#111] px-8 py-3.5 text-center text-[17px] font-bold uppercase tracking-[0.1em] text-white">
                {atalho.titulo} <span className="ml-2 font-medium text-white/70">· {atalho.legenda}</span>
              </span>
            </div>
          </div>
        );
      })}
    </section>
  );

  /* ----- Newsletter ----- */
  const newsletterDaLoja = () => (
    <section key="newsletter" data-secao="newsletter" className="mt-[96px] bg-[#111] py-[56px] text-white" style={{ opacity: apareceu("newsletter"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
      <div className="flex items-center justify-between gap-12">
        <div>
          <p className="text-[32px] font-bold uppercase leading-none" style={{ fontFamily: MARCA }}>
            Receba as novidades
          </p>
          <p data-alvo="newsletter" className="mt-3 text-[17px] text-white/70">
            {txt("newsletter", "Receba as novidades", textos.newsletter)}
          </p>
        </div>
        <div className="flex">
          <span className="flex h-[58px] w-[420px] items-center bg-white px-6 text-[16px] text-[#8A8A8A]">Seu e-mail</span>
          <span className="flex h-[58px] items-center px-10 text-[15px] font-bold uppercase tracking-[0.1em] transition-colors duration-500" style={{ background: cor, color: sobreCor }}>
            Cadastrar
          </span>
        </div>
      </div>
    </section>
  );

  const secoes: Record<SecaoDaModa, () => ReactNode> = {
    categorias: categoriasDaLoja,
    novidades: novidadesDaLoja,
    essenciais: essenciaisDaLoja,
    chamada: chamadaDaLoja,
    atalhos: atalhosDaLoja,
    newsletter: newsletterDaLoja,
    // Na referência, a frase da marca fica no rodapé (abaixo); aqui ela também.
    frase: () => null,
    avaliacoes: () => null,
  };

  return (
    <div className="bg-white" style={{ width: L, fontFamily: LETRA, color: "#111" }}>
      {topo}
      {conteudo ?? (
        <>
          {capaDaLoja()}
          {textos.variacoes.pagina.ordem.map((secao) => secoes[secao]())}
        </>
      )}
      <footer data-secao="rodape" className="mt-[2px] border-t border-[#E6E6E6] bg-white" style={{ opacity: apareceu("rodape"), fontFamily: LETRA }}>
        <div className="grid grid-cols-[1.4fr_1fr_1fr_1fr] gap-12 py-[72px]" style={{ paddingLeft: margem, paddingRight: margem }}>
          <div data-secao="frase" style={{ opacity: conteudo ? 1 : Math.max(apareceu("frase"), apareceu("rodape")) }}>
            <p className="text-[36px] font-bold uppercase leading-none text-[#111]" style={{ fontFamily: MARCA }}>
              {nomeDaLoja}
            </p>
            <p data-alvo="frase" className="mt-6 max-w-[380px] text-[16px] leading-[1.6] text-[#555]">
              {txt("frase", "Uma frase que diz quem é a sua marca e chama para a loja.", textos.frase)}
            </p>
            <span data-alvo="frase-botao" data-ir="sobre" className="mt-6 inline-block text-[14px] font-bold uppercase tracking-[0.1em] underline decoration-2 underline-offset-[6px] transition-colors duration-500" style={{ color: cor }}>
              {txt("frase.botao", "Botão", dados.botao)}
            </span>
          </div>
          {LINKS_DO_RODAPE.map(([titulo, links]) => (
            <div key={titulo}>
              <p className="text-[15px] font-bold uppercase tracking-[0.08em] text-[#111]">{titulo}</p>
              <ul className="mt-6 space-y-3.5 text-[15px] text-[#555]">
                {links.map(([nome, destino]) => (
                  <li key={nome} data-ir={destino}>
                    {nome}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="bg-[#111] py-5 text-center text-[13px] text-white/75">
          <span data-alvo="rodape">{txt("rodape", "© Sua marca. Todos os direitos reservados.", textos.rodape)}</span>
        </div>
      </footer>
    </div>
  );
};

export default VitrineVibrante;
