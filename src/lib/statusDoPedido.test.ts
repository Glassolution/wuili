import { describe, expect, it } from "vitest";
import { statusComEnvio } from "./statusDoPedido";

describe("status mostrado em Pedidos", () => {
  it("pedido pago e a caminho aparece como enviado", () => {
    expect(statusComEnvio("paid", "shipped")).toBe("shipped");
  });
  it("pedido pago e entregue aparece como entregue", () => {
    expect(statusComEnvio("paid", "delivered")).toBe("delivered");
  });
  it("pedido pago ainda não postado continua pago", () => {
    expect(statusComEnvio("paid", "ready_to_ship")).toBe("paid");
    expect(statusComEnvio("paid", null)).toBe("paid");
  });
  it("pedido reembolsado ou cancelado não vira entregue", () => {
    expect(statusComEnvio("refunded", "delivered")).toBe("refunded");
    expect(statusComEnvio("cancelled", "shipped")).toBe("cancelled");
  });
});
