/**
 * Leituras de dados reais do lojista para o Tilo agente.
 *
 * Usadas pelo contexto de cada mensagem e pelas ferramentas de leitura, para
 * as duas falarem os mesmos números. Toda consulta filtra pelo user_id do JWT,
 * nunca por um id vindo do modelo. Falha de leitura vira `null` ("indisponível
 * agora"), nunca um valor inventado. cost_price e contato de fornecedor não saem daqui.
 */
import { getPlanLimits, normalizePlanKey, type PlanKey } from "../../_shared/plan-limits.ts";
import { readAccessPlan } from "../../_shared/subscriptionAccess.ts";
import { utcUsageMonth } from "../../_shared/usagePeriods.ts";

// deno-lint-ignore no-explicit-any -- client do supabase-js com tabelas sem tipos gerados aqui
export type Db = any;

export const STATUS_DO_ANUNCIO: Record<string, string> = {
  active: "ativo",
  paused: "pausado",
  closed: "encerrado",
  under_review: "em revisão no Mercado Livre",
  inactive: "inativo",
};

export const STATUS_PARA_ML: Record<string, string[]> = {
  ativo: ["active"],
  pausado: ["paused"],
  encerrado: ["closed"],
  em_revisao: ["under_review"],
  inativo: ["inactive"],
};

export const motivoDaPausa = (status: string | null, motivo: string | null): string | null => {
  if (status !== "paused") return null;
  if (motivo === "velo_out_of_stock") return "O fornecedor ficou sem estoque. A Velo pausou para não vender o que não tem e reativa sozinha quando o estoque voltar.";
  if (motivo === "velo_fora_do_catalogo") return "O produto saiu do catálogo da Velo (a fornecedora não vende mais pela integração). A Velo pausou e esse anúncio não volta sozinho: dá para escolher outro produto no Catálogo.";
  if (motivo === "velo_price_sync_failed") return "O custo do fornecedor mudou e a Velo não conseguiu ajustar o preço, então pausou para proteger o que sobra por venda.";
  if (motivo === "assinatura_encerrada") return "O plano da Velo acabou e os anúncios foram pausados (nenhum foi apagado). Assinando de novo e com o Mercado Livre conectado, os que têm estoque voltam sozinhos.";
  return motivo === "user_paused" ? "Pausado por você. A Velo não reativa esse sozinha." : "O motivo não está registrado. Precisa conferir no Mercado Livre antes de afirmar a causa.";
};

export type PlanoEUso = {
  plano: PlanKey;
  limites: ReturnType<typeof getPlanLimits>;
  publicacoesNoMes: number | null;
  publicacoesNaVida: number | null;
  imagensNoMes: number | null;
};

export const lerPlanoEUso = async (db: Db, userId: string): Promise<PlanoEUso | null> => {
  try {
    const plano = normalizePlanKey(await readAccessPlan(db, userId));
    const mes = utcUsageMonth();
    const [{ count: noMes, error: e1 }, { count: naVida, error: e2 }, { count: imagens, error: e3 }] = await Promise.all([
      db.from("user_publications").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", mes.start),
      db.from("user_publications").select("id", { count: "exact", head: true }).eq("user_id", userId),
      db.from("ai_image_generations").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", mes.start),
    ]);
    return {
      plano,
      limites: getPlanLimits(plano),
      publicacoesNoMes: e1 ? null : noMes ?? 0,
      publicacoesNaVida: e2 ? null : naVida ?? 0,
      imagensNoMes: e3 ? null : imagens ?? 0,
    };
  } catch (e) {
    console.error("tilo agente: plano indisponível", e);
    return null;
  }
};

export type StatusMl = {
  conectado: boolean;
  tokenValido: boolean;
  apelido: string | null;
  precisaReconectar: boolean;
  podePublicar: boolean | null;
  pendencias: string[];
};

const PENDENCIAS: Record<string, string> = {
  address_pending: "falta confirmar o endereço na conta do Mercado Livre",
  identity_pending: "falta verificar a identidade no Mercado Pago",
  phone_pending: "falta confirmar o telefone",
};

export const lerStatusMl = async (db: Db, userId: string): Promise<StatusMl | null> => {
  try {
    const [{ data: integ, error }, { data: prontidao }] = await Promise.all([
      db.from("user_integrations")
        .select("access_token,refresh_token,expires_at,refresh_failed_at,ml_nickname")
        .eq("user_id", userId).eq("platform", "mercadolivre").maybeSingle(),
      db.from("ml_seller_readiness").select("can_list,codes").eq("user_id", userId).maybeSingle(),
    ]);
    if (error) return null;
    const conectado = Boolean(integ?.access_token);
    const expira = integ?.expires_at ? new Date(String(integ.expires_at)).getTime() : 0;
    const precisaReconectar = conectado && Boolean(integ?.refresh_failed_at);
    const tokenValido = conectado && !precisaReconectar && expira > Date.now() + 60_000;
    const codigos: string[] = Array.isArray(prontidao?.codes) ? prontidao.codes.map(String) : [];
    return {
      conectado,
      tokenValido,
      apelido: integ?.ml_nickname ?? null,
      precisaReconectar,
      podePublicar: typeof prontidao?.can_list === "boolean" ? prontidao.can_list : null,
      pendencias: codigos.map((c) => PENDENCIAS[c] ?? c),
    };
  } catch (e) {
    console.error("tilo agente: status ML indisponível", e);
    return null;
  }
};

export type ResumoAnuncios = { ativos: number; pausados: number; pausadosPelaVelo: number; emRevisao: number };

export const lerResumoAnuncios = async (db: Db, userId: string): Promise<ResumoAnuncios | null> => {
  const consulta = (status: string, motivo?: string) => {
    let q = db.from("user_publications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", status);
    if (motivo) q = q.eq("paused_reason", motivo);
    return q;
  };
  const r = await Promise.all([consulta("active"), consulta("paused"), consulta("paused", "velo_out_of_stock"), consulta("under_review")]);
  if (r.some((q) => q.error)) return null;
  return { ativos: r[0].count ?? 0, pausados: r[1].count ?? 0, pausadosPelaVelo: r[2].count ?? 0, emRevisao: r[3].count ?? 0 };
};

export type PedidoResumo = {
  pedido: string;
  produto: string;
  valor: number | null;
  data: string | null;
  situacao: string;
  falta: string;
};

const SITUACAO: Record<string, string> = {
  paid: "pago pelo comprador",
  shipped: "enviado",
  delivered: "entregue",
  refunded: "reembolsado ao comprador",
  cancelled: "cancelado",
  pending: "aguardando pagamento do comprador",
  processing: "em processamento",
};

export type LinhaDePedido = {
  id: string;
  ml_order_id: string | null;
  external_order_id: string | null;
  status: string | null;
  fulfillment_status: string | null;
  total_amount: number | null;
  sale_price: number | null;
  ordered_at: string | null;
  product_title: string | null;
  tracking_code: string | null;
  buyer_name?: string | null;
  buyer_city?: string | null;
  buyer_state?: string | null;
  quantity?: number | null;
};

export const precisaPagarFornecedor = (p: LinhaDePedido) =>
  p.status === "paid" && !p.tracking_code && !["shipped", "delivered"].includes(String(p.fulfillment_status ?? ""));

export const descreverPedido = (p: LinhaDePedido, fluxoApi = false): PedidoResumo => ({
  pedido: String(p.ml_order_id ?? p.external_order_id ?? p.id),
  produto: String(p.product_title ?? "produto"),
  valor: p.total_amount ?? p.sale_price ?? null,
  data: p.ordered_at,
  situacao: SITUACAO[String(p.status ?? "")] ?? String(p.status ?? "sem situação"),
  falta: precisaPagarFornecedor(p)
    ? fluxoApi
      ? "clicar em Pagar no pedido, em Pedidos (com o Saldo Velo ou por PIX), para o pedido entrar no próximo lote da C7 (dias úteis, 12h; FLEX 11h) e o envio sair no prazo"
      : "pagar o fornecedor pelo Pix que aparece em Pedidos, para o envio sair no prazo"
    : p.status === "shipped"
      ? "nada: está a caminho do comprador"
      : p.status === "delivered"
        ? "nada: pedido concluído"
        : "nada a fazer agora",
});

export const COLUNAS_DO_PEDIDO =
  "id,ml_order_id,external_order_id,status,fulfillment_status,total_amount,sale_price,ordered_at,product_title,tracking_code";

export const lerPedidos = async (db: Db, userId: string, limite = 50): Promise<LinhaDePedido[] | null> => {
  const { data, error } = await db.from("ml_orders_view").select(COLUNAS_DO_PEDIDO)
    .eq("user_id", userId).order("ordered_at", { ascending: false, nullsFirst: false }).limit(limite);
  if (error) {
    console.error("tilo agente: pedidos indisponíveis", error.message);
    return null;
  }
  return (data ?? []) as LinhaDePedido[];
};

export type ResumoPedidos = { paraPagarFornecedor: number; ultimos30Dias: number; semEtiqueta: number | null };

export const lerResumoPedidos = async (db: Db, userId: string): Promise<ResumoPedidos | null> => {
  const ultimos = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [pagamento, mes, etiqueta] = await Promise.all([
    db.from("ml_orders_view").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "paid")
      .is("tracking_code", null).not("fulfillment_status", "in", "(shipped,delivered)"),
    db.from("ml_orders_view").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("ordered_at", ultimos),
    db.from("dropship_orders").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("needs_shipping_label", true),
  ]);
  if (pagamento.error || mes.error) return null;
  return { paraPagarFornecedor: pagamento.count ?? 0, ultimos30Dias: mes.count ?? 0, semEtiqueta: etiqueta.error ? null : etiqueta.count ?? 0 };
};

/** Primeira imagem utilizável de um produto do catálogo. */
export const primeiraFoto = (images: unknown): string | null => {
  const lista = Array.isArray(images) ? images : [];
  for (const item of lista) {
    const url = typeof item === "string" ? item : (item as { url?: string } | null)?.url;
    if (typeof url === "string" && /^https:\/\//.test(url)) return url;
  }
  return null;
};

/** Sobra por venda antes da tarifa e do frete do Mercado Livre. */
export const sobraPorVenda = (preco: unknown, custo: unknown): number | null => {
  const p = Number(preco);
  const c = Number(custo);
  if (!Number.isFinite(p) || !Number.isFinite(c) || p <= 0 || c <= 0) return null;
  return Math.round((p - c) * 100) / 100;
};
