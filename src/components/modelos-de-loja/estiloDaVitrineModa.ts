/*
  Letras, cinzas e cores da Vitrine moda, usados pela página inicial
  (VitrineModa.tsx) e pelas outras páginas da loja (PaginasDaLojaModa.tsx).
*/
import type { CSSProperties } from "react";
import type { Personalidade } from "@/lib/personalidadeDaMarca";

export const SANS = 'Archivo, "Helvetica Neue", Arial, sans-serif';
export const CONDENSADA_DO_MODELO = '"Roboto Condensed", "Arial Narrow", Arial, sans-serif';
/* Fontes das capas: cada variação tem a sua. Quem já tem marca usa a fonte dela nos títulos (ver o componente). */
export const GEOMETRICA_DO_MODELO = 'Outfit, "Helvetica Neue", Arial, sans-serif';
export const SERIFA_DO_MODELO = '"Playfair Display", Georgia, serif';
export const SERIFA_FINA_DO_MODELO = '"Cormorant Garamond", Georgia, serif';
/** Letra de impacto, pesada e estreita (campanha esportiva): só no título da capa e nas seções da marca cheia de energia. */
export const IMPACTO_DO_MODELO = 'Anton, "Roboto Condensed", "Arial Narrow", sans-serif';
export const CINZA = "#F4F4F4";
export const CINZA_DA_FOTO = "#ECECEC";
export const ESCURO_DO_MODELO = "#212121";
export const preco = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Fundo claro com um pouco da cor da pessoa (bloco de cor da capa "dividida"). */
export function claroComCor(hex: string, quanto = 0.12) {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  if (Number.isNaN(n)) return "#EFEBE5";
  const base = [0xf4, 0xf1, 0xec];
  const cor = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const mix = base.map((b, i) => Math.round(b + (cor[i] - b) * quanto));
  return `#${mix.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Mistura um pouco da cor da pessoa no preto do modelo (sem exagero). */
export function escuroComCor(hex: string, quanto = 0.2) {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  if (Number.isNaN(n)) return ESCURO_DO_MODELO;
  const base = [0x17, 0x17, 0x17];
  const cor = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const mix = base.map((b, i) => Math.round(b + (cor[i] - b) * quanto));
  return `#${mix.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Cor da marca legível no fundo da página: clareia no escuro, troca por preto se sumir no branco. */
export function corLegivel(hex: string, fundoEscuro: boolean) {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  if (Number.isNaN(n)) return fundoEscuro ? "#FFFFFF" : "#141414";
  const cor = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const luz = (0.2126 * cor[0] + 0.7152 * cor[1] + 0.0722 * cor[2]) / 255;
  if (fundoEscuro && luz < 0.35) return `#${cor.map((v) => Math.round(v + (255 - v) * 0.5).toString(16).padStart(2, "0")).join("")}`;
  if (!fundoEscuro && luz > 0.8) return "#141414";
  return hex;
}

/** Jeito dos títulos de seção pela personalidade da marca (`naFonte` troca pela fonte da marca, se houver). */
export function titulosDaPersonalidade(naFonte: (doModelo: string) => string): Record<Personalidade, CSSProperties> {
  return {
    ousada: { fontFamily: naFonte(CONDENSADA_DO_MODELO), textTransform: "uppercase", fontWeight: 700 },
    elegante: { fontFamily: naFonte(SERIFA_DO_MODELO), fontStyle: "italic", textTransform: "none", fontWeight: 400, letterSpacing: "0" },
    acolhedora: { fontFamily: naFonte(GEOMETRICA_DO_MODELO), textTransform: "none", fontWeight: 600, letterSpacing: "-0.01em" },
    energia: { fontFamily: naFonte(IMPACTO_DO_MODELO), textTransform: "uppercase", fontWeight: 400, letterSpacing: "0.01em" },
    minimalista: { fontFamily: naFonte(SANS), textTransform: "uppercase", fontWeight: 500, letterSpacing: "0.12em" },
  };
}

/* Letras dos modelos inteiros (VitrineEsporte e VitrinePremium), também nas outras páginas da loja. */
export const LETRA_DO_ESPORTE = '"Titillium Web", "Helvetica Neue", Arial, sans-serif';
export const MARCA_DO_ESPORTE = 'Outfit, "Helvetica Neue", Arial, sans-serif';
/** Letra de impacto da loja de esporte: condensada e inclinada, nos títulos grandes. */
export const IMPACTO_DO_ESPORTE = '"Barlow Condensed", "Arial Narrow", "Helvetica Neue", sans-serif';
export const LETRA_DO_PREMIUM = 'Archivo, "Helvetica Neue", Arial, sans-serif';
/** Loja elegante: sem serifa larga e espaçada no texto, serifa fina nos títulos das fotos. */
export const LETRA_DO_ELEGANTE = 'Montserrat, "Helvetica Neue", Arial, sans-serif';
export const SERIFA_DO_ELEGANTE = '"Cormorant Garamond", "Cormorant", Georgia, serif';

/** Texto legível sobre uma cor (preto ou branco). */
export function textoSobre(hex: string): string {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.replace(/./g, "$&$&") : h.padEnd(6, "0");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6 ? "#141414" : "#FFFFFF";
}

/** Escurece um pouco uma cor (o fundo das fotos de peça fica um tom abaixo do painel). */
function umTomAbaixo(hex: string, quanto = 0.045) {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  if (Number.isNaN(n)) return "#EEE9E2";
  const cor = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - quanto)));
  return `#${cor.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Cores da loja elegante (27/11/2026: o dono escolheu verde e bege e a loja saiu preta e bege).
 * tinta = a principal legível no branco (títulos, botões, linhas); painel = a segunda cor, se for
 * clara, ou um claro com um pouco da principal; estudio = fundo das fotos de peça.
 */
export function coresDoElegante(destaque: string, fundo: string | null) {
  const apoio = fundo && textoSobre(fundo) !== "#FFFFFF" ? fundo : null;
  const painel = apoio ?? claroComCor(destaque, 0.1);
  return { tinta: corLegivel(destaque, false), painel, estudio: umTomAbaixo(painel) };
}

/** Loja fitness de estúdio (VitrineEstudio): texto em Fira Sans, títulos em Roboto Condensed. */
export const LETRA_DO_ESTUDIO = '"Fira Sans", "Helvetica Neue", Arial, sans-serif';
export const TITULO_DO_ESTUDIO = '"Roboto Condensed", "Arial Narrow", "Helvetica Neue", sans-serif';

/** Loja fitness suave (VitrineSuave): tudo em Montserrat; o nome da marca em serifa fina, em caixa alta. */
export const LETRA_DO_SUAVE = 'Montserrat, "Helvetica Neue", Arial, sans-serif';
export const MARCA_DO_SUAVE = '"Cormorant Garamond", "Cormorant", Georgia, serif';

/** Loja fitness solar (VitrineSolar): tudo em Poppins; o título da capa numa letra fina de vitrine. */
export const LETRA_DO_SOLAR = 'Poppins, "Helvetica Neue", Arial, sans-serif';
export const TITULO_DO_SOLAR = '"Tenor Sans", "Helvetica Neue", Arial, sans-serif';

/** Clareia a cor da pessoa na direção do branco (`quanto` de 0 a 1). */
export function clarearCor(hex: string, quanto: number) {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  if (Number.isNaN(n)) return "#F6E7B0";
  const cor = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * quanto));
  return `#${cor.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Loja fitness acolhedora (VitrineCuidado): texto em DM Sans, títulos em letra de máquina (DM Mono). */
export const LETRA_DO_CUIDADO = '"DM Sans", "Helvetica Neue", Arial, sans-serif';
export const TITULO_DO_CUIDADO = '"DM Mono", "Courier New", monospace';
/** Loja comum cheia de energia (VitrineVibrante): Montserrat; a marca em letra condensada forte. */
export const LETRA_DO_VIBRANTE = 'Montserrat, "Helvetica Neue", Arial, sans-serif';
export const MARCA_DO_VIBRANTE = 'Oswald, "Arial Narrow", "Helvetica Neue", sans-serif';
/** Loja comum acolhedora (VitrineTerra): tudo em Outfit. */
export const LETRA_DO_TERRA = 'Outfit, "Helvetica Neue", Arial, sans-serif';
/** Loja comum minimalista (VitrineGrafite): Saira (técnica, espaçada) e a condensada na capa. */
export const LETRA_DO_GRAFITE = 'Saira, "Helvetica Neue", Arial, sans-serif';
export const TITULO_DO_GRAFITE = '"Saira Condensed", "Arial Narrow", "Helvetica Neue", sans-serif';
