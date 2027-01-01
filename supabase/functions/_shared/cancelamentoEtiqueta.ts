// Venda cancelada ou reembolsada no Mercado Livre. O cancelamento fica em `orders.status`; é de lá
// que a compra pela API decide (fila que não compra, c7-compras-cron que abre o reembolso).
// `dropship_orders` só guarda a etiqueta: aqui o registro é encerrado para não voltar à fila.
// As colunas refund_* nunca existiram no banco e eram do bot removido em 22/12/2026.

// deno-lint-ignore no-explicit-any -- cliente supabase: cada função usa uma versão diferente do supabase-js
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mesmo motivo
type Supa = any;

/** Nunca lança: um erro aqui não pode segurar a entrada de pedidos. */
export async function encerrarEtiquetaDaVenda(supa: Supa, mlOrderId: string, origem: string): Promise<boolean> {
  try {
    const { error } = await supa.from("dropship_orders")
      .update({ status: "cancelado", updated_at: new Date().toISOString() })
      .eq("ml_order_id", String(mlOrderId))
      .in("status", ["aguardando_dados_cliente", "dados_completos"]);
    if (error) throw new Error(error.message);
    return true;
  } catch (e) {
    console.error(`[${origem}] etiqueta da venda cancelada ${mlOrderId}:`, (e as Error).message);
    return false;
  }
}
