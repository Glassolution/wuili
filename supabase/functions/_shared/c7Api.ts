// Cliente da API da C7 Integra (https://www.c7integra.com.br/api/v1).
// Docs: https://www.c7integra.com.br/developers
// Chave no secret C7_API_KEY. Nunca logar a chave.
// Limite: 120 req/min por chave; no 429 respeitamos o Retry-After.
import type { C7Produto } from "./c7Link.ts";

export const C7_API_BASE = "https://www.c7integra.com.br/api/v1";
const MAX_TENTATIVAS_429 = 3;
const POR_PAGINA = 100;
const MAX_PAGINAS = 60; // 6.000 produtos: bem acima dos ~1.400 atuais

export type C7Erro = { codigo: string; mensagem: string };
export type C7Resposta<T> =
  | { ok: true; status: number; dados: T; bruto: unknown }
  | { ok: false; status: number; erro: C7Erro };

export class C7SemChave extends Error {
  constructor() {
    super("C7_API_KEY não configurada");
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function c7Fetch<T>(
  caminho: string,
  init: { method?: "GET" | "POST"; body?: unknown; idempotencyKey?: string } = {},
): Promise<C7Resposta<T>> {
  const chave = Deno.env.get("C7_API_KEY");
  if (!chave) throw new C7SemChave();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${chave}`,
    Accept: "application/json",
  };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;

  for (let tentativa = 1; ; tentativa++) {
    let res: Response;
    try {
      res = await fetch(`${C7_API_BASE}${caminho}`, {
        method: init.method ?? "GET",
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
    } catch (e) {
      return { ok: false, status: 0, erro: { codigo: "rede", mensagem: e instanceof Error ? e.message : String(e) } };
    }
    if (res.status === 429 && tentativa < MAX_TENTATIVAS_429) {
      const espera = Math.min(30, Math.max(1, Number(res.headers.get("Retry-After") ?? "5") || 5));
      await res.text().catch(() => "");
      await sleep(espera * 1000);
      continue;
    }
    const json = await res.json().catch(() => null) as Record<string, unknown> | null;
    if (!res.ok) {
      const erro = (json?.erro ?? null) as C7Erro | null;
      return {
        ok: false,
        status: res.status,
        erro: erro?.codigo ? erro : { codigo: `http_${res.status}`, mensagem: "resposta sem corpo de erro" },
      };
    }
    return { ok: true, status: res.status, dados: (json?.dados ?? json) as T, bruto: json };
  }
}

export type ListaProdutos = { produtos: C7Produto[]; total: number; paginas: number; completa: boolean; erro?: C7Erro };

/**
 * Lista todos os produtos (ou só os alterados desde `atualizadoDesde`).
 * `completa` = percorreu todas as páginas sem erro. Sem `completa`, quem chama
 * NUNCA pode concluir que um produto saiu do catálogo.
 */
export async function listarProdutosC7(opts: { atualizadoDesde?: string } = {}): Promise<ListaProdutos> {
  const produtos: C7Produto[] = [];
  let total = 0;
  let totalPaginas = 1;
  for (let pagina = 1; pagina <= Math.min(totalPaginas, MAX_PAGINAS); pagina++) {
    const qs = new URLSearchParams({ pagina: String(pagina), por_pagina: String(POR_PAGINA) });
    if (opts.atualizadoDesde) qs.set("atualizado_desde", opts.atualizadoDesde);
    const r = await c7Fetch<C7Produto[]>(`/produtos?${qs}`);
    if (!r.ok) return { produtos, total, paginas: pagina - 1, completa: false, erro: r.erro };
    const pag = (r.bruto as { paginacao?: { total?: number; total_paginas?: number } } | null)?.paginacao;
    total = Number(pag?.total ?? total);
    totalPaginas = Number(pag?.total_paginas ?? totalPaginas);
    const lista = Array.isArray(r.dados) ? r.dados : [];
    produtos.push(...lista);
    if (lista.length === 0) break;
  }
  const completa = totalPaginas <= MAX_PAGINAS && produtos.length >= total;
  return { produtos, total, paginas: Math.min(totalPaginas, MAX_PAGINAS), completa };
}

export type C7Cotacao = {
  itens: Array<{ produto_id: string; variacao_id: string | null; sku: string; nome: string; quantidade: number; preco_unitario: number; preco_total: number }>;
  subtotal: number;
  taxa_flex: number;
  total: number;
  saldo_suficiente: boolean;
  dentro_do_limite: boolean;
};

export type C7NovoPedido = {
  marketplace: "mercadolivre" | "shopee" | "magalu" | "amazon";
  pedido_externo: string;
  envio_id?: string;
  flex?: boolean;
  cliente_nome?: string;
  etiqueta_url?: string;
  itens: Array<{ produto_id?: string; sku?: string; variacao_id?: string; quantidade: number }>;
};

/** Cotação: não cobra nada. */
export function cotarPedidoC7(pedido: C7NovoPedido) {
  return c7Fetch<C7Cotacao>("/pedidos/cotacao", { method: "POST", body: pedido });
}
