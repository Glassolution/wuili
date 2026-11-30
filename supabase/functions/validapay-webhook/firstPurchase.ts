// Primeira compra = nenhuma cobrança PAID anterior com OUTRA charge_id nesta assinatura ValidaPay.
// Não usa subscriptions.status: a página de confirmação (subscription-sync-self) e outras
// rotinas podem ativar a assinatura pela MESMA cobrança antes do webhook chegar.
// Retorna null quando a leitura falha (quem chama barra o envio, nunca presume primeira compra).
// deno-lint-ignore no-explicit-any
export async function hadEarlierPaidCharge(admin: any, i: {
  validapaySubscriptionId: string | null; currentEventId: string; chargeId: string | null;
}): Promise<boolean | null> {
  if (!i.validapaySubscriptionId) return null;
  const { data, error } = await admin.from("validapay_webhook_events").select("id,charge_id")
    .eq("subscription_id", i.validapaySubscriptionId).eq("processed", true).eq("status", "PAID")
    .neq("id", i.currentEventId);
  if (error) return null;
  return (data ?? []).some((e: { charge_id: string | null }) => !!e.charge_id && e.charge_id !== i.chargeId);
}
