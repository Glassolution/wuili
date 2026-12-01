import { useEffect, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Heart, ImageIcon, Search, ShoppingBag, Star, User } from "lucide-react";

import { progressoDaTroca, textoDaTroca, textosDaVitrineModa, type Montagem } from "@/lib/montagemDaVitrine";
import type { DadosDoPalco } from "@/lib/palcoDoSite";
import { fotoDaCategoria, fotoDoAtalho, variacoesDaVitrine, type SecaoDaModa } from "@/lib/variacoesDaVitrine";
import { carregarFonteDoGoogle, pilhaDaFonte } from "@/lib/fonteDoGoogle";
import type { Personalidade } from "@/lib/personalidadeDaMarca";
import { ehLetreiro, inverterNoTopo } from "@/lib/recorteDaLogo";
import { useLogoRecortada } from "@/hooks/useLogoRecortada";
import { useTomDaFoto } from "@/hooks/useTomDaFoto";
import type { PropsDaVitrine } from "./baseDaVitrine";
import VitrineEsporte from "./VitrineEsporte";
import VitrinePremium from "./VitrinePremium";
import VitrineElegante from "./VitrineElegante";
import VitrineEstudio from "./VitrineEstudio";
import VitrineSolar from "./VitrineSolar";
import VitrineSuave from "./VitrineSuave";
import VitrineCuidado from "./VitrineCuidado";
import VitrineVibrante from "./VitrineVibrante";
import VitrineTerra from "./VitrineTerra";
import VitrineGrafite from "./VitrineGrafite";
import {
  CINZA,
  CINZA_DA_FOTO,
  claroComCor,
  CONDENSADA_DO_MODELO,
  corLegivel,
  ESCURO_DO_MODELO,
  escuroComCor,
  GEOMETRICA_DO_MODELO,
  IMPACTO_DO_MODELO,
  preco,
  SANS,
  SERIFA_DO_MODELO,
  SERIFA_FINA_DO_MODELO,
  titulosDaPersonalidade,
} from "./estiloDaVitrineModa";

/**
 * Modelo "Vitrine moda" (catálogo em src/lib/modelosDeLoja.ts), para loja de
 * roupa, calçado e acessório. Estrutura de loja de moda brasileira: faixa de
 * aviso, topo escuro com o menu, capa larga, carrossel de categorias, faixa
 * escura de chamada, duas vitrines de 4 produtos (Novidades e Essenciais),
 * três atalhos com foto, avaliações, frase da marca, newsletter e rodapé escuro.
 * Essa é a estrutura "clássica": a loja pode sair também esportiva, boutique,
 * editorial ou noturna (ordem e desenho das seções em `variacoes.pagina`).
 *
 * Tudo que aparece vem da pessoa: nome, logo, cores, capa, produtos e preços do
 * catálogo ou da lista dela. Nada de foto, texto ou avaliação de outra loja;
 * avaliações só aparecem quando existirem (até lá, um aviso honesto).
 *
 * Desenhado em `largura` px (mínimo LARGURA_DA_VITRINE em VitrineEditorial) e
 * escalado por quem usa. `data-alvo` marca onde os cursores da montagem
 * trabalham; `data-secao`, as seções que o Tilo desenha.
 */

function useFontesDoModelo() {
  useEffect(() => {
    const id = "velo-fontes-vitrine-moda-2";
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Anton&family=Archivo:wght@400;500;600;700;800&family=Roboto+Condensed:wght@400;500;600;700&family=Outfit:wght@500;600;700&family=Playfair+Display:ital,wght@0,400;0,700;1,400;1,600&family=Cormorant+Garamond:wght@500;600&display=swap";
    document.head.appendChild(link);
  }, []);
}

/** Para onde vai cada link do rodapé (src/lib/lojaModa.ts). */
const LINKS_DO_RODAPE: Record<string, string> = {
  Sobre: "sobre",
  "Dúvidas frequentes": "contato",
  "Minha conta": "conta",
  "Meus pedidos": "conta",
  "Meu carrinho": "sacola",
  "Meus favoritos": "favoritos",
  "Fale conosco": "contato",
};

const Caret = () => <span className="ml-[2px] inline-block h-[0.9em] w-[2px] animate-pulse bg-[#2563EB] align-[-0.08em]" />;

const Foto = ({ src, mostrar, className = "", style }: { src: string | null; mostrar: number; className?: string; style?: CSSProperties }) => (
  <>
    <span className="absolute inset-0 grid place-items-center text-black/[0.14]" style={{ opacity: 1 - (src ? mostrar : 0) }}>
      <ImageIcon className="h-9 w-9" strokeWidth={1.2} />
    </span>
    {src && mostrar > 0 && (
      <img src={src} alt="" className={`absolute ${className}`} style={{ opacity: mostrar, transform: `scale(${1.05 - 0.05 * mostrar})`, ...style }} />
    )}
  </>
);

const Pilula = ({ children, alvo, fundo, cor, className = "", style }: { children: ReactNode; alvo?: string; fundo: string; cor: string; className?: string; style?: CSSProperties }) => (
  <span data-alvo={alvo} className={`inline-flex items-center justify-center rounded-full font-semibold transition-colors duration-500 ${className}`} style={{ background: fundo, color: cor, ...style }}>
    {children}
  </span>
);

const Vaga = ({ texto }: { texto: string }) => (
  <div className="grid h-full w-full place-items-center border-[1.5px] border-dashed border-black/[0.15] text-center text-[13px] text-[#8A8A8A]">
    <span>
      <span className="mx-auto mb-1.5 grid h-8 w-8 place-items-center rounded-full bg-black/[0.05] text-[20px] leading-none">+</span>
      {texto}
    </span>
  </div>
);

/**
 * `conteudo`: outra página da loja (catálogo, produto, sacola…) no lugar da capa e das
 * seções, com o mesmo topo e rodapé. `contagem`: peças na sacola e nos favoritos.
 * Os links levam `data-ir` (destino em src/lib/lojaModa.ts); quem navega é a LojaModa.
 */
const VitrineClassica = ({
  dados,
  montagem,
  t,
  largura,
  conteudo,
  contagem,
}: {
  dados: DadosDoPalco;
  montagem: Montagem;
  t: number;
  largura: number;
  conteudo?: ReactNode;
  contagem?: { sacola: number; favoritos: number };
}) => {
  useFontesDoModelo();
  // Logo sem o quadrado de fundo, aparada (recorteDaLogo.ts).
  const logo = useLogoRecortada(dados.logo);
  const m = montagem;
  const textos = textosDaVitrineModa(dados);
  const variacoes = variacoesDaVitrine(dados);
  const p = (campo: string) => progressoDaTroca(m, campo, t);
  // Marca da pessoa: a fonte dela entra nos títulos quando o cursor Estilo troca a fonte.
  useEffect(() => {
    if (dados.fonteDaMarca) carregarFonteDoGoogle(dados.fonteDaMarca);
  }, [dados.fonteDaMarca]);
  const fonteDaMarca = dados.fonteDaMarca && p("fonte") > 0.5 ? dados.fonteDaMarca : null;
  const naFonteDaMarca = (doModelo: string) => (fonteDaMarca ? pilhaDaFonte(fonteDaMarca, doModelo) : doModelo);
  const CONDENSADA = naFonteDaMarca(CONDENSADA_DO_MODELO);
  const GEOMETRICA = naFonteDaMarca(GEOMETRICA_DO_MODELO);
  const SERIFA = naFonteDaMarca(SERIFA_DO_MODELO);
  const SERIFA_FINA = naFonteDaMarca(SERIFA_FINA_DO_MODELO);
  const IMPACTO = naFonteDaMarca(IMPACTO_DO_MODELO);
  // Personalidade da marca: o jeito dos títulos (seções, chamada, newsletter). Sem ela, a letra condensada do modelo.
  const TITULOS = titulosDaPersonalidade(naFonteDaMarca);
  /*
    Título da capa pela personalidade (26/11/2026): a serifa em caixa alta com
    uma linha fina e outra grossa ficou feia numa loja fitness. Uma letra só,
    um peso só, como nas referências: elegante = serifa clássica em frase normal
    (loja de básicos sob arcos); minimalista = sem serifa limpa; ousada = sem
    serifa bem pesada; energia = letra de impacto estreita em caixa alta
    (campanha de treino); acolhedora = geométrica arredondada.
  */
  const TITULOS_DA_CAPA: Record<Personalidade, CSSProperties> = {
    elegante: { fontFamily: SERIFA, fontWeight: 400, fontStyle: "normal", textTransform: "none", letterSpacing: "-0.01em", lineHeight: 1.04 },
    minimalista: { fontFamily: naFonteDaMarca(SANS), fontWeight: 500, textTransform: "none", letterSpacing: "-0.025em", lineHeight: 1.02 },
    // Letras pesadas pedem tamanho de campanha: maiores que as outras.
    ousada: { fontFamily: naFonteDaMarca(SANS), fontWeight: 800, textTransform: "none", letterSpacing: "-0.035em", lineHeight: 0.98, fontSize: 78 },
    energia: { fontFamily: IMPACTO, fontWeight: 400, textTransform: "uppercase", letterSpacing: "0.005em", lineHeight: 0.94, fontSize: 96 },
    acolhedora: { fontFamily: GEOMETRICA, fontWeight: 600, textTransform: "none", letterSpacing: "-0.015em", lineHeight: 1.04 },
  };
  // Letra dos títulos: a da referência da loja (esporte com letra de impacto, editorial com serifa ou sem serifa).
  const letra = variacoes.letra;
  const tituloDaCapa: CSSProperties | null = letra ? TITULOS_DA_CAPA[letra] : null;
  const estiloDoTitulo: CSSProperties = letra ? TITULOS[letra] : { fontFamily: CONDENSADA };
  const comecou = (campo: string) => p(campo) > 0;
  const txt = (campo: string, doModelo: string, final: string): ReactNode => {
    const { texto, digitando } = textoDaTroca(m, campo, t, doModelo, final);
    return (
      <>
        {texto}
        {digitando && <Caret />}
      </>
    );
  };
  const apareceu = (secao: string) => Math.min(1, Math.max(0, (t - (m.secoes[secao] ?? 0)) / 450));

  const L = largura;
  const margem = Math.round(L * 0.045);
  const alturaDaCapa = Math.round(Math.min(Math.max(L * 0.42, 500), 760));
  const escuro = p("cores") > 0.5 ? escuroComCor(dados.destaque) : ESCURO_DO_MODELO;
  const itens = dados.itens.slice(0, 8);
  const capa = p("capa.imagem");

  /*
    Estrutura da página abaixo da capa (variacoesDaVitrine: clássica, esportiva,
    boutique, editorial ou noturna): ordem das seções e desenho de cada uma.
  */
  const pagina = variacoes.pagina;
  const escura = pagina.escura;
  const editorial = pagina.id === "editorial";
  const tinta = escura ? "#F2F2F2" : "#1A1A1A";
  const tintaSuave = escura ? "rgba(255,255,255,0.62)" : "#4A4A4A";
  const fundoDaPagina = escura ? "#0C0C0C" : "#FFFFFF";
  const cinzaDaPagina = escura ? "#181818" : CINZA;
  const linhaDaPagina = escura ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)";
  // Ponto final na cor da marca nos títulos enormes (chamada "manifesto"), sempre legível no fundo.
  const corDoPonto = p("cores") > 0.5 ? corLegivel(dados.destaque, escura) : tinta;
  const ponto = (campo: string) => (pagina.chamada === "manifesto" && p(campo) >= 1 ? <span style={{ color: corDoPonto }}>.</span> : null);

  // Funções (não componentes): o modelo redesenha a cada quadro e não pode remontar as fotos.
  const titulo = ({ campo, doModelo, final, sub, subFinal }: { campo: string; doModelo: string; final: string; sub: string; subFinal: string }) => {
    const alvo = campo.replace(".", "-");
    const frase = comecou(campo) ? subFinal : sub;
    // Editorial: título pequeno e espaçado, com um fio embaixo.
    if (editorial)
      return (
        <div className="flex items-baseline justify-between border-b pb-4" style={{ borderColor: linhaDaPagina }}>
          <h2 data-alvo={alvo} className="text-[15px] font-medium uppercase tracking-[0.22em]" style={{ color: tinta, fontFamily: naFonteDaMarca(SANS) }}>
            {txt(campo, doModelo, final)}
          </h2>
          <p className="text-[13px]" style={{ color: tintaSuave }}>
            {frase}
          </p>
        </div>
      );
    // Carrossel: título à esquerda, "Ver todos" e setas à direita.
    if (pagina.produtos === "carrossel")
      return (
        <div className="flex items-end justify-between gap-8">
          <div>
            <h2 data-alvo={alvo} className="text-[46px] font-semibold uppercase leading-none" style={{ ...estiloDoTitulo, color: tinta }}>
              {txt(campo, doModelo, final)}
              {ponto(campo)}
            </h2>
            <p className="mt-2.5 text-[14.5px]" style={{ color: tintaSuave }}>
              {frase}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-4" style={{ color: tinta }}>
            <span data-ir="catalogo" className="mr-2 border-b border-current pb-0.5 text-[13px] font-semibold uppercase tracking-[0.1em]">
              Ver todos
            </span>
            {[ChevronLeft, ChevronRight].map((Seta, k) => (
              <span key={k} className="grid h-11 w-11 place-items-center rounded-full border" style={{ borderColor: linhaDaPagina }}>
                <Seta className="h-5 w-5" strokeWidth={1.6} />
              </span>
            ))}
          </div>
        </div>
      );
    return (
      <div className="text-center">
        <h2 data-alvo={alvo} className="text-[34px] font-semibold uppercase leading-none tracking-[0.01em]" style={{ ...estiloDoTitulo, color: tinta }}>
          {txt(campo, doModelo, final)}
        </h2>
        <p className="mt-2 text-[14.5px]" style={{ color: tintaSuave }}>
          {frase}
        </p>
      </div>
    );
  };

  const vitrine = ({ secao, campo, nome, sub, de }: { secao: string; campo: string; nome: string; sub: string; de: number }) => {
    const daVez = itens.slice(de, de + 4);
    const pronta = p(campo) >= 1;
    const estilo = pagina.produtos;
    return (
      <section key={secao} data-secao={secao} className={editorial ? "pt-[64px]" : "pt-[72px]"} style={{ opacity: apareceu(secao), paddingLeft: margem, paddingRight: margem }}>
        {titulo({ campo, doModelo: "Título da vitrine", final: nome, sub: "Uma frase curta sobre a vitrine", subFinal: sub })}
        <div className={`mt-10 grid grid-cols-4 ${editorial ? "gap-x-3 gap-y-6" : "gap-6"}`}>
          {Array.from({ length: 4 }, (_, j) => {
            const i = de + j;
            const item = daVez[j];
            if (!item && pronta)
              return (
                <div key={i} className={editorial || estilo === "carrossel" ? "aspect-[3/4]" : "aspect-[4/5]"}>
                  <Vaga texto="Adicionar no editor" />
                </div>
              );
            const foto = item ? p(`produto.${i}`) : 0;
            const nomeDoProduto = item && foto > 0 ? item.titulo : "Nome do produto";
            const valor = item?.preco != null && p(`preco.${i}`) > 0 ? preco.format(item.preco) : item && foto > 0 ? "" : "R$ 00,00";
            return (
              <div key={i} data-ir={item ? `produto:${i}` : undefined}>
                <div
                  data-alvo={`produto-${i}`}
                  className={`relative overflow-hidden ${editorial || estilo === "carrossel" ? "aspect-[3/4]" : "aspect-[4/5]"} ${estilo === "carrossel" ? "rounded-[6px]" : ""}`}
                  style={{ background: CINZA_DA_FOTO }}
                >
                  {item && !item.imagem && foto > 0.5 ? (
                    <span className="absolute inset-0 grid place-items-center text-black/25">
                      <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
                    </span>
                  ) : (
                    <Foto src={item?.imagem ?? null} mostrar={foto} className="inset-0 h-full w-full object-contain p-[10%] mix-blend-multiply" />
                  )}
                  {/* Carrossel: favoritar no canto, como nas lojas de esporte. */}
                  {estilo === "carrossel" && (
                    <span className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white text-[#141414]">
                      <Heart className="h-[17px] w-[17px]" strokeWidth={1.6} />
                    </span>
                  )}
                </div>
                {editorial ? (
                  <div className="mt-2.5 flex items-baseline justify-between gap-3 text-[12.5px]" style={{ color: tinta }}>
                    <p className="line-clamp-1 uppercase tracking-[0.04em]">{nomeDoProduto}</p>
                    <p data-alvo={`preco-${i}`} className="shrink-0">
                      {valor}
                    </p>
                  </div>
                ) : (
                  <>
                    <p
                      className={`mt-3.5 line-clamp-2 ${estilo === "carrossel" ? "text-[14.5px] font-medium" : "text-[13px] uppercase tracking-[0.02em]"}`}
                      style={{ color: tinta }}
                    >
                      {nomeDoProduto}
                    </p>
                    <p data-alvo={`preco-${i}`} className="mt-1.5 text-[16px] font-bold" style={{ color: tinta }}>
                      {valor}
                    </p>
                    {/* Boutique: botão "Comprar" de contorno embaixo de cada peça. */}
                    {estilo === "comprar" && (
                      <span className="mt-3 flex h-10 items-center justify-center rounded-[6px] border text-[13px] font-semibold uppercase tracking-[0.08em]" style={{ borderColor: tinta, color: tinta }}>
                        Comprar
                      </span>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  /* ----- Topo (4 variações) ----- */
  const marca = (estilo: "minusculo" | "espacado", cor: string, topoEscuro: boolean) => {
    // Logo larga já traz o nome escrito: o topo mostra só ela.
    const soALogo = !!logo && p("marca.logo") > 0 && ehLetreiro(logo.proporcao);
    return (
      <div data-alvo="marca" className="flex shrink-0 items-center gap-3.5" style={{ color: cor }}>
        {logo && p("marca.logo") > 0 && (
          <img
            src={logo.src}
            alt={soALogo ? dados.nome : ""}
            className={`block w-auto object-contain ${soALogo ? "h-[40px] max-w-[220px]" : "h-[42px] max-w-[120px]"}`}
            style={{
              opacity: p("marca.logo"),
              transform: `scale(${0.7 + 0.3 * p("marca.logo")})`,
              // Logo de uma cor só que sumiria no topo (preta no escuro, branca no claro) é invertida.
              filter: inverterNoTopo(logo.tom, topoEscuro) ? "invert(1)" : undefined,
            }}
          />
        )}
        {soALogo ? null : estilo === "minusculo" ? (
          <span className="whitespace-nowrap text-[34px] font-bold lowercase leading-none tracking-[-0.045em]">{txt("marca.nome", "sua marca", dados.nome)}</span>
        ) : (
          <span className="whitespace-nowrap text-[25px] font-semibold uppercase leading-none tracking-[0.3em]" style={{ marginRight: "-0.3em" }}>
            {txt("marca.nome", "Sua marca", dados.nome)}
          </span>
        )}
      </div>
    );
  };
  const menu = (className: string, ativo?: string, quantos = dados.menu.length) => (
    <nav className={`flex items-center ${className}`}>
      {dados.menu.slice(0, quantos).map((item, i) => (
        <span key={i} data-alvo={`menu-${i}`} className="relative whitespace-nowrap py-1">
          {txt(`menu.${i}`, i === 0 ? "Todos os produtos" : "Categoria", item)}
          {ativo && i === 0 && <span className="absolute inset-x-0 -bottom-[5px] h-[2px] transition-colors duration-500" style={{ background: ativo }} />}
        </span>
      ))}
    </nav>
  );
  const icones = (cor: string, comBusca = true) => (
    <div className="flex shrink-0 items-center gap-7" style={{ color: cor }}>
      {comBusca && <Search data-ir="busca" className="h-[23px] w-[23px]" strokeWidth={1.35} />}
      <Heart data-ir="favoritos" className="h-[23px] w-[23px]" strokeWidth={1.35} />
      <User data-ir="conta" className="h-[23px] w-[23px]" strokeWidth={1.35} />
      {(contagem?.sacola ?? 0) > 0 ? (
        comContador(<ShoppingBag data-ir="sacola" className="h-[23px] w-[23px]" strokeWidth={1.35} />, contagem?.sacola ?? 0, true)
      ) : (
        <ShoppingBag data-ir="sacola" className="h-[23px] w-[23px]" strokeWidth={1.35} />
      )}
    </div>
  );
  const busca = (cor: string, linha: string) => (
    <div data-ir="busca" className="flex w-[210px] items-center gap-2.5 border-b pb-1.5 text-[13px]" style={{ color: cor, borderColor: linha }}>
      <Search className="h-[18px] w-[18px]" strokeWidth={1.5} />
      Buscar
    </div>
  );
  const aviso = (fundo: string, cor: string, centro: boolean, maiusculo = false) => (
    <div
      className={`flex h-[36px] items-center transition-colors duration-500 ${centro ? "justify-center" : ""} ${maiusculo ? "text-[11.5px] uppercase tracking-[0.14em]" : "text-[12.5px] tracking-[0.01em]"}`}
      style={{ background: fundo, color: cor, paddingLeft: margem, paddingRight: margem }}
    >
      <span data-alvo="aviso">{txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}</span>
    </div>
  );
  const pad = { paddingLeft: margem, paddingRight: margem };
  /** Ícone com contador (sacola e favoritos começam em 0: loja nova). */
  const comContador = (icone: ReactNode, quantos: number, escuroNoBadge = false) => (
    <span className="relative">
      {icone}
      <span
        className={`pointer-events-none absolute -right-2.5 -top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-semibold ${escuroNoBadge ? "text-white" : "bg-white text-[#141414]"}`}
        style={escuroNoBadge ? { background: dados.destaque } : undefined}
      >
        {quantos}
      </span>
    </span>
  );
  /** Altura do topo de vidro: a capa sobe por baixo dele. */
  const ALTURA_DO_VIDRO = 92;
  /** Topo "mínimo" (capa revista): aviso e uma linha de palavras por cima da foto. */
  const ALTURA_DO_MINIMO = 100;
  const topo = () => {
    switch (variacoes.topo) {
      case "minimo": {
        // Sem barra: palavras pequenas por cima da foto. Nas outras páginas, fundo branco com a marca no meio.
        const sobreFoto = !conteudo;
        const cor = sobreFoto && !topoClaro ? "#FFFFFF" : "#141414";
        const palavras = "text-[12.5px] font-medium uppercase tracking-[0.16em]";
        return (
          <header
            data-alvo="topo"
            className="relative"
            style={{ height: ALTURA_DO_MINIMO, marginBottom: sobreFoto ? -ALTURA_DO_MINIMO : 0, color: cor, background: sobreFoto ? "transparent" : "#FFFFFF", borderBottom: sobreFoto ? undefined : "1px solid rgba(0,0,0,0.08)", ...pad }}
          >
            <div className="flex h-[36px] items-center justify-center text-[11px] uppercase tracking-[0.24em] opacity-80">
              <span data-alvo="aviso">{txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}</span>
            </div>
            <div className="grid h-[64px] grid-cols-[1fr_auto_1fr] items-center gap-8">
              {menu(`gap-7 ${palavras}`, undefined, sobreFoto ? 4 : 3)}
              {sobreFoto ? <span /> : marca("espacado", "#141414", false)}
              <div className={`flex items-center justify-end gap-7 ${palavras}`}>
                <span data-ir="busca">Buscar</span>
                <span data-ir="conta">Entrar</span>
                <span data-ir="favoritos">Favoritos</span>
                <span data-ir="sacola">Sacola ({contagem?.sacola ?? 0})</span>
              </div>
            </div>
          </header>
        );
      }
      case "esportivo":
        // Loja de esporte: barrinha preta de ajuda, menu forte no centro, busca em pílula.
        return (
          <>
            <div className="flex h-[34px] items-center justify-between text-[12px] text-white/80" style={{ background: "#0E0E0E", ...pad }}>
              <span data-alvo="aviso">{txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}</span>
              <div className="flex items-center gap-3.5">
                {["Ajuda", "Fale com a gente", "Entrar"].map((link, i) => (
                  <span key={link} data-ir={link === "Entrar" ? "conta" : "contato"} className="flex items-center gap-3.5">
                    {i > 0 && <span className="h-3 w-px bg-white/25" />}
                    {link}
                  </span>
                ))}
              </div>
            </div>
            <header data-alvo="topo" className="flex h-[76px] items-center gap-10 transition-colors duration-500" style={{ background: escuro, ...pad }}>
              {marca("minusculo", "#FFFFFF", true)}
              {menu("flex-1 justify-center gap-9 text-[15.5px] font-semibold text-white")}
              <div className="flex shrink-0 items-center gap-6 text-white/90">
                <div data-ir="busca" className="flex h-[42px] w-[200px] items-center gap-2.5 rounded-full bg-white/[0.12] px-4 text-[14px] text-white/55">
                  <Search className="h-[19px] w-[19px] text-white/85" strokeWidth={1.7} />
                  Buscar
                </div>
                <Heart data-ir="favoritos" className="h-[23px] w-[23px]" strokeWidth={1.5} />
                {comContador(<ShoppingBag data-ir="sacola" className="h-[23px] w-[23px]" strokeWidth={1.5} />, contagem?.sacola ?? 0)}
              </div>
            </header>
          </>
        );
      case "sobre-a-capa":
        // Topo de vidro por cima da foto da capa; aviso preto com setas.
        return (
          <>
            <div className="flex h-[40px] items-center justify-center gap-20 text-[14px] text-white" style={{ background: "#0B0B0B" }}>
              <ArrowLeft className="h-[17px] w-[17px]" strokeWidth={2} />
              <span data-alvo="aviso">{txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}</span>
              <ArrowRight className="h-[17px] w-[17px]" strokeWidth={2} />
            </div>
            <header
              data-alvo="topo"
              className="relative flex items-center gap-12 backdrop-blur-md"
              // Nas outras páginas não há foto embaixo: o vidro vira o escuro da loja.
              style={{ height: ALTURA_DO_VIDRO, marginBottom: conteudo ? 0 : -ALTURA_DO_VIDRO, background: conteudo ? escuro : "rgba(24,24,24,0.30)", ...pad }}
            >
              {marca("minusculo", "#FFFFFF", true)}
              {menu("flex-1 gap-9 text-[15px] tracking-[0.01em] text-white/90")}
              <div className="flex shrink-0 items-center gap-7 text-white">
                <Search data-ir="busca" className="h-[23px] w-[23px]" strokeWidth={1.5} />
                <User data-ir="conta" className="h-[23px] w-[23px]" strokeWidth={1.5} />
                {comContador(<Heart data-ir="favoritos" className="h-[23px] w-[23px]" strokeWidth={1.5} />, contagem?.favoritos ?? 0)}
                {comContador(<ShoppingBag data-ir="sacola" className="h-[23px] w-[23px]" strokeWidth={1.5} />, contagem?.sacola ?? 0)}
              </div>
            </header>
          </>
        );
      case "centralizado":
        return (
          <>
            {aviso(escuro, "rgba(255,255,255,0.85)", true, true)}
            <header data-alvo="topo" className="bg-white">
              <div className="grid h-[86px] grid-cols-[1fr_auto_1fr] items-center" style={pad}>
                {busca("#8A8A8A", "rgba(0,0,0,0.15)")}
                {marca("espacado", "#141414", false)}
                <div className="flex justify-end">{icones("#1F1F1F", false)}</div>
              </div>
              {menu("h-[48px] justify-center gap-11 border-y border-black/[0.08] text-[12px] uppercase tracking-[0.14em] text-[#2A2A2A]")}
            </header>
          </>
        );
      case "claro":
        return (
          <>
            {aviso(escuro, "rgba(255,255,255,0.85)", false)}
            <header data-alvo="topo" className="flex h-[80px] items-center gap-10 border-b border-black/[0.08] bg-white" style={pad}>
              {marca("minusculo", "#141414", false)}
              {menu("flex-1 justify-center gap-8 text-[14px] tracking-[0.02em] text-[#333]", escuro)}
              {icones("#1F1F1F")}
            </header>
          </>
        );
      case "escuro-centralizado":
        return (
          <>
            {aviso(CINZA, "#333", true)}
            <header data-alvo="topo" className="transition-colors duration-500" style={{ background: escuro }}>
              <div className="grid h-[84px] grid-cols-[1fr_auto_1fr] items-center" style={pad}>
                {busca("rgba(255,255,255,0.6)", "rgba(255,255,255,0.2)")}
                {marca("espacado", "#FFFFFF", true)}
                <div className="flex justify-end">{icones("rgba(255,255,255,0.9)", false)}</div>
              </div>
              {menu("h-[50px] justify-center gap-10 border-t border-white/10 text-[13.5px] tracking-[0.05em] text-white/75")}
            </header>
          </>
        );
      default:
        return (
          <>
            {aviso(CINZA, "#333", false)}
            <header data-alvo="topo" className="flex h-[78px] items-center gap-14 transition-colors duration-500" style={{ background: escuro, ...pad }}>
              {marca("minusculo", "#FFFFFF", true)}
              {menu("flex-1 gap-[30px] text-[14.5px] tracking-[0.03em] text-white/[0.82]")}
              {icones("rgba(255,255,255,0.9)")}
            </header>
          </>
        );
    }
  };

  /* ----- Capa (4 variações) ----- */
  const foto = (posicao: string) =>
    dados.capa ? (
      <Foto src={dados.capa} mostrar={capa} className="inset-0 h-full w-full object-cover" style={{ objectPosition: posicao }} />
    ) : (
      <div className="absolute inset-0 transition-colors duration-500" style={{ background: escuro, opacity: capa }} />
    );
  // A pessoa da foto fica de um lado (ou no centro) e o título do outro (variacoesDaVitrine → lado).
  const fotoAEsquerda = textos.variacoes.lado === "esquerda";
  // Foto clara do lado do texto (estúdio branco): letreiro escuro e degradê claro (tomDaFoto.ts).
  const ladoClaro = useTomDaFoto(dados.capa, fotoAEsquerda) === "clara" && capa > 0.5;
  // Alto da foto claro (capa revista): o nome enorme e o topo mínimo ficam escuros.
  const topoClaro = useTomDaFoto(dados.capa, "topo") === "clara" && capa > 0.5;
  /** Enquadramento da foto, espelhado quando a pessoa está à esquerda. */
  const enquadrar = (x: number, y: number) => `${fotoAEsquerda ? 100 - x : x}% ${y}%`;
  /** Posição do bloco do título: do lado oposto ao da pessoa. */
  const ladoDoTexto = (distancia: number): CSSProperties => (fotoAEsquerda ? { right: distancia } : { left: distancia });
  /** Degradê que escurece/clareia o lado do título. */
  const degrade = fotoAEsquerda ? "bg-gradient-to-l" : "bg-gradient-to-r";
  const alvoDaFoto = <div data-alvo="capa-foto" className={`absolute inset-y-0 w-1/2 ${fotoAEsquerda ? "left-0" : "right-0"}`} />;
  const etiquetaDaCapa = (className: string, style?: CSSProperties) => (
    <p data-alvo="capa-etiqueta" className={className} style={style}>
      {txt("capa.etiqueta", "Coleção", textos.capaEtiqueta)}
    </p>
  );
  const textoDaCapa = (className: string) => (
    <p data-alvo="capa-texto" className={className}>
      {txt("capa.texto", "Uma frase curta sobre a loja e o que ela vende.", textos.capaTexto)}
    </p>
  );
  /** Título em duas linhas (a 2ª mais forte), digitado como uma frase só. */
  const tituloEmLinhas = (classe1: string, classe2: string, estilo1?: CSSProperties, estilo2?: CSSProperties) => {
    const { texto, digitando } = textoDaTroca(m, "capa.titulo", t, "Título da coleção", textos.capaTitulo);
    const [l1, l2] = comecou("capa.titulo") ? [texto.slice(0, textos.capaLinhas[0].length), texto.slice(textos.capaLinhas[0].length + 1)] : ["Título da", "coleção"];
    return (
      <>
        <span className={`block ${classe1}`} style={estilo1}>
          {l1}
          {digitando && !l2 && <Caret />}
        </span>
        <span className={`block ${classe2}`} style={estilo2}>
          {l2 || "\u00a0"}
          {digitando && l2 && <Caret />}
        </span>
      </>
    );
  };
  /* Letreiro de campanha (26/11/2026): vale em toda capa com foto, menos a "marca no centro".
     Título numa linha + parágrafo + dois botões parecia banner de modelo pronto. */
  const [linha1DaCapa, linha2DaCapa] = textos.capaLinhas;
  const maiorLinha = Math.max(linha1DaCapa.length, linha2DaCapa.length, 4);
  /** Tamanho que cabe na largura, entre um mínimo e um máximo. */
  const caber = (largura: number, porLetra: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, largura / (maiorLinha * porLetra))));
  const letreiroDaCampanha = (claro: boolean, larguraDoTexto: number, distancia: number) => {
    const cor = claro ? "#141414" : "#FFFFFF";
    switch (textos.variacoes.letreiro) {
      // Selo de contorno com a marca, título dentro de uma moldura arredondada, frase e botão de contorno.
      case "selo": {
        const tamanho = Math.round(Math.min(84, Math.max(42, (larguraDoTexto - 70) / ((linha1DaCapa.length + linha2DaCapa.length + 1) * 0.56))));
        return (
          <div className="absolute top-1/2 -translate-y-1/2" style={{ ...ladoDoTexto(distancia), width: larguraDoTexto, color: cor }}>
            <div className="inline-flex h-10 items-center gap-3 rounded-full border border-current px-5 text-[15px] font-medium">
              <span>{comecou("marca.nome") ? dados.nome : "Sua marca"}</span>
              <span className="h-4 w-px bg-current opacity-50" />
              {etiquetaDaCapa("whitespace-nowrap")}
            </div>
            <div className="mt-5 inline-block rounded-[30px] border-[3px] border-current px-7 py-3.5">
              <h1 data-alvo="capa-titulo" className="whitespace-nowrap uppercase leading-none" style={{ fontSize: tamanho, fontFamily: tituloDaCapa?.fontFamily ?? GEOMETRICA, fontWeight: 800, letterSpacing: "-0.01em" }}>
                {tituloEmLinhas("inline italic", "ml-[0.22em] inline")}
              </h1>
            </div>
            {textoDaCapa("mt-7 max-w-[470px] text-[25px] leading-[1.25] opacity-95")}
            <span data-alvo="capa-botao" className="mt-8 inline-flex h-11 items-center rounded-full border-2 border-current px-6 text-[17px] font-medium lowercase">
              {txt("capa.botao", "Botão", textos.botao)}
            </span>
          </div>
        );
      }
      // Título empilhado enorme em letra de impacto, etiqueta num selo de pé ao lado, link com seta.
      case "gigante": {
        const tamanho = Math.min(caber(larguraDoTexto - 90, 0.5, 96, 210), Math.round(alturaDaCapa * 0.34));
        return (
          <div className="absolute top-1/2 flex -translate-y-1/2 items-start gap-5" style={{ ...ladoDoTexto(distancia), color: cor }}>
            <div>
              <h1 data-alvo="capa-titulo" className="uppercase" style={{ fontFamily: IMPACTO, fontSize: tamanho, lineHeight: 0.88, fontWeight: 400 }}>
                {tituloEmLinhas("whitespace-nowrap", "whitespace-nowrap")}
              </h1>
              <span data-alvo="capa-botao" className="mt-8 inline-flex items-center gap-3 text-[21px] font-medium lowercase" style={{ fontFamily: GEOMETRICA }}>
                <span className="grid h-9 w-9 place-items-center rounded-full border-2 border-current">
                  <ChevronRight className="h-4 w-4" strokeWidth={2.4} />
                </span>
                {txt("capa.botao", "Botão", textos.botao)}
              </span>
            </div>
            <div className="rounded-[22px] border-[3px] border-current px-2.5 py-5" style={{ writingMode: "vertical-rl", transform: "rotate(180deg)", marginTop: tamanho * 0.95 }}>
              {etiquetaDaCapa("whitespace-nowrap text-[30px] uppercase leading-none tracking-[0.03em]", { fontFamily: IMPACTO })}
            </div>
          </div>
        );
      }
      // Minimalista: título enorme e limpo, fio fino com a chamada, frase curta e link sublinhado.
      case "limpo": {
        const tamanho = Math.min(caber(larguraDoTexto, 0.5, 72, 150), Math.round(alturaDaCapa * 0.21));
        return (
          <div className="absolute top-1/2 -translate-y-1/2" style={{ ...ladoDoTexto(distancia), width: larguraDoTexto, color: cor }}>
            <div className="flex items-center gap-3.5 text-[12px] font-medium uppercase tracking-[0.3em] opacity-80">
              <span className="h-px w-12 bg-current" />
              {etiquetaDaCapa("")}
            </div>
            <h1 data-alvo="capa-titulo" className="mt-7" style={{ fontFamily: naFonteDaMarca(SANS), fontWeight: 500, fontSize: tamanho, lineHeight: 0.93, letterSpacing: "-0.055em" }}>
              {tituloEmLinhas("whitespace-nowrap", "whitespace-nowrap")}
            </h1>
            {textoDaCapa("mt-8 max-w-[340px] text-[16px] leading-[1.55] opacity-75")}
            <span data-alvo="capa-botao" className="mt-10 inline-flex items-center gap-2.5 border-b border-current pb-1.5 text-[15px] font-medium">
              {txt("capa.botao", "Botão", textos.botao)}
              <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
            </span>
          </div>
        );
      }
      // Chamada pequena, 1ª linha em serifa itálica, 2ª em sans pesada enorme, frase e botão de contorno.
      default:
        return (
          <div className="absolute top-1/2 -translate-y-1/2 text-center" style={{ ...ladoDoTexto(distancia), width: larguraDoTexto, color: cor }}>
            {etiquetaDaCapa("text-[30px] font-semibold lowercase leading-none", { fontFamily: GEOMETRICA })}
            <h1 data-alvo="capa-titulo" className="mt-4">
              {tituloEmLinhas(
                "whitespace-nowrap italic leading-[1.02]",
                "whitespace-nowrap lowercase leading-[0.98]",
                { fontFamily: SERIFA, fontWeight: 400, fontSize: caber(larguraDoTexto, 0.46, 52, 112), letterSpacing: "-0.01em" },
                { fontFamily: tituloDaCapa?.fontFamily ?? GEOMETRICA, fontWeight: 700, fontSize: caber(larguraDoTexto, 0.56, 60, 150), letterSpacing: "-0.03em" },
              )}
            </h1>
            {textoDaCapa("mx-auto mt-6 max-w-[480px] text-[23px] font-semibold leading-[1.25] opacity-95")}
            <span data-alvo="capa-botao" className="mt-8 inline-flex h-[50px] items-center rounded-full border-2 border-current px-7 text-[18px] font-medium lowercase">
              {txt("capa.botao", "Botão", textos.botao)}
            </span>
          </div>
        );
    }
  };
  /** Setas finas meio encaixadas na borda e três bolinhas, como nas lojas grandes. */
  const setasEBolinhas = (claro: boolean) => (
    <>
      {[ChevronLeft, ChevronRight].map((Seta, i) => (
        <span
          key={i}
          className={`absolute top-1/2 grid h-[72px] w-[38px] -translate-y-1/2 place-items-center backdrop-blur-sm ${claro ? "bg-white/60 text-[#141414]/70" : "bg-white/25 text-white"} ${i === 0 ? "left-0 rounded-r-full pr-1" : "right-0 rounded-l-full pl-1"}`}
        >
          <Seta className="h-5 w-5" strokeWidth={1.3} />
        </span>
      ))}
      <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-3">
        {[0, 1, 2].map((i) => (
          <span key={i} className={`rounded-full ${i === 0 ? "h-2.5 w-2.5" : "h-2 w-2 opacity-55"} ${claro ? "bg-[#141414]" : "bg-white"}`} />
        ))}
      </div>
    </>
  );
  const capaDaLoja = () => {
    const base = { opacity: apareceu("capa") };
    switch (textos.variacoes.capa) {
      // Estúdio claro: fundo creme que entra pela foto, letreiro escuro.
      case "estudio":
        return (
          <section data-secao="capa" className="relative overflow-hidden" style={{ ...base, height: alturaDaCapa, background: "#EEECE7" }}>
            {alvoDaFoto}
            {foto(enquadrar(72, 30))}
            <div className={`absolute inset-y-0 w-[62%] ${fotoAEsquerda ? "right-0" : "left-0"} ${degrade} from-[#EEECE7] via-[#EEECE7]/80 to-transparent`} />
            {letreiroDaCampanha(true, Math.min(640, L * 0.45), margem + 24)}
            {setasEBolinhas(true)}
          </section>
        );
      // Cartão editorial: capa dentro de um cartão arredondado, marcador 01-02-03.
      case "cartao":
        return (
          <section data-secao="capa" className="bg-white p-5" style={base}>
            <div className="relative overflow-hidden rounded-[22px]" style={{ height: alturaDaCapa - 40, background: "#CFC6BA" }}>
              {alvoDaFoto}
              {foto(enquadrar(60, 30))}
              <div
                className={`absolute inset-0 ${degrade} ${ladoClaro ? "from-white/45 via-white/10" : "from-black/50 via-black/10"} to-transparent`}
                style={{ opacity: Math.max(capa, 0.3) }}
              />
              {letreiroDaCampanha(ladoClaro, Math.min(580, L * 0.42), margem + 8)}
              {/* Pílula escura: o marcador fica legível sobre foto clara ou escura. */}
              <div
                className="absolute top-1/2 flex -translate-y-1/2 flex-col items-center gap-3 rounded-full bg-black/30 px-2.5 py-4 text-[12px] text-white/70 backdrop-blur-sm"
                style={fotoAEsquerda ? { left: margem * 0.6 } : { right: margem * 0.6 }}
              >
                <span className="font-semibold text-white">01</span>
                <span className="h-10 w-px bg-white/60" />
                <span>02</span>
                <span className="h-10 w-px bg-white/40" />
                <span>03</span>
              </div>
            </div>
          </section>
        );
      /*
        Capas que mudam a primeira tela inteira (27/11/2026, "é sempre o mesmo modelo").
        Mesmos campos da montagem (capa-foto, -etiqueta, -titulo, -texto, -botao), outro desenho.
      */
      // Foto alta de ponta a ponta, título enorme embaixo, no canto oposto à pessoa (loja de esporte).
      case "rodape": {
        const altura = Math.round(Math.min(Math.max(L * 0.52, 600), 900));
        const impacto = !letra || letra === "energia";
        const tamanho = Math.min(caber(Math.min(780, L * 0.55), impacto ? 0.47 : 0.6, 76, 168), Math.round(altura * 0.2));
        return (
          <section data-secao="capa" className="relative overflow-hidden" style={{ ...base, height: altura, background: "#1C1C1C" }}>
            {alvoDaFoto}
            {foto(enquadrar(62, 24))}
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" style={{ opacity: Math.max(capa, 0.3) }} />
            <div className={`absolute bottom-0 text-white ${fotoAEsquerda ? "text-right" : ""}`} style={{ ...ladoDoTexto(margem), paddingBottom: 60 }}>
              {etiquetaDaCapa("text-[14px] font-semibold uppercase tracking-[0.2em] text-white/85")}
              <h1
                data-alvo="capa-titulo"
                className="mt-4 uppercase"
                style={impacto ? { fontFamily: IMPACTO, fontSize: tamanho, lineHeight: 0.9, fontWeight: 400 } : { fontFamily: tituloDaCapa?.fontFamily, fontSize: tamanho, lineHeight: 0.95, fontWeight: 800, letterSpacing: "-0.03em" }}
              >
                {tituloEmLinhas("whitespace-nowrap", "whitespace-nowrap")}
              </h1>
              {textoDaCapa(`mt-5 max-w-[520px] text-[19px] leading-[1.4] text-white/90 ${fotoAEsquerda ? "ml-auto" : ""}`)}
              <div className={`mt-8 flex items-center gap-7 ${fotoAEsquerda ? "justify-end" : ""}`}>
                <span data-alvo="capa-botao" className="inline-flex h-[52px] items-center rounded-full bg-white px-8 text-[16px] font-semibold text-[#111]">
                  {txt("capa.botao", "Botão", textos.botao)}
                </span>
                <span data-ir="catalogo" className="border-b-2 border-white/80 pb-1 text-[15px] font-semibold">
                  Ver tudo
                </span>
              </div>
            </div>
          </section>
        );
      }
      // Metade num bloco de cor com o título, metade foto (boutique). A foto fica do lado da pessoa.
      case "dividida": {
        const altura = alturaDaCapa + 60;
        const bloco = escura ? "#141414" : p("cores") > 0.5 ? claroComCor(dados.destaque) : "#EFEBE5";
        const cor = escura ? "#F2F2F2" : "#141414";
        const larguraDoTexto = L / 2 - margem * 2;
        const tamanho = caber(larguraDoTexto, letra === "elegante" ? 0.5 : 0.56, 54, 112);
        return (
          <section data-secao="capa" className="grid grid-cols-2" style={{ ...base, height: altura }}>
            <div className="relative flex flex-col justify-center transition-colors duration-500" style={{ background: bloco, color: cor, order: fotoAEsquerda ? 2 : 1, paddingLeft: margem, paddingRight: margem }}>
              <div className="flex items-center gap-3.5 text-[12px] font-semibold uppercase tracking-[0.28em] opacity-75">
                <span className="h-px w-10 bg-current" />
                {etiquetaDaCapa("")}
              </div>
              <h1 data-alvo="capa-titulo" className="mt-7" style={{ ...(tituloDaCapa ?? { fontFamily: SERIFA, fontWeight: 400 }), fontSize: tamanho, lineHeight: 1 }}>
                {tituloEmLinhas("whitespace-nowrap", "whitespace-nowrap")}
              </h1>
              {textoDaCapa("mt-7 max-w-[440px] text-[18px] leading-[1.5] opacity-80")}
              <span
                data-alvo="capa-botao"
                className="mt-10 inline-flex h-[54px] w-fit items-center gap-3 px-9 text-[14px] font-semibold uppercase tracking-[0.14em] text-white transition-colors duration-500"
                style={{ background: escura ? dados.destaque : escuro }}
              >
                {txt("capa.botao", "Botão", textos.botao)}
                <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
              </span>
              <div className="absolute bottom-8 flex items-center gap-5 text-[13px] font-medium tracking-[0.1em]" style={{ left: margem }}>
                <span>01</span>
                <span className="h-px w-16 bg-current opacity-40" />
                <span className="opacity-50">03</span>
              </div>
            </div>
            <div className="relative overflow-hidden" style={{ order: fotoAEsquerda ? 1 : 2, background: "#D8D4CE" }}>
              <div data-alvo="capa-foto" className="absolute inset-0" />
              {foto(enquadrar(88, 28))}
            </div>
          </section>
        );
      }
      // A capa grande e duas categorias ao lado, cada uma com a sua foto e o nome (mosaico).
      case "mosaico": {
        const altura = alturaDaCapa + 80;
        const vao = 8;
        const lado = [0, 1].map((k) => {
          const nome = textos.categorias[k] ?? null;
          const fotoDoLado = nome ? fotoDaCategoria({ ...dados, itens }, nome) : { src: null, gerada: false };
          const reserva = fotoDoAtalho({ ...dados, itens }, k + 1);
          const src = fotoDoLado.src ?? reserva.src;
          const deProduto = fotoDoLado.src ? !fotoDoLado.gerada : reserva.produto;
          return { nome: nome ?? (k === 0 ? textos.novidades : textos.essenciais), ir: nome ? `catalogo:${nome}` : "catalogo", src, deProduto };
        });
        return (
          <section data-secao="capa" className="grid grid-cols-[1.75fr_1fr] grid-rows-2" style={{ ...base, height: altura, gap: vao, padding: vao, background: fundoDaPagina }}>
            <div className="relative row-span-2 overflow-hidden rounded-[10px]" style={{ background: "#CBD3DC" }}>
              <div data-alvo="capa-foto" className="absolute inset-0" />
              {foto(enquadrar(64, 28))}
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/5 to-transparent" style={{ opacity: Math.max(capa, 0.3) }} />
              <div className="absolute bottom-0 text-white" style={{ left: margem * 0.8, paddingBottom: 48, right: margem }}>
                {etiquetaDaCapa("text-[13px] font-semibold uppercase tracking-[0.2em] text-white/85")}
                <h1 data-alvo="capa-titulo" className="mt-4" style={{ ...(tituloDaCapa ?? { fontFamily: GEOMETRICA, fontWeight: 700 }), fontSize: caber(L * 0.45, 0.55, 56, 120), lineHeight: 0.98 }}>
                  {tituloEmLinhas("whitespace-nowrap", "whitespace-nowrap")}
                </h1>
                <span data-alvo="capa-botao" className="mt-7 inline-flex h-[50px] items-center rounded-full bg-white px-7 text-[15px] font-semibold text-[#111]">
                  {txt("capa.botao", "Botão", textos.botao)}
                </span>
              </div>
            </div>
            {lado.map((l, k) => (
              <div key={k} data-ir={l.ir} className="relative overflow-hidden rounded-[10px]" style={{ background: l.src ? (l.deProduto ? CINZA_DA_FOTO : CINZA) : escuro }}>
                {l.src && (
                  <Foto src={l.src} mostrar={capa} className={l.deProduto ? "inset-0 h-full w-full object-contain p-[12%] mix-blend-multiply" : "inset-0 h-full w-full object-cover"} style={{ objectPosition: "50% 25%" }} />
                )}
                {l.src && !l.deProduto && <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" style={{ opacity: capa }} />}
                <div className={`absolute bottom-0 left-0 right-0 flex items-end justify-between p-6 ${l.src && l.deProduto ? "text-[#141414]" : "text-white"}`}>
                  <span className="text-[24px] font-semibold leading-none" style={{ fontFamily: (tituloDaCapa ?? estiloDoTitulo).fontFamily }}>
                    {l.nome}
                  </span>
                  <span className="grid h-11 w-11 place-items-center rounded-full border border-current">
                    <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
                  </span>
                </div>
              </div>
            ))}
          </section>
        );
      }
      // O nome da loja enorme por cima da foto, topo só com palavras (moda editorial).
      case "revista": {
        const altura = Math.round(Math.min(Math.max(L * 0.56, 640), 940));
        const cor = topoClaro ? "#141414" : "#FFFFFF";
        const nome = comecou("marca.nome") ? dados.nome : "Sua marca";
        // Largura média de uma letra maiúscula: a serifa clássica é estreita; sem serifa e a fonte da marca, mais largas.
        const fonteDoNome = tituloDaCapa?.fontFamily ?? SERIFA;
        const porLetra = !fonteDaMarca && String(fonteDoNome).includes("Playfair") ? 0.62 : 0.76;
        const tamanhoDoNome = Math.round(Math.min((L - margem * 2) / (Math.max(nome.length, 4) * porLetra), altura * 0.36));
        return (
          <section data-secao="capa" className="relative overflow-hidden" style={{ ...base, height: altura, background: "#BDBAB4" }}>
            {alvoDaFoto}
            {foto("50% 30%")}
            <div className={`absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b ${topoClaro ? "from-white/30" : "from-black/40"} to-transparent`} style={{ opacity: Math.max(capa, 0.3) }} />
            <div className={`absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t ${topoClaro ? "from-white/35" : "from-black/45"} to-transparent`} style={{ opacity: Math.max(capa, 0.3) }} />
            <div data-alvo="marca" className="absolute inset-x-0" style={{ top: ALTURA_DO_MINIMO + 4, color: cor, ...pad }}>
              {logo && p("marca.logo") > 0 && (
                <img src={logo.src} alt="" className="mb-3 block h-[52px] w-auto max-w-[200px] object-contain" style={{ opacity: p("marca.logo"), filter: inverterNoTopo(logo.tom, !topoClaro) ? "invert(1)" : undefined }} />
              )}
              <p
                className="whitespace-nowrap uppercase"
                style={{ fontFamily: fonteDoNome, fontWeight: tituloDaCapa?.fontWeight ?? 400, fontSize: tamanhoDoNome, lineHeight: 0.82, letterSpacing: "-0.035em" }}
              >
                {nome}
              </p>
            </div>
            <div className="absolute bottom-0 flex w-full items-end justify-between" style={{ color: cor, paddingBottom: 44, ...pad }}>
              <div>
                {etiquetaDaCapa("text-[12px] font-medium uppercase tracking-[0.3em] opacity-85")}
                <h1 data-alvo="capa-titulo" className="mt-3 text-[15px] font-semibold uppercase tracking-[0.3em]">
                  {txt("capa.titulo", "Título da coleção", textos.capaTitulo)}
                </h1>
                <span data-alvo="capa-botao" className="mt-6 inline-flex border-b border-current pb-1 text-[13px] font-semibold uppercase tracking-[0.2em]">
                  {txt("capa.botao", "Botão", textos.botao)}
                </span>
              </div>
              <div className="flex items-center gap-4 text-[12px] font-medium tracking-[0.18em]">
                <span>01</span>
                <span className="h-px w-14 bg-current opacity-50" />
                <span className="opacity-60">03</span>
              </div>
            </div>
          </section>
        );
      }
      // Marca no centro: foto cheia e o nome grande no meio, sem título longo.
      case "marca":
        return (
          <section data-secao="capa" className="relative overflow-hidden" style={{ ...base, height: alturaDaCapa, background: "#D9D6D1" }}>
            {alvoDaFoto}
            {foto("50% 28%")}
            <div className="absolute inset-0 bg-black/15" style={{ opacity: capa }} />
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-white">
              {etiquetaDaCapa("text-[12px] font-medium uppercase tracking-[0.4em] text-white/85")}
              <p className="mt-3 whitespace-nowrap text-[104px] font-bold uppercase leading-none tracking-[0.12em] drop-shadow-[0_2px_18px_rgba(0,0,0,0.18)]" style={{ fontFamily: tituloDaCapa?.fontFamily ?? GEOMETRICA, marginRight: "-0.12em" }}>
                {comecou("marca.nome") ? dados.nome : "Sua marca"}
              </p>
              <h1 data-alvo="capa-titulo" className="mt-4 text-[14px] font-medium uppercase tracking-[0.45em] text-white/90" style={{ marginRight: "-0.45em" }}>
                {txt("capa.titulo", "Título da coleção", textos.capaTitulo)}
              </h1>
              <span data-alvo="capa-botao" className="mt-8 border-b border-white/80 pb-1 text-[13px] font-semibold uppercase tracking-[0.18em]">
                {txt("capa.botao", "Botão", textos.botao)}
              </span>
            </div>
            <div className="absolute bottom-7 flex gap-3" style={{ right: margem }}>
              {[ChevronLeft, ChevronRight].map((Seta, i) => (
                <span key={i} className="grid h-[52px] w-[52px] place-items-center border border-white/60 text-white">
                  <Seta className="h-5 w-5" strokeWidth={1.4} />
                </span>
              ))}
            </div>
          </section>
        );
      // Foto cheia: letreiro de campanha, setas finas na borda e bolinhas.
      default:
        return (
          <section data-secao="capa" className="relative overflow-hidden" style={{ ...base, height: alturaDaCapa, background: "#CBD3DC" }}>
            {alvoDaFoto}
            {foto(enquadrar(66, 30))}
            <div
              className={`absolute inset-0 ${degrade} ${ladoClaro ? "from-white/45 via-white/10" : "from-black/45 via-black/10"} to-transparent`}
              style={{ opacity: Math.max(capa, 0.3) }}
            />
            {letreiroDaCampanha(ladoClaro, Math.min(660, L * 0.44), margem + 24)}
            {setasEBolinhas(ladoClaro)}
          </section>
        );
    }
  };

  // As categorias se ajustam à quantidade real quando a etapa delas termina.
  const fimDasCategorias = m.etapas.find((e) => e.fase === "personalizacao" && e.secao === "categorias")?.t1 ?? m.fimDoModelo;
  const categoriasProntas = t >= fimDasCategorias;
  const notas = [0, 1, 2, 3];

  /** Título das seções sem vitrine (categorias, avaliações): segue o desenho da página. */
  const tituloSimples = (texto: string, centro: boolean) =>
    editorial ? (
      <div className="border-b pb-4" style={{ borderColor: linhaDaPagina }}>
        <h2 className="text-[15px] font-medium uppercase tracking-[0.22em]" style={{ color: tinta, fontFamily: naFonteDaMarca(SANS) }}>
          {texto}
        </h2>
      </div>
    ) : (
      <h2 className={`text-[34px] font-semibold uppercase leading-none ${centro ? "text-center" : ""}`} style={{ ...estiloDoTitulo, color: tinta }}>
        {texto}
        {pagina.chamada === "manifesto" && <span style={{ color: corDoPonto }}>.</span>}
      </h2>
    );

  /* ----- Categorias: quadrados (clássica), retratos com botão (boutique) ou foto com o nome embaixo ----- */
  const categoriasDaLoja = () => {
    const desenho = pagina.categorias;
    const maximo = desenho === "quadrados" ? 6 : 4;
    const colunas = categoriasProntas ? Math.min(maximo, Math.max(desenho === "quadrados" ? 3 : 2, textos.categorias.length)) : maximo;
    const cartao = (i: number) => {
      const nome = textos.categorias[i];
      if (categoriasProntas && !nome) return <div key={i} />;
      const pronto = nome ? p(`categoria.${i}`) : 0;
      const foto = nome ? fotoDaCategoria({ ...dados, itens }, nome) : { src: null, gerada: false };
      const rotulo = nome && pronto > 0.3 ? nome : "Categoria";
      const imagem = foto.gerada ? (
        <Foto src={foto.src} mostrar={pronto} className="inset-0 h-full w-full object-cover" />
      ) : (
        <Foto src={foto.src} mostrar={pronto} className="inset-0 h-full w-full object-contain p-[14%] mix-blend-multiply" />
      );
      if (desenho === "retratos")
        // Retrato alto com o nome e um botão por cima (foto gerada) ou embaixo da peça (foto de produto).
        return (
          <div key={i} data-alvo={`categoria-${i}`} className="relative aspect-[3/4.3] overflow-hidden rounded-[4px]" style={{ background: foto.gerada ? CINZA : CINZA_DA_FOTO }}>
            {imagem}
            {foto.gerada && <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/5 to-transparent" style={{ opacity: pronto }} />}
            <div className={`absolute inset-x-0 bottom-0 flex flex-col items-center pb-7 ${foto.gerada ? "text-white" : "text-[#141414]"}`}>
              <span className="text-[19px] font-bold uppercase tracking-[0.06em]">{rotulo}</span>
              <span className={`mt-3.5 inline-flex h-10 items-center rounded-full px-7 text-[12.5px] font-semibold uppercase tracking-[0.1em] ${foto.gerada ? "bg-white text-[#141414]" : "bg-[#141414] text-white"}`}>
                Comprar
              </span>
            </div>
          </div>
        );
      if (desenho === "legenda")
        // Foto grande e o nome embaixo, fora da foto.
        return (
          <div key={i}>
            <div data-alvo={`categoria-${i}`} className={`relative overflow-hidden ${editorial ? "aspect-[3/4]" : "aspect-[4/5] rounded-[6px]"}`} style={{ background: foto.gerada ? cinzaDaPagina : CINZA_DA_FOTO }}>
              {imagem}
            </div>
            <p
              className={editorial ? "mt-3 text-[12.5px] uppercase tracking-[0.16em]" : "mt-3.5 text-[17px] font-semibold"}
              style={{ color: tinta, ...(editorial ? {} : { fontFamily: estiloDoTitulo.fontFamily }) }}
            >
              {rotulo}
            </p>
          </div>
        );
      // Quadrado: foto gerada cheia com o nome por cima; foto de produto recortada no cinza.
      if (foto.gerada)
        return (
          <div key={i} data-alvo={`categoria-${i}`} className="relative flex aspect-[1.05] flex-col items-center justify-end overflow-hidden pb-4" style={{ background: CINZA }}>
            {imagem}
            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" style={{ opacity: pronto }} />
            <span className="relative text-[12px] font-medium uppercase tracking-[0.12em] text-white" style={{ opacity: pronto > 0.3 ? 1 : 0 }}>
              {nome}
            </span>
          </div>
        );
      return (
        <div key={i} data-alvo={`categoria-${i}`} className="relative flex aspect-[1.05] flex-col items-center justify-end pb-4" style={{ background: escura ? CINZA_DA_FOTO : CINZA }}>
          <div className="absolute inset-x-0 top-0 bottom-10">
            <Foto src={foto.src} mostrar={pronto} className="inset-0 h-full w-full object-contain p-[16%] mix-blend-multiply" />
          </div>
          <span className="relative text-[11px] uppercase tracking-[0.08em] text-[#3A3A3A]">{rotulo}</span>
        </div>
      );
    };
    const titulo = desenho === "retratos" ? "O que você procura?" : desenho === "legenda" ? (editorial ? "Categorias" : "Compre por categoria") : null;
    return (
      <section
        key="categorias"
        data-secao="categorias"
        className={desenho === "quadrados" ? "py-6" : editorial ? "pt-[64px]" : "pt-[72px]"}
        style={{ opacity: apareceu("categorias"), paddingLeft: margem, paddingRight: margem }}
      >
        {titulo && <div className="mb-9">{tituloSimples(titulo, desenho === "retratos")}</div>}
        {categoriasProntas && textos.categorias.length === 0 ? (
          <div className="h-[150px]">
            <Vaga texto="Crie as categorias da loja no editor" />
          </div>
        ) : (
          // Uma coluna por categoria, sem buraco no fim da linha.
          <div className={`grid ${editorial ? "gap-3" : desenho === "quadrados" ? "gap-4" : "gap-5"}`} style={{ gridTemplateColumns: `repeat(${colunas}, minmax(0, 1fr))` }}>
            {Array.from({ length: colunas }, (_, i) => cartao(i))}
          </div>
        )}
      </section>
    );
  };

  /* ----- Chamada: faixa escura centralizada ou manifesto (título enorme com ponto na cor da marca) ----- */
  const chamadaDaLoja = () => {
    if (pagina.chamada === "manifesto") {
      const tituloSemPonto = textos.chamadaTitulo.replace(/[!.?]+$/, "");
      const corDaSeta = corLegivel(corDoPonto, false) === "#141414" ? "#141414" : "#FFFFFF";
      return (
        <section key="chamada" data-secao="chamada" className="py-[96px]" style={{ opacity: apareceu("chamada"), background: fundoDaPagina, color: tinta, paddingLeft: margem, paddingRight: margem }}>
          <div className="flex items-end justify-between gap-14">
            <h2 data-alvo="chamada-titulo" className="uppercase" style={{ fontFamily: IMPACTO, fontWeight: 400, fontSize: Math.round(Math.min(136, L * 0.078)), lineHeight: 0.9, maxWidth: L * 0.6 }}>
              {txt("chamada.titulo", "Título da chamada", tituloSemPonto)}
              {ponto("chamada.titulo")}
            </h2>
            <div className="w-[380px] shrink-0 pb-3">
              <p data-alvo="chamada-texto" className="text-[18px] leading-[1.5]" style={{ color: tintaSuave }}>
                {txt("chamada.texto", "Uma frase curta convidando para conhecer a loja.", textos.chamadaTexto)}
              </p>
              <span data-alvo="chamada-botao" className="mt-8 inline-flex h-[54px] items-stretch overflow-hidden rounded-[4px]">
                <span className="flex items-center px-7 text-[15px] font-semibold uppercase tracking-[0.08em]" style={{ background: tinta, color: fundoDaPagina }}>
                  {txt("chamada.botao", "Botão", textos.chamadaBotao)}
                </span>
                <span className="grid w-[54px] place-items-center transition-colors duration-500" style={{ background: corDoPonto, color: corDaSeta }}>
                  <ArrowRight className="h-5 w-5" strokeWidth={2} />
                </span>
              </span>
            </div>
          </div>
        </section>
      );
    }
    // Depois de uma vitrine ou das categorias grandes, a faixa ganha respiro; logo após os quadrados, encosta neles.
    const anterior = pagina.ordem[pagina.ordem.indexOf("chamada") - 1];
    const respiro = !!anterior && !(anterior === "categorias" && pagina.categorias === "quadrados");
    return (
      <section
        key="chamada"
        data-secao="chamada"
        className={`py-[76px] text-center text-white transition-colors duration-500 ${respiro ? "mt-[80px]" : ""}`}
        style={{ opacity: apareceu("chamada"), background: escura ? "#161616" : escuro }}
      >
        <h2 data-alvo="chamada-titulo" className="text-[50px] font-bold uppercase leading-none tracking-[0.01em]" style={estiloDoTitulo}>
          {txt("chamada.titulo", "Título da chamada", textos.chamadaTitulo)}
        </h2>
        {/* Frase em branco, maior e em até duas linhas; botão curto na mesma letra do título. */}
        <p data-alvo="chamada-texto" className="mx-auto mt-5 max-w-[520px] text-[21px] leading-[1.4] text-white" style={{ textWrap: "balance" }}>
          {txt("chamada.texto", "Uma frase curta convidando para conhecer a loja.", textos.chamadaTexto)}
        </p>
        <Pilula alvo="chamada-botao" fundo="#FFFFFF" cor={escuro} className="mt-8 h-[58px] px-12 text-[21px] uppercase" style={{ ...estiloDoTitulo, fontStyle: "normal", fontWeight: 400 }}>
          {txt("chamada.botao", "Botão", textos.chamadaBotao)}
        </Pilula>
      </section>
    );
  };

  /* ----- Atalhos: três cartões ou duas fotos grandes lado a lado ----- */
  const atalhosDaLoja = () => {
    const desenho = variacoes.atalhos;
    /** Foto do atalho (gerada no estilo da loja, de produto recortada, ou a cor da loja). */
    const fotoDoBloco = (i: number, pronto: number) => {
      const { src: foto, produto: ehProduto } = fotoDoAtalho({ ...dados, itens }, i);
      return {
        ehProduto,
        fundo: pronto > 0.5 ? (ehProduto ? CINZA_DA_FOTO : escuro) : "#DADADA",
        imagem:
          foto || pronto < 0.5 ? (
            <Foto
              src={foto}
              mostrar={pronto}
              className={`inset-0 h-full w-full ${ehProduto ? "object-contain p-[12%] mix-blend-multiply" : "object-cover"}`}
              style={ehProduto ? undefined : { objectPosition: "50% 20%" }}
            />
          ) : null,
      };
    };
    const secao = (filhos: ReactNode, comMargem = true, classe = "mt-[72px]") => (
      <section key="atalhos" data-secao="atalhos" className={classe} style={{ opacity: apareceu("atalhos"), ...(comMargem ? { paddingLeft: margem, paddingRight: margem } : {}) }}>
        {filhos}
      </section>
    );
    const titulo = (i: number, pronto: number) => (pronto > 0.5 ? textos.atalhos[i].titulo : "Título");
    const legenda = (i: number, pronto: number, reserva: string) => (pronto > 0.5 ? textos.atalhos[i].legenda : reserva);

    // Esporte: duas fotos com o texto e o botão branco por cima.
    if (desenho === "faixa")
      return secao(
        <div className="grid grid-cols-2 gap-4">
          {[1, 2].map((i) => {
            const pronto = p(`destaque.${i}`);
            const f = fotoDoBloco(i, pronto);
            return (
              <div key={i} data-alvo={`destaque-${i}`} className="relative aspect-[5/6] overflow-hidden rounded-[6px] transition-colors duration-500" style={{ background: f.fundo }}>
                {f.imagem}
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/5 to-transparent" />
                <div className="absolute bottom-10 left-10 right-10 text-white">
                  <p className="text-[14px] text-white/85">{pronto > 0.5 ? dados.etiqueta : "Legenda"}</p>
                  <p className="mt-1.5 text-[44px] font-semibold uppercase leading-none" style={estiloDoTitulo}>
                    {titulo(i, pronto)}
                  </p>
                  <span className="mt-6 inline-flex h-11 items-center rounded-full bg-white px-6 text-[14px] font-semibold text-[#141414]">{legenda(i, pronto, "Botão")}</span>
                </div>
              </div>
            );
          })}
        </div>,
      );

    // Campanha: fotos retas, sem nada por cima; o texto vem embaixo, fora da foto, com botão preto.
    if (desenho === "legenda")
      return secao(
        <div className="grid grid-cols-2 gap-3">
          {[1, 2].map((i) => {
            const pronto = p(`destaque.${i}`);
            const f = fotoDoBloco(i, pronto);
            return (
              <div key={i}>
                <div data-alvo={`destaque-${i}`} className="relative aspect-[4/3] overflow-hidden transition-colors duration-500" style={{ background: f.fundo }}>
                  {f.imagem}
                </div>
                <div className="mt-6 flex items-end justify-between gap-6" style={{ color: tinta }}>
                  <div>
                    <p className="text-[15px]" style={{ color: tintaSuave }}>
                      {pronto > 0.5 ? dados.etiqueta : "Legenda"}
                    </p>
                    <p className="mt-1 text-[34px] font-semibold uppercase leading-none" style={estiloDoTitulo}>
                      {titulo(i, pronto)}
                    </p>
                  </div>
                  <span className="inline-flex h-11 shrink-0 items-center rounded-full px-6 text-[14px] font-semibold text-white transition-colors duration-500" style={{ background: escura ? dados.destaque : "#141414" }}>
                    {legenda(i, pronto, "Botão")}
                  </span>
                </div>
              </div>
            );
          })}
        </div>,
        true,
        "mt-[88px]",
      );

    // Boutique: uma foto alta e outra mais baixa, título no centro e botão de contorno.
    if (desenho === "assimetrica")
      return secao(
        <div className="grid grid-cols-[1.25fr_1fr] items-end gap-8">
          {[1, 2].map((i, k) => {
            const pronto = p(`destaque.${i}`);
            const f = fotoDoBloco(i, pronto);
            return (
              <div
                key={i}
                data-alvo={`destaque-${i}`}
                className={`relative overflow-hidden rounded-[18px] transition-colors duration-500 ${k === 0 ? "aspect-[4/5]" : "aspect-[4/4.4]"}`}
                style={{ background: f.fundo }}
              >
                {f.imagem}
                <div className="absolute inset-0 bg-black/25" style={{ opacity: pronto }} />
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-white">
                  <p className="text-[48px] leading-none" style={{ ...(tituloDaCapa ?? { fontFamily: SERIFA, fontWeight: 400 }), fontSize: 48 }}>
                    {titulo(i, pronto)}
                  </p>
                  <span className="mt-6 inline-flex h-11 items-center rounded-full border-[1.5px] border-white px-7 text-[13px] font-semibold uppercase tracking-[0.12em]">
                    {legenda(i, pronto, "Botão")}
                  </span>
                </div>
              </div>
            );
          })}
        </div>,
        true,
        "mt-[88px]",
      );

    // Editorial: duas fotos de ponta a ponta, sem espaço; só o nome, pequeno e espaçado, e um link sublinhado.
    if (desenho === "colada")
      return secao(
        <div className="grid grid-cols-2 gap-0">
          {[1, 2].map((i) => {
            const pronto = p(`destaque.${i}`);
            const f = fotoDoBloco(i, pronto);
            return (
              <div key={i} data-alvo={`destaque-${i}`} className="relative aspect-[5/6] overflow-hidden transition-colors duration-500" style={{ background: f.fundo }}>
                {f.imagem}
                <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                <div className="absolute inset-x-0 bottom-10 text-center text-white">
                  <p className="text-[22px] font-medium uppercase tracking-[0.28em]" style={{ marginRight: "-0.28em" }}>
                    {titulo(i, pronto)}
                  </p>
                  <span className="mt-3 inline-block border-b border-white/80 pb-0.5 text-[12.5px] uppercase tracking-[0.16em]">{legenda(i, pronto, "Legenda")}</span>
                </div>
              </div>
            );
          })}
        </div>,
        false,
      );

    return (
      <section key="atalhos" data-secao="atalhos" className="mt-[80px] py-10" style={{ opacity: apareceu("atalhos"), background: escura ? fundoDaPagina : CINZA, paddingLeft: margem, paddingRight: margem }}>
        <div className="grid grid-cols-3 gap-6">
          {textos.atalhos.map((atalho, i) => {
            const pronto = p(`destaque.${i}`);
            const { src: foto, produto: ehProduto } = fotoDoAtalho({ ...dados, itens }, i);
            return (
              <div key={i} className="p-3" style={{ background: escura ? "#1A1A1A" : "#FFFFFF" }}>
                <div
                  data-alvo={`destaque-${i}`}
                  className="relative aspect-[16/10] overflow-hidden transition-colors duration-500"
                  style={{ background: pronto > 0.5 ? (ehProduto ? CINZA_DA_FOTO : escuro) : "#DADADA" }}
                >
                  {/* Sem foto: fica a cor da loja (nada inventado no lugar). */}
                  {foto || pronto < 0.5 ? (
                    <Foto
                      src={foto}
                      mostrar={pronto}
                      className={`inset-0 h-full w-full ${ehProduto ? "object-contain p-6 mix-blend-multiply" : "object-cover"}`}
                      // Foto 4:3 no cartão 16:10: corta embaixo, não a cabeça.
                      style={ehProduto ? undefined : { objectPosition: "50% 20%" }}
                    />
                  ) : null}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
                  <div className="absolute bottom-5 left-5 text-white">
                    <p className="text-[11.5px] text-white/80">{pronto > 0.5 ? atalho.legenda : "Legenda"}</p>
                    <p className="mt-1 text-[24px] font-light uppercase tracking-[0.06em]" style={{ fontFamily: CONDENSADA }}>
                      {pronto > 0.5 ? atalho.titulo : "Título"}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  /* ----- Avaliações: só as de verdade; até existirem, um aviso ----- */
  const avaliacoesDaLoja = () => (
    <section key="avaliacoes" data-secao="avaliacoes" className="py-[64px]" style={{ opacity: apareceu("avaliacoes"), paddingLeft: margem, paddingRight: margem }}>
      {tituloSimples("Avaliações dos clientes", true)}
      <div data-alvo="avaliacoes" className="mx-auto mt-9 max-w-[980px]">
        {p("avaliacoes") > 0.5 ? (
          <div className="border px-8 py-10 text-center" style={{ background: cinzaDaPagina, borderColor: linhaDaPagina }}>
            <div className="flex justify-center gap-1" style={{ color: escura ? "#3A3A3A" : "#D4D4D4" }}>
              {[0, 1, 2, 3, 4].map((k) => (
                <Star key={k} className="h-5 w-5 fill-current" />
              ))}
            </div>
            <p className="mt-3 text-[15px]" style={{ color: tintaSuave }}>
              As avaliações dos seus clientes aparecem aqui depois das primeiras compras.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-4">
            {notas.map((k) => (
              <div key={k} className="px-5 py-6" style={{ background: cinzaDaPagina }}>
                <div className="flex gap-1" style={{ color: escura ? "#3A3A3A" : "#D4D4D4" }}>
                  {[0, 1, 2, 3, 4].map((e) => (
                    <Star key={e} className="h-4 w-4 fill-current" />
                  ))}
                </div>
                <div className="mt-4 h-2.5 w-[85%] rounded-full" style={{ background: linhaDaPagina }} />
                <div className="mt-2 h-2.5 w-[60%] rounded-full" style={{ background: linhaDaPagina }} />
                <p className="mt-5 text-[12.5px] text-[#9A9A9A]">Nome do cliente</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );

  /* ----- Frase da marca ----- */
  const fraseDaLoja = () => (
    <section key="frase" data-secao="frase" className={`text-center ${editorial ? "mt-[72px] py-[88px]" : "py-[60px]"}`} style={{ opacity: apareceu("frase"), background: editorial ? fundoDaPagina : cinzaDaPagina }}>
      {!editorial && <div className="mx-auto mb-10 h-px" style={{ width: L - 2 * margem, background: linhaDaPagina }} />}
      <p
        data-alvo="frase"
        className={`mx-auto max-w-[680px] ${editorial ? "text-[30px] font-light leading-[1.35]" : "text-[22px] leading-[1.45]"}`}
        style={{ color: tinta, textWrap: "balance", ...(editorial ? { fontFamily: naFonteDaMarca(SANS), letterSpacing: "-0.01em" } : {}) }}
      >
        {txt("frase", "Uma frase que diz quem é a sua marca e chama para a loja.", textos.frase)}
      </p>
      {editorial ? (
        <span data-alvo="frase-botao" className="mt-8 inline-block border-b pb-0.5 text-[13px] uppercase tracking-[0.16em]" style={{ color: tinta, borderColor: tinta }}>
          {txt("frase.botao", "Botão", dados.botao)}
        </span>
      ) : (
        <Pilula alvo="frase-botao" fundo={escura ? "#FFFFFF" : escuro} cor={escura ? "#141414" : "#FFFFFF"} className="mt-7 h-11 px-7 text-[13.5px]">
          {txt("frase.botao", "Botão", dados.botao)}
        </Pilula>
      )}
    </section>
  );

  /* ----- Newsletter ----- */
  const newsletterDaLoja = () => (
    <section key="newsletter" data-secao="newsletter" className="flex items-center justify-between gap-10 py-[64px]" style={{ opacity: apareceu("newsletter"), paddingLeft: margem, paddingRight: margem }}>
      <div>
        <p className="text-[12px] font-semibold uppercase tracking-[0.14em]" style={{ color: escura ? "rgba(255,255,255,0.5)" : "#777" }}>
          Newsletter
        </p>
        <p data-alvo="newsletter" className="mt-2 text-[30px] font-semibold uppercase leading-tight" style={{ ...estiloDoTitulo, color: tinta }}>
          {txt("newsletter", "Receba as novidades", textos.newsletter)}
        </p>
      </div>
      <div className="w-[460px] shrink-0">
        <div className="flex h-12">
          <span className="flex flex-1 items-center border px-4 text-[14px] text-[#9A9A9A]" style={{ borderColor: escura ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.15)" }}>
            Seu e-mail
          </span>
          <span className="grid w-[120px] place-items-center text-[14px] font-semibold transition-colors duration-500" style={{ background: escura ? "#FFFFFF" : escuro, color: escura ? "#141414" : "#FFFFFF" }}>
            Enviar
          </span>
        </div>
        <p className="mt-2 text-[11.5px] text-[#9A9A9A]">Ao enviar, você concorda com a política de privacidade da loja.</p>
      </div>
    </section>
  );

  const secoes: Record<SecaoDaModa, () => ReactNode> = {
    categorias: categoriasDaLoja,
    chamada: chamadaDaLoja,
    novidades: () => vitrine({ secao: "novidades", campo: "secao.titulo", nome: textos.novidades, sub: textos.novidadesSub, de: 0 }),
    essenciais: () => vitrine({ secao: "essenciais", campo: "secao2.titulo", nome: textos.essenciais, sub: textos.essenciaisSub, de: 4 }),
    atalhos: atalhosDaLoja,
    avaliacoes: avaliacoesDaLoja,
    frase: fraseDaLoja,
    newsletter: newsletterDaLoja,
  };

  return (
    <div style={{ width: L, fontFamily: SANS, background: fundoDaPagina, color: tinta }}>
      {/* Aviso + topo: o desenho varia por loja (variacoesDaVitrine) */}
      <div data-secao="topo" className="relative z-10" style={{ opacity: apareceu("topo") }}>
        {topo()}
      </div>

      {conteudo ?? (
        <>
          {/* Capa: 4 variações (foto, fonte, texto e botões mudam por loja) */}
          {capaDaLoja()}

          {/* Corpo: a estrutura da página decide as seções e a ordem */}
          {pagina.ordem.map((secao) => secoes[secao]())}
        </>
      )}

      {/* Rodapé */}
      {/* Editorial: rodapé claro com fio em cima; as outras, escuro. */}
      <footer
        data-secao="rodape"
        className={`mt-[24px] pt-[56px] transition-colors duration-500 ${editorial ? "border-t text-[#141414]" : "text-white"}`}
        style={{ opacity: apareceu("rodape"), background: editorial ? "#FFFFFF" : escura ? "#000000" : escuro, borderColor: linhaDaPagina, paddingLeft: margem, paddingRight: margem }}
      >
        <div className="grid grid-cols-4 gap-10 pb-12">
          <div>
            <p className="text-[28px] font-bold lowercase leading-none tracking-[-0.03em]">{comecou("marca.nome") ? dados.nome : "sua marca"}</p>
            <p className={`mt-3 text-[13px] ${editorial ? "text-black/55" : "text-white/60"}`}>{comecou("capa.etiqueta") ? dados.etiqueta : "O que a loja vende"}</p>
          </div>
          {[
            ["Institucional", ["Sobre", "Dúvidas frequentes"]],
            ["Sua conta", ["Minha conta", "Meus pedidos", "Meu carrinho", "Meus favoritos"]],
            ["Atendimento", ["Fale conosco"]],
          ].map(([titulo, links]) => (
            <div key={titulo as string}>
              <p className="text-[13px] font-semibold uppercase tracking-[0.1em]">{titulo as string}</p>
              <ul className={`mt-4 space-y-2.5 text-[13.5px] ${editorial ? "text-black/60" : "text-white/65"}`}>
                {(links as string[]).map((l) => (
                  <li key={l} data-ir={LINKS_DO_RODAPE[l]}>
                    {l}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className={`border-t py-6 text-[12.5px] ${editorial ? "border-black/10 text-black/50" : "border-white/10 text-white/55"}`}>
          <span data-alvo="rodape">{txt("rodape", "© Sua marca. Todos os direitos reservados.", textos.rodape)}</span>
        </div>
      </footer>
    </div>
  );
};

/**
 * Loja de esporte, estúdio, suave e solar (fitness), premium e elegante têm um modelo inteiro próprio (variacoesDaVitrine → modelo);
 * as outras seguem na vitrine clássica com as variações de topo, capa e seções.
 */
const VitrineModa = (props: PropsDaVitrine) => {
  const { modelo } = variacoesDaVitrine(props.dados);
  if (modelo === "esporte") return <VitrineEsporte {...props} />;
  if (modelo === "premium") return <VitrinePremium {...props} />;
  if (modelo === "elegante") return <VitrineElegante {...props} />;
  if (modelo === "estudio") return <VitrineEstudio {...props} />;
  if (modelo === "suave") return <VitrineSuave {...props} />;
  if (modelo === "solar") return <VitrineSolar {...props} />;
  if (modelo === "cuidado") return <VitrineCuidado {...props} />;
  if (modelo === "vibrante") return <VitrineVibrante {...props} />;
  if (modelo === "terra") return <VitrineTerra {...props} />;
  if (modelo === "grafite") return <VitrineGrafite {...props} />;
  return <VitrineClassica {...props} />;
};

export default VitrineModa;
