import { useEffect, useMemo, useState, type CSSProperties, type InputHTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { ArrowRight, Heart, Minus, Package, Plus, Search, ShoppingBag, Trash2, User, X } from "lucide-react";

import VitrineModa from "./VitrineModa";
import VitrineVariedades from "./VitrineVariedades";
import VitrineLeve from "./VitrineLeve";
import VitrineMinimal, { tintaDaMarca } from "./VitrineMinimal";
import {
  CINZA,
  CINZA_DA_FOTO,
  CONDENSADA_DO_MODELO,
  corLegivel,
  escuroComCor,
  LETRA_DO_ESPORTE,
  LETRA_DO_PREMIUM,
  LETRA_DO_ELEGANTE,
  coresDoElegante,
  LETRA_DO_ESTUDIO,
  LETRA_DO_SUAVE,
  LETRA_DO_SOLAR,
  TITULO_DO_ESTUDIO,
  LETRA_DO_CUIDADO,
  TITULO_DO_CUIDADO,
  LETRA_DO_VIBRANTE,
  MARCA_DO_VIBRANTE,
  LETRA_DO_TERRA,
  LETRA_DO_GRAFITE,
  TITULO_DO_GRAFITE,
  MARCA_DO_ESPORTE,
  IMPACTO_DO_ESPORTE,
  preco,
  SANS,
  textoSobre,
  titulosDaPersonalidade,
} from "./estiloDaVitrineModa";
import { pilhaDaFonte } from "@/lib/fonteDoGoogle";
import {
  alternarFavorito,
  categoriaDoItem,
  chaveDaLoja,
  colocarNaSacola,
  destinoDoMenu,
  emailValido,
  filtrarCatalogo,
  lerDestino,
  lerEstadoDaLoja,
  mudarQuantidade,
  ORDENS_DO_CATALOGO,
  pecasParecidas,
  sacolaValida,
  totalDaSacola,
  type DestinoDaLoja,
  type EstadoDaLoja,
  type OrdemDoCatalogo,
  type PaginaDaLoja,
} from "@/lib/lojaModa";
import { textosDaVitrineLeve, textosDaVitrineMinimal, textosDaVitrineModa, textosDaVitrineVariedades, type Montagem } from "@/lib/montagemDaVitrine";
import { fotoDoItem, type DadosDoPalco, type ItemDoPalco } from "@/lib/palcoDoSite";
import { categoriasDosItens, variacoesDaVitrine } from "@/lib/variacoesDaVitrine";

/**
 * A loja de moda inteira: a Vitrine moda como página inicial e as outras páginas
 * (src/lib/lojaModa.ts) com o mesmo topo, rodapé, letras e cores. Desenhada em
 * `largura` px, como a vitrine, e escalada por quem usa.
 *
 * Sacola, favoritos e cliente ficam guardados neste navegador, por loja. Na
 * prévia (`previa`), o que depende da loja publicada (pagamento) avisa isso;
 * nada de pedido, avaliação, frete ou prazo inventado.
 */

/** A vitrine já montada (sem animação). */
const PRONTA = Number.MAX_SAFE_INTEGER;

type Estilo = ReturnType<typeof estiloDaLoja>;

/**
 * Lojas de variedades (05/12/2026): as mesmas páginas da loja de moda, com as letras, os botões em
 * pílula e as palavras delas ("produto" no lugar de "peça", nada de tamanho).
 */
const SANS_DAS_VARIEDADES = '"Plus Jakarta Sans", Inter, "Helvetica Neue", Arial, sans-serif';
const SANS_DA_LEVE = 'Manrope, "Helvetica Neue", Arial, sans-serif';
const SANS_DO_MINIMAL = 'Montserrat, "Helvetica Neue", Arial, sans-serif';
export const SERIFA_DO_MINIMAL = '"Playfair Display", Georgia, serif';

function estiloDasVariedades(dados: DadosDoPalco) {
  if (dados.linha === "minimal") return estiloDoMinimal(dados);
  const leve = dados.linha === "leve";
  const sans = dados.fonteDaMarca ? pilhaDaFonte(dados.fonteDaMarca, leve ? SANS_DA_LEVE : SANS_DAS_VARIEDADES) : leve ? SANS_DA_LEVE : SANS_DAS_VARIEDADES;
  const cor = corLegivel(dados.destaque, false);
  const semCaixaAlta: CSSProperties = { textTransform: "none", letterSpacing: "-0.005em" };
  return {
    pagina: { id: "variedades", produtos: "grade", chamada: "", escura: false } as unknown as ReturnType<typeof variacoesDaVitrine>["pagina"],
    modelo: leve ? "leve" : "variedades",
    reto: false,
    marca: sans,
    impacto: sans,
    escura: false,
    editorial: false,
    tinta: "#141414",
    corDoTitulo: "#141414",
    suave: "#6B6F76",
    fundo: "#FFFFFF",
    cinza: leve ? "#F3F3F1" : "#F4F5F7",
    linha: "rgba(0,0,0,0.10)",
    escuro: escuroComCor(dados.destaque),
    fundoDaPeca: leve ? "#F3F3F1" : "#F4F5F7",
    cor: dados.destaque,
    botao: { ...(leve ? { background: "#141414", color: "#FFFFFF" } : { background: cor, color: textoSobre(cor) }), ...semCaixaAlta },
    semCaixaAlta,
    destaque: cor,
    titulo: { fontFamily: sans, fontWeight: leve ? 500 : 700, letterSpacing: "-0.025em", textTransform: leve ? "uppercase" : "none" } as CSSProperties,
    sans,
    variedades: true,
  };
}

/** Vitrine minimalista: Montserrat, botões retos em caixa alta, cinza claro e a cor da marca nos detalhes. */
function estiloDoMinimal(dados: DadosDoPalco) {
  const sans = dados.fonteDaMarca ? pilhaDaFonte(dados.fonteDaMarca, SANS_DO_MINIMAL) : SANS_DO_MINIMAL;
  const cor = tintaDaMarca(dados.destaque);
  return {
    pagina: { id: "variedades", produtos: "grade", chamada: "", escura: false } as unknown as ReturnType<typeof variacoesDaVitrine>["pagina"],
    modelo: "minimal",
    reto: true,
    marca: sans,
    impacto: sans,
    escura: false,
    editorial: false,
    tinta: "#141414",
    corDoTitulo: "#141414",
    suave: "#7A7A7A",
    fundo: "#FFFFFF",
    cinza: "#EDEDED",
    linha: "rgba(0,0,0,0.10)",
    escuro: "#1F1F1F",
    fundoDaPeca: "#EDEDED",
    cor,
    botao: { background: "#1F1F1F", color: "#FFFFFF", fontSize: 12, letterSpacing: "0.16em" } as CSSProperties,
    semCaixaAlta: undefined as CSSProperties | undefined,
    destaque: cor,
    titulo: { fontFamily: sans, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase" } as CSSProperties,
    sans,
    variedades: true,
  };
}

function estiloDaLoja(dados: DadosDoPalco) {
  if (dados.variedades && !dados.moda) return estiloDasVariedades(dados);
  const { pagina, letra, modelo } = variacoesDaVitrine(dados);
  const naFonte = (doModelo: string) => (dados.fonteDaMarca ? pilhaDaFonte(dados.fonteDaMarca, doModelo) : doModelo);
  const escura = pagina.escura;
  const escuro = escuroComCor(dados.destaque);
  const doElegante = coresDoElegante(dados.destaque, dados.fundo);
  // Loja de esporte e premium (modelo inteiro próprio): letras, botões retos e títulos do modelo delas.
  const titulo: CSSProperties =
    modelo === "esporte"
      ? { fontFamily: naFonte(IMPACTO_DO_ESPORTE), fontWeight: 800, fontStyle: "italic", lineHeight: 0.92, letterSpacing: "-0.005em" }
      : modelo === "premium"
        ? { fontFamily: naFonte(LETRA_DO_PREMIUM), fontWeight: 800, fontStretch: "125%", letterSpacing: "-0.01em" }
        : modelo === "elegante"
          ? { fontFamily: naFonte(LETRA_DO_ELEGANTE), fontWeight: 700, letterSpacing: "0.08em" }
        : modelo === "estudio"
          ? { fontFamily: naFonte(TITULO_DO_ESTUDIO), fontWeight: 500 }
        : modelo === "suave"
          ? { fontFamily: naFonte(LETRA_DO_SUAVE), fontWeight: 600, letterSpacing: "-0.015em", textTransform: "none" }
        : modelo === "solar"
          ? { fontFamily: naFonte(LETRA_DO_SOLAR), fontWeight: 600, letterSpacing: "-0.01em", textTransform: "uppercase" }
        : modelo === "cuidado"
          ? { fontFamily: naFonte(TITULO_DO_CUIDADO), fontWeight: 400, letterSpacing: "-0.02em", textTransform: "none" }
        : modelo === "vibrante"
          ? { fontFamily: naFonte(MARCA_DO_VIBRANTE), fontWeight: 700, textTransform: "uppercase" }
        : modelo === "terra"
          ? { fontFamily: naFonte(LETRA_DO_TERRA), fontWeight: 800, letterSpacing: "-0.03em", textTransform: "none" }
        : modelo === "grafite"
          ? { fontFamily: naFonte(TITULO_DO_GRAFITE), fontWeight: 800, textTransform: "uppercase" }
        : letra
          ? titulosDaPersonalidade(naFonte)[letra]
          : { fontFamily: naFonte(CONDENSADA_DO_MODELO) };
  return {
    pagina,
    modelo,
    /** Botões e campos retos: editorial, esporte, premium, elegante, vibrante e grafite (os outros usam botão redondo). */
    reto: pagina.id === "editorial" || !["classico", "estudio", "suave", "solar", "cuidado", "terra"].includes(modelo),
    marca: naFonte(MARCA_DO_ESPORTE),
    impacto: naFonte(IMPACTO_DO_ESPORTE),
    escura,
    // A loja elegante tem modelo próprio: o desenho "editorial" do clássico não vale para ela.
    editorial: pagina.id === "editorial" && modelo === "classico",
    tinta: escura ? "#F2F2F2" : "#1A1A1A",
    /** Título da página: na loja elegante, a cor principal da pessoa (como na página inicial). */
    corDoTitulo: modelo === "elegante" ? doElegante.tinta : modelo === "solar" ? "#3A3A3A" : escura ? "#F2F2F2" : "#1A1A1A",
    suave: escura ? "rgba(255,255,255,0.62)" : "#5A5A5A",
    fundo: escura ? "#0C0C0C" : "#FFFFFF",
    cinza: escura ? "#181818" : CINZA,
    linha: escura ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)",
    escuro,
    /** Botão principal: escuro da loja no claro, branco na página escura. */
    /** Fundo das fotos de peça na loja elegante e na solar: um tom abaixo da segunda cor da pessoa. */
    fundoDaPeca: doElegante.estudio,
    /** A cor principal da pessoa, como ela escolheu (sacolinha da loja solar). */
    cor: dados.destaque,
    botao: escura
      ? { background: "#FFFFFF", color: "#141414" }
      : modelo === "elegante"
        ? { background: doElegante.tinta, color: textoSobre(doElegante.tinta) }
        : modelo === "suave"
          ? { background: doElegante.painel, color: "#1A1A1A" }
        : modelo === "solar" || modelo === "terra"
          ? { background: escuroComCor(dados.destaque, 0.45), color: "#FFFFFF" }
        : modelo === "cuidado"
          ? { background: escuroComCor(dados.destaque, 0.22), color: "#FFFFFF" }
        : modelo === "vibrante"
          ? { background: corLegivel(dados.destaque, false), color: textoSobre(corLegivel(dados.destaque, false)) }
        : modelo !== "classico" ? { background: modelo === "premium" ? "#000000" : "#1F1F1F", color: "#FFFFFF" } : { background: escuro, color: "#FFFFFF" },
    destaque: corLegivel(dados.destaque, escura),
    titulo,
    semCaixaAlta: undefined as CSSProperties | undefined,
    variedades: false,
    sans: naFonte(modelo === "esporte" ? LETRA_DO_ESPORTE : modelo === "premium" ? LETRA_DO_PREMIUM : modelo === "elegante" ? LETRA_DO_ELEGANTE : modelo === "estudio" ? LETRA_DO_ESTUDIO : modelo === "suave" ? LETRA_DO_SUAVE : modelo === "solar" ? LETRA_DO_SOLAR : modelo === "cuidado" ? LETRA_DO_CUIDADO : modelo === "vibrante" ? LETRA_DO_VIBRANTE : modelo === "terra" ? LETRA_DO_TERRA : modelo === "grafite" ? LETRA_DO_GRAFITE : SANS),
  };
}

/* ----- Peças ----- */

const FotoDaPeca = ({ item, className = "" }: { item: ItemDoPalco; className?: string }) => (
  <div className={`relative overflow-hidden ${className}`} style={{ background: CINZA_DA_FOTO }}>
    {item.imagem ? (
      <img src={item.imagem} alt={item.titulo} className="absolute inset-0 h-full w-full object-contain p-[10%] mix-blend-multiply" />
    ) : (
      <span className="absolute inset-0 grid place-items-center text-black/25">
        <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
      </span>
    )}
  </div>
);

/** Cartão de peça no desenho da página (grade, carrossel, "comprar" ou editorial), com favoritar. */
const CartaoDaPeca = ({ item, indice, estilo, favorito }: { item: ItemDoPalco; indice: number; estilo: Estilo; favorito: boolean }) => {
  const { pagina, editorial, tinta, modelo } = estilo;
  const alto = editorial || pagina.produtos === "carrossel";
  if (modelo === "minimal")
    // Minimalista: cartão cinza alto, foto no meio, nome e preço embaixo, categoria em cinza.
    return (
      <div data-ir={`produto:${indice}`} className="relative flex aspect-[0.7] flex-col" style={{ background: estilo.cinza, fontFamily: estilo.sans, color: tinta }}>
        <div className="relative mx-[16%] mt-[14%] h-[52%]">
          {fotoDoItem(item) ? (
            <img src={fotoDoItem(item) ?? undefined} alt={item.titulo} className="absolute inset-0 h-full w-full object-contain mix-blend-multiply" />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-black/25">
              <ShoppingBag className="h-9 w-9" strokeWidth={1.2} />
            </span>
          )}
        </div>
        <button type="button" data-favoritar={indice} aria-label={favorito ? "Tirar dos favoritos" : "Favoritar"} className="absolute right-3 top-3 grid h-8 w-8 place-items-center text-[#3A3A3A]">
          <Heart className="pointer-events-none h-[17px] w-[17px]" strokeWidth={1.5} fill={favorito ? "currentColor" : "none"} />
        </button>
        <div className="mt-auto px-[14%] pb-[12%]">
          <div className="flex items-start justify-between gap-3 text-[13px] font-medium">
            <span className="line-clamp-2">{item.titulo}</span>
            {item.preco != null && <span className="shrink-0">{preco.format(item.preco)}</span>}
          </div>
          <p className="mt-1 text-[11px] text-[#9A9A9A]">{categoriaDoItem(item)}</p>
        </div>
      </div>
    );
  if (modelo === "variedades" || modelo === "leve")
    // Variedades (05/12/2026): o cartão da página inicial. Variedades: fundo na cor clara da marca,
    // cantos grandes e o preço no canto; leve: cartão branco com sombra e a caixa cinza da foto.
    return (
      <div data-ir={`produto:${indice}`} className={modelo === "leve" ? "rounded-[18px] bg-white p-3 shadow-[0_6px_26px_rgba(16,24,40,0.07)]" : ""} style={{ fontFamily: estilo.sans, color: tinta }}>
        <div className={`relative aspect-square overflow-hidden ${modelo === "leve" ? "rounded-[14px]" : "rounded-[22px]"}`} style={{ background: modelo === "leve" ? estilo.cinza : `color-mix(in srgb, ${estilo.cor} 8%, #FFFFFF)` }}>
          {item.imagem ? (
            <img src={item.imagem} alt={item.titulo} className="absolute inset-[12%] h-[76%] w-[76%] object-contain mix-blend-multiply" />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-black/25">
              <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
            </span>
          )}
          <button type="button" data-favoritar={indice} aria-label={favorito ? "Tirar dos favoritos" : "Favoritar"} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white text-[#141414] shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
            <Heart className="pointer-events-none h-[17px] w-[17px]" strokeWidth={1.7} fill={favorito ? "currentColor" : "none"} />
          </button>
        </div>
        <p className={`mt-3 line-clamp-2 text-[14px] font-semibold leading-snug ${modelo === "leve" ? "px-1" : ""}`}>{item.titulo}</p>
        <div className={`mt-1.5 flex items-center justify-between ${modelo === "leve" ? "px-1" : ""}`}>
          {item.preco != null ? <span className="text-[15px] font-bold">{preco.format(item.preco)}</span> : <span />}
          <span className="grid h-7 w-7 place-items-center rounded-full bg-[#141414] text-white">
            <ArrowRight className="h-3.5 w-3.5 -rotate-45" strokeWidth={2.2} />
          </span>
        </div>
      </div>
    );
  if (modelo === "esporte")
    // Esporte: foto alta no cinza, sem canto, coração solto; nome leve e preço forte.
    return (
      <div data-ir={`produto:${indice}`}>
        <div className="relative">
          <FotoDaPeca item={item} className="aspect-[3/4.1]" />
          <button type="button" data-favoritar={indice} aria-label={favorito ? "Tirar dos favoritos" : "Favoritar"} className="absolute right-3 top-3 grid h-9 w-9 place-items-center text-[#3A3A3A]">
            <Heart className="pointer-events-none h-[25px] w-[25px]" strokeWidth={1.3} fill={favorito ? "currentColor" : "none"} />
          </button>
        </div>
        <div className="px-4 pb-2 pt-3.5" style={{ fontFamily: estilo.sans, color: tinta }}>
          <p className="line-clamp-1 text-[16px]">{item.titulo}</p>
          {item.preco != null && <p className="mt-2 text-[16.5px] font-semibold">{preco.format(item.preco)}</p>}
        </div>
      </div>
    );
  if (modelo === "solar")
    // Solar: foto alta no tom claro da loja, coração claro e a sacolinha redonda na cor da loja.
    return (
      <div data-ir={`produto:${indice}`} style={{ fontFamily: estilo.sans, color: tinta }}>
        <div className="relative aspect-[3/4.6] overflow-hidden" style={{ background: estilo.fundoDaPeca }}>
          {item.imagem ? (
            <img src={item.imagem} alt={item.titulo} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-black/25">
              <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
            </span>
          )}
          <button type="button" data-favoritar={indice} aria-label={favorito ? "Tirar dos favoritos" : "Favoritar"} className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-white/45 text-white">
            <Heart className="pointer-events-none h-[20px] w-[20px]" strokeWidth={1.6} fill={favorito ? "currentColor" : "none"} />
          </button>
          <span className="absolute bottom-3 right-3 grid h-11 w-11 place-items-center rounded-full" style={{ background: estilo.cor, color: textoSobre(estilo.cor) }}>
            <ShoppingBag className="h-[20px] w-[20px]" strokeWidth={1.6} />
          </span>
        </div>
        <p className="mt-4 line-clamp-2 px-2 text-[16px] leading-[1.45] tracking-[0.02em]">{item.titulo}</p>
        {item.preco != null && <p className="mt-2 px-2 text-[17px] font-semibold">{preco.format(item.preco)}</p>}
      </div>
    );
  if (modelo === "cuidado" || modelo === "vibrante" || modelo === "terra" || modelo === "grafite") {
    // Os quatro modelos de 27/11/2026, como na página inicial de cada um.
    const canto = { cuidado: "rounded-[18px]", vibrante: "", terra: "rounded-[14px]", grafite: "rounded-[6px]" }[modelo];
    const fundo = { cuidado: "#EDEDEB", vibrante: "#F3F3F3", terra: "linear-gradient(180deg, #F2F2F0 0%, #DCDCD8 100%)", grafite: "#F2F2F2" }[modelo];
    return (
      <div data-ir={`produto:${indice}`} style={{ fontFamily: estilo.sans, color: tinta }}>
        <div className={`relative overflow-hidden ${canto} ${modelo === "vibrante" ? "aspect-[3/4.3]" : "aspect-[3/4]"}`} style={{ background: fundo }}>
          {item.imagem ? (
            <img src={item.imagem} alt={item.titulo} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-black/25">
              <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
            </span>
          )}
          <button type="button" data-favoritar={indice} aria-label={favorito ? "Tirar dos favoritos" : "Favoritar"} className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-white/90 text-[#1A1A1A]">
            <Heart className="pointer-events-none h-[18px] w-[18px]" strokeWidth={1.7} fill={favorito ? "currentColor" : "none"} />
          </button>
        </div>
        <p className={`mt-4 line-clamp-1 ${modelo === "grafite" ? "text-[14px] font-medium uppercase tracking-[0.12em]" : modelo === "vibrante" ? "text-[16px] font-medium" : "text-[17px]"}`}>{item.titulo}</p>
        {item.preco != null && (
          <p className={`mt-1.5 ${modelo === "vibrante" ? "text-[20px] font-extrabold" : "text-[17px] font-semibold"}`} style={modelo === "vibrante" ? { color: estilo.destaque } : undefined}>
            {preco.format(item.preco)}
          </p>
        )}
        {modelo === "cuidado" && (
          <span className="mt-4 flex h-[48px] items-center justify-center gap-2.5 rounded-full text-[14px] uppercase tracking-[0.06em]" style={{ ...estilo.botao, fontFamily: TITULO_DO_CUIDADO }}>
            <ShoppingBag className="h-4 w-4" strokeWidth={1.8} />
            Comprar
          </span>
        )}
      </div>
    );
  }
  if (modelo === "suave")
    // Suave: foto arredondada; nome e preço no centro.
    return (
      <div data-ir={`produto:${indice}`} className="text-center" style={{ fontFamily: estilo.sans, color: tinta }}>
        <div className="relative aspect-[3/4] overflow-hidden rounded-[10px]" style={{ background: "#E9E7E3" }}>
          {item.imagem ? (
            <img src={item.imagem} alt={item.titulo} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-black/25">
              <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
            </span>
          )}
          <button type="button" data-favoritar={indice} aria-label={favorito ? "Tirar dos favoritos" : "Favoritar"} className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-white/85 text-[#2A2A2A]">
            <Heart className="pointer-events-none h-[20px] w-[20px]" strokeWidth={1.5} fill={favorito ? "currentColor" : "none"} />
          </button>
        </div>
        <p className="mt-4 line-clamp-1 text-[18px] font-medium">{item.titulo}</p>
        {item.preco != null && <p className="mt-2 text-[16px] font-semibold">{preco.format(item.preco)}</p>}
      </div>
    );
  if (modelo === "estudio")
    // Estúdio: foto no cinza, de ponta a ponta no quadro; nome em caixa alta e preço forte.
    return (
      <div data-ir={`produto:${indice}`} style={{ fontFamily: estilo.sans, color: tinta }}>
        <div className="relative aspect-[4/5] overflow-hidden" style={{ background: "#ECECEC" }}>
          {item.imagem ? (
            <img src={item.imagem} alt={item.titulo} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-black/25">
              <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
            </span>
          )}
          <button type="button" data-favoritar={indice} aria-label={favorito ? "Tirar dos favoritos" : "Favoritar"} className="absolute right-3 top-3 grid h-9 w-9 place-items-center text-[#2A2A2A]">
            <Heart className="pointer-events-none h-[24px] w-[24px]" strokeWidth={1.4} fill={favorito ? "currentColor" : "none"} />
          </button>
        </div>
        <p className="mt-4 line-clamp-1 text-[17px] uppercase">{item.titulo}</p>
        {item.preco != null && <p className="mt-2.5 text-[22px] font-semibold">{preco.format(item.preco)}</p>}
      </div>
    );
  if (modelo === "elegante")
    // Elegante: foto alta no bege, de ponta a ponta no quadro; nome, preço e uma linha fina.
    return (
      <div data-ir={`produto:${indice}`} style={{ fontFamily: estilo.sans }}>
        <div className="relative aspect-[3/4.25] overflow-hidden" style={{ background: estilo.fundoDaPeca }}>
          {item.imagem ? (
            <img src={item.imagem} alt={item.titulo} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-black/25">
              <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
            </span>
          )}
          <button type="button" data-favoritar={indice} aria-label={favorito ? "Tirar dos favoritos" : "Favoritar"} className="absolute right-3 top-3 grid h-9 w-9 place-items-center text-[#1A1A1A]">
            <Heart className="pointer-events-none h-[23px] w-[23px]" strokeWidth={1.3} fill={favorito ? "currentColor" : "none"} />
          </button>
        </div>
        <p className="mt-3 line-clamp-1 text-[15.5px]" style={{ color: tinta }}>
          {item.titulo}
        </p>
        <p className="mt-2.5 border-b border-black/10 pb-3 text-[16px] font-bold" style={{ color: tinta }}>
          {item.preco != null ? preco.format(item.preco) : " "}
        </p>
      </div>
    );
  return (
    <div data-ir={`produto:${indice}`}>
      <div className="relative">
        <FotoDaPeca item={item} className={`${alto || modelo === "premium" ? (modelo === "premium" ? "aspect-[4/5] rounded-[3px]" : "aspect-[3/4]") : "aspect-[4/5]"} ${pagina.produtos === "carrossel" && modelo === "classico" ? "rounded-[6px]" : ""}`} />
        <button
          type="button"
          data-favoritar={indice}
          aria-label={favorito ? "Tirar dos favoritos" : "Favoritar"}
          className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-white text-[#141414]"
        >
          <Heart className="pointer-events-none h-[17px] w-[17px]" strokeWidth={1.6} fill={favorito ? "currentColor" : "none"} />
        </button>
      </div>
      {modelo === "premium" ? (
        <div style={{ fontFamily: estilo.sans, color: tinta }}>
          <p className="mt-4 line-clamp-1 text-[17px]">{item.titulo}</p>
          {item.preco != null && <p className="mt-2 text-[18px] font-bold">{preco.format(item.preco)}</p>}
        </div>
      ) : editorial ? (
        <div className="mt-2.5 flex items-baseline justify-between gap-3 text-[12.5px]" style={{ color: tinta }}>
          <p className="line-clamp-1 uppercase tracking-[0.04em]">{item.titulo}</p>
          <p className="shrink-0">{item.preco != null ? preco.format(item.preco) : ""}</p>
        </div>
      ) : (
        <>
          <p className={`mt-3.5 line-clamp-2 ${pagina.produtos === "carrossel" ? "text-[14.5px] font-medium" : "text-[13px] uppercase tracking-[0.02em]"}`} style={{ color: tinta }}>
            {item.titulo}
          </p>
          {item.preco != null && (
            <p className="mt-1.5 text-[16px] font-bold" style={{ color: tinta }}>
              {preco.format(item.preco)}
            </p>
          )}
          {pagina.produtos === "comprar" && (
            <span className="mt-3 flex h-10 items-center justify-center rounded-[6px] border text-[13px] font-semibold uppercase tracking-[0.08em]" style={{ borderColor: tinta, color: tinta }}>
              Comprar
            </span>
          )}
        </>
      )}
    </div>
  );
};

const Grade = ({ children, estilo, colunas: pedidas }: { children: ReactNode; estilo: Estilo; colunas?: number }) => {
  const colunas = pedidas ?? (estilo.modelo === "minimal" ? 3 : 4);
  return (
  <div
    className={`grid ${estilo.modelo === "esporte" ? "gap-x-[4px] gap-y-6" : estilo.modelo === "elegante" ? "gap-x-[10px] gap-y-10" : estilo.modelo === "estudio" ? "gap-x-7 gap-y-12" : estilo.modelo === "suave" ? "gap-x-[14px] gap-y-12" : estilo.modelo === "solar" ? "gap-x-[8px] gap-y-12" : estilo.modelo === "cuidado" || estilo.modelo === "vibrante" ? "gap-x-[18px] gap-y-12" : estilo.modelo === "terra" || estilo.modelo === "grafite" ? "gap-x-4 gap-y-12" : estilo.editorial ? "gap-x-3 gap-y-8" : estilo.modelo === "premium" ? "gap-x-5 gap-y-10" : "gap-x-6 gap-y-10"}`}
    // Esporte: grade de ponta a ponta, como nas lojas de esporte grandes.
    style={{ gridTemplateColumns: `repeat(${colunas}, minmax(0, 1fr))`, ...(estilo.modelo === "esporte" ? { marginLeft: "calc(var(--margem) * -1)", marginRight: "calc(var(--margem) * -1)" } : {}) }}
  >
    {children}
  </div>
  );
};

/* ----- Pedaços comuns ----- */

const Trilha = ({ passos, estilo }: { passos: [string, string | null][]; estilo: Estilo }) => (
  <nav className="flex flex-wrap items-center gap-2 text-[13px]" style={{ color: estilo.suave }}>
    {passos.map(([nome, destino], i) => (
      <span key={i} className="flex items-center gap-2">
        {i > 0 && <span>/</span>}
        <span data-ir={destino ?? undefined} style={destino ? undefined : { color: estilo.tinta }}>
          {nome}
        </span>
      </span>
    ))}
  </nav>
);

const Titulo = ({ children, estilo, centro = false, tamanho = 46 }: { children: ReactNode; estilo: Estilo; centro?: boolean; tamanho?: number }) =>
  estilo.editorial ? (
    <h1 className={`text-[17px] font-medium uppercase tracking-[0.24em] ${centro ? "text-center" : ""}`} style={{ color: estilo.tinta, fontFamily: estilo.sans }}>
      {children}
    </h1>
  ) : (
    <h1 className={`font-semibold uppercase leading-none ${centro ? "text-center" : ""}`} style={{ ...estilo.titulo, fontSize: tamanho, color: estilo.corDoTitulo }}>
      {children}
      {/* Ponto na cor da marca (página "manifesto"), só se o título já não termina em pontuação. */}
      {estilo.modelo === "classico" && estilo.pagina.chamada === "manifesto" && !/[.!?]$/.test(textoDe(children)) && <span style={{ color: estilo.destaque }}>.</span>}
    </h1>
  );

function textoDe(no: ReactNode): string {
  if (typeof no === "string" || typeof no === "number") return String(no);
  if (Array.isArray(no)) return no.map(textoDe).join("");
  return "";
}

const Botao = ({ children, estilo, ir, onClick, contorno = false, className = "" }: { children: ReactNode; estilo: Estilo; ir?: string; onClick?: () => void; contorno?: boolean; className?: string }) => (
  <button
    type="button"
    data-ir={ir}
    onClick={onClick}
    className={`inline-flex h-[52px] items-center justify-center gap-2.5 px-8 text-[14px] font-semibold uppercase tracking-[0.08em] ${estilo.reto ? (estilo.modelo === "premium" ? "rounded-[3px]" : "") : "rounded-full"} ${contorno ? "border" : ""} ${className}`}
    style={contorno ? { borderColor: estilo.tinta, color: estilo.tinta, ...estilo.semCaixaAlta } : estilo.botao}
  >
    {children}
  </button>
);

/** Página vazia de verdade (sem peça, sem pedido): ícone, frase e um caminho. */
const Vazio = ({ icone, titulo, texto, estilo, botao = "Ver produtos" }: { icone: ReactNode; titulo: string; texto: string; estilo: Estilo; botao?: string }) => (
  <div className="flex flex-col items-center py-20 text-center" style={{ color: estilo.tinta }}>
    <span className="grid h-16 w-16 place-items-center rounded-full" style={{ background: estilo.cinza }}>
      {icone}
    </span>
    <p className="mt-6 text-[24px] font-semibold">{titulo}</p>
    <p className="mt-2 max-w-[420px] text-[15px]" style={{ color: estilo.suave }}>
      {texto}
    </p>
    <Botao estilo={estilo} ir="catalogo" className="mt-8">
      {botao}
    </Botao>
  </div>
);

const Vaga = ({ texto }: { texto: string }) => (
  <div className="grid min-h-[150px] w-full place-items-center border-[1.5px] border-dashed border-black/[0.15] px-6 text-center text-[13.5px] text-[#8A8A8A]">
    <span>
      <span className="mx-auto mb-1.5 grid h-8 w-8 place-items-center rounded-full bg-black/[0.05] text-[20px] leading-none">+</span>
      {texto}
    </span>
  </div>
);

const Campo = ({ rotulo, estilo, ...props }: { rotulo: string; estilo: Estilo } & InputHTMLAttributes<HTMLInputElement>) => (
  <label className="block">
    <span className="text-[13px] font-medium" style={{ color: estilo.suave }}>
      {rotulo}
    </span>
    <input
      {...props}
      className={`mt-2 h-[52px] w-full border bg-transparent px-4 text-[16px] outline-none ${estilo.reto ? "" : "rounded-[10px]"}`}
      style={{ borderColor: estilo.linha, color: estilo.tinta }}
    />
  </label>
);

/* ----- Páginas ----- */

type Contexto = {
  dados: DadosDoPalco;
  estilo: Estilo;
  estado: EstadoDaLoja;
  margem: number;
  previa: boolean;
  categorias: string[];
  ir: (destino: DestinoDaLoja) => void;
  mudar: (f: (e: EstadoDaLoja) => EstadoDaLoja) => void;
};

const Moldura = ({ children, margem, topo = 48 }: { children: ReactNode; margem: number; topo?: number }) => (
  <main style={{ paddingLeft: margem, paddingRight: margem, paddingTop: topo, paddingBottom: 96, ["--margem" as string]: `${margem}px` }}>{children}</main>
);

/**
 * Catálogo do cuidado (27/11/2026, o dono: "as abas não precisam ter esse banner genérico que
 * atrapalha tudo"). Como na referência: sem foto no alto, "Todos os produtos" com a contagem
 * pequena ao lado, as categorias em pílulas com a contagem de cada uma e, embaixo, um bloco por
 * categoria (nome grande com a contagem em cima) com as peças dela.
 */
function CatalogoPorCategoria({ c, categoria, ordem, setOrdem }: { c: Contexto; categoria: string | null; ordem: OrdemDoCatalogo; setOrdem: (o: OrdemDoCatalogo) => void }) {
  const { dados, estilo, estado, margem, categorias } = c;
  const todas = filtrarCatalogo(dados.itens, { categoria: null, busca: null, ordem });
  const daCategoria = (cat: string) => todas.filter(({ item }) => categoriaDoItem(item) === cat);
  const semCategoria = todas.filter(({ item }) => !categorias.includes(categoriaDoItem(item) ?? ""));
  const blocos: [string, typeof todas][] = categoria
    ? [[categoria, daCategoria(categoria)]]
    : categorias.length > 0
      ? [...categorias.map((cat) => [cat, daCategoria(cat)] as [string, typeof todas]), ...(semCategoria.length > 0 ? [[estilo.variedades ? "Outros produtos" : "Outras peças", semCategoria] as [string, typeof todas]] : [])].filter(([, l]) => l.length > 0)
      : [["Todos os produtos", todas]];
  const total = todas.length;
  const mono = { fontFamily: TITULO_DO_CUIDADO };
  const pilula = (cat: string | null, n: number) => {
    const ativa = cat === categoria;
    return (
      <span
        key={cat ?? "tudo"}
        data-ir={cat ? `catalogo:${cat}` : "catalogo"}
        className="inline-flex h-[46px] items-center gap-2 rounded-full border px-5 text-[15px] font-medium"
        style={ativa ? { ...estilo.botao, borderColor: "transparent" } : { borderColor: estilo.linha, color: estilo.tinta, background: estilo.fundo }}
      >
        {cat ?? "Tudo"}
        <span className="text-[13px] font-normal opacity-60">{n}</span>
      </span>
    );
  };
  return (
    <Moldura margem={margem} topo={44}>
      <div className="flex items-baseline justify-center gap-3" style={{ color: estilo.tinta }}>
        <h1 className="text-[40px] font-semibold leading-none tracking-[-0.025em]" style={{ fontFamily: estilo.sans }}>
          Todos os produtos
        </h1>
        <span className="text-[13px] uppercase tracking-[0.12em]" style={{ ...mono, color: estilo.suave }}>
          {total} {estilo.variedades ? (total === 1 ? "produto" : "produtos") : total === 1 ? "peça" : "peças"}
        </span>
      </div>
      {categorias.length > 0 && (
        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          {pilula(null, todas.length)}
          {categorias.map((cat) => pilula(cat, daCategoria(cat).length))}
        </div>
      )}
      {dados.itens.length === 0 ? (
        <div className="mt-12">
          <Vaga texto="Adicione os produtos da loja no editor" />
        </div>
      ) : (
        blocos.map(([nome, lista], k) => (
          <section key={nome} className={k === 0 ? "mt-12" : "mt-20"}>
            <div className="flex items-end justify-between gap-6">
              <h2 className="text-[38px] font-semibold leading-none tracking-[-0.025em]" style={{ fontFamily: estilo.sans, color: estilo.tinta }}>
                {nome}
                <sup className="ml-1 align-super text-[14px] font-normal" style={{ color: estilo.suave }}>
                  {lista.length}
                </sup>
              </h2>
              {k === 0 && (
                <label className="flex items-center gap-3 text-[14px]">
                  <span style={{ color: estilo.suave }}>Ordenar por</span>
                  <select
                    value={ordem}
                    onChange={(e) => setOrdem(e.target.value as OrdemDoCatalogo)}
                    className="h-10 cursor-pointer rounded-full border bg-transparent px-4 text-[14px] outline-none"
                    style={{ borderColor: estilo.linha, color: estilo.tinta, background: estilo.fundo }}
                  >
                    {ORDENS_DO_CATALOGO.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.nome}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="mt-8">
              <Grade estilo={estilo}>
                {lista.map(({ item, indice }) => (
                  <CartaoDaPeca key={indice} item={item} indice={indice} estilo={estilo} favorito={estado.favoritos.includes(indice)} />
                ))}
              </Grade>
            </div>
          </section>
        ))
      )}
    </Moldura>
  );
}

function Catalogo({ c, categoria, busca }: { c: Contexto; categoria: string | null; busca: string | null }) {
  const { dados, estilo, estado, margem, categorias } = c;
  const [ordem, setOrdem] = useState<OrdemDoCatalogo>("relevancia");
  if (estilo.modelo === "cuidado" && !busca) return <CatalogoPorCategoria c={c} categoria={categoria} ordem={ordem} setOrdem={setOrdem} />;
  const lista = filtrarCatalogo(dados.itens, { categoria, busca, ordem });
  const titulo = categoria ?? (busca ? `Busca: “${busca}”` : "Todos os produtos");
  // Sem faixa de foto no alto (27/11/2026, o dono: "as abas não precisam ter esse banner genérico
  // que atrapalha tudo"): a página começa pela trilha e o título, como nas lojas de referência.
  return (
    <Moldura margem={margem} topo={48}>
      <div>
        <Trilha estilo={estilo} passos={[["Início", "inicio"], ["Produtos", categoria || busca ? "catalogo" : null], ...(categoria ? [[categoria, null] as [string, null]] : [])]} />
      </div>
      <div className="mt-10">
        <Titulo estilo={estilo} centro={estilo.modelo !== "esporte"} tamanho={estilo.modelo === "esporte" ? 52 : 46}>
          {titulo}
        </Titulo>
      </div>
      {categorias.length > 0 && (
        <div className={`mt-9 flex flex-wrap gap-2.5 ${estilo.modelo === "esporte" ? "justify-start" : "justify-center"}`}>
          {[null, ...categorias].map((cat) => {
            const ativa = (cat ?? null) === (categoria ?? null) && !busca;
            return (
              <span
                key={cat ?? "tudo"}
                data-ir={cat ? `catalogo:${cat}` : "catalogo"}
                className={`inline-flex h-10 items-center border px-5 text-[13.5px] font-medium ${estilo.editorial ? "uppercase tracking-[0.12em]" : estilo.reto ? `uppercase tracking-[0.04em] ${estilo.modelo === "premium" ? "rounded-[3px]" : ""}` : "rounded-full"}`}
                style={ativa ? { ...estilo.botao, borderColor: "transparent" } : { borderColor: estilo.linha, color: estilo.tinta }}
              >
                {cat ?? "Tudo"}
              </span>
            );
          })}
        </div>
      )}
      <div className="mt-10 flex items-center justify-between border-b pb-4" style={{ borderColor: estilo.linha, color: estilo.tinta }}>
        <p className="text-[14px]">
          {lista.length} {estilo.variedades ? (lista.length === 1 ? "produto" : "produtos") : lista.length === 1 ? "peça" : "peças"}
        </p>
        <label className="flex items-center gap-3 text-[14px]">
          <span style={{ color: estilo.suave }}>Ordenar por</span>
          <select
            value={ordem}
            onChange={(e) => setOrdem(e.target.value as OrdemDoCatalogo)}
            className="h-10 cursor-pointer rounded-[8px] border bg-transparent px-3 text-[14px] outline-none"
            style={{ borderColor: estilo.linha, color: estilo.tinta, background: estilo.fundo }}
          >
            {ORDENS_DO_CATALOGO.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-10">
        {dados.itens.length === 0 ? (
          <Vaga texto="Adicione os produtos da loja no editor" />
        ) : lista.length === 0 ? (
          <Vazio estilo={estilo} icone={<Search className="h-7 w-7" strokeWidth={1.4} />} titulo={estilo.variedades ? "Nenhum produto encontrado" : "Nenhuma peça encontrada"} texto={estilo.variedades ? "Tente outra palavra ou veja todos os produtos da loja." : "Tente outra palavra ou veja todas as peças da loja."} botao="Ver todos os produtos" />
        ) : (
          <Grade estilo={estilo}>
            {lista.map(({ item, indice }) => (
              <CartaoDaPeca key={indice} item={item} indice={indice} estilo={estilo} favorito={estado.favoritos.includes(indice)} />
            ))}
          </Grade>
        )}
      </div>
    </Moldura>
  );
}

/**
 * Produto da Vitrine minimalista (05/12/2026), na estrutura da segunda referência do dono:
 * foto grande num quadro cinza à esquerda (categoria na vertical, "02 / 08" com setas que
 * passam para o produto vizinho) e, à direita, tudo centralizado: nome em serifa, "Da loja",
 * preço, um traço, quantidade numa pílula, "Adicionar à sacola" e as abas embaixo.
 * Sem descrição, cor ou tamanho inventados: só o que o produto tem.
 */
function ProdutoMinimal({ c, indice }: { c: Contexto; indice: number }) {
  const { dados, estilo, estado, margem, mudar, previa } = c;
  const item = dados.itens[indice];
  const [quantidade, setQuantidade] = useState(1);
  const [colocou, setColocou] = useState(false);
  const [aba, setAba] = useState<"detalhes" | "pagamento" | "loja">("detalhes");
  if (!item) return null;
  const total = dados.itens.length;
  const categoria = categoriaDoItem(item);
  const favorito = estado.favoritos.includes(indice);
  const parecidas = pecasParecidas(dados.itens, indice);
  const frase = dados.diferencial || dados.subtitulo;
  const abas: [typeof aba, string][] = [["detalhes", "Detalhes"], ["pagamento", "Pagamento"], ["loja", `Sobre a ${dados.nome}`]];
  return (
    <Moldura margem={Math.round(margem * 0.45)} topo={20}>
      <div className="grid grid-cols-2 border border-black/[0.06]" style={{ color: estilo.tinta, fontFamily: estilo.sans }}>
        <div className="relative aspect-[1/1.02]" style={{ background: "#F2F2F2" }}>
          {categoria && (
            <span className="absolute left-5 top-6 origin-top-left translate-y-[110px] -rotate-90 whitespace-nowrap text-[11px] text-[#8A8A8A]">{categoria}</span>
          )}
          {item.estudio ? (
            <img src={item.estudio} alt={item.titulo} className="absolute inset-[6%] h-[88%] w-[88%] object-contain mix-blend-multiply" />
          ) : item.imagem ? (
            <>
              <span aria-hidden className="absolute bottom-[14%] left-[30%] h-[5%] w-[40%] rounded-[50%] bg-black/[0.12] blur-xl" />
              <img src={item.imagem} alt={item.titulo} className="absolute inset-[13%] h-[74%] w-[74%] object-contain mix-blend-multiply" />
            </>
          ) : (
            <span className="absolute inset-0 grid place-items-center text-black/25">
              <ShoppingBag className="h-12 w-12" strokeWidth={1.1} />
            </span>
          )}
          {total > 1 && (
            <div className="absolute bottom-6 right-7 flex items-center gap-5">
              <span data-ir={`produto:${(indice + total - 1) % total}`} className="grid h-8 w-8 place-items-center">
                <ArrowRight className="pointer-events-none h-4 w-4 rotate-180" strokeWidth={1.5} />
              </span>
              <span className="text-[26px] italic leading-none" style={{ fontFamily: SERIFA_DO_MINIMAL }}>
                {String(indice + 1).padStart(2, "0")} <span className="text-[16px]">/ {String(total).padStart(2, "0")}</span>
              </span>
              <span data-ir={`produto:${(indice + 1) % total}`} className="grid h-8 w-8 place-items-center">
                <ArrowRight className="pointer-events-none h-4 w-4" strokeWidth={1.5} />
              </span>
            </div>
          )}
        </div>
        <div className="flex flex-col items-center px-14 pt-16 text-center">
          <h1 className="max-w-[420px] text-[38px] font-semibold leading-[1.15]" style={{ fontFamily: SERIFA_DO_MINIMAL, textWrap: "balance" }}>
            {item.titulo}
          </h1>
          <p className="mt-4 text-[12px] text-[#5A5A5A]" style={{ fontFamily: SERIFA_DO_MINIMAL }}>
            Da <span data-ir="sobre" style={{ color: estilo.cor }}>{dados.nome}</span>
          </p>
          {item.preco != null ? (
            <p className="mt-8 text-[24px] font-semibold" style={{ fontFamily: SERIFA_DO_MINIMAL }}>{preco.format(item.preco)}</p>
          ) : (
            <p className="mt-8 text-[13px] text-[#8A8A8A]">Preço ainda não definido.</p>
          )}
          <span className="mt-5 h-[2px] w-10 bg-[#141414]" />
          {categoria && <p className="mt-7 text-[12px] text-[#9A9A9A]">{categoria}</p>}
          <p className="mt-8 text-[10.5px] font-semibold uppercase tracking-[0.18em]">Quantidade</p>
          <div className="mt-3 inline-flex h-9 items-center rounded-full bg-[#F2F2F2] px-2 text-[13px]">
            <button type="button" aria-label="Menos" onClick={() => setQuantidade((q) => Math.max(1, q - 1))} className="grid h-8 w-8 place-items-center text-[#8A8A8A]">
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-6 text-center font-semibold">{quantidade}</span>
            <button type="button" aria-label="Mais" onClick={() => setQuantidade((q) => Math.min(99, q + 1))} className="grid h-8 w-8 place-items-center text-[#8A8A8A]">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              mudar((e) => ({ ...e, sacola: colocarNaSacola(e.sacola, indice, quantidade) }));
              setColocou(true);
            }}
            className="mt-9 inline-flex h-11 w-[230px] items-center justify-center rounded-full bg-[#2B2B2B] text-[11px] font-semibold uppercase tracking-[0.18em] text-white"
          >
            Adicionar à sacola
          </button>
          <button type="button" onClick={() => mudar((e) => ({ ...e, favoritos: alternarFavorito(e.favoritos, indice) }))} className="mt-4 inline-flex items-center gap-1.5 text-[11.5px] text-[#5A5A5A]">
            <Heart className="h-3.5 w-3.5" strokeWidth={1.7} fill={favorito ? "currentColor" : "none"} />
            {favorito ? "Nos favoritos" : "Favoritar"}
          </button>
          {colocou && (
            <p className="mt-4 text-[12px]">
              Produto adicionado.{" "}
              <span data-ir="sacola" className="font-semibold underline underline-offset-4">
                Ver sacola
              </span>
            </p>
          )}
          <div className="mb-8 mt-auto w-full pt-12">
            <div className="flex justify-center gap-12 text-[10.5px] font-semibold uppercase tracking-[0.16em]">
              {abas.map(([id, nome]) => (
                <button key={id} type="button" onClick={() => setAba(id)} className="border-b-2 pb-2 uppercase tracking-[0.16em]" style={{ borderColor: aba === id ? "#141414" : "transparent", color: aba === id ? "#141414" : "#A8A8A8" }}>
                  {nome}
                </button>
              ))}
            </div>
            <p className="mx-auto mt-5 max-w-[420px] text-[12.5px] leading-[1.7] text-[#6A6A6A]">
              {aba === "detalhes"
                ? `${item.titulo}${categoria ? `, da categoria ${categoria}` : ""}.`
                : aba === "pagamento"
                  ? previa
                    ? "O pagamento é ligado quando a loja for publicada."
                    : "Pagamento na finalização da compra."
                  : frase}
            </p>
          </div>
        </div>
      </div>
      {parecidas.length > 0 && (
        <section className="mt-24" style={{ paddingLeft: margem * 0.55, paddingRight: margem * 0.55 }}>
          <Titulo estilo={estilo} centro tamanho={20}>
            Você também pode gostar
          </Titulo>
          <div className="mt-10">
            <Grade estilo={estilo} colunas={3}>
              {parecidas.slice(0, 3).map(({ item: p, indice: i }) => (
                <CartaoDaPeca key={i} item={p} indice={i} estilo={estilo} favorito={estado.favoritos.includes(i)} />
              ))}
            </Grade>
          </div>
        </section>
      )}
    </Moldura>
  );
}

function Produto({ c, indice }: { c: Contexto; indice: number }) {
  return c.estilo.modelo === "minimal" && c.dados.itens[indice] ? <ProdutoMinimal c={c} indice={indice} /> : <ProdutoPadrao c={c} indice={indice} />;
}

function ProdutoPadrao({ c, indice }: { c: Contexto; indice: number }) {
  const { dados, estilo, estado, margem, mudar } = c;
  const item = dados.itens[indice];
  const [quantidade, setQuantidade] = useState(1);
  const [colocou, setColocou] = useState(false);
  if (!item)
    return (
      <Moldura margem={margem}>
        <Vazio estilo={estilo} icone={<ShoppingBag className="h-7 w-7" strokeWidth={1.4} />} titulo={estilo.variedades ? "Produto não encontrado" : "Peça não encontrada"} texto={estilo.variedades ? "Ele pode ter saído da loja." : "Ela pode ter saído da loja."} />
      </Moldura>
    );
  const categoria = categoriaDoItem(item);
  const favorito = estado.favoritos.includes(indice);
  const parecidas = pecasParecidas(dados.itens, indice);
  return (
    <Moldura margem={margem} topo={32}>
      <Trilha estilo={estilo} passos={[["Início", "inicio"], ...(categoria ? [[categoria, `catalogo:${categoria}`] as [string, string]] : [["Produtos", "catalogo"] as [string, string]]), [item.titulo, null]]} />
      <div className="mt-8 grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-16">
        <FotoDaPeca item={item} className={`aspect-[4/5] ${estilo.editorial ? "" : estilo.variedades ? "rounded-[24px]" : "rounded-[8px]"}`} />
        <div className="pt-4" style={{ color: estilo.tinta }}>
          {categoria && (
            <p className="text-[13px] font-semibold uppercase tracking-[0.14em]" style={{ color: estilo.suave }}>
              {categoria}
            </p>
          )}
          <h1 className="mt-3 text-[38px] font-semibold leading-[1.08]" style={{ ...estilo.titulo, textTransform: "none", letterSpacing: "-0.01em" }}>
            {item.titulo}
          </h1>
          {item.preco != null ? (
            <p className="mt-6 text-[30px] font-bold">{preco.format(item.preco)}</p>
          ) : (
            <p className="mt-6 text-[15px]" style={{ color: estilo.suave }}>
              Preço ainda não definido.
            </p>
          )}
          <div className="mt-10 border-t pt-8" style={{ borderColor: estilo.linha }}>
            <p className="text-[13px] font-medium" style={{ color: estilo.suave }}>
              Quantidade
            </p>
            <div className="mt-3 inline-flex h-[52px] items-center border" style={{ borderColor: estilo.linha }}>
              <button type="button" aria-label="Menos" onClick={() => setQuantidade((q) => Math.max(1, q - 1))} className="grid h-full w-12 place-items-center">
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-10 text-center text-[16px] font-semibold">{quantidade}</span>
              <button type="button" aria-label="Mais" onClick={() => setQuantidade((q) => Math.min(99, q + 1))} className="grid h-full w-12 place-items-center">
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
          <Botao
            estilo={estilo}
            className="mt-8 w-full"
            onClick={() => {
              mudar((e) => ({ ...e, sacola: colocarNaSacola(e.sacola, indice, quantidade) }));
              setColocou(true);
            }}
          >
            <ShoppingBag className="h-[18px] w-[18px]" strokeWidth={1.8} />
            Adicionar à sacola
          </Botao>
          <Botao estilo={estilo} contorno className="mt-3 w-full" onClick={() => mudar((e) => ({ ...e, favoritos: alternarFavorito(e.favoritos, indice) }))}>
            <Heart className="h-[18px] w-[18px]" strokeWidth={1.8} fill={favorito ? "currentColor" : "none"} />
            {favorito ? "Nos favoritos" : "Favoritar"}
          </Botao>
          {colocou && (
            <div className="mt-5 flex items-center justify-between rounded-[10px] px-5 py-4 text-[14.5px]" style={{ background: estilo.cinza }}>
              <span>{estilo.variedades ? "Produto adicionado à sacola." : "Peça adicionada à sacola."}</span>
              <span data-ir="sacola" className="flex items-center gap-1.5 font-semibold underline underline-offset-4">
                Ver sacola <ArrowRight className="h-4 w-4" />
              </span>
            </div>
          )}
        </div>
      </div>
      {parecidas.length > 0 && (
        <section className="mt-24">
          <Titulo estilo={estilo} tamanho={34}>
            Você também pode gostar
          </Titulo>
          <div className="mt-10">
            <Grade estilo={estilo}>
              {parecidas.map(({ item: p, indice: i }) => (
                <CartaoDaPeca key={i} item={p} indice={i} estilo={estilo} favorito={estado.favoritos.includes(i)} />
              ))}
            </Grade>
          </div>
        </section>
      )}
    </Moldura>
  );
}

function Entrar({ c }: { c: Contexto }) {
  const { dados, estilo, margem, previa, mudar, ir } = c;
  const [email, setEmail] = useState("");
  const [nome, setNome] = useState("");
  const [passo, setPasso] = useState<"email" | "nome">("email");
  const [erro, setErro] = useState<string | null>(null);
  const continuar = () => {
    if (passo === "email") {
      if (!emailValido(email)) return setErro("Digite um e-mail válido.");
      setErro(null);
      return setPasso("nome");
    }
    if (nome.trim().length < 2) return setErro("Digite o seu nome.");
    mudar((e) => ({ ...e, cliente: { nome: nome.trim(), email: email.trim().toLowerCase() } }));
    ir({ tipo: "conta" });
  };
  return (
    <Moldura margem={margem} topo={72}>
      <div className={`mx-auto max-w-[460px] border px-10 py-12 ${estilo.editorial ? "" : "rounded-[16px]"}`} style={{ borderColor: estilo.linha, color: estilo.tinta }}>
        <div className="text-center">
          <Titulo estilo={estilo} centro tamanho={32}>
            {passo === "email" ? "Entre ou crie sua conta" : "Como podemos te chamar?"}
          </Titulo>
          <p className="mt-4 text-[15px]" style={{ color: estilo.suave }}>
            {passo === "email" ? `Use o seu e-mail para acompanhar os pedidos e favoritos na ${dados.nome}.` : email.trim().toLowerCase()}
          </p>
        </div>
        <form
          noValidate
          className="mt-9 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            continuar();
          }}
        >
          {passo === "email" ? (
            <Campo estilo={estilo} rotulo="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" />
          ) : (
            <Campo estilo={estilo} rotulo="Nome" autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Seu nome" />
          )}
          {erro && <p className="text-[13.5px] text-[#D92D20]">{erro}</p>}
          <button type="submit" className={`h-[52px] w-full text-[14px] font-semibold uppercase tracking-[0.08em] ${estilo.editorial ? "" : "rounded-full"}`} style={estilo.botao}>
            {passo === "email" ? "Continuar" : "Entrar"}
          </button>
          {passo === "nome" && (
            <button type="button" onClick={() => setPasso("email")} className="w-full text-[14px] underline underline-offset-4" style={{ color: estilo.suave }}>
              Usar outro e-mail
            </button>
          )}
        </form>
        <p className="mt-8 text-center text-[12.5px]" style={{ color: estilo.suave }}>
          Ao continuar, você concorda com a política de privacidade da loja.
        </p>
      </div>
      {previa && (
        <p className="mx-auto mt-5 max-w-[460px] text-center text-[12.5px]" style={{ color: estilo.suave }}>
          Prévia da loja: a conta fica guardada só neste navegador.
        </p>
      )}
    </Moldura>
  );
}

function Conta({ c }: { c: Contexto }) {
  const { dados, estilo, estado, margem, mudar, ir } = c;
  const [aba, setAba] = useState<"pedidos" | "dados">("pedidos");
  const cliente = estado.cliente;
  if (!cliente) return <Entrar c={c} />;
  const abas: [typeof aba | "favoritos" | "sair", string][] = [
    ["pedidos", "Meus pedidos"],
    ["favoritos", "Meus favoritos"],
    ["dados", "Meus dados"],
    ["sair", "Sair"],
  ];
  return (
    <Moldura margem={margem}>
      <Titulo estilo={estilo}>Olá, {cliente.nome.split(" ")[0]}</Titulo>
      <div className="mt-12 grid grid-cols-[260px_minmax(0,1fr)] gap-14" style={{ color: estilo.tinta }}>
        <nav className="flex flex-col border-t" style={{ borderColor: estilo.linha }}>
          {abas.map(([id, nome]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === "favoritos") ir({ tipo: "favoritos" });
                else if (id === "sair") {
                  mudar((e) => ({ ...e, cliente: null }));
                  ir({ tipo: "inicio" });
                } else setAba(id);
              }}
              className="flex h-14 items-center justify-between border-b text-left text-[15px]"
              style={{ borderColor: estilo.linha, fontWeight: aba === id ? 700 : 400 }}
            >
              {nome}
              <ArrowRight className="h-4 w-4 opacity-50" />
            </button>
          ))}
        </nav>
        <div>
          {aba === "pedidos" ? (
            <div className={`border ${estilo.editorial ? "" : "rounded-[14px]"}`} style={{ borderColor: estilo.linha }}>
              <Vazio estilo={estilo} icone={<Package className="h-7 w-7" strokeWidth={1.4} />} titulo="Nenhum pedido ainda" texto={`Os seus pedidos na ${dados.nome} aparecem aqui.`} />
            </div>
          ) : (
            <div className="max-w-[520px] space-y-5">
              <Campo estilo={estilo} rotulo="Nome" value={cliente.nome} onChange={(e) => mudar((x) => ({ ...x, cliente: x.cliente ? { ...x.cliente, nome: e.target.value } : null }))} />
              <Campo estilo={estilo} rotulo="E-mail" value={cliente.email} readOnly />
            </div>
          )}
        </div>
      </div>
    </Moldura>
  );
}

function Sacola({ c }: { c: Contexto }) {
  const { dados, estilo, estado, margem, previa, mudar } = c;
  const linhas = sacolaValida(estado.sacola, dados.itens);
  const { total, pecas, semPreco } = totalDaSacola(estado.sacola, dados.itens);
  return (
    <Moldura margem={margem}>
      <Titulo estilo={estilo}>Sua sacola</Titulo>
      {linhas.length === 0 ? (
        <Vazio estilo={estilo} icone={<ShoppingBag className="h-7 w-7" strokeWidth={1.4} />} titulo="Sua sacola está vazia" texto={estilo.variedades ? "Os produtos que você adicionar aparecem aqui." : "As peças que você adicionar aparecem aqui."} />
      ) : (
        <div className="mt-12 grid grid-cols-[minmax(0,1fr)_400px] gap-14" style={{ color: estilo.tinta }}>
          <div className="border-t" style={{ borderColor: estilo.linha }}>
            {linhas.map(({ indice, quantidade }) => {
              const item = dados.itens[indice];
              return (
                <div key={indice} className="flex gap-6 border-b py-6" style={{ borderColor: estilo.linha }}>
                  <div data-ir={`produto:${indice}`} className="w-[120px] shrink-0">
                    <FotoDaPeca item={item} className="aspect-[4/5] rounded-[6px]" />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-6">
                      <div>
                        <p data-ir={`produto:${indice}`} className="text-[16px] font-semibold">
                          {item.titulo}
                        </p>
                        <p className="mt-1 text-[13.5px]" style={{ color: estilo.suave }}>
                          {categoriaDoItem(item) ?? ""}
                        </p>
                      </div>
                      <p className="shrink-0 text-[16px] font-bold">{item.preco != null ? preco.format(item.preco * quantidade) : "Sem preço"}</p>
                    </div>
                    <div className="mt-auto flex items-center justify-between pt-5">
                      <div className="inline-flex h-11 items-center border" style={{ borderColor: estilo.linha }}>
                        <button type="button" aria-label="Menos" onClick={() => mudar((e) => ({ ...e, sacola: mudarQuantidade(e.sacola, indice, quantidade - 1) }))} className="grid h-full w-10 place-items-center">
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-9 text-center text-[15px] font-semibold">{quantidade}</span>
                        <button type="button" aria-label="Mais" onClick={() => mudar((e) => ({ ...e, sacola: mudarQuantidade(e.sacola, indice, quantidade + 1) }))} className="grid h-full w-10 place-items-center">
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                      <button type="button" onClick={() => mudar((e) => ({ ...e, sacola: mudarQuantidade(e.sacola, indice, 0) }))} className="flex items-center gap-2 text-[13.5px]" style={{ color: estilo.suave }}>
                        <Trash2 className="h-4 w-4" strokeWidth={1.6} />
                        Remover
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <aside className={`h-fit p-8 ${estilo.editorial ? "border" : "rounded-[14px]"}`} style={{ background: estilo.editorial ? "transparent" : estilo.cinza, borderColor: estilo.linha }}>
            <p className="text-[18px] font-semibold">Resumo</p>
            <div className="mt-6 flex items-center justify-between text-[15px]">
              <span>
                Subtotal ({pecas} {estilo.variedades ? (pecas === 1 ? "produto" : "produtos") : pecas === 1 ? "peça" : "peças"})
              </span>
              <span className="font-bold">{preco.format(total)}</span>
            </div>
            {semPreco && (
              <p className="mt-3 text-[13px]" style={{ color: estilo.suave }}>
                {estilo.variedades ? "Algum produto ainda está sem preço." : "Alguma peça ainda está sem preço."}
              </p>
            )}
            <button
              type="button"
              disabled={previa}
              className={`mt-8 h-[54px] w-full text-[14px] font-semibold uppercase tracking-[0.08em] disabled:cursor-not-allowed disabled:opacity-60 ${estilo.editorial ? "" : "rounded-full"}`}
              style={estilo.botao}
            >
              Finalizar compra
            </button>
            {previa && (
              <p className="mt-3 text-center text-[12.5px]" style={{ color: estilo.suave }}>
                O pagamento é ligado quando a loja for publicada.
              </p>
            )}
            <p data-ir="catalogo" className="mt-6 text-center text-[14px] underline underline-offset-4">
              Continuar comprando
            </p>
          </aside>
        </div>
      )}
    </Moldura>
  );
}

function Favoritos({ c }: { c: Contexto }) {
  const { dados, estilo, estado, margem } = c;
  const lista = estado.favoritos.filter((i) => !!dados.itens[i]);
  return (
    <Moldura margem={margem}>
      <Titulo estilo={estilo}>Favoritos</Titulo>
      {lista.length === 0 ? (
        <Vazio estilo={estilo} icone={<Heart className="h-7 w-7" strokeWidth={1.4} />} titulo="Nenhum favorito ainda" texto={estilo.variedades ? "Toque no coração dos produtos para guardar aqui." : "Toque no coração das peças para guardar aqui."} />
      ) : (
        <div className="mt-12">
          <Grade estilo={estilo}>
            {lista.map((i) => (
              <CartaoDaPeca key={i} item={dados.itens[i]} indice={i} estilo={estilo} favorito />
            ))}
          </Grade>
        </div>
      )}
    </Moldura>
  );
}

function Sobre({ c }: { c: Contexto }) {
  const { dados, estilo, margem, categorias } = c;
  const frase = estilo.variedades ? dados.diferencial || dados.subtitulo : textosDaVitrineModa(dados).frase;
  return (
    <>
      <section
        className={`relative grid h-[460px] place-items-center overflow-hidden ${estilo.variedades && estilo.modelo !== "minimal" ? "mx-[1.8%] mt-3 rounded-[26px]" : ""}`}
        style={{
          // Variedades sem foto: o céu na cor da marca, como na capa (nada de bloco preto).
          background: estilo.modelo === "minimal" && !dados.capa
            ? "linear-gradient(180deg, #F6F6F6 0%, #ECECEC 100%)"
            : estilo.variedades && !dados.capa
            ? `linear-gradient(180deg, color-mix(in srgb, ${estilo.cor} 78%, #FFFFFF) 0%, color-mix(in srgb, ${estilo.cor} 40%, #FFFFFF) 100%)`
            : estilo.escuro,
        }}
      >
        {dados.capa && <img src={dados.capa} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: "50% 25%" }} />}
        {estilo.modelo !== "minimal" && <div className={`absolute inset-0 ${estilo.variedades && !dados.capa ? "bg-black/[0.12]" : "bg-black/45"}`} />}
        <div className={`relative text-center ${estilo.modelo === "minimal" ? "text-[#141414]" : "text-white"}`}>
          <p className={`text-[13px] font-semibold uppercase tracking-[0.2em] ${estilo.modelo === "minimal" ? "text-[#8A8A8A]" : "text-white/80"}`}>{dados.etiqueta}</p>
          <h1 className="mt-4 text-[64px] font-semibold uppercase leading-none" style={{ ...estilo.titulo }}>
            Sobre a {dados.nome}
          </h1>
        </div>
      </section>
      <Moldura margem={margem} topo={88}>
        <p className="mx-auto max-w-[760px] text-center text-[28px] leading-[1.4]" style={{ color: estilo.tinta, textWrap: "balance" }}>
          {frase}
        </p>
        {dados.subtitulo && dados.subtitulo !== frase && (
          <p className="mx-auto mt-6 max-w-[620px] text-center text-[17px] leading-[1.6]" style={{ color: estilo.suave }}>
            {dados.subtitulo}
          </p>
        )}
        {categorias.length > 0 && (
          <div className="mt-20">
            <Titulo estilo={estilo} centro tamanho={30}>
              O que você encontra aqui
            </Titulo>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              {categorias.map((cat) => (
                <span key={cat} data-ir={`catalogo:${cat}`} className="inline-flex h-12 items-center rounded-full border px-6 text-[15px]" style={{ borderColor: estilo.linha, color: estilo.tinta }}>
                  {cat}
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="mt-16 text-center">
          <Botao estilo={estilo} ir="catalogo">
            Ver produtos
          </Botao>
        </div>
      </Moldura>
    </>
  );
}

function Contato({ c }: { c: Contexto }) {
  const { dados, estilo, margem } = c;
  return (
    <Moldura margem={margem}>
      <Titulo estilo={estilo} centro>
        Fale com a gente
      </Titulo>
      <p className="mx-auto mt-5 max-w-[520px] text-center text-[16px]" style={{ color: estilo.suave }}>
        {estilo.variedades ? "Dúvidas sobre produtos ou pedidos?" : "Dúvidas sobre peças, tamanhos ou pedidos?"} Fale com a {dados.nome}.
      </p>
      <div className="mx-auto mt-12 max-w-[760px]">
        <Vaga texto="Os canais de atendimento da loja (e-mail, WhatsApp, Instagram) aparecem aqui quando você cadastrar no editor" />
      </div>
      <div className="mt-12 flex justify-center gap-3">
        <Botao estilo={estilo} ir="conta" contorno>
          <User className="h-[18px] w-[18px]" strokeWidth={1.8} />
          Minha conta
        </Botao>
        <Botao estilo={estilo} ir="catalogo">
          Ver produtos
        </Botao>
      </div>
    </Moldura>
  );
}

/** Painel de busca por cima da página: escreve e vê as peças na hora. */
function Busca({ c, fechar, termoFixo }: { c: Contexto; fechar: () => void; /** Na montagem ao vivo: o termo que o Tilo está digitando. */ termoFixo?: string }) {
  const { dados, estilo, estado, margem, categorias, ir } = c;
  const [termoDigitado, setTermo] = useState("");
  const termo = termoFixo ?? termoDigitado;
  const achadas = termo.trim() ? filtrarCatalogo(dados.itens, { busca: termo }) : [];
  return (
    // Clique no fundo escuro fecha; os links do painel seguem para a loja (o clique sobe até a LojaModa).
    <div className="absolute inset-0 z-30" style={{ background: "rgba(0,0,0,0.35)" }} onClick={(e) => e.target === e.currentTarget && fechar()}>
      <div data-pagina-da-loja="busca" className="pb-14 pt-10" style={{ background: estilo.fundo, paddingLeft: margem, paddingRight: margem }}>
        <form
          className="flex items-center gap-5 border-b pb-4"
          style={{ borderColor: estilo.tinta, color: estilo.tinta }}
          onSubmit={(e) => {
            e.preventDefault();
            if (termo.trim()) ir({ tipo: "catalogo", busca: termo.trim() });
          }}
        >
          <Search className="h-7 w-7" strokeWidth={1.5} />
          <input autoFocus={termoFixo === undefined} readOnly={termoFixo !== undefined} value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="O que você procura?" className="h-14 flex-1 bg-transparent text-[28px] outline-none" style={{ color: estilo.tinta }} />
          <button type="button" aria-label="Fechar busca" onClick={fechar} className="grid h-11 w-11 place-items-center rounded-full" style={{ background: estilo.cinza }}>
            <X className="h-5 w-5" />
          </button>
        </form>
        {categorias.length > 0 && (
          <div className="mt-7 flex flex-wrap items-center gap-2.5" style={{ color: estilo.tinta }}>
            <span className="mr-2 text-[13px] font-semibold uppercase tracking-[0.12em]" style={{ color: estilo.suave }}>
              Categorias
            </span>
            {categorias.map((cat) => (
              <span key={cat} data-ir={`catalogo:${cat}`} className="inline-flex h-9 items-center rounded-full border px-4 text-[14px]" style={{ borderColor: estilo.linha }}>
                {cat}
              </span>
            ))}
          </div>
        )}
        {termo.trim() && (
          <div className="mt-10">
            {achadas.length === 0 ? (
              <p className="text-[16px]" style={{ color: estilo.suave }}>
                {c.estilo.variedades ? "Nenhum produto" : "Nenhuma peça"} com “{termo.trim()}”.
              </p>
            ) : (
              <>
                <Grade estilo={estilo}>
                  {achadas.slice(0, 4).map(({ item, indice }) => (
                    <CartaoDaPeca key={indice} item={item} indice={indice} estilo={estilo} favorito={estado.favoritos.includes(indice)} />
                  ))}
                </Grade>
                <div className="mt-10 text-center">
                  <Botao estilo={estilo} onClick={() => ir({ tipo: "catalogo", busca: termo.trim() })}>
                    Ver {achadas.length === 1 ? "o resultado" : `os ${achadas.length} resultados`}
                  </Botao>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ----- A loja ----- */

function useEstadoDaLoja(chave: string) {
  const [estado, setEstado] = useState<EstadoDaLoja>(() => {
    try {
      return lerEstadoDaLoja(localStorage.getItem(chaveDaLoja(chave)));
    } catch {
      return lerEstadoDaLoja(null);
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(chaveDaLoja(chave), JSON.stringify(estado));
    } catch {
      // Sem armazenamento (aba anônima, bloqueado): a loja funciona, só não lembra depois.
    }
  }, [chave, estado]);
  return [estado, setEstado] as const;
}

const LojaModa = ({
  dados,
  montagem,
  largura,
  chave,
  previa = true,
  aoTrocarDePagina,
  mostrar,
  termoDaBusca,
}: {
  dados: DadosDoPalco;
  montagem: Montagem;
  largura: number;
  /** Identifica a loja no armazenamento do navegador (id do projeto). */
  chave: string;
  previa?: boolean;
  /** Chamado ao trocar de página (quem rola a folha volta ao topo). */
  aoTrocarDePagina?: () => void;
  /**
   * Montagem ao vivo (AtlasEditorAoVivo, 27/11/2026): a página que o Tilo está criando agora.
   * Manda no lugar da navegação, e os cliques não levam a lugar nenhum.
   */
  mostrar?: DestinoDaLoja | null;
  /** Na montagem da busca: o termo que o Tilo está digitando. */
  termoDaBusca?: string;
}) => {
  const [paginaNavegada, setPagina] = useState<PaginaDaLoja>({ tipo: "inicio" });
  const [buscandoNavegado, setBuscando] = useState(false);
  const pagina: PaginaDaLoja = mostrar ? (mostrar.tipo === "busca" ? { tipo: "inicio" } : mostrar) : paginaNavegada;
  const buscando = mostrar ? mostrar.tipo === "busca" : buscandoNavegado;
  const [estado, setEstado] = useEstadoDaLoja(chave);
  const estilo = useMemo(() => estiloDaLoja(dados), [dados]);
  const variedades = !!dados.variedades && !dados.moda;
  const textos = useMemo(() => (variedades ? null : textosDaVitrineModa(dados)), [dados, variedades]);
  // Categorias dos cartões da página inicial (as mesmas que o modelo desenhou).
  const categoriasDaVitrine = useMemo(
    () =>
      variedades
        ? (dados.linha === "minimal" ? textosDaVitrineMinimal(dados) : dados.linha === "leve" ? textosDaVitrineLeve(dados) : textosDaVitrineVariedades(dados)).categorias
        : (textos?.categorias ?? []),
    [dados, variedades, textos],
  );
  const categorias = useMemo(() => categoriasDosItens(dados.itens, 7), [dados.itens]);
  const margem = Math.round(largura * 0.045);

  const ir = (destino: DestinoDaLoja) => {
    if (destino.tipo === "busca") {
      setBuscando(true);
      aoTrocarDePagina?.();
      return;
    }
    setBuscando(false);
    // "Minha conta" sem cliente mostra a entrada; "Entrar" com cliente mostra a conta (ver o switch).
    setPagina(destino);
    aoTrocarDePagina?.();
  };

  /** O que cada ponto marcado da vitrine abre (os links com `data-ir` dizem sozinhos). */
  const destinoDoAlvo = (alvo: string): string | null => {
    const [nome, n] = [alvo.replace(/-\d+$/, ""), Number(alvo.match(/-(\d+)$/)?.[1])];
    if (alvo === "marca") return "inicio";
    if (nome === "menu") return destinoDoMenu(dados.menu[n] ?? "", categorias);
    if (["capa-botao", "capa-botao2", "chamada-botao", "frase-botao", "capa-titulo", "topo-botao"].includes(alvo)) return "catalogo";
    if (nome === "categoria") return categoriasDaVitrine[n] ? `catalogo:${categoriasDaVitrine[n]}` : "catalogo";
    if (nome === "produto" || nome === "preco") return dados.itens[n] ? `produto:${n}` : null;
    if (nome === "destaque") {
      if (!textos) return "catalogo";
      const titulo = textos.atalhos[n]?.titulo;
      if (titulo === "Contato") return "contato";
      return titulo && categorias.includes(titulo) ? `catalogo:${titulo}` : "catalogo";
    }
    return null;
  };

  const clique = (e: MouseEvent<HTMLDivElement>) => {
    if (mostrar) {
      e.preventDefault();
      return;
    }
    const alvo = e.target as HTMLElement;
    const favoritar = alvo.closest<HTMLElement>("[data-favoritar]");
    if (favoritar) {
      e.preventDefault();
      const i = Number(favoritar.dataset.favoritar);
      setEstado((x) => ({ ...x, favoritos: alternarFavorito(x.favoritos, i) }));
      return;
    }
    const link = alvo.closest<HTMLElement>("[data-ir]");
    const marcado = link ? null : alvo.closest<HTMLElement>("[data-alvo]");
    const destino = lerDestino(link?.dataset.ir ?? (marcado?.dataset.alvo ? destinoDoAlvo(marcado.dataset.alvo) : null));
    if (destino) {
      e.preventDefault();
      ir(destino);
    }
  };

  const c: Contexto = { dados, estilo, estado, margem, previa, categorias, ir, mudar: setEstado };
  const paginaAtual = (() => {
    switch (pagina.tipo) {
      case "catalogo":
        return <Catalogo key={`${pagina.categoria}|${pagina.busca}`} c={c} categoria={pagina.categoria ?? null} busca={pagina.busca ?? null} />;
      case "produto":
        return <Produto key={pagina.indice} c={c} indice={pagina.indice} />;
      case "entrar":
        return estado.cliente ? <Conta c={c} /> : <Entrar c={c} />;
      case "conta":
        return <Conta c={c} />;
      case "sacola":
        return <Sacola c={c} />;
      case "favoritos":
        return <Favoritos c={c} />;
      case "sobre":
        return <Sobre c={c} />;
      case "contato":
        return <Contato c={c} />;
      default:
        return undefined;
    }
  })();
  // `data-pagina-da-loja`: a montagem ao vivo acha aqui os blocos da página para mostrar um a um.
  const conteudo = paginaAtual && <div data-pagina-da-loja={pagina.tipo}>{paginaAtual}</div>;

  return (
    <div className="loja-moda relative" onClick={clique}>
      {/* Tudo que leva a algum lugar mostra a mãozinha. */}
      <style>{`.loja-moda [data-ir], .loja-moda [data-favoritar], .loja-moda [data-alvo^="menu-"], .loja-moda [data-alvo="marca"], .loja-moda [data-alvo^="capa-botao"], .loja-moda [data-alvo^="categoria-"], .loja-moda [data-alvo^="destaque-"], .loja-moda [data-alvo$="-botao"], .loja-moda button { cursor: pointer; }`}</style>
      {(() => {
        const props = {
          dados,
          montagem,
          t: PRONTA,
          largura,
          conteudo,
          contagem: { sacola: totalDaSacola(estado.sacola, dados.itens).pecas, favoritos: estado.favoritos.filter((i) => !!dados.itens[i]).length },
        };
        if (montagem.modelo === "vitrine-minimal") return <VitrineMinimal {...props} />;
        if (montagem.modelo === "vitrine-leve") return <VitrineLeve {...props} />;
        if (montagem.modelo === "vitrine-variedades") return <VitrineVariedades {...props} />;
        return <VitrineModa {...props} />;
      })()}
      {buscando && <Busca c={c} fechar={() => setBuscando(false)} termoFixo={mostrar ? (termoDaBusca ?? "") : undefined} />}
    </div>
  );
};

export default LojaModa;
