import type { CSSProperties, ReactNode } from "react";
import { ChevronLeft, Heart, Search, ShoppingBag, Star, User } from "lucide-react";

import { atalhosDoDesenho, fotoDaCategoria, fotoDoAtalho, type SecaoDaModa } from "@/lib/variacoesDaVitrine";
import { Foto, LINKS_DO_RODAPE, useBaseDaVitrine, useFolhaDeFontes, Vaga, type PropsDaVitrine } from "./baseDaVitrine";
import { corLegivel, LETRA_DO_PREMIUM, preco } from "./estiloDaVitrineModa";

/**
 * Modelo de loja premium (27/11/2026). Pedido do dono: loja de roupa premium
 * tem que parecer marca de básicos premium/tecnológicos, não o mesmo modelo
 * com outra cor. Só o desenho da referência (nada de nome, foto ou texto dela):
 * - faixa cinza escura de aviso em caixa alta;
 * - topo branco: marca larga e pesada, menu no centro em caixa alta, o 1º item na cor da loja;
 * - capa preta com feixe de luz, título enorme em letra larga e botão branco reto;
 * - faixa preta correndo com o que a loja vende (categorias reais, nada de oferta);
 * - vitrine com abas espaçadas e sublinhado; categorias altas no preto com o nome embaixo;
 * - blocos pretos de chamada e newsletter, rodapé preto.
 * Sem promoção, desconto, frete ou cupom: os textos são os da loja.
 */

/** Letra larga (Archivo com largura 125%) nos títulos grandes e na marca. */
const LARGA: CSSProperties = { fontStretch: "125%", fontWeight: 800 };
const FEIXE = "radial-gradient(120% 90% at 12% 30%, rgba(214,232,240,0.55) 0%, rgba(120,150,165,0.22) 28%, rgba(0,0,0,0) 58%), linear-gradient(115deg, #0B0D0E 0%, #000000 60%, #0A0C0D 100%)";

const VitrinePremium = (props: PropsDaVitrine) => {
  const { dados, largura: L, conteudo, contagem } = props;
  useFolhaDeFontes("velo-fontes-premium", "https://fonts.googleapis.com/css2?family=Archivo:ital,wdth,wght@0,62..125,100..900;1,62..125,100..900&display=swap");
  const { textos, variacoes, p, comecou, txt, apareceu, naFonteDaMarca, marca, itens, categoriasProntas, tituloDaCapa } = useBaseDaVitrine(props);
  const LETRA = naFonteDaMarca(LETRA_DO_PREMIUM);
  const margem = Math.round(L * 0.06);
  const pad: CSSProperties = { paddingLeft: margem, paddingRight: margem };
  const cor = p("cores") > 0.5 ? dados.destaque : "#141414";
  const corNoBranco = corLegivel(cor, false);
  const capa = p("capa.imagem");
  const larga = (extra?: CSSProperties): CSSProperties => ({ fontFamily: LETRA, ...LARGA, ...extra });

  /* ----- Topo ----- */
  const topo = (
    <div data-secao="topo" className="relative z-10" style={{ opacity: apareceu("topo") }}>
      <div className="flex h-[38px] items-center justify-center bg-[#3B3B3B] text-[13.5px] font-medium uppercase tracking-[0.02em] text-white">
        <span data-alvo="aviso">{txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}</span>
      </div>
      <header data-alvo="topo" className="grid h-[82px] grid-cols-[auto_1fr_auto] items-center gap-10 bg-white text-[#141414]" style={pad}>
        {marca("#000000", false, (nome) => (
          <span className="whitespace-nowrap text-[28px] uppercase leading-none tracking-[-0.01em]" style={larga({ fontWeight: 900 })}>
            {nome}
          </span>
        ))}
        <nav className="flex min-w-0 items-center justify-center gap-7 overflow-hidden text-[15.5px] font-medium uppercase">
          {dados.menu.slice(0, 7).map((item, i) => (
            <span
              key={i}
              data-alvo={`menu-${i}`}
             
              className={`whitespace-nowrap transition-colors duration-500 ${i === 0 ? "font-bold" : ""}`}
              style={i === 0 ? { color: corNoBranco } : undefined}
            >
              {txt(`menu.${i}`, i === 0 ? "Todos os produtos" : "Categoria", item)}
            </span>
          ))}
        </nav>
        <div className="flex items-center gap-6">
          <Search data-ir="busca" className="h-[22px] w-[22px]" strokeWidth={1.7} />
          <User data-ir="conta" className="h-[22px] w-[22px]" strokeWidth={1.7} />
          <Heart data-ir="favoritos" className="h-[22px] w-[22px]" strokeWidth={1.7} />
          <span className="relative">
            <ShoppingBag data-ir="sacola" className="h-[22px] w-[22px]" strokeWidth={1.7} />
            {(contagem?.sacola ?? 0) > 0 && (
              <span className="absolute -right-2.5 -top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-black px-1 text-[10px] font-semibold text-white">{contagem?.sacola}</span>
            )}
          </span>
        </div>
      </header>
    </div>
  );

  /* ----- Capa: preta com feixe de luz, foto ao fundo, título enorme em letra larga ----- */
  const alturaDaCapa = Math.round(Math.min(Math.max(L * 0.44, 520), 800));
  const capaDaLoja = () => {
    const { texto, digitando } = tituloDaCapa();
    const pronto = comecou("capa.titulo");
    const [l1, l2] = textos.capaLinhas;
    const atual = pronto ? [texto.slice(0, l1.length), texto.slice(l1.length + 1)] : ["Título da", "coleção"];
    const maior = Math.max(l1.length, l2.length, 5);
    const tamanho = Math.round(Math.min(L * 0.11, (L * 0.8) / (maior * 0.8)));
    return (
      <section data-secao="capa" className="relative overflow-hidden text-white" style={{ height: alturaDaCapa, background: FEIXE, opacity: apareceu("capa") }}>
        {dados.capa && <Foto src={dados.capa} mostrar={capa} claro className="inset-0 h-full w-full object-cover" style={{ opacity: capa * 0.62, filter: "grayscale(0.35) contrast(1.05)" }} />}
        <div className="absolute inset-0" style={{ background: FEIXE, opacity: 0.55 }} />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/30" />
        <div data-alvo="capa-foto" className="absolute inset-0" />
        <div className="absolute inset-0 flex flex-col items-center justify-center px-12 text-center">
          <p data-alvo="capa-etiqueta" className="text-[15px] font-semibold uppercase tracking-[0.28em] text-white/80" style={{ fontFamily: LETRA }}>
            {txt("capa.etiqueta", "Coleção", textos.capaEtiqueta)}
          </p>
          <h1 data-alvo="capa-titulo" className="mt-5 uppercase" style={larga({ fontWeight: 900, fontSize: tamanho, lineHeight: 0.9, letterSpacing: "-0.02em" })}>
            <span className="block whitespace-nowrap">
              {atual[0]}
              {digitando && !atual[1] && <span className="ml-1 inline-block h-[0.75em] w-[5px] animate-pulse bg-white" />}
            </span>
            <span className="block whitespace-nowrap">
              {atual[1] || " "}
              {digitando && atual[1] && <span className="ml-1 inline-block h-[0.75em] w-[5px] animate-pulse bg-white" />}
            </span>
          </h1>
          <span data-alvo="capa-botao" data-ir="catalogo" className="mt-10 inline-flex h-[54px] items-center rounded-[3px] bg-white px-9 text-[19px] font-semibold uppercase tracking-[0.04em] text-black" style={{ fontFamily: LETRA }}>
            {txt("capa.botao", "Botão", textos.botao)}
          </span>
        </div>
        <div className="absolute bottom-8 flex items-center gap-2.5" style={{ right: margem }}>
          {[0, 1, 2].map((i) => (
            <span key={i} className={`h-[11px] w-[11px] rounded-full border-2 border-white ${i === 0 ? "bg-white" : ""}`} />
          ))}
        </div>
      </section>
    );
  };

  /* ----- Faixa preta correndo: o que a loja vende, com as palavras dela ----- */
  const palavras = [dados.etiqueta, ...textos.categorias, comecou("marca.nome") ? dados.nome : null].filter((x): x is string => !!x);
  const faixa = (
    <div className="flex h-[46px] items-center overflow-hidden bg-black text-[14.5px] font-medium uppercase tracking-[0.02em] text-white" style={{ fontFamily: LETRA, opacity: apareceu("capa") }}>
      <style>{"@keyframes velo-faixa{from{transform:translateX(0)}to{transform:translateX(-50%)}}"}</style>
      <div className="flex shrink-0 whitespace-nowrap" style={{ animation: "velo-faixa 38s linear infinite" }}>
        {[0, 1].map((k) => (
          <div key={k} className="flex shrink-0">
            {Array.from({ length: 4 }, () => palavras)
              .flat()
              .map((palavra, i) => (
                <span key={i} className="px-[30px]">
                  {palavra}
                </span>
              ))}
          </div>
        ))}
      </div>
    </div>
  );

  /** Título grande, centralizado, em caixa alta e letra pesada. */
  const tituloGrande = (texto: ReactNode, alvo?: string, escuro = false) => (
    <h2 data-alvo={alvo} className={`text-center text-[46px] uppercase leading-none ${escuro ? "text-white" : "text-[#2A2A2A]"}`} style={{ fontFamily: LETRA, fontWeight: 800, letterSpacing: "-0.005em" }}>
      {texto}
    </h2>
  );
  const botaoPreto = (texto: ReactNode, alvo?: string, ir = "catalogo") => (
    <span data-alvo={alvo} data-ir={ir} className="inline-flex h-[52px] items-center rounded-[3px] bg-black px-11 text-[19px] font-semibold uppercase tracking-[0.02em] text-white" style={{ fontFamily: LETRA }}>
      {texto}
    </span>
  );

  /* ----- Vitrine: abas espaçadas (novidades) ou título grande (essenciais), quatro peças e botão preto ----- */
  const vitrine = (secao: string, campo: string, nome: string, de: number, comAbas: boolean) => {
    const daVez = itens.slice(de, de + 4);
    const pronta = p(campo) >= 1;
    const abas = textos.categorias.slice(0, 2);
    return (
      <section key={secao} data-secao={secao} className="pt-[72px]" style={{ opacity: apareceu(secao), ...pad }}>
        {comAbas ? (
          <div className="mx-auto flex max-w-[820px] items-end justify-center border-b border-black/15" style={{ fontFamily: LETRA }}>
            <h2 data-alvo={campo.replace(".", "-")} className="border-b-[3px] border-black px-10 pb-3.5 text-[27px] font-semibold uppercase tracking-[0.18em] text-[#2A2A2A]" style={{ marginBottom: -2 }}>
              {txt(campo, "Título da vitrine", nome)}
            </h2>
            {abas.map((aba) => (
              <span key={aba} data-ir={`catalogo:${aba}`} className="px-10 pb-3.5 text-[27px] font-normal uppercase tracking-[0.18em] text-[#555]">
                {aba}
              </span>
            ))}
          </div>
        ) : (
          tituloGrande(txt(campo, "Título da vitrine", nome), campo.replace(".", "-"))
        )}
        <div className="relative mt-10 grid grid-cols-4 gap-5">
          {comAbas && (
            <span className="absolute -left-[22px] top-[38%] z-[1] grid h-11 w-11 place-items-center rounded-full bg-white text-[#141414] shadow-[0_2px_12px_rgba(0,0,0,0.15)]">
              <ChevronLeft className="h-5 w-5" strokeWidth={1.6} />
            </span>
          )}
          {Array.from({ length: 4 }, (_, j) => {
            const i = de + j;
            const item = daVez[j];
            if (!item && pronta)
              return (
                <div key={i} className="aspect-[4/5]">
                  <Vaga texto="Adicionar no editor" />
                </div>
              );
            const foto = item ? p(`produto.${i}`) : 0;
            const valor = item?.preco != null && p(`preco.${i}`) > 0 ? preco.format(item.preco) : item && foto > 0 ? "" : "R$ 00,00";
            return (
              <div key={i} data-ir={item ? `produto:${i}` : undefined}>
                <div data-alvo={`produto-${i}`} className="relative aspect-[4/5] overflow-hidden rounded-[3px] bg-[#E9E9E9]">
                  {item && !item.imagem && foto > 0.5 ? (
                    <span className="absolute inset-0 grid place-items-center text-black/25">
                      <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
                    </span>
                  ) : (
                    <Foto src={item?.imagem ?? null} mostrar={foto} className="inset-0 h-full w-full object-contain p-[9%] mix-blend-multiply" />
                  )}
                </div>
                <p className="mt-4 line-clamp-1 text-[17px] text-[#1A1A1A]" style={{ fontFamily: LETRA }}>
                  {item && foto > 0 ? item.titulo : "Nome do produto"}
                </p>
                <p data-alvo={`preco-${i}`} className="mt-2 text-[18px] font-bold text-[#1A1A1A]" style={{ fontFamily: LETRA }}>
                  {valor}
                </p>
              </div>
            );
          })}
        </div>
        <div className="mt-10 flex justify-center">{botaoPreto(comAbas ? `Ver ${nome}` : "Ver todos")}</div>
      </section>
    );
  };

  /* ----- Categorias: retratos altos no preto, nome embaixo em caixa alta ----- */
  const categoriasDaLoja = () => {
    const colunas = categoriasProntas ? Math.min(5, Math.max(3, textos.categorias.length)) : 5;
    return (
      <section key="categorias" data-secao="categorias" className="pt-[80px]" style={{ opacity: apareceu("categorias"), ...pad }}>
        {tituloGrande("Compre por categoria")}
        {categoriasProntas && textos.categorias.length === 0 ? (
          <div className="mt-10 h-[180px]">
            <Vaga texto="Crie as categorias da loja no editor" />
          </div>
        ) : (
          <div className="mt-10 grid gap-5" style={{ gridTemplateColumns: `repeat(${colunas}, minmax(0, 1fr))` }}>
            {Array.from({ length: colunas }, (_, i) => {
              const nome = textos.categorias[i];
              if (categoriasProntas && !nome) return <div key={i} />;
              const pronto = nome ? p(`categoria.${i}`) : 0;
              const foto = nome ? fotoDaCategoria({ ...dados, itens }, nome) : { src: null, gerada: false };
              return (
                <div key={i} data-ir={nome ? `catalogo:${nome}` : undefined}>
                  {/* Foto gerada no preto com feixe de luz; foto de produto (fundo branco) no cinza claro, como nos cartões. */}
                  <div data-alvo={`categoria-${i}`} className="relative aspect-[3/4.1] overflow-hidden" style={{ background: foto.gerada || !nome ? FEIXE : "#E9E9E9" }}>
                    {foto.gerada ? (
                      <Foto src={foto.src} mostrar={pronto} claro className="inset-0 h-full w-full object-cover" />
                    ) : (
                      <Foto src={foto.src} mostrar={pronto} claro={!nome} className="inset-0 h-full w-full object-contain p-[16%] mix-blend-multiply" />
                    )}
                  </div>
                  <p className="mt-3 text-[19px] font-bold uppercase text-[#2A2A2A]" style={{ fontFamily: LETRA }}>
                    {nome && pronto > 0.3 ? nome : "Categoria"}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  /* ----- Chamada: bloco preto com feixe de luz, título enorme e frase à direita ----- */
  const chamadaDaLoja = () => (
    <section key="chamada" data-secao="chamada" className="mt-[88px] text-white" style={{ opacity: apareceu("chamada"), background: FEIXE, ...pad }}>
      <div className="flex flex-col items-center py-[84px]">
        <div className="flex w-full items-start justify-between gap-12">
          <p data-alvo="chamada-titulo" className="max-w-[62%] uppercase" style={larga({ fontWeight: 900, fontSize: Math.round(Math.min(L * 0.07, 104)), lineHeight: 0.92, letterSpacing: "-0.02em" })}>
            {txt("chamada.titulo", "Título da chamada", textos.chamadaTitulo)}
          </p>
          <p data-alvo="chamada-texto" className="max-w-[34%] text-right text-[25px] font-bold uppercase leading-[1.15]" style={{ fontFamily: LETRA }}>
            {txt("chamada.texto", "Uma frase curta sobre a loja.", textos.chamadaTexto)}
          </p>
        </div>
        <span data-alvo="chamada-botao" data-ir="catalogo" className="mt-14 inline-flex h-[54px] items-center rounded-[3px] bg-white px-10 text-[19px] font-semibold uppercase tracking-[0.04em] text-black" style={{ fontFamily: LETRA }}>
          {txt("chamada.botao", "Botão", textos.chamadaBotao)}
        </span>
      </div>
    </section>
  );

  /* ----- Atalhos: fotos de ponta a ponta, coladas, com o nome largo por cima ----- */
  const atalhosDaLoja = () => {
    const quais = atalhosDoDesenho(variacoes.atalhos);
    return (
      <section key="atalhos" data-secao="atalhos" className="mt-[88px] grid" style={{ opacity: apareceu("atalhos"), gridTemplateColumns: `repeat(${quais.length}, minmax(0, 1fr))` }}>
        {quais.map((i) => {
          const atalho = textos.atalhos[i];
          const pronto = p(`destaque.${i}`);
          const foto = fotoDoAtalho({ ...dados, itens }, i);
          const destino = atalho.legenda === "Fale com a gente" ? "contato" : textos.categorias.includes(atalho.titulo) ? `catalogo:${atalho.titulo}` : "catalogo";
          return (
            <div key={i} data-alvo={`destaque-${i}`} data-ir={destino} className="relative overflow-hidden text-white" style={{ height: Math.round(L * 0.36), background: foto.produto ? "#E9E9E9" : FEIXE }}>
              {foto.produto ? (
                <Foto src={foto.src} mostrar={pronto} className="inset-0 h-full w-full object-contain p-[14%] mix-blend-multiply" />
              ) : (
                <Foto src={foto.src} mostrar={pronto} claro className="inset-0 h-full w-full object-cover" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-transparent" />
              <div className="absolute inset-x-8 bottom-8" style={{ opacity: pronto > 0.3 ? 1 : 0.4 }}>
                <p className="uppercase leading-[0.95]" style={larga({ fontWeight: 900, fontSize: quais.length > 2 ? 38 : 52, letterSpacing: "-0.015em" })}>
                  {atalho.titulo}
                </p>
                <span className="mt-5 inline-flex h-[44px] items-center rounded-[3px] bg-white px-7 text-[15px] font-semibold uppercase text-black" style={{ fontFamily: LETRA }}>
                  {atalho.legenda}
                </span>
              </div>
            </div>
          );
        })}
      </section>
    );
  };

  /* ----- Avaliações: só as de verdade ----- */
  const avaliacoesDaLoja = () => (
    <section key="avaliacoes" data-secao="avaliacoes" className="pt-[80px]" style={{ opacity: apareceu("avaliacoes"), ...pad }}>
      {tituloGrande("Avaliações")}
      <div data-alvo="avaliacoes" className="mx-auto mt-9 flex max-w-[860px] flex-col items-center bg-[#F1F1F1] px-8 py-10 text-center" style={{ fontFamily: LETRA }}>
        <div className="flex gap-1 text-[#C9C9C9]">
          {[0, 1, 2, 3, 4].map((k) => (
            <Star key={k} className="h-6 w-6 fill-current" />
          ))}
        </div>
        <p className="mt-4 text-[16px] text-[#555]">{p("avaliacoes") > 0.5 ? "As avaliações dos seus clientes aparecem aqui depois das primeiras compras." : "Avaliações dos clientes"}</p>
      </div>
    </section>
  );

  /* ----- Frase da marca: texto à esquerda, foto à direita ----- */
  const fraseDaLoja = () => {
    const foto = fotoDoAtalho({ ...dados, itens }, 1);
    return (
      <section key="frase" data-secao="frase" className="grid grid-cols-2 items-center gap-16 pt-[88px]" style={{ opacity: apareceu("frase"), ...pad, fontFamily: LETRA }}>
        <div className="pl-[8%]">
          <p className="text-[28px] font-bold uppercase text-[#2A2A2A]">{comecou("marca.nome") ? dados.nome : "Sua marca"}</p>
          <p data-alvo="frase" className="mt-4 max-w-[520px] text-[18px] leading-[1.5] text-[#3A3A3A]">
            {txt("frase", "Uma frase que diz quem é a sua marca e chama para a loja.", textos.frase)}
          </p>
          <div className="mt-9">{botaoPreto(txt("frase.botao", "Botão", dados.botao), "frase-botao")}</div>
        </div>
        <div className="relative h-[340px] overflow-hidden" style={{ background: foto.produto ? "#E9E9E9" : FEIXE }}>
          <Foto src={foto.src ?? dados.capa} mostrar={p("capa.imagem")} claro={!foto.produto} className={`inset-0 h-full w-full ${foto.produto ? "object-contain p-[10%] mix-blend-multiply" : "object-cover"}`} />
        </div>
      </section>
    );
  };

  /* ----- Newsletter: bloco preto ----- */
  const newsletterDaLoja = () => (
    <section key="newsletter" data-secao="newsletter" className="mt-[88px] flex items-center justify-between gap-10 bg-black py-[56px] text-white" style={{ opacity: apareceu("newsletter"), ...pad, fontFamily: LETRA }}>
      <p data-alvo="newsletter" className="max-w-[560px] text-[30px] uppercase leading-[1.05]" style={larga({ fontWeight: 800 })}>
        {txt("newsletter", "Receba as novidades", textos.newsletter)}
      </p>
      <div className="w-[470px] shrink-0">
        <div className="flex h-[52px] gap-3">
          <span className="flex flex-1 items-center rounded-[3px] border border-white/30 px-4 text-[15px] text-white/50">Seu e-mail</span>
          <span className="grid w-[140px] place-items-center rounded-[3px] bg-white text-[15px] font-semibold uppercase text-black">Enviar</span>
        </div>
        <p className="mt-2 text-[12px] text-white/45">Ao enviar, você concorda com a política de privacidade da loja.</p>
      </div>
    </section>
  );

  const secoes: Record<SecaoDaModa, () => ReactNode> = {
    categorias: categoriasDaLoja,
    chamada: chamadaDaLoja,
    novidades: () => vitrine("novidades", "secao.titulo", textos.novidades, 0, true),
    essenciais: () => vitrine("essenciais", "secao2.titulo", textos.essenciais, 4, false),
    atalhos: atalhosDaLoja,
    avaliacoes: avaliacoesDaLoja,
    frase: fraseDaLoja,
    newsletter: newsletterDaLoja,
  };

  return (
    <div style={{ width: L, fontFamily: LETRA, background: "#FFFFFF", color: "#141414" }}>
      {topo}
      {conteudo ?? (
        <>
          {capaDaLoja()}
          {faixa}
          {variacoes.pagina.ordem.map((secao) => secoes[secao]())}
        </>
      )}
      {/* Newsletter preta no fim da página: o rodapé preto encosta nela, separado só por um fio. */}
      <footer
        data-secao="rodape"
        className={`bg-black pt-[56px] text-white ${!conteudo && variacoes.pagina.ordem.at(-1) === "newsletter" ? "border-t border-white/10" : "mt-[88px]"}`}
        style={{ opacity: apareceu("rodape"), ...pad, fontFamily: LETRA }}
      >
        <div className="grid grid-cols-4 gap-10 pb-12">
          <div>
            <p className="text-[26px] uppercase leading-none" style={larga({ fontWeight: 900 })}>
              {comecou("marca.nome") ? dados.nome : "Sua marca"}
            </p>
            <p className="mt-3 text-[14px] text-white/55">{comecou("capa.etiqueta") ? dados.etiqueta : "O que a loja vende"}</p>
          </div>
          {LINKS_DO_RODAPE.map(([titulo, links]) => (
            <div key={titulo}>
              <p className="text-[14px] font-bold uppercase tracking-[0.04em]">{titulo}</p>
              <ul className="mt-4 space-y-2.5 text-[15px] text-white/60">
                {links.map(([nome, destino]) => (
                  <li key={nome} data-ir={destino}>
                    {nome}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-white/10 py-6 text-[13px] text-white/50">
          <span data-alvo="rodape">{txt("rodape", "© Sua marca. Todos os direitos reservados.", textos.rodape)}</span>
        </div>
      </footer>
    </div>
  );
};

export default VitrinePremium;
