import { configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import type { ProdutoDoCatalogo } from "@/lib/publicacaoMercadoLivre";

const PRODUTO: ProdutoDoCatalogo = {
  id: "prod-1",
  title: "Balança Digital Bioimpedância 180KG",
  description: null,
  images: '["https://exemplo.test/1.jpg"]',
  cost_price: 37,
  suggested_price: 74,
  margin_percent: 50,
  category: "Saúde e bem-estar",
  source: "c7drop",
  stock_quantity: 94,
  brand: "Genérica",
  model: "180KG",
};

const { publicarNoMercadoLivre, gerarDescricaoComIa, gerarTituloVariadoComIa, maybeSingle, planState, openUpgrade, iniciarOAuth } = vi.hoisted(() => ({
  publicarNoMercadoLivre: vi.fn(),
  gerarDescricaoComIa: vi.fn(),
  gerarTituloVariadoComIa: vi.fn(),
  maybeSingle: vi.fn(),
  planState: { plan: "gratis", loading: false, canPublishProducts: false, productLimitReached: false, refreshUsage: vi.fn() },
  openUpgrade: vi.fn(),
  iniciarOAuth: vi.fn(),
}));

vi.mock("@/lib/mobileHomeTracking", () => ({ trackMobileHomeEvent: vi.fn() }));
vi.mock("@/lib/mercadoLivreOAuth", () => ({ startMercadoLivreOAuth: iniciarOAuth }));
vi.mock("@/lib/publicacaoMercadoLivre", async (original) => ({
  ...(await original<typeof import("@/lib/publicacaoMercadoLivre")>()),
  publicarNoMercadoLivre,
  gerarDescricaoComIa,
  gerarTituloVariadoComIa,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle }) }) }) }),
    functions: { invoke: vi.fn() },
  },
}));
const USUARIO = { id: "user-1" };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: USUARIO }) }));
vi.mock("@/hooks/usePlanLimits", () => ({ usePlanLimits: () => planState }));
vi.mock("@/components/PlansUpgradeModal", () => ({ useUpgradeModal: () => ({ open: openUpgrade }) }));
vi.mock("@/components/dashboard/MLAccountVerificationModal", () => ({ default: () => null }));
vi.mock("@/components/dashboard/FirstStoreOnboarding", () => ({
  getActiveStore: () => null,
  getStorePublishedCount: () => 0,
  incrementStorePublishedCount: vi.fn(),
}));

import ImportProductModal from "./ImportProductModal";
import { readProductImportDraft } from "@/lib/productImportDraft";
import { lerContextoDePlanos } from "@/lib/planosCheckoutContexto";

// Com a suíte inteira rodando junto, o 1 s padrão não bastava.
configure({ asyncUtilTimeout: 5000 });

const abrir = () =>
  render(
    <MemoryRouter>
      <ImportProductModal open onClose={vi.fn()} product={PRODUTO} />
    </MemoryRouter>,
  );
const clicar = (nome: string | RegExp) => fireEvent.click(screen.getByRole("button", { name: nome }));
const comPlano = () => Object.assign(planState, { plan: "base", canPublishProducts: true });

describe("publicar: configurar, pagar e só então conectar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    Object.assign(planState, { plan: "gratis", canPublishProducts: false });
    maybeSingle.mockResolvedValue({ data: null });
    gerarTituloVariadoComIa.mockRejectedValue(new Error("sem IA"));
    gerarDescricaoComIa.mockResolvedValue("Descrição do Tilo");
  });

  it("sem plano, configura tudo sem conectar o Mercado Livre e os planos só abrem ao publicar", () => {
    abrir();
    expect(openUpgrade).not.toHaveBeenCalled();
    expect(screen.getAllByRole("listitem").map((etapa) => etapa.textContent)).toEqual(["1Detalhes", "2Revisão", "3Conexão"]);
    fireEvent.change(screen.getByLabelText("Título do anúncio"), { target: { value: "Balança que eu escrevi" } });
    clicar("Continuar para revisão");
    expect(screen.getByText("Revisar anúncio")).toBeInTheDocument();
    expect(screen.queryByText("Conectar Mercado Livre")).toBeNull();
    expect(openUpgrade).not.toHaveBeenCalled();

    clicar("Publicar produto");
    expect(openUpgrade).toHaveBeenCalledWith({ defaultPlan: "base", origin: "product_import", productId: "prod-1" });
    expect(publicarNoMercadoLivre).not.toHaveBeenCalled();
    // A IA só é liberada com plano: nada de chamada que o servidor recusaria.
    expect(gerarDescricaoComIa).not.toHaveBeenCalled();
    expect(lerContextoDePlanos()?.productId).toBe("prod-1");
    expect(readProductImportDraft("user-1", "prod-1")?.title).toBe("Balança que eu escrevi");
  });

  it("depois do pagamento, o mesmo anúncio abre na conexão do Mercado Livre", async () => {
    const antes = abrir();
    fireEvent.change(screen.getByLabelText("Título do anúncio"), { target: { value: "Balança que eu escrevi" } });
    clicar("Continuar para revisão");
    clicar("Publicar produto");
    antes.unmount();

    comPlano();
    const pago = abrir();
    expect(await screen.findByRole("button", { name: "Conectar Mercado Livre" })).toBeInTheDocument();
    pago.unmount();

    // Voltou com a conta conectada: revisão pronta, com o que tinha preenchido.
    maybeSingle.mockResolvedValue({ data: { access_token: "x" } });
    publicarNoMercadoLivre.mockResolvedValue({ permalink: "", item_id: "MLB1" });
    abrir();
    expect(await screen.findByText("Revisar anúncio")).toBeInTheDocument();
    expect(await screen.findByDisplayValue("Descrição do Tilo")).toBeInTheDocument();
    clicar("Publicar produto");
    await waitFor(() => expect(publicarNoMercadoLivre).toHaveBeenCalled());
    expect(publicarNoMercadoLivre.mock.calls[0][0]).toMatchObject({ titulo: "Balança que eu escrevi", descricao: "Descrição do Tilo" });
    expect(openUpgrade).toHaveBeenCalledTimes(1);
  });

  it("quem desiste dos planos volta para a revisão, não para a conexão", () => {
    const antes = abrir();
    clicar("Continuar para revisão");
    clicar("Publicar produto");
    expect(screen.getByText("Revisar anúncio")).toBeInTheDocument();
    antes.unmount();
    abrir();
    expect(screen.getByText("Revisar anúncio")).toBeInTheDocument();
  });

  it("com plano e sem conta conectada, a conexão vem depois da revisão", async () => {
    comPlano();
    abrir();
    clicar("Continuar para revisão");
    fireEvent.click(await screen.findByRole("button", { name: "Continuar para conexão" }));
    expect(screen.getByRole("button", { name: "Conectar Mercado Livre" })).toBeInTheDocument();
    expect(publicarNoMercadoLivre).not.toHaveBeenCalled();
  });
});
