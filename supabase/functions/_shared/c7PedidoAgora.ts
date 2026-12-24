// Consulta o pedido na C7 na hora (GET /pedidos/{id}) antes de pagar um reembolso de venda
// pelo colchão da Velo (0110). Só segue se o pedido NÃO foi despachado: status fora de
// ENVIADO/ENTREGUE/DEVOLVIDO e etiqueta não UTILIZADA. C7 sem resposta → não paga.
// Grava a consulta em c7_compras: o banco (c7_credito_adiantar) exige consulta de menos de
// 10 minutos. Testado em c7PedidoAgora.test.ts.
import { type C7Pedido, consultarPedidoC7 } from "./c7Api.ts";
import { compraJaEnviada } from "./c7Reembolso.ts";

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

export type CompraNaC7 = { id: string; c7_pedido_id: string | null; c7_etiqueta?: { codigo?: string; status?: string | null } | null };
export type PedidoAgora = { situacao: "pode" | "despachado" | "sem_resposta"; c7_status: string | null };

/** Status que o acompanhamento (c7-compras-cron) precisa ver mudar: ele abre crédito ou guarda o produto. */
const DO_ACOMPANHAMENTO = new Set(["DEVOLVIDO", "CANCELADO", "ESTORNADO", "REEMBOLSADO"]);

/** O pedido já saiu da C7? Mesma regra de compraJaEnviada e de c7_compra_ja_enviada (banco). */
export function pedidoDespachado(status: string | null | undefined, etiquetaStatus: string | null | undefined): boolean {
  return compraJaEnviada({
    estado: "feita", valor_pago: null, devolvida_ao_saldo_em: null, c7_status: status ?? null, c7_etiqueta: { status: etiquetaStatus ?? null },
  });
}

export async function conferirPedidoNaC7(
  supa: Supa,
  compra: CompraNaC7,
  consultar: (id: string) => Promise<{ ok: true; dados: C7Pedido } | { ok: false }> = consultarPedidoC7,
): Promise<PedidoAgora> {
  if (!compra.c7_pedido_id) return { situacao: "sem_resposta", c7_status: null };
  const r = await consultar(compra.c7_pedido_id).catch(() => ({ ok: false as const }));
  if (!r.ok || !r.dados?.status) return { situacao: "sem_resposta", c7_status: null };
  const status = String(r.dados.status).toUpperCase();
  const etiqueta = r.dados.etiqueta ?? compra.c7_etiqueta ?? null;
  const despachado = pedidoDespachado(status, etiqueta?.status);
  const mudanca: Record<string, unknown> = { c7_etiqueta: etiqueta, updated_at: new Date().toISOString() };
  if (!DO_ACOMPANHAMENTO.has(status)) mudanca.c7_status = status;
  // Despachado não conta como "consulta que libera o pagamento".
  if (!despachado) mudanca.ultima_consulta_em = new Date().toISOString();
  const { error } = await supa.from("c7_compras").update(mudanca).eq("id", compra.id);
  if (error) return { situacao: "sem_resposta", c7_status: status };
  return { situacao: despachado ? "despachado" : "pode", c7_status: status };
}
