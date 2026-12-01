import type { CSSProperties, ReactNode } from "react";
import { ArrowRight, ArrowUpRight, Heart, Search, ShoppingBag, Star, User } from "lucide-react";

import { atalhosDoDesenho, capaComFrase, fotoDaCategoria, fotoDoAtalho, type SecaoDaModa } from "@/lib/variacoesDaVitrine";
import { useTomDaFoto } from "@/hooks/useTomDaFoto";
import { Foto, LINKS_DO_RODAPE, useBaseDaVitrine, useFolhaDeFontes, Vaga, type PropsDaVitrine } from "./baseDaVitrine";
import { CINZA_DA_FOTO, corLegivel, IMPACTO_DO_ESPORTE, LETRA_DO_ESPORTE, MARCA_DO_ESPORTE, preco, textoSobre } from "./estiloDaVitrineModa";

/**
 * Modelo de loja de esporte (27/11/2026). Pedido do dono: loja fitness tem que
 * parecer loja de esporte grande de verdade, e com alma, não um modelo genérico.
 * Só o desenho da referência (nada de nome, foto ou texto dela):
 * - barra preta com a busca, topo branco com a marca e o menu em caixa alta;
 * - letra de impacto condensada e inclinada nos títulos (o "movimento" da loja),
 *   com a segunda linha da capa só no contorno;
 * - a assinatura da loja: três traços inclinados na cor dela (como raias de pista),
 *   que aparecem na capa, nos títulos, nos botões e no rodapé;
 * - faixa inclinada na cor da loja correndo por cima da capa;
 * - vitrines de ponta a ponta, fotos altas no cinza, botões em paralelogramo;
 * - rodapé preto com o nome da marca gigante, cortado na base.
 */

const PRETO = "#111111";
const INCLINACAO = "skewX(-12deg)";
const DESFAZ = "skewX(12deg)";

const VitrineEsporte = (props: PropsDaVitrine) => {
  const { dados, largura: L, conteudo, contagem } = props;
  useFolhaDeFontes(
    "velo-fontes-esporte-2",
    "https://fonts.googleapis.com/css2?family=Titillium+Web:wght@300;400;600;700&family=Outfit:wght@400;500;600;700&family=Barlow+Condensed:ital,wght@0,600;0,700;0,800;1,600;1,700;1,800&display=swap",
  );
  const { textos, variacoes, p, comecou, txt, apareceu, naFonteDaMarca, marca, itens, categoriasProntas, tituloDaCapa } = useBaseDaVitrine(props);
  const LETRA = naFonteDaMarca(LETRA_DO_ESPORTE);
  const MARCA = naFonteDaMarca(MARCA_DO_ESPORTE);
  const IMPACTO = naFonteDaMarca(IMPACTO_DO_ESPORTE);
  const margem = Math.round(L * 0.025);
  const pad: CSSProperties = { paddingLeft: margem, paddingRight: margem };
  const cor = p("cores") > 0.5 ? dados.destaque : PRETO;
  const corNoBranco = corLegivel(cor, false);
  const corNoPreto = corLegivel(cor, true);
  const capa = p("capa.imagem");
  const nomeDaLoja = comecou("marca.nome") ? dados.nome : "Sua marca";

  /** Letra de impacto: condensada, pesada, inclinada e em caixa alta. */
  const impacto = (tamanho: number, extra: CSSProperties = {}): CSSProperties => ({
    fontFamily: IMPACTO,
    fontWeight: 800,
    fontStyle: "italic",
    fontSize: tamanho,
    lineHeight: 0.9,
    letterSpacing: "-0.005em",
    textTransform: "uppercase",
    ...extra,
  });

  /** Assinatura da loja: três traços inclinados na cor dela, como raias de pista. */
  const tracos = (fundo = cor, altura = 22) => (
    <span className="inline-flex shrink-0 items-center gap-[5px]" aria-hidden>
      {[1, 0.55, 0.25].map((o, k) => (
        <span key={k} className="block transition-colors duration-500" style={{ width: Math.round(altura * 0.36), height: altura, background: fundo, opacity: o, transform: "skewX(-22deg)" }} />
      ))}
    </span>
  );

  /** Botão em paralelogramo com a seta. */
  const botao = (conteudoDoBotao: ReactNode, fundo: string, texto: string, extra: { alvo?: string; ir?: string; alto?: number } = {}) => (
    <span data-alvo={extra.alvo} data-ir={extra.ir ?? "catalogo"} className="inline-flex shrink-0 items-center transition-colors duration-500" style={{ height: extra.alto ?? 52, background: fundo, color: texto, transform: INCLINACAO, padding: "0 30px" }}>
      <span className="flex items-center gap-3 text-[15px] font-bold uppercase tracking-[0.06em]" style={{ transform: DESFAZ, fontFamily: LETRA }}>
        {conteudoDoBotao}
        <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2.4} />
      </span>
    </span>
  );

  /* ----- Topo: barra preta (busca, aviso, ícones) e faixa branca (marca e menu) ----- */
  const contador = (icone: ReactNode, quantos: number) => (
    <span className="relative">
      {icone}
      {quantos > 0 && (
        <span className="absolute -right-2.5 -top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-semibold" style={{ background: cor, color: textoSobre(cor) }}>
          {quantos}
        </span>
      )}
    </span>
  );
  const topo = (
    <div data-secao="topo" className="relative z-10" style={{ opacity: apareceu("topo") }}>
      <div className="grid h-[50px] grid-cols-[1fr_auto_1fr] items-center bg-black text-white" style={pad}>
        <div data-ir="busca" className="flex h-[38px] w-[290px] items-center justify-between rounded-[8px] bg-[#3A3A3C] px-4 text-[15px] text-white/80">
          Digite sua busca
          <Search className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </div>
        <span data-alvo="aviso" className="text-[14.5px] tracking-[0.01em]">
          {txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}
        </span>
        <div className="flex items-center justify-end gap-8">
          {contador(<Heart data-ir="favoritos" className="h-[23px] w-[23px]" strokeWidth={1.5} />, contagem?.favoritos ?? 0)}
          <User data-ir="conta" className="h-[23px] w-[23px]" strokeWidth={1.5} />
          {contador(<ShoppingBag data-ir="sacola" className="h-[23px] w-[23px]" strokeWidth={1.5} />, contagem?.sacola ?? 0)}
        </div>
      </div>
      <header data-alvo="topo" className="flex h-[66px] items-center gap-11 bg-white text-[#141414] transition-shadow duration-500" style={{ ...pad, boxShadow: `inset 0 -3px 0 ${cor}` }}>
        {marca(PRETO, false, (nome) => (
          <span className="whitespace-nowrap text-[30px] font-medium leading-none tracking-[-0.02em]" style={{ fontFamily: MARCA }}>
            {nome}
          </span>
        ))}
        <nav className="flex min-w-0 flex-1 items-center gap-[30px] overflow-hidden text-[14.5px] font-semibold uppercase tracking-[0.04em]" style={{ fontFamily: LETRA }}>
          {dados.menu.slice(0, 7).map((item, i) => {
            const ultimo = i === Math.min(dados.menu.length, 7) - 1 && i > 0;
            return (
              <span
                key={i}
                data-alvo={`menu-${i}`}
               
                className="whitespace-nowrap transition-colors duration-500"
                style={ultimo ? { color: corNoBranco } : undefined}
              >
                {txt(`menu.${i}`, i === 0 ? "Todos os produtos" : "Categoria", item)}
              </span>
            );
          })}
        </nav>
        <span className="hidden shrink-0 lg:inline-flex">{tracos(cor, 18)}</span>
      </header>
    </div>
  );

  /*
   * Capa: foto de ponta a ponta e título de impacto, segunda linha no contorno. Dois desenhos,
   * pela capa sorteada (variacoes.capa):
   * - "cheia": o título no canto de baixo, do lado oposto ao da pessoa;
   * - "rodape": foto mais alta e o título numa linha só, atravessando o pé da foto.
   */
  const rodape = variacoes.capa === "rodape";
  const alturaDaCapa = rodape ? Math.round(Math.min(Math.max(L * 0.5, 560), 820)) : Math.round(Math.min(Math.max(L * 0.42, 480), 720));
  const recuo = Math.round(Math.max(margem, L * 0.045));
  // A pessoa da foto gerada fica de um lado (variacoes.lado); o título vai para o outro.
  const pessoaAEsquerda = variacoes.lado === "esquerda";
  // Foto de estúdio claro do lado do título: letra escura e degradê claro (tomDaFoto.ts).
  const ladoClaro = useTomDaFoto(dados.capa, pessoaAEsquerda) === "clara" && capa > 0.5 && !rodape;
  const tinta = ladoClaro ? "#141414" : "#FFFFFF";
  const comFrase = capaComFrase(variacoes);
  const capaDaLoja = () => {
    const { texto, digitando } = tituloDaCapa();
    const pronto = comecou("capa.titulo");
    const [l1, l2] = textos.capaLinhas;
    const atual = pronto ? [texto.slice(0, l1.length), texto.slice(l1.length + 1)] : ["Título da", "coleção"];
    const maior = Math.max(l1.length, l2.length, 6);
    const tamanho = rodape
      ? Math.round(Math.min(L * 0.12, (L - recuo * 2) / (Math.max(l1.length + l2.length + 1, 10) * 0.47)))
      : Math.round(Math.min(L * 0.13, (L * 0.62) / (maior * 0.5)));
    const cursor = <span className="ml-2 inline-block h-[0.72em] w-[6px] animate-pulse align-[-0.02em]" style={{ background: tinta }} />;
    const contorno: CSSProperties = { color: "transparent", WebkitTextStroke: `${Math.max(2, Math.round(tamanho / 60))}px ${tinta}` };
    // Escurece (ou clareia, na foto de estúdio claro) só o lado do título; no "rodape", o pé da foto.
    const sombra = (a: number) => (ladoClaro ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`);
    const degrade = rodape
      ? "linear-gradient(0deg, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.3) 38%, rgba(0,0,0,0) 62%)"
      : `linear-gradient(${pessoaAEsquerda ? "270deg" : "90deg"}, ${sombra(ladoClaro ? 0.55 : 0.62)} 0%, ${sombra(ladoClaro ? 0.25 : 0.3)} 42%, ${sombra(0)} 72%)${ladoClaro ? "" : ", linear-gradient(0deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 45%)"}`;
    const mascara = `linear-gradient(${pessoaAEsquerda ? "270deg" : "90deg"}, #000 0%, transparent 100%)`;
    const doTexto = (d: number): CSSProperties => (pessoaAEsquerda ? { right: d } : { left: d });
    const daPessoa = (d: number): CSSProperties => (pessoaAEsquerda ? { left: d } : { right: d });

    const etiqueta = (
      <p data-alvo="capa-etiqueta" className="inline-flex items-center px-4 py-[7px] transition-colors duration-500" style={{ background: cor, color: textoSobre(cor), transform: INCLINACAO }}>
        <span className="text-[14px] font-bold uppercase tracking-[0.22em]" style={{ transform: DESFAZ, fontFamily: LETRA }}>
          {txt("capa.etiqueta", "Coleção", textos.capaEtiqueta)}
        </span>
      </p>
    );
    const frase = comFrase && (
      <p data-alvo="capa-texto" className="max-w-[440px] text-[18px] leading-[1.45]" style={{ fontFamily: LETRA, opacity: 0.88 }}>
        {txt("capa.texto", "Uma frase curta sobre a loja e o que ela vende.", textos.capaTexto)}
      </p>
    );
    const botaoDaCapa = botao(txt("capa.botao", "Botão", textos.botao), cor, textoSobre(cor), { alvo: "capa-botao", alto: 56 });

    return (
      <section data-secao="capa" className="relative overflow-hidden" style={{ height: alturaDaCapa, background: "#2A2A2A", opacity: apareceu("capa") }}>
        {dados.capa ? (
          <Foto src={dados.capa} mostrar={capa} claro className="inset-0 h-full w-full object-cover" />
        ) : (
          <div className="absolute inset-0 transition-colors duration-500" style={{ background: cor, opacity: capa }} />
        )}
        <div data-alvo="capa-foto" className="absolute inset-0" />
        <div className="absolute inset-0" style={{ opacity: capa, background: degrade }} />
        {/* Raias de pista: listras finas inclinadas, só do lado do título. */}
        {!rodape && (
          <div
            className="pointer-events-none absolute inset-y-0 w-[55%]"
            style={{ ...doTexto(0), opacity: 0.5 * capa, background: `repeating-linear-gradient(-62deg, ${ladoClaro ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.05)"} 0 2px, transparent 2px 26px)`, maskImage: mascara, WebkitMaskImage: mascara }}
          />
        )}
        {rodape ? (
          // Título numa linha só, atravessando o pé da foto; frase e botão embaixo.
          <div className="absolute bottom-[64px] text-white" style={{ left: recuo, right: recuo }}>
            <div className="flex items-center gap-5">
              {etiqueta}
              {tracos(cor, 22)}
            </div>
            <h1 data-alvo="capa-titulo" className="mt-5 whitespace-nowrap" style={impacto(tamanho, { lineHeight: 0.86 })}>
              {atual[0]}
              {digitando && !atual[1] && cursor}
              {(atual[1] || !pronto) && " "}
              <span style={contorno}>{atual[1]}</span>
              {digitando && atual[1] && cursor}
            </h1>
            <div className="mt-7 flex items-end justify-between gap-10">
              {frase || <span />}
              {botaoDaCapa}
            </div>
          </div>
        ) : (
          // O título vai do lado oposto ao da pessoa da foto (variacoes.lado, o mesmo pedido à IA).
          <div className={`absolute bottom-[72px] flex max-w-[62%] flex-col ${pessoaAEsquerda ? "items-end text-right" : "items-start"}`} style={{ ...doTexto(recuo), color: tinta }}>
            {etiqueta}
            <h1 data-alvo="capa-titulo" className="mt-5" style={impacto(tamanho, { lineHeight: 0.86 })}>
              <span className="block whitespace-nowrap">
                {atual[0]}
                {digitando && !atual[1] && cursor}
              </span>
              <span className="block whitespace-nowrap" style={contorno}>
                {atual[1] || " "}
                {digitando && atual[1] && cursor}
              </span>
            </h1>
            {frase && <div className="mt-6">{frase}</div>}
            <div className={frase ? "mt-7" : "mt-9"}>{botaoDaCapa}</div>
          </div>
        )}
        {/* Nome da loja na vertical, na borda do lado da pessoa, e os traços da assinatura embaixo. */}
        <p
          className={`absolute -translate-y-1/2 whitespace-nowrap text-[12.5px] font-semibold uppercase tracking-[0.34em] ${rodape ? "top-[38%]" : "top-1/2"}`}
          style={{ ...daPessoa(Math.round(margem * 0.9)), color: "rgba(255,255,255,0.78)", writingMode: "vertical-rl", fontFamily: LETRA, textShadow: "0 1px 12px rgba(0,0,0,0.3)" }}
        >
          {nomeDaLoja}
          {comecou("capa.etiqueta") && dados.etiqueta ? ` — ${dados.etiqueta}` : ""}
        </p>
        {!rodape && (
          <span className="absolute bottom-[80px]" style={daPessoa(recuo)}>
            {tracos(cor, 34)}
          </span>
        )}
      </section>
    );
  };

  /* ----- Faixa inclinada na cor da loja, correndo por cima do pé da capa ----- */
  const palavras = [dados.etiqueta, ...textos.categorias, comecou("marca.nome") ? dados.nome : null].filter((x): x is string => !!x);
  const faixa = (
    <div className="relative z-[2] -mt-[34px] overflow-hidden py-[22px]" aria-hidden style={{ opacity: apareceu("capa") }}>
      <style>{"@keyframes velo-faixa-esporte{from{transform:translateX(0)}to{transform:translateX(-50%)}}"}</style>
      <div className="flex h-[54px] items-center overflow-hidden transition-colors duration-500" style={{ width: L + 120, marginLeft: -60, background: cor, color: textoSobre(cor), transform: "rotate(-1.4deg)" }}>
        <div className="flex shrink-0 whitespace-nowrap" style={{ animation: "velo-faixa-esporte 30s linear infinite" }}>
          {[0, 1].map((k) => (
            <div key={k} className="flex shrink-0 items-center">
              {Array.from({ length: 4 }, () => palavras)
                .flat()
                .map((palavra, i) => (
                  <span key={i} className="flex items-center gap-7 pl-7" style={impacto(27, { lineHeight: 1 })}>
                    {palavra}
                    <span className="block h-[20px] w-[8px]" style={{ background: "currentColor", opacity: 0.45, transform: "skewX(-22deg)" }} />
                  </span>
                ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  /* ----- Títulos das seções: traços da loja, letra de impacto e "Ver todos" com seta ----- */
  const cabecalho = (titulo: ReactNode, sub: ReactNode, alvo?: string, verTodos = true) => (
    <div className="flex items-end justify-between gap-8" style={pad}>
      <div>
        {tracos(cor, 16)}
        <h2 data-alvo={alvo} className="mt-4 text-[#141414]" style={impacto(64)}>
          {titulo}
        </h2>
        {sub && (
          <p className="mt-3 text-[16px] text-[#5E5E5E]" style={{ fontFamily: LETRA }}>
            {sub}
          </p>
        )}
      </div>
      {verTodos && (
        <span data-ir="catalogo" className="mb-1 inline-flex shrink-0 items-center gap-2.5 border-b-[3px] pb-1.5 text-[15px] font-bold uppercase tracking-[0.06em] text-[#141414] transition-colors duration-500" style={{ fontFamily: LETRA, borderColor: cor }}>
          Ver todos
          <ArrowRight className="h-[17px] w-[17px]" strokeWidth={2.4} />
        </span>
      )}
    </div>
  );

  /* ----- Vitrine: quatro peças de ponta a ponta ----- */
  const vitrine = (secao: string, campo: string, nome: string, sub: string, de: number, fechar: boolean) => {
    const daVez = itens.slice(de, de + 4);
    const pronta = p(campo) >= 1;
    return (
      <section key={secao} data-secao={secao} className="pt-[84px]" style={{ opacity: apareceu(secao) }}>
        {cabecalho(txt(campo, "Título da vitrine", nome), comecou(campo) ? sub : "Uma frase curta sobre a vitrine", campo.replace(".", "-"))}
        <div className="mt-9 grid grid-cols-4 gap-[4px]">
          {Array.from({ length: 4 }, (_, j) => {
            const i = de + j;
            const item = daVez[j];
            if (!item && pronta)
              return (
                <div key={i} className="aspect-[3/4.1]">
                  <Vaga texto="Adicionar no editor" />
                </div>
              );
            const foto = item ? p(`produto.${i}`) : 0;
            const valor = item?.preco != null && p(`preco.${i}`) > 0 ? preco.format(item.preco) : item && foto > 0 ? "" : "R$ 00,00";
            return (
              <div key={i} data-ir={item ? `produto:${i}` : undefined} className="group">
                <div data-alvo={`produto-${i}`} className="relative aspect-[3/4.1] overflow-hidden" style={{ background: CINZA_DA_FOTO }}>
                  {item && !item.imagem && foto > 0.5 ? (
                    <span className="absolute inset-0 grid place-items-center text-black/25">
                      <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
                    </span>
                  ) : (
                    <span className="absolute inset-0 transition-transform duration-500 group-hover:scale-[1.04]">
                      <Foto src={item?.imagem ?? null} mostrar={foto} className="inset-0 h-full w-full object-contain p-[9%] mix-blend-multiply" />
                    </span>
                  )}
                  <Heart className="absolute right-4 top-4 h-[26px] w-[26px] text-[#3A3A3A]" strokeWidth={1.3} />
                  {item && (
                    <span
                      className="absolute inset-x-4 bottom-4 flex h-[44px] items-center justify-center gap-2 text-[14.5px] font-bold uppercase tracking-[0.06em] opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                      style={{ background: cor, color: textoSobre(cor), fontFamily: LETRA }}
                    >
                      Ver produto
                      <ArrowRight className="h-4 w-4" strokeWidth={2.4} />
                    </span>
                  )}
                  <span className="absolute bottom-0 left-0 h-[4px] w-0 transition-all duration-300 group-hover:w-full" style={{ background: cor }} />
                </div>
                <div className="px-4 pb-2 pt-4" style={{ fontFamily: LETRA }}>
                  <p className="line-clamp-1 text-[15.5px] text-[#2A2A2A]">{item && foto > 0 ? item.titulo : "Nome do produto"}</p>
                  <p data-alvo={`preco-${i}`} className="mt-1.5 text-[#141414]" style={impacto(25, { lineHeight: 1, textTransform: "none" })}>
                    {valor}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
        {fechar && <div className="mt-12 flex justify-center">{botao("Ver todos os produtos", "#141414", "#FFFFFF")}</div>}
      </section>
    );
  };

  /* ----- Categorias: fotos de ponta a ponta, nome de impacto no pé e a seta na cor da loja ----- */
  const categoriasDaLoja = () => {
    const colunas = categoriasProntas ? Math.min(4, Math.max(2, textos.categorias.length)) : 4;
    const tamanho = { 2: 84, 3: 64, 4: 52 }[colunas] ?? 52;
    return (
      <section key="categorias" data-secao="categorias" className="pt-[84px]" style={{ opacity: apareceu("categorias") }}>
        {cabecalho("Compre por categoria", null, undefined, false)}
        {categoriasProntas && textos.categorias.length === 0 ? (
          <div className="mt-9 h-[160px]" style={pad}>
            <Vaga texto="Crie as categorias da loja no editor" />
          </div>
        ) : (
          <div className="mt-9 grid gap-[4px]" style={{ gridTemplateColumns: `repeat(${colunas}, minmax(0, 1fr))` }}>
            {Array.from({ length: colunas }, (_, i) => {
              const nome = textos.categorias[i];
              if (categoriasProntas && !nome) return <div key={i} />;
              const pronto = nome ? p(`categoria.${i}`) : 0;
              const foto = nome ? fotoDaCategoria({ ...dados, itens }, nome) : { src: null, gerada: false };
              const rotulo = nome && pronto > 0.3 ? nome : "Categoria";
              const claro = foto.gerada;
              return (
                <div key={i} data-alvo={`categoria-${i}`} data-ir={nome ? `catalogo:${nome}` : undefined} className="group relative aspect-[4/5] overflow-hidden" style={{ background: claro ? "#2A2A2A" : CINZA_DA_FOTO }}>
                  <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.05]">
                    {claro ? (
                      <Foto src={foto.src} mostrar={pronto} claro className="inset-0 h-full w-full object-cover" />
                    ) : (
                      <Foto src={foto.src} mostrar={pronto} className="inset-0 h-full w-full object-contain p-[16%] mix-blend-multiply" />
                    )}
                  </span>
                  {claro && <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" style={{ opacity: pronto }} />}
                  <div className={`absolute inset-x-6 bottom-6 flex items-end justify-between gap-3 ${claro ? "text-white" : "text-[#141414]"}`}>
                    <span className="min-w-0 break-words" style={impacto(tamanho)}>
                      {rotulo}
                    </span>
                    <span className="grid h-11 w-11 shrink-0 place-items-center transition-colors duration-500" style={{ background: cor, color: textoSobre(cor) }}>
                      <ArrowUpRight className="h-5 w-5" strokeWidth={2.4} />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  /* ----- Chamada: bloco na cor da loja com raias de pista e título de impacto ----- */
  const chamadaDaLoja = () => {
    const sobre = textoSobre(cor);
    return (
      <section key="chamada" data-secao="chamada" className="relative mt-[84px] overflow-hidden py-[80px] transition-colors duration-500" style={{ opacity: apareceu("chamada"), background: cor, color: sobre, ...pad }}>
        <div className="pointer-events-none absolute inset-0" style={{ background: `repeating-linear-gradient(-62deg, ${sobre === "#FFFFFF" ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.06)"} 0 2px, transparent 2px 30px)` }} />
        <div className="relative grid grid-cols-[1.25fr_1fr] items-end gap-16">
          <p data-alvo="chamada-titulo" style={impacto(Math.round(Math.min(L * 0.07, 104)), { lineHeight: 0.88, textWrap: "balance" })}>
            {txt("chamada.titulo", "Título da chamada", textos.chamadaTitulo)}
          </p>
          <div style={{ fontFamily: LETRA }}>
            <p data-alvo="chamada-texto" className="text-[19px] leading-[1.5] opacity-90">
              {txt("chamada.texto", "Uma frase curta sobre a loja.", textos.chamadaTexto)}
            </p>
            <div className="mt-8">{botao(txt("chamada.botao", "Botão", textos.chamadaBotao), sobre, cor, { alvo: "chamada-botao" })}</div>
          </div>
        </div>
      </section>
    );
  };

  /* ----- Atalhos: fotos lado a lado, de ponta a ponta, título de impacto no canto ----- */
  const atalhosDaLoja = () => {
    const quais = atalhosDoDesenho(variacoes.atalhos);
    return (
      <section key="atalhos" data-secao="atalhos" className="mt-[84px] grid gap-[4px]" style={{ opacity: apareceu("atalhos"), gridTemplateColumns: `repeat(${quais.length}, minmax(0, 1fr))` }}>
        {quais.map((i) => {
          const atalho = textos.atalhos[i];
          const pronto = p(`destaque.${i}`);
          const foto = fotoDoAtalho({ ...dados, itens }, i);
          const destino = atalho.legenda === "Fale com a gente" ? "contato" : textos.categorias.includes(atalho.titulo) ? `catalogo:${atalho.titulo}` : "catalogo";
          return (
            <div key={i} data-alvo={`destaque-${i}`} data-ir={destino} className="group relative overflow-hidden" style={{ height: Math.round(L * (quais.length > 2 ? 0.32 : 0.38)), background: foto.produto ? CINZA_DA_FOTO : "#2A2A2A" }}>
              <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
                {foto.produto ? (
                  <Foto src={foto.src} mostrar={pronto} className="inset-0 h-full w-full object-contain p-[12%] mix-blend-multiply" />
                ) : (
                  <Foto src={foto.src} mostrar={pronto} claro className="inset-0 h-full w-full object-cover" />
                )}
              </span>
              {!foto.produto && <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" style={{ opacity: pronto }} />}
              <div className={`absolute inset-x-9 bottom-9 ${foto.produto ? "text-[#141414]" : "text-white"}`} style={{ opacity: pronto > 0.3 ? 1 : 0.35 }}>
                <p style={impacto(quais.length > 2 ? 60 : 92)}>{atalho.titulo}</p>
                <div className="mt-5">{botao(atalho.legenda, cor, textoSobre(cor), { ir: destino, alto: 46 })}</div>
              </div>
            </div>
          );
        })}
      </section>
    );
  };

  /* ----- Avaliações: só as de verdade ----- */
  const avaliacoesDaLoja = () => (
    <section key="avaliacoes" data-secao="avaliacoes" className="pt-[84px]" style={{ opacity: apareceu("avaliacoes") }}>
      {cabecalho("Avaliações", null, undefined, false)}
      <div data-alvo="avaliacoes" className="mt-9" style={pad}>
        <div className="flex items-center gap-6 bg-[#F2F2F2] px-8 py-8" style={{ fontFamily: LETRA }}>
          <div className="flex gap-1 text-[#CFCFCF]">
            {[0, 1, 2, 3, 4].map((k) => (
              <Star key={k} className="h-6 w-6 fill-current" />
            ))}
          </div>
          <p className="text-[16px] text-[#5A5A5A]">{p("avaliacoes") > 0.5 ? "As avaliações dos seus clientes aparecem aqui depois das primeiras compras." : "Avaliações dos clientes"}</p>
        </div>
      </div>
    </section>
  );

  /* ----- Frase da marca: o manifesto da loja, em letra de impacto ----- */
  const fraseDaLoja = () => {
    const tamanho = Math.round(L * (textos.frase.length > 90 ? 0.04 : 0.05));
    return (
      <section key="frase" data-secao="frase" className="pt-[96px]" style={{ opacity: apareceu("frase"), ...pad }}>
        <div className="flex items-center gap-4">
          {tracos(cor, 16)}
          <p className="text-[13.5px] font-bold uppercase tracking-[0.26em] text-[#5E5E5E]" style={{ fontFamily: LETRA }}>
            {nomeDaLoja}
          </p>
        </div>
        <p data-alvo="frase" className="mt-6 max-w-[94%] text-[#141414]" style={impacto(tamanho, { lineHeight: 0.95, textWrap: "balance" })}>
          {txt("frase", "Uma frase que diz quem é a sua marca e chama para a loja.", textos.frase)}
        </p>
        <div className="mt-10">{botao(txt("frase.botao", "Botão", dados.botao), "#141414", "#FFFFFF", { alvo: "frase-botao" })}</div>
      </section>
    );
  };

  /* ----- Newsletter: faixa preta, título de impacto, campo e botão retos ----- */
  const newsletterDaLoja = () => (
    <section key="newsletter" data-secao="newsletter" className="mt-[96px] flex items-center justify-between gap-12 bg-[#0E0E0E] py-[64px] text-white" style={{ opacity: apareceu("newsletter"), ...pad, fontFamily: LETRA }}>
      <div className="flex items-center gap-5">
        {tracos(cor === PRETO ? "#FFFFFF" : corNoPreto, 30)}
        <p data-alvo="newsletter" style={impacto(54)}>
          {txt("newsletter", "Receba as novidades", textos.newsletter)}
        </p>
      </div>
      <div className="w-[500px] shrink-0">
        <div className="flex h-[54px]">
          <span className="flex flex-1 items-center border border-white/25 px-4 text-[15px] text-white/55">Seu e-mail</span>
          <span className="grid w-[150px] place-items-center text-[15px] font-bold uppercase tracking-[0.06em] transition-colors duration-500" style={{ background: cor === PRETO ? "#FFFFFF" : cor, color: cor === PRETO ? "#141414" : textoSobre(cor) }}>
            Cadastrar
          </span>
        </div>
        <p className="mt-2.5 text-[12px] text-white/45">Ao enviar, você concorda com a política de privacidade da loja.</p>
      </div>
    </section>
  );

  const secoes: Record<SecaoDaModa, () => ReactNode> = {
    categorias: categoriasDaLoja,
    chamada: chamadaDaLoja,
    novidades: () => vitrine("novidades", "secao.titulo", textos.novidades, textos.novidadesSub, 0, !variacoes.pagina.ordem.includes("essenciais")),
    essenciais: () => vitrine("essenciais", "secao2.titulo", textos.essenciais, textos.essenciaisSub, 4, true),
    atalhos: atalhosDaLoja,
    avaliacoes: avaliacoesDaLoja,
    frase: fraseDaLoja,
    newsletter: newsletterDaLoja,
  };

  // Rodapé preto: encosta na newsletter (também preta) ou no fim da página interna.
  const encostado = !!conteudo || variacoes.pagina.ordem[variacoes.pagina.ordem.length - 1] === "newsletter";
  const tamanhoDoNome = Math.round(Math.min(L * 0.32, (L - margem * 2) / (Math.max(nomeDaLoja.length, 3) * 0.47)));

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
      <footer data-secao="rodape" className={`overflow-hidden bg-[#0E0E0E] pt-[56px] text-white ${encostado ? "border-t border-white/10" : "mt-[96px]"}`} style={{ opacity: apareceu("rodape"), ...pad }}>
        <div className="grid grid-cols-4 gap-10 pb-12">
          <div>
            {tracos(cor === PRETO ? "#FFFFFF" : corNoPreto, 18)}
            <p className="mt-4 text-[15px] text-white/60">{comecou("capa.etiqueta") ? dados.etiqueta : "O que a loja vende"}</p>
          </div>
          {LINKS_DO_RODAPE.map(([titulo, links]) => (
            <div key={titulo}>
              <p className="text-[14px] font-bold uppercase tracking-[0.08em]">{titulo}</p>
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
        <div className="flex justify-between border-t border-white/10 py-6 text-[13px] text-white/50">
          <span data-alvo="rodape">{txt("rodape", "© Sua marca. Todos os direitos reservados.", textos.rodape)}</span>
        </div>
        {/* O nome da marca gigante, cortado na base, na cor da loja. */}
        <div className="overflow-hidden" style={{ height: Math.round(tamanhoDoNome * 0.74), marginLeft: -margem * 0.4 }} aria-hidden>
          <p className="whitespace-nowrap transition-colors duration-500" style={impacto(tamanhoDoNome, { lineHeight: 0.82, color: cor === PRETO ? "rgba(255,255,255,0.12)" : corNoPreto })}>
            {nomeDaLoja}
          </p>
        </div>
      </footer>
    </div>
  );
};

export default VitrineEsporte;
