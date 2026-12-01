/*
  Páginas da loja de moda criada pelo Tilo (além da página inicial, que é a
  Vitrine moda): catálogo, busca, produto, entrar/criar conta, minha conta,
  sacola, favoritos, sobre e contato. Estrutura tirada das lojas de moda de
  referência (catálogo com contagem e ordenação, produto com a foto grande e a
  compra ao lado, entrada pelo e-mail primeiro), sem foto, texto ou oferta delas.

  Aqui ficam as regras puras (para onde cada link leva, filtro do catálogo,
  sacola, favoritos e cliente). O desenho fica em PaginasDaLojaModa.tsx.
*/

import type { ItemDoPalco } from "@/lib/palcoDoSite";
import { categoriaDoProduto } from "@/lib/variacoesDaVitrine";

export type PaginaDaLoja =
  | { tipo: "inicio" }
  | { tipo: "catalogo"; categoria?: string | null; busca?: string | null }
  | { tipo: "produto"; indice: number }
  | { tipo: "entrar" }
  | { tipo: "conta" }
  | { tipo: "sacola" }
  | { tipo: "favoritos" }
  | { tipo: "sobre" }
  | { tipo: "contato" };

/** Destino de um clique na vitrine: uma página ou abrir a busca. */
export type DestinoDaLoja = PaginaDaLoja | { tipo: "busca" };

/**
 * Os links da vitrine levam `data-ir` com o destino em texto curto:
 * "catalogo", "catalogo:Leggings", "produto:3", "busca", "sacola"…
 */
export function lerDestino(texto: string | null | undefined): DestinoDaLoja | null {
  if (!texto) return null;
  const [tipo, ...resto] = texto.split(":");
  const valor = resto.join(":");
  switch (tipo) {
    case "inicio":
    case "entrar":
    case "conta":
    case "sacola":
    case "favoritos":
    case "sobre":
    case "contato":
    case "busca":
      return { tipo };
    case "catalogo":
      return { tipo: "catalogo", categoria: valor || null };
    case "produto": {
      const indice = Number(valor);
      return Number.isInteger(indice) && indice >= 0 ? { tipo: "produto", indice } : null;
    }
    default:
      return null;
  }
}

const semAcento = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Para onde leva cada item do menu: as páginas fixas pelo nome, as categorias para o catálogo filtrado. */
export function destinoDoMenu(item: string, categorias: string[]): string {
  const n = semAcento(item);
  if (n === "inicio" || n === "home") return "inicio";
  if (n === "sobre" || n === "sobre nos" || n === "quem somos") return "sobre";
  if (n === "contato" || n === "fale conosco" || n === "atendimento") return "contato";
  const categoria = categorias.find((c) => semAcento(c) === n);
  if (categoria) return `catalogo:${categoria}`;
  return "catalogo";
}

/** Categoria do item: a do catálogo ou a tirada do nome (a mesma dos cartões da vitrine). */
export const categoriaDoItem = (item: Pick<ItemDoPalco, "titulo" | "categoria">) => item.categoria || categoriaDoProduto(item.titulo);

export type OrdemDoCatalogo = "relevancia" | "menor" | "maior" | "nome";

export const ORDENS_DO_CATALOGO: { id: OrdemDoCatalogo; nome: string }[] = [
  { id: "relevancia", nome: "Relevância" },
  { id: "menor", nome: "Menor preço" },
  { id: "maior", nome: "Maior preço" },
  { id: "nome", nome: "Nome (A–Z)" },
];

/** Peças do catálogo com o índice original (o link do produto usa a posição em `dados.itens`). */
export function filtrarCatalogo(
  itens: ItemDoPalco[],
  { categoria, busca, ordem = "relevancia" }: { categoria?: string | null; busca?: string | null; ordem?: OrdemDoCatalogo },
): { item: ItemDoPalco; indice: number }[] {
  const termos = semAcento(busca ?? "")
    .split(/\s+/)
    .filter(Boolean);
  const lista = itens
    .map((item, indice) => ({ item, indice }))
    .filter(({ item }) => !categoria || categoriaDoItem(item) === categoria)
    .filter(({ item }) => {
      if (termos.length === 0) return true;
      const texto = semAcento(`${item.titulo} ${categoriaDoItem(item) ?? ""}`);
      return termos.every((t) => texto.includes(t));
    });
  // Sem preço vai para o fim quando a ordem é por preço.
  const preco = (i: ItemDoPalco, vazio: number) => i.preco ?? vazio;
  if (ordem === "menor") lista.sort((a, b) => preco(a.item, Infinity) - preco(b.item, Infinity));
  if (ordem === "maior") lista.sort((a, b) => preco(b.item, -Infinity) - preco(a.item, -Infinity));
  if (ordem === "nome") lista.sort((a, b) => a.item.titulo.localeCompare(b.item.titulo, "pt-BR"));
  return lista;
}

/** Outras peças para "Você também pode gostar": primeiro as da mesma categoria. */
export function pecasParecidas(itens: ItemDoPalco[], indice: number, quantas = 4) {
  const base = itens[indice];
  if (!base) return [];
  const categoria = categoriaDoItem(base);
  const outras = itens.map((item, i) => ({ item, indice: i })).filter((x) => x.indice !== indice);
  const mesma = outras.filter((x) => categoriaDoItem(x.item) === categoria);
  const resto = outras.filter((x) => categoriaDoItem(x.item) !== categoria);
  return [...mesma, ...resto].slice(0, quantas);
}

/* ----- Sacola, favoritos e cliente ----- */

export type LinhaDaSacola = { indice: number; quantidade: number };

export function colocarNaSacola(sacola: LinhaDaSacola[], indice: number, quantidade = 1): LinhaDaSacola[] {
  const ja = sacola.find((l) => l.indice === indice);
  if (ja) return sacola.map((l) => (l.indice === indice ? { ...l, quantidade: Math.min(99, l.quantidade + quantidade) } : l));
  return [...sacola, { indice, quantidade: Math.min(99, quantidade) }];
}

export function mudarQuantidade(sacola: LinhaDaSacola[], indice: number, quantidade: number): LinhaDaSacola[] {
  if (quantidade <= 0) return sacola.filter((l) => l.indice !== indice);
  return sacola.map((l) => (l.indice === indice ? { ...l, quantidade: Math.min(99, quantidade) } : l));
}

/** Só as linhas de peças que ainda existem na loja. */
export const sacolaValida = (sacola: LinhaDaSacola[], itens: ItemDoPalco[]) => sacola.filter((l) => !!itens[l.indice] && l.quantidade > 0);

/** Soma só os preços conhecidos; `semPreco` avisa que alguma peça ainda não tem preço. */
export function totalDaSacola(sacola: LinhaDaSacola[], itens: ItemDoPalco[]) {
  let total = 0;
  let pecas = 0;
  let semPreco = false;
  for (const l of sacolaValida(sacola, itens)) {
    const preco = itens[l.indice].preco;
    pecas += l.quantidade;
    if (preco == null) semPreco = true;
    else total += preco * l.quantidade;
  }
  return { total: Math.round(total * 100) / 100, pecas, semPreco };
}

export const alternarFavorito = (favoritos: number[], indice: number) =>
  favoritos.includes(indice) ? favoritos.filter((i) => i !== indice) : [...favoritos, indice];

export type ClienteDaLoja = { nome: string; email: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const emailValido = (email: string) => EMAIL.test(email.trim());

export type EstadoDaLoja = { sacola: LinhaDaSacola[]; favoritos: number[]; cliente: ClienteDaLoja | null };

const VAZIO: EstadoDaLoja = { sacola: [], favoritos: [], cliente: null };

/** Lê o que o visitante guardou nesta loja (neste navegador). Dado quebrado vira loja vazia. */
export function lerEstadoDaLoja(texto: string | null): EstadoDaLoja {
  if (!texto) return VAZIO;
  try {
    const v = JSON.parse(texto) as Partial<EstadoDaLoja>;
    const sacola = Array.isArray(v.sacola)
      ? v.sacola.filter((l): l is LinhaDaSacola => !!l && Number.isInteger(l.indice) && Number.isInteger(l.quantidade) && l.quantidade > 0)
      : [];
    const favoritos = Array.isArray(v.favoritos) ? v.favoritos.filter((i): i is number => Number.isInteger(i)) : [];
    const c = v.cliente;
    const cliente = c && typeof c.nome === "string" && typeof c.email === "string" && emailValido(c.email) ? { nome: c.nome, email: c.email } : null;
    return { sacola, favoritos, cliente };
  } catch {
    return VAZIO;
  }
}

export const chaveDaLoja = (id: string) => `velo:loja-moda:${id}`;
