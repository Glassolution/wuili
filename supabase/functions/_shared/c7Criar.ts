// Criação de produtos do catálogo a partir da API da C7 (Rodada 4, 19/12/2026).
// Só para produtos da API que nenhum produto Velo usa (nem como variação).
// external_id = "c7-<id da API>" e o produto já nasce ligado (c7_link_method = 'api'),
// então a sync normal cuida de estoque e preço daí em diante.
// Regras de bloqueio iguais às do scraper (palavras, menos de 3 fotos, celular).
// Fica de fora nesta etapa: produto com variações reais (precisa de revisão).
import { gtinValido, type C7Produto } from "./c7Link.ts";
import { imagensDaApi } from "./c7Foto.ts";
import { decodeHtmlEntities, detectBrand, hasEnoughImages, isBlocked, isCellphoneProduct, isFakeAdProduct } from "./catalog-filters.ts";
import { colunasDeCategoria } from "./categoriasVelo.ts";

export const PREFIXO_API = "c7-";
export const externalIdDaApi = (id: string) => `${PREFIXO_API}${id}`;

type Solto = Record<string, unknown>;
const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** Primeiro nome de uma lista de objetos/strings (categorias, marcas) ou de um objeto só. */
function primeiroNome(v: unknown): string | null {
  if (Array.isArray(v)) {
    for (const x of v) {
      const n = primeiroNome(x);
      if (n) return n;
    }
    return null;
  }
  if (typeof v === "string") return txt(v);
  if (v && typeof v === "object") return txt((v as Solto).nome) ?? txt((v as Solto).name);
  return null;
}

/** Descrição (campos do OpenAPI da C7): a longa, senão a curta, senão a HTML sem tags. */
export function descricaoDaApi(p: Solto): string | null {
  const bruta = txt(p.descricao_longa) ?? txt(p.descricao) ?? txt(p.descricao_html);
  if (!bruta) return null;
  const limpa = decodeHtmlEntities(bruta.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/\n{3,}/g, "\n\n").trim();
  return limpa || null;
}

export function temVariacoesReais(p: C7Produto): boolean {
  const vs = Array.isArray(p.variacoes) ? p.variacoes : [];
  if (vs.length === 0) return false;
  const opcoes = vs.flatMap((v) => (Array.isArray((v as Solto).opcoes) ? ((v as Solto).opcoes as unknown[]) : [v]));
  return opcoes.length > 1;
}

export type MotivoForaCriacao = "ja_usado" | "ja_criado" | "inativo" | "sem_estoque" | "sem_preco" | "variacoes" | "sem_nome" | "anuncio_falso";

export function motivoParaNaoCriar(p: C7Produto, usados: Set<string>, jaCriados: Set<string>): MotivoForaCriacao | null {
  if (usados.has(p.id)) return "ja_usado";
  if (jaCriados.has(externalIdDaApi(p.id))) return "ja_criado";
  if (String(p.status ?? "ATIVO").toUpperCase() !== "ATIVO") return "inativo";
  const qtd = num(p.estoque?.quantidade) ?? 0;
  if (p.estoque?.disponivel === false || qtd <= 0) return "sem_estoque";
  if (!(precoDaApi(p) > 0)) return "sem_preco";
  if (!txt(p.nome)) return "sem_nome";
  if (isFakeAdProduct(p.nome)) return "anuncio_falso";
  if (temVariacoesReais(p)) return "variacoes";
  return null;
}

export const precoDaApi = (p: C7Produto) => {
  const promo = num(p.preco_promocional);
  const cheio = num(p.preco) ?? 0;
  return promo !== null && promo > 0 && promo < cheio ? promo : cheio;
};

export type LinhaCriada = {
  source: "c7drop"; external_id: string; c7_product_id: string; c7_product_ids: string[]; c7_link_status: "ligado"; c7_link_method: "api";
  c7_linked_at: string; c7_sku: string | null; gtin: string | null; ncm: string | null; title: string; description: string | null;
  images: string[]; cost_price: number; suggested_price: number; margin_percent: number; category: string; c7_category: string | null; etiqueta: string | null; category_regra: number; brand: string | null;
  supplier_name: string; stock_quantity: number; variants: unknown[]; is_active: boolean; is_blocked: boolean; weight: number | null;
  product_url: null; scraped_at: string; updated_at: string;
};

/** Linha de catalog_products para um produto da API que ainda não existe na Velo. */
export function linhaDoProdutoApi(p: C7Produto, agora: string): LinhaCriada {
  const solto = p as unknown as Solto;
  const title = decodeHtmlEntities(p.nome.trim());
  const images = imagensDaApi(p).urls.slice(0, 12);
  const categoriaApi = primeiroNome(solto.categorias) ?? primeiroNome(solto.categoria);
  const custo = Math.round(precoDaApi(p) * 100) / 100;
  const ncm = String(p.ncm ?? "").replace(/\D/g, "");
  const qtd = Math.max(0, Math.floor(num(p.estoque?.quantidade) ?? 0));
  const dim = (solto.dimensoes && typeof solto.dimensoes === "object" ? solto.dimensoes : {}) as Solto;
  const peso = num(dim.peso_kg);
  return {
    source: "c7drop",
    external_id: externalIdDaApi(p.id),
    c7_product_id: p.id,
    c7_product_ids: [p.id],
    c7_link_status: "ligado",
    c7_link_method: "api",
    c7_linked_at: agora,
    c7_sku: txt(p.sku),
    gtin: gtinValido(p.gtin),
    ncm: ncm.length === 8 ? ncm : null,
    title,
    description: descricaoDaApi(solto),
    images,
    cost_price: custo,
    suggested_price: Math.round(custo * 2 * 100) / 100,
    margin_percent: 100,
    // category = categoria fixa da Velo; o nome da C7 fica em c7_category.
    ...colunasDeCategoria({ titulo: title, mlCategoryId: null, c7Categoria: categoriaApi }),
    brand: primeiroNome(solto.marcas) ?? primeiroNome(solto.marca) ?? detectBrand(title),
    supplier_name: "C7 Drop",
    stock_quantity: qtd,
    variants: [],
    is_active: true,
    weight: peso !== null && peso > 0 ? peso : null, // kg, como o ml-publish lê
    // Mesmas travas do scraper: ML pede 3 fotos; celular precisa de Anatel.
    is_blocked: isBlocked(title) || !hasEnoughImages(images) || isCellphoneProduct(title, categoriaApi),
    product_url: null,
    scraped_at: agora,
    updated_at: agora,
  };
}
