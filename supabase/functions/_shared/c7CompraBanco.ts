// Partes da compra pela API da C7 que leem/gravam o banco e são usadas pela
// c7-compra (vendedor) e pela c7-compras-cron (fila). Sem regra de dinheiro
// aqui: o saldo só muda por public.c7_lancar / c7_recarga_paga (migration 0100).
import { quandoComprar } from "./c7Lote.ts";
import { lerPublico, type ModoCompra, modoDoPublico, type PublicoCompra } from "./c7Publico.ts";

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

export type { ModoCompra } from "./c7Publico.ts";

/**
 * Interruptores da compra. `publico`: quem vê (0108, c7Publico.ts); `modo` é o resumo
 * (desligada/admin/todos). `apiFora`: a sync do catálogo falhou 3 vezes seguidas
 * (o scraper entrou de reserva). Aí a tela volta ao "Comprar no fornecedor".
 */
export async function lerModoCompra(supa: Supa): Promise<{ modo: ModoCompra; publico: PublicoCompra; reembolsoAutomatico: boolean; apiFora: boolean }> {
  const { data } = await supa.from("c7_sync_state")
    .select("reembolso_automatico,reserva_ativa,falhas_seguidas").eq("id", 1).maybeSingle();
  const publico = await lerPublico(supa);
  return {
    modo: modoDoPublico(publico),
    publico,
    reembolsoAutomatico: data?.reembolso_automatico === true,
    apiFora: data?.reserva_ativa === true || Number(data?.falhas_seguidas ?? 0) >= 3,
  };
}

export async function lerSaldo(supa: Supa, userId: string): Promise<number> {
  const { data } = await supa.from("c7_saldos").select("saldo").eq("user_id", userId).maybeSingle();
  return Number(data?.saldo ?? 0);
}

/** Chama a fila de pedidos agora, sem esperar a resposta. */
export function chamarFila() {
  const tarefa = fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/c7-compras-cron`, {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ modo: "fila" }),
  }).then((r) => r.text()).catch(() => undefined);
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  runtime?.waitUntil?.(tarefa);
}

/** Aviso dentro do app para todos os admins. `chave` evita repetir o mesmo aviso em `horas`. */
export async function avisarAdmins(supa: Supa, chave: string, horas: number, titulo: string, mensagem: string) {
  const { data: estado } = await supa.from("c7_sync_state").select("alertas_enviados").eq("id", 1).maybeSingle();
  const enviados: Record<string, string> = { ...(estado?.alertas_enviados ?? {}) };
  const ultimo = enviados[chave] ? Date.parse(enviados[chave]) : 0;
  if (Date.now() - ultimo < horas * 3600_000) return;
  const { data: admins } = await supa.from("profiles").select("user_id").eq("is_admin", true);
  const linhas = (admins ?? []).map((a: { user_id: string }) => ({
    user_id: a.user_id,
    title: titulo,
    message: mensagem,
    type: "warning",
    metadata: { origem: "c7-compra", chave },
  }));
  if (linhas.length > 0) await supa.from("notifications").insert(linhas);
  enviados[chave] = new Date().toISOString();
  await supa.from("c7_sync_state").update({ alertas_enviados: enviados }).eq("id", 1);
}

/**
 * Abre um saque do Saldo Velo (reembolso tipo 'saldo', "em saque"): c7_saque_abrir (0107)
 * trava o saldo, confere mínimo (R$ 20 pedido pelo vendedor), o liberado (recarga só 7 dias
 * depois), a chave trocada há menos de 24 h e saque já aberto; grava a chave do momento e
 * debita do disponível (devolucao_pix). Desde 22/12/2026 o PIX é pago à mão pelo admin.
 */
export async function abrirDevolucaoDeSaldo(
  supa: Supa,
  p: { userId: string; valor: number; motivo: string; pedidoPeloVendedor: boolean; compraId?: string | null },
): Promise<{ ok: true; id: string } | { ok: false; erro: string; detalhe?: Record<string, unknown> }> {
  const valor = Math.round(p.valor * 100) / 100;
  if (!(valor > 0)) return { ok: false, erro: "valor_invalido" };
  const { data: perfil } = await supa.from("profiles").select("pix_key,pix_key_type").eq("user_id", p.userId).maybeSingle();
  const { data, error } = await supa.rpc("c7_saque_abrir", {
    p_user: p.userId, p_valor: valor, p_motivo: p.motivo, p_pedido_pelo_vendedor: p.pedidoPeloVendedor,
    p_chave: perfil?.pix_key ?? null, p_chave_tipo: perfil?.pix_key_type ?? null, p_compra: p.compraId ?? null,
  });
  if (error) return { ok: false, erro: error.message };
  if (!data?.ok) return { ok: false, erro: String(data?.erro ?? "falhou"), detalhe: data ?? {} };
  return { ok: true, id: String(data.id) };
}

/** Quanto do Saldo Velo pode ser sacado agora (c7_saque_liberado, 0107). */
export type SaqueLiberado = {
  saldo: number;
  liberado: number;
  bloqueado: number;
  /** tipo: recarga (depósito) ou reembolso pago pelo colchão da Velo (0110), os dois 7 dias. */
  liberacoes: Array<{ valor: number; em: string; tipo?: string }>;
  chave_bloqueada_ate: string | null;
  minimo: number;
};
export async function lerSaqueLiberado(supa: Supa, userId: string): Promise<SaqueLiberado> {
  const { data } = await supa.rpc("c7_saque_liberado", { p_user: userId });
  const d = (data ?? {}) as Record<string, unknown>;
  return {
    saldo: Number(d.saldo ?? 0),
    liberado: Number(d.liberado ?? 0),
    bloqueado: Number(d.bloqueado ?? 0),
    liberacoes: Array.isArray(d.liberacoes) ? (d.liberacoes as Array<{ valor: number; em: string; tipo?: string }>).map((x) => ({ valor: Number(x.valor), em: String(x.em), tipo: String(x.tipo ?? "recarga") })) : [],
    chave_bloqueada_ate: d.chave_bloqueada_ate ? String(d.chave_bloqueada_ate) : null,
    minimo: Number(d.minimo ?? 20),
  };
}

export const COLUNAS_COMPRA =
  "id,user_id,chave_envio,idempotency_key,ml_order_ids,ml_pack_id,ml_shipment_id,dropship_order_ids,itens,flex,cotacao,total,corpo_pedido,estado,valor_reservado,c7_pedido_id,c7_status,c7_etiqueta,rastreio,rastreio_url,valor_pago,feita_em,ultima_consulta_em,tentativas,erro,created_at,updated_at,lote_em,prazo_despacho,guardado_ate,automatica";

export type Compra = {
  id: string;
  user_id: string;
  chave_envio: string;
  idempotency_key: string;
  ml_order_ids: string[];
  ml_pack_id: string | null;
  ml_shipment_id: string | null;
  dropship_order_ids: string[];
  itens: unknown;
  flex: boolean;
  // deno-lint-ignore no-explicit-any -- resposta da cotação da C7
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
  cotacao: any;
  total: number | null;
  // deno-lint-ignore no-explicit-any -- corpo do POST /pedidos guardado
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
  corpo_pedido: any;
  estado: string;
  valor_reservado: number;
  c7_pedido_id: string | null;
  c7_status: string | null;
  c7_etiqueta: { codigo?: string; status?: string; url?: string | null } | null;
  rastreio: string | null;
  rastreio_url: string | null;
  valor_pago: number | null;
  feita_em: string | null;
  ultima_consulta_em: string | null;
  tentativas: number;
  erro: { codigo?: string; mensagem?: string; desfecho?: string } | null;
  created_at: string;
  updated_at: string;
  /** Quando a compra vai para a C7 (lote de 11h FLEX / 12h normal, dia útil). */
  lote_em: string | null;
  /** Prazo de despacho do ML guardado no Pagar (vence antes do lote → compra na hora). */
  prazo_despacho: string | null;
  /** Devolução sem defeito: produto guardado na C7 até esta data (60 dias). */
  guardado_ate: string | null;
  automatica: boolean;
};

/** Número do pedido na C7 que o vendedor e a C7 usam: o código da etiqueta (ETQ-…), não o id da API. */
export const etqDaCompra = (c: { c7_etiqueta?: { codigo?: string } | null } | null | undefined): string | null =>
  typeof c?.c7_etiqueta?.codigo === "string" && c.c7_etiqueta.codigo.trim() ? c.c7_etiqueta.codigo.trim() : null;

/**
 * Pagar = reservar o total no Saldo Velo agora e esperar o próximo lote (c7_compra_reservar,
 * trava e chave única). Prazo de despacho do ML antes do lote → lote = agora e a fila é chamada.
 */
export async function entrarNoLote(
  supa: Supa,
  compra: { id: string; flex: boolean },
  prazo: string | null,
  automatica: boolean,
): Promise<{ ok: true; lote_em: string; na_hora: boolean } | { ok: false; erro: string }> {
  const q = quandoComprar(new Date(), compra.flex, prazo);
  const { data, error } = await supa.rpc("c7_compra_reservar", {
    p_compra: compra.id, p_lote_em: q.lote_em.toISOString(), p_prazo: prazo, p_automatica: automatica,
  });
  if (error) throw new Error(`c7_compra_reservar: ${error.message}`);
  if (!data?.ok) return { ok: false, erro: String(data?.erro ?? "falhou") };
  const loteEm = String(data.lote_em ?? q.lote_em.toISOString());
  if (Date.parse(loteEm) <= Date.now() + 1000) chamarFila();
  return { ok: true, lote_em: loteEm, na_hora: q.na_hora };
}
