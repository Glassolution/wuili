import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { MobileCatalogProductCard } from "@/components/dashboard/MobileCatalogView";
import { ProductCard, textoDeVendas, type Product } from "@/components/dashboard/ProductCard";

const produto = (ordersCount: number | null): Product => ({
  id: "a3f9c1e2-0b44-4d77-9c31-77e2b5d8a001", nome: "Balança", categoria: "Casa e Organização", preco: 45, image_url: "x.jpg", images: ["x.jpg"], ordersCount,
});
const cartoes = { computador: ProductCard, celular: MobileCatalogProductCard };

describe("vendas no cartão", () => {
  it("escreve singular, plural e nada quando não vendeu", () => {
    expect(textoDeVendas(1)).toBe("1 venda na Velo");
    expect(textoDeVendas(14)).toBe("14 vendas na Velo");
    expect(textoDeVendas(0)).toBeNull();
    expect(textoDeVendas(null)).toBeNull();
  });

  it.each(Object.entries(cartoes))("%s: mostra só o número recebido, sem inventar", (_nome, Cartao) => {
    const { unmount } = render(<MemoryRouter><Cartao product={produto(14)} isFavorited={false} onToggleFavorite={() => {}} /></MemoryRouter>);
    expect(screen.getByText("14 vendas na Velo")).toBeInTheDocument();
    unmount();
    render(<MemoryRouter><Cartao product={produto(null)} isFavorited={false} onToggleFavorite={() => {}} /></MemoryRouter>);
    expect(screen.queryByText(/venda/i)).toBeNull();
  });
});
