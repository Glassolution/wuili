import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { MobileCatalogProductCard } from "@/components/dashboard/MobileCatalogView";
import { ProductCard, type Product } from "@/components/dashboard/ProductCard";
import { textoDeAvaliacao, textoDeVendas, type Avaliacao } from "@/lib/numerosDoCatalogo";

const produto = (ordersCount: number | null, avaliacao: Avaliacao | null = null): Product => ({
  avaliacao,
  id: "a3f9c1e2-0b44-4d77-9c31-77e2b5d8a001", nome: "Balança", categoria: "Casa e Organização", preco: 45, image_url: "x.jpg", images: ["x.jpg"], ordersCount,
});
const cartoes = { computador: ProductCard, celular: MobileCatalogProductCard };

describe("números do cartão", () => {
  it.each([[0, null], [14, null], [99, null], [100, "100+"], [199, "100+"], [200, "200+"], [999, "900+"], [1000, "1 mil+"], [1999, "1 mil+"], [2000, "2 mil+"]])(
    "%s vendas → %s", (n, esperado) => expect(textoDeVendas(n)).toBe(esperado && `${esperado} vendas na Velo`));
  it("sem dado, sem número", () => {
    expect(textoDeVendas(null)).toBeNull();
    expect(textoDeVendas(undefined)).toBeNull();
    expect(textoDeAvaliacao(null)).toBeNull();
    expect(textoDeAvaliacao({ media: 5, total: 4 })).toBeNull();
    expect(textoDeAvaliacao({ media: 0, total: 40 })).toBeNull();
  });
  it("avaliação a partir de 5, com vírgula", () => {
    expect(textoDeAvaliacao({ media: 4.6, total: 38 })).toBe("4,6 (38 avaliações no Mercado Livre)");
    expect(textoDeAvaliacao({ media: 5, total: 5 })).toBe("5,0 (5 avaliações no Mercado Livre)");
    expect(textoDeAvaliacao({ media: 4.25, total: 1204 })).toContain("(1.204 avaliações");
  });

  it.each(Object.entries(cartoes))("%s: mostra só o que recebeu e passou do mínimo", (_nome, Cartao) => {
    const abrir = (p: Product) => render(<MemoryRouter><Cartao product={p} isFavorited={false} onToggleFavorite={() => {}} /></MemoryRouter>);
    const { unmount } = abrir(produto(230, { media: 4.6, total: 38 }));
    expect(screen.getByText("200+ vendas na Velo")).toBeInTheDocument();
    expect(screen.getByText("4,6 (38 avaliações no Mercado Livre)")).toBeInTheDocument();
    unmount();
    abrir(produto(14, { media: 5, total: 4 }));
    expect(screen.queryByText(/venda|avalia/i)).toBeNull();
  });
});
