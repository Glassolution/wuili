// Situação do envio de um pedido do Mercado Livre (20/12/2026).
// Fica em colunas próprias de `orders` (shipment_status, date_shipped…) e NUNCA
// muda `orders.status`: faturamento, reembolso e compra na fornecedora dependem
// de "paid". Sem dependências do Deno, para o teste rodar no vitest.

export interface RastreioDoEnvio {
  shipment_status: string;
  shipment_substatus: string | null;
  date_ready_to_ship: string | null;
  date_shipped: string | null;
  date_delivered: string | null;
  tracking_code: string | null;
}

/** Envio que não muda mais: a conferência automática para de consultar. */
export const ENVIOS_ENCERRADOS = ["delivered", "not_delivered", "cancelled"];

const texto = (v: unknown): string | null => {
  const s = typeof v === "string" || typeof v === "number" ? String(v).trim() : "";
  return s ? s : null;
};

const data = (v: unknown): string | null => {
  const s = texto(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/** Lê a resposta de GET /shipments/{id}. Sem status, devolve null (nada a gravar). */
// deno-lint-ignore no-explicit-any -- resposta do ML, formato livre
export function extrairRastreio(envio: any): RastreioDoEnvio | null {
  const status = texto(envio?.status)?.toLowerCase();
  if (!status) return null;
  const historico = envio?.status_history ?? {};
  return {
    shipment_status: status,
    shipment_substatus: texto(envio?.substatus)?.toLowerCase() ?? null,
    date_ready_to_ship: data(historico.date_ready_to_ship),
    date_shipped: data(historico.date_shipped),
    date_delivered: data(historico.date_delivered),
    tracking_code: texto(envio?.tracking_number),
  };
}

/**
 * Campos a gravar em `orders`. Datas e código de rastreio só entram quando o
 * Mercado Livre os informa, para uma resposta incompleta não apagar o que já havia.
 */
// deno-lint-ignore no-explicit-any -- resposta do ML, formato livre
export function camposDeRastreio(envio: any, agora = new Date()): Record<string, unknown> {
  const r = extrairRastreio(envio);
  if (!r) return {};
  const campos: Record<string, unknown> = {
    shipment_status: r.shipment_status,
    shipment_substatus: r.shipment_substatus,
    shipment_checked_at: agora.toISOString(),
  };
  if (r.date_ready_to_ship) campos.date_ready_to_ship = r.date_ready_to_ship;
  if (r.date_shipped) campos.date_shipped = r.date_shipped;
  if (r.date_delivered) campos.date_delivered = r.date_delivered;
  if (r.tracking_code) campos.tracking_code = r.tracking_code;
  return campos;
}
