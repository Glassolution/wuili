// Escolha da variação na hora de pagar (31/12/2026, pedido do dono). Quando a Velo não sabe com
// certeza qual item da C7 é o vendido, o vendedor escolhe entre os que a C7 tem para aquele
// produto. Vale só para aquela compra (c7_compras.escolhas): a ligação do catálogo não muda.
import { c7Fetch, type C7Cotacao, type C7Resposta } from "./c7Api.ts";
import type { ItemDaVenda, ProdutoParaCompra } from "./c7Compra.ts";
import { imagensDaApi } from "./c7Foto.ts";
import { type C7Produto, normTexto, type VarianteVelo } from "./c7Link.ts";
import { idsApiDoProduto, variacoesReais } from "./c7Variacao.ts";

export type EscolhaC7 = { c7_product_id: string; c7_variation_id: string | null; nome: string; preco: number | null };
export type OpcaoC7 = { id: string; nome: string; preco: number | null; imagem: string | null; disponivel: boolean };

type Produto = Pick<ProdutoParaCompra, "c7_product_id" | "variants"> & { cost_price?: unknown };
const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const numero = (v: unknown) => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "" && Number.isFinite(n) && n > 0 ? n : null;
};
const lerVariantes = (raw: unknown): VarianteVelo[] => {
  let v: unknown = raw;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return []; }
  }
  return Array.isArray(v) ? (v as VarianteVelo[]) : [];
};

/** Lê c7_compras.escolhas (jsonb), ignorando o que não tiver o formato certo. */
export function escolhasDe(raw: unknown): Record<string, EscolhaC7> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, EscolhaC7> = {};
  for (const [chave, v] of Object.entries(raw as Record<string, Partial<EscolhaC7> | null>)) {
    const pid = texto(v?.c7_product_id);
    if (pid) out[chave] = { c7_product_id: pid, c7_variation_id: texto(v?.c7_variation_id), nome: texto(v?.nome) ?? "", preco: numero(v?.preco) };
  }
  return out;
}

/** A escolha ainda aponta para um produto da C7 ligado a este produto da Velo? */
export const escolhaVale = (e: EscolhaC7 | undefined, p: Produto): boolean =>
  !!e && idsApiDoProduto(p.c7_product_id, p.variants).includes(e.c7_product_id);

/** Custo unitário que a Velo conhece para o item da C7 (o maior, se duas variações dividem o mesmo). */
export function custoDoItem(p: Produto | null, lig: { c7_product_id: string; c7_variation_id: string | null } | null): number | null {
  if (!p) return null;
  const vs = lerVariantes(p.variants);
  const custos = !lig ? [] : variacoesReais(vs).map((r) => vs[r.indice]).filter((v) =>
    (texto(v.c7_product_id) ?? texto(p.c7_product_id)) === lig.c7_product_id && texto(v.c7_variation_id) === lig.c7_variation_id
  ).map((v) => numero(v.cost_price)).filter((n): n is number => n !== null);
  return custos.length > 0 ? Math.max(...custos) : numero(p.cost_price);
}

const idDaOpcao = (pid: string, vid: string | null) => `${pid}/${vid ?? ""}`;
export function escolhaDaOpcao(o: OpcaoC7): EscolhaC7 {
  const corte = o.id.indexOf("/");
  return { c7_product_id: o.id.slice(0, corte), c7_variation_id: o.id.slice(corte + 1) || null, nome: o.nome, preco: o.preco };
}

/** Opções de um produto da API: as variações dele ou, sem variações, ele mesmo. */
export function opcoesDaApi(p: C7Produto): OpcaoC7[] {
  const imagem = imagensDaApi(p).urls[0]?.replace(/^http:\/\//i, "https://") ?? null;
  const ativo = !p.status || normTexto(p.status) === "ativo";
  const preco = numero(p.preco_promocional) ?? numero(p.preco);
  const opcoes = (p.variacoes ?? []).flatMap((v) => v.opcoes ?? []);
  if (opcoes.length === 0) {
    const e = p.estoque;
    return [{ id: idDaOpcao(p.id, null), nome: p.nome, preco, imagem, disponivel: ativo && e?.disponivel !== false && (e?.quantidade === undefined || Number(e.quantidade) > 0) }];
  }
  return opcoes.map((o) => ({
    id: idDaOpcao(p.id, o.id), nome: `${p.nome} · ${o.nome}`, preco: numero(o.preco) ?? preco, imagem,
    disponivel: ativo && (o.estoque === null || o.estoque === undefined || Number(o.estoque) > 0),
  }));
}

/** Sem a C7: as opções que a Velo já conhece do produto. */
export function opcoesDoBanco(p: Produto): OpcaoC7[] {
  const vs = lerVariantes(p.variants);
  const porId = new Map<string, { nomes: string[]; preco: number | null; imagem: string | null }>();
  const reais = variacoesReais(vs).map((r) => vs[r.indice]);
  const porVariacao = reais.some((v) => texto(v.c7_product_id));
  for (const v of reais) {
    const pid = texto(v.c7_product_id) ?? (porVariacao ? null : texto(p.c7_product_id));
    if (!pid) continue;
    const vid = texto(v.c7_variation_id);
    const atual = porId.get(idDaOpcao(pid, vid)) ?? { nomes: [], preco: custoDoItem(p, { c7_product_id: pid, c7_variation_id: vid }), imagem: texto(v.image) };
    atual.nomes.push(String(v.value ?? "").trim());
    porId.set(idDaOpcao(pid, vid), atual);
  }
  if (porId.size === 0 && texto(p.c7_product_id)) porId.set(idDaOpcao(texto(p.c7_product_id)!, null), { nomes: [], preco: numero(p.cost_price), imagem: null });
  return [...porId].map(([id, o]) => ({ id, nome: [...new Set(o.nomes.filter(Boolean))].join(" / ") || "Produto", preco: o.preco, imagem: o.imagem, disponivel: true }));
}

const transitorio = (status: number) => status === 0 || status === 429 || status >= 500;
type LerProduto = (id: string) => Promise<C7Resposta<C7Produto>>;
const lerProdutoC7: LerProduto = (id) => c7Fetch<C7Produto>(`/produtos/${encodeURIComponent(id)}`);

/** O que a C7 tem para este produto agora. Com a C7 fora, o que a Velo conhece. */
export async function opcoesDoProduto(p: Produto, ler: LerProduto = lerProdutoC7): Promise<OpcaoC7[]> {
  const out: OpcaoC7[] = [];
  for (const id of idsApiDoProduto(p.c7_product_id, p.variants)) {
    const r = await ler(id);
    if (r.ok && r.dados?.id) out.push(...opcoesDaApi(r.dados));
    // Produto que a C7 não conhece mais não vira opção; C7 fora do ar, sim, com o que a Velo sabe.
    else if (!r.ok && transitorio(r.status)) return opcoesDoBanco(p);
  }
  return out;
}

export const TAXA_FLEX = 15;
export type CotacaoVelo = C7Cotacao & { estimada?: boolean };

/** Total estimado com o custo que a Velo conhece, para pagar com a C7 fora do ar. `null` = falta o custo de algum item. */
export function cotacaoEstimada(itens: ItemDaVenda[], flex: boolean): CotacaoVelo | null {
  const linhas: C7Cotacao["itens"] = [];
  for (const i of itens) {
    const custo = numero(i.custo);
    if (!custo || !i.c7_product_id) return null;
    linhas.push({
      produto_id: i.c7_product_id, variacao_id: i.c7_variation_id, sku: "", nome: i.titulo ?? "Produto", quantidade: i.quantidade,
      preco_unitario: custo, preco_total: Math.round(custo * i.quantidade * 100) / 100,
    });
  }
  if (linhas.length === 0) return null;
  const subtotal = Math.round(linhas.reduce((s, l) => s + l.preco_total, 0) * 100) / 100;
  const taxa = flex ? TAXA_FLEX : 0;
  return { itens: linhas, subtotal, taxa_flex: taxa, total: Math.round((subtotal + taxa) * 100) / 100, saldo_suficiente: true, dentro_do_limite: true, estimada: true };
}

/** A C7 não respondeu (fora do ar, limite ou rede): dá para seguir com a estimativa. */
export const c7ForaDoAr = (r: C7Resposta<unknown>): boolean => !r.ok && transitorio(r.status);
