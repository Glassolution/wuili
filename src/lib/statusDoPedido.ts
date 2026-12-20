// O status do pedido (pago, cancelado…) vem do pagamento; "a caminho" e "entregue"
// vêm do envio no Mercado Livre. Só um pedido pago avança com o envio: cancelado
// ou reembolsado continua aparecendo assim.
export function statusComEnvio(
  status: string | null | undefined,
  envio: string | null | undefined,
): string | null | undefined {
  const chave = (status ?? "").toLowerCase();
  if (chave !== "paid" && chave !== "approved") return status;
  const situacao = (envio ?? "").toLowerCase();
  if (situacao === "delivered") return "delivered";
  if (situacao === "shipped") return "shipped";
  return status;
}
