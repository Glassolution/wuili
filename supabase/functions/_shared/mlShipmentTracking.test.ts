import { describe, expect, it } from "vitest";
import { camposDeRastreio, extrairRastreio } from "./mlShipmentTracking";

const agora = new Date("2026-12-20T18:00:00Z");

describe("situação do envio do Mercado Livre", () => {
  it("pedido a caminho guarda a situação, a data de saída e o rastreio", () => {
    const campos = camposDeRastreio({
      status: "shipped",
      substatus: null,
      tracking_number: "BR123",
      status_history: { date_ready_to_ship: "2026-12-14T10:00:00.000-04:00", date_shipped: "2026-12-15T09:00:00.000-04:00", date_delivered: null },
    }, agora);
    expect(campos).toEqual({
      shipment_status: "shipped",
      shipment_substatus: null,
      shipment_checked_at: "2026-12-20T18:00:00.000Z",
      date_ready_to_ship: "2026-12-14T14:00:00.000Z",
      date_shipped: "2026-12-15T13:00:00.000Z",
      tracking_code: "BR123",
    });
  });

  it("pedido entregue guarda a data da entrega", () => {
    const r = extrairRastreio({ status: "delivered", status_history: { date_delivered: "2026-12-18T15:30:00Z" } });
    expect(r?.shipment_status).toBe("delivered");
    expect(r?.date_delivered).toBe("2026-12-18T15:30:00.000Z");
  });

  it("resposta sem situação não grava nada", () => {
    expect(camposDeRastreio({ id: 1 }, agora)).toEqual({});
    expect(camposDeRastreio(null, agora)).toEqual({});
  });

  it("resposta sem datas nem rastreio não apaga o que já estava salvo", () => {
    const campos = camposDeRastreio({ status: "ready_to_ship", substatus: "printed" }, agora);
    expect(Object.keys(campos).sort()).toEqual(["shipment_checked_at", "shipment_status", "shipment_substatus"]);
  });
});
