import { describe, expect, it } from "vitest";
import { infoFaltanteDoVendedor } from "./mlSellerBlocked";

const junto = ["User is unable to list.", "seller.unable_to_list"];
describe("explicação do bloqueio da conta", () => {
  it("documento pendente não vira restrição de convivência", () => {
    expect(infoFaltanteDoVendedor(["rejected_by_regulations", ...junto]).titulo).toMatch(/Documentos pendentes/);
    expect(infoFaltanteDoVendedor(["address_pending", ...junto]).titulo).toMatch(/endereço/);
    expect(infoFaltanteDoVendedor(["restrictions_coliving", ...junto]).titulo).toMatch(/restrição/);
    expect(infoFaltanteDoVendedor(junto).titulo).toMatch(/incompleta/);
  });
});
