// Acesso da tela de pedidos à função c7-compra (pagar o pedido da C7 dentro da Velo).
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ligacaoSuspeita } from "../../../../supabase/functions/_shared/c7Suspeita";
import type { ProdutoConferivel } from "../../../../supabase/functions/_shared/c7EmConferencia";

export type RecargaPix = { valor: number; copia_e_cola: string | null; qr_code_url: string | null; expira_em: string | null };

export type CompraC7 = {
  id: string;
  estado: "cotada" | "aguardando_pix" | "na_fila" | "enviando" | "feita" | "recusada" | "ja_paga_fora" | "cancelada";
  total: number | null;
  subtotal: number | null;
  taxa_flex: number;
  flex: boolean;
  itens: Array<{ nome: string; quantidade: number; preco_total: number }>;
  ml_order_ids: string[];
  c7_pedido_id: string | null;
  /** Número do pedido na C7 que o vendedor e a C7 usam: o código da etiqueta (ETQ-…). */
  etq?: string | null;
  /** Pago e esperando o lote: quando vai para a C7. */
  lote_em?: string | null;
  /** Devolução sem defeito: produto guardado na C7 até esta data (AAAA-MM-DD). */
  guardado_ate?: string | null;
  c7_status: string | null;
  etiqueta_status: string | null;
  rastreio: string | null;
  rastreio_url: string | null;
  valor_pago: number | null;
  feita_em: string | null;
  erro: string | null;
  /** A C7 estava fora do ar: total com o custo que a Velo conhece, conferido antes de comprar. */
  estimada?: boolean;
  recarga: RecargaPix | null;
};

export type VendaC7 = {
  /** Envio todo ligado à C7: mostra "Pagar" (ou o estado da compra) no lugar do "Comprar no fornecedor". */
  pela_api: boolean;
  pode_pagar: boolean;
  motivo: string | null;
  envio_com: number;
  compra: (Partial<CompraC7> & { id: string; estado: CompraC7["estado"] }) | null;
};

export type ListaC7 = {
  ok: boolean;
  ativo: boolean;
  saldo?: number;
  devolucao?: DevolucaoSaldo | null;
  vendas: Record<string, VendaC7>;
};

/** Item sem certeza da variação: o vendedor escolhe entre o que a C7 tem para o produto. */
export type ItemParaEscolher = {
  chave: string;
  titulo: string | null;
  vendida: string | null;
  quantidade: number;
  opcoes: Array<{ id: string; nome: string; preco: number | null; imagem: string | null; disponivel: boolean }>;
};

export type RespostaC7 = {
  ok: boolean;
  motivo?: string;
  mensagem?: string;
  compra?: CompraC7;
  saldo?: number;
  falta?: number;
  recarga_valor?: number;
  etiqueta_pronta?: boolean;
  /** motivo "escolher_variacao": o que escolher antes de pagar. */
  itens?: ItemParaEscolher[];
  /** A variação saiu de uma escolha do vendedor: dá para trocar antes de pagar. */
  tem_escolha?: boolean;
  /** Produtos do mesmo pacote que não são da Velo. */
  itens_fora?: number;
  devolucao?: DevolucaoSaldo | null;
};

/** Chama a c7-compra. Erro de regra (ok:false) volta como resposta, não como exceção. */
export async function chamarC7<T = RespostaC7>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("c7-compra", { body });
  if (data) return data as T;
  // Respostas 4xx trazem a mensagem no corpo.
  const ctx = (error as { context?: Response } | null)?.context;
  if (ctx && typeof ctx.json === "function") {
    const corpo = await ctx.json().catch(() => null);
    if (corpo) return corpo as T;
  }
  throw new Error(error?.message ?? "Não deu para falar com a Velo agora.");
}

export const chaveListaC7 = (ids: string[]) => ["c7-compra-lista", ids.join(",")];

/** Situação de pagamento pela C7 das vendas mostradas. Desligado → `ativo: false` (tela de sempre). */
export function useListaC7(mlOrderIds: Array<string | null | undefined>, habilitado = true) {
  // As 300 primeiras (a lista vem da mais recente); ordenadas só para a chave do cache.
  const ids = [...new Set(mlOrderIds.filter((x): x is string => !!x))].slice(0, 300).sort();
  return useQuery({
    queryKey: chaveListaC7(ids),
    enabled: habilitado && ids.length > 0,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: () => chamarC7<ListaC7>({ acao: "lista", ml_order_ids: ids }),
  });
}

export const formatBRL = (v: number | null | undefined) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v ?? 0));

const FUSO_MS = 3 * 3_600_000; // São Paulo = UTC−3 (sem horário de verão)

/** "hoje às 12h", "amanhã às 11h", "segunda (22/12) às 12h" (mesma regra da c7-compras-cron). */
export function textoDoLote(loteEm: string | null | undefined, agora = new Date()): string | null {
  if (!loteEm) return null;
  const t = Date.parse(loteEm);
  if (!Number.isFinite(t)) return null;
  const l = new Date(t - FUSO_MS), a = new Date(agora.getTime() - FUSO_MS);
  const dias = Math.round((Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate())) / 86_400_000);
  const hora = `${l.getUTCHours()}h`;
  if (dias <= 0) return `hoje às ${hora}`;
  if (dias === 1) return `amanhã às ${hora}`;
  const nomes = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  return `${nomes[l.getUTCDay()]} (${String(l.getUTCDate()).padStart(2, "0")}/${String(l.getUTCMonth() + 1).padStart(2, "0")}) às ${hora}`;
}

/** Pago e esperando o lote (o horário ainda não chegou). */
export const esperandoLote = (c: { estado: string; lote_em?: string | null } | null | undefined) =>
  !!c && c.estado === "na_fila" && !!c.lote_em && Date.parse(c.lote_em) > Date.now();

/** AAAA-MM-DD → dd/mm. */
export const diaMes = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().slice(0, 2).join("/") : "");

/** Rótulo curto do estado da compra, para lista e bloco do pedido. */
export function rotuloDaCompra(c: { estado: CompraC7["estado"]; c7_status?: string | null; lote_em?: string | null } | null | undefined): string | null {
  if (!c) return null;
  if (esperandoLote(c)) return `Pago · vai para a C7 ${textoDoLote(c.lote_em)}`;
  if (c.estado === "feita") {
    const s = (c.c7_status ?? "").toUpperCase();
    const mapa: Record<string, string> = {
      NOVO: "Pago na C7", PAGO: "Pago na C7", EM_PROCESSAMENTO: "Em separação na C7", ENVIADO: "Enviado pela C7",
      ENTREGUE: "Entregue", CANCELADO: "Cancelado na C7", DEVOLVIDO: "Devolvido", ESTORNADO: "Estornado na C7", REEMBOLSADO: "Reembolsado na C7",
    };
    return mapa[s] ?? "Pago na C7";
  }
  const rotulos: Record<string, string> = {
    cotada: "A pagar", aguardando_pix: "Esperando o PIX", na_fila: "Fazendo o pedido", enviando: "Fazendo o pedido",
    recusada: "Recusado pela C7", ja_paga_fora: "Já pago na C7", cancelada: "Venda cancelada",
  };
  return rotulos[c.estado] ?? null;
}

export const MOTIVOS_C7: Record<string, string> = {
  etiqueta_pendente: "Aguardando a etiqueta do Mercado Livre",
  venda_encerrada: "Venda cancelada ou já despachada",
  item_nao_ligado: "Um produto deste pedido ainda não está ligado à fornecedora. A Velo está conferindo.",
  ligacao_em_conferencia: "O preço deste produto mudou muito na fornecedora. A Velo está conferindo antes de liberar o pagamento.",
};

/** WhatsApp de devoluções da C7, com a mensagem pronta. O número do pedido para a C7 é o ETQ da etiqueta. */
export function linkDevolucaoC7(p: { etq: string | null; mlOrderIds: string[]; produtos: string[] }): string {
  const linhas = [
    "Olá! Sou lojista e preciso tratar a devolução de um produto.",
    p.etq ? `Pedido na C7: ${p.etq}` : null,
    p.mlOrderIds.length ? `Venda no Mercado Livre: ${p.mlOrderIds.join(", ")}` : null,
    p.produtos.length ? `Produto: ${p.produtos.join("; ")}` : null,
    "Motivo: ",
  ].filter(Boolean);
  return `https://wa.me/5511940440067?text=${encodeURIComponent(linhas.join("\n"))}`;
}

/** Saque em andamento. previsto_em: sexta em que é pago (pedido até quinta entra na semana). */
export type DevolucaoSaldo = { id: string; valor: number; status: string; created_at?: string; previsto_em?: string; previsto_texto?: string };

export type AcessoC7 = {
  ok: boolean;
  /** Vendedor no público da compra pela API (grupos + vendedores escolhidos, 0108): Saldo Velo visível. */
  ativo: boolean;
  /** Paga pela Velo (vale também com a C7 fora do ar): as telas escondem os links do fornecedor. */
  liberado: boolean;
  /** Disponível: usa nos pedidos e saca por PIX. */
  saldo?: number;
  /** A entrar: a C7 ainda vai creditar (reembolso aprovado, C7 cancelou...). Não usa nem saca até lá. */
  a_entrar?: { valor: number; quantidade: number } | null;
  /** Reservado: pedidos pagos esperando o próximo envio para a fornecedora. */
  reservado?: { valor: number; quantidade: number } | null;
  devolucao?: DevolucaoSaldo | null;
  /** Quando um saque pedido agora seria pago. */
  saque?: { previsto_em: string; previsto_texto: string } | null;
  /** Quanto pode sacar agora: recarga e reembolso de venda só 7 dias depois; chave trocada há < 24 h bloqueia (0107). */
  saque_liberado?: {
    saldo: number;
    liberado: number;
    bloqueado: number;
    /** tipo: recarga (depósito) ou reembolso de venda adiantado pela Velo (0110). */
    liberacoes: Array<{ valor: number; em: string; tipo?: string }>;
    chave_bloqueada_ate: string | null;
    minimo: number;
  } | null;
  tem_chave_pix?: boolean;
  /** "Pagar automaticamente" (padrão desligado). */
  pagar_automatico?: boolean;
  /** Pedidos automáticos esperando saldo e quanto falta. */
  espera?: { quantidade: number; falta: number } | null;
  reembolsos_abertos?: number;
};

export type RecargaAvulsa = {
  id: string;
  valor: number;
  status: "criando" | "pendente" | "pago" | "expirado" | "cancelado" | "erro" | string;
  copia_e_cola: string | null;
  qr_code_url: string | null;
  expira_em: string | null;
  pago_em: string | null;
  valor_creditado: number;
};

export type SituacaoVenda = "vendida" | "cancelada" | "reembolsada";
export type VendaDaCarteira = {
  ml_order_id: string;
  titulo: string;
  imagem: string | null;
  quantidade: number;
  valor_venda: number;
  data: string;
  situacao: SituacaoVenda;
  paga_pela_velo: boolean;
  valor_pago_c7: number | null;
  compra_estado: string | null;
  etq?: string | null;
  reembolso: { estado: "ja_devolvido" | "pendente" | "aprovado" | "recusado" | "a_entrar" | "creditado"; valor?: number; motivo_recusa?: string | null; em?: string; origem?: string } | null;
  pode_verificar: boolean;
};
export type ListaVendasCarteira = { ok: boolean; vendas: VendaDaCarteira[]; total: number; pagina: number; por_pagina: number; mensagem?: string };

/** Situação da venda no ML e do reembolso, na língua do vendedor. */
export function rotuloDaVendaNaCarteira(v: VendaDaCarteira): { texto: string; tom: "neutro" | "bom" | "aviso" | "ruim" } {
  if (v.reembolso?.estado === "a_entrar") return { texto: "A entrar no saldo", tom: "aviso" };
  if (v.reembolso?.estado === "creditado") return { texto: "Devolvido ao saldo", tom: "bom" };
  if (v.reembolso?.estado === "ja_devolvido") return { texto: "Já devolvido ao saldo", tom: "bom" };
  if (v.reembolso?.estado === "aprovado") return { texto: "Reembolso aprovado", tom: "bom" };
  if (v.reembolso?.estado === "pendente") return { texto: "Reembolso em análise", tom: "aviso" };
  if (v.reembolso?.estado === "recusado") return { texto: "Reembolso recusado", tom: "ruim" };
  if (v.situacao === "cancelada") return { texto: "Cancelada no Mercado Livre", tom: "ruim" };
  if (v.situacao === "reembolsada") return { texto: "Reembolsada no Mercado Livre", tom: "ruim" };
  return { texto: v.paga_pela_velo ? "Vendida · paga pela Velo" : "Vendida", tom: "neutro" };
}

export const CHAVE_ACESSO_C7 = "c7-compra-acesso";

/**
 * Se a compra pela API está liberada para quem está logado. Qualquer falha (função
 * antiga, rede, desligada) vale como "não": a tela fica como sempre foi.
 */
export function useAcessoC7(userId: string | null | undefined) {
  return useQuery({
    queryKey: [CHAVE_ACESSO_C7, userId ?? ""],
    enabled: !!userId,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async (): Promise<AcessoC7> => {
      const r = await chamarC7<AcessoC7>({ acao: "acesso" }).catch(() => null);
      return r && r.ok ? { ...r, ativo: r.ativo === true, liberado: r.liberado === true } : { ok: false, ativo: false, liberado: false };
    },
  });
}

/**
 * Produto do catálogo comprado pela API: ligado à C7, compra pela API liberada e ligação
 * sem suspeita (aumento acima de 60% em revisão volta para o "Comprar no fornecedor").
 */
export const produtoPelaApi = (liberado: boolean, c7LinkStatus: string | null | undefined, c7PrecoRevisao: unknown) =>
  liberado && c7LinkStatus === "ligado" && !ligacaoSuspeita(c7PrecoRevisao);

/** Ficha do produto (linha inteira). Variações no mesmo item da C7 não barram: o vendedor escolhe ao pagar. */
export const fichaPelaApi = (liberado: boolean, p: ProdutoConferivel | null | undefined) =>
  Boolean(p) && produtoPelaApi(liberado, p!.c7_link_status, p!.c7_preco_revisao);

export type MovimentoSaldo = { id: number; tipo: string; valor: number; saldo_depois: number; created_at: string };
export type CreditoAEntrar = { id: string; valor: number; origem: string; status: "a_entrar" | "cancelado" | string; created_at: string; cancelado_motivo: string | null };
export type LivroSaldo = { ok: boolean; movimentos: MovimentoSaldo[]; creditos?: CreditoAEntrar[]; total: number; pagina: number; por_pagina: number; mensagem?: string };

export const ORIGENS_DO_CREDITO: Record<string, string> = {
  reembolso_venda: "Reembolso de venda aprovado",
  c7_cancelou: "Pedido cancelado na C7",
  produto_errado: "Produto errado",
  indisponivel: "Produto indisponível",
};

/** O que cada lançamento do Saldo Velo quer dizer, na língua do vendedor. */
export const TIPOS_DO_SALDO: Record<string, string> = {
  recarga: "PIX recebido",
  estorno_recarga: "PIX estornado",
  pedido: "Pedido pago na C7",
  pedido_volta: "Valor de volta (pedido não saiu ou C7 creditou)",
  devolucao_pix: "Saque por PIX",
  devolucao_volta: "Saque não concluído (valor de volta)",
  ajuste: "Ajuste da Velo",
  reembolso_venda: "Reembolso de venda",
  // Só aparecem na conta do colchão da Velo.
  colchao_adiantamento: "Colchão: reembolso adiantado",
  colchao_recuperacao: "Colchão: a C7 devolveu",
};
