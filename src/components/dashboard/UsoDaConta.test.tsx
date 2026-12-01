import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import UsoDaConta from "./UsoDaConta";

const { from, useAuth } = vi.hoisted(() => ({ from: vi.fn(), useAuth: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));

const consulta = (resposta: { count?: number | null; data?: unknown; error: unknown }) => {
  const resultado = Promise.resolve(resposta);
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    neq: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    then: resultado.then.bind(resultado),
  };
};

const renderizar = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter>
      <UsoDaConta />
    </MemoryRouter>
  </QueryClientProvider>,
);

afterEach(() => {
  vi.restoreAllMocks();
  from.mockReset();
  useAuth.mockReset();
});

it("usa apenas a conta atual e as janelas das cotas, preservando falhas parciais", async () => {
  // Dezembro já começou em UTC, mas ainda é novembro em Brasília.
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-01T01:00:00Z"));
  useAuth.mockReturnValue({ user: { id: "minha-conta" } });
  const tilo = consulta({ count: 160, error: null });
  const imagens = consulta({ count: null, error: { message: "Indisponível" } });
  const ativos = consulta({ count: 12, error: null });
  const novos = consulta({ count: 3, error: null });
  const plano = consulta({ data: [{ plan: "pro", status: "active" }], error: null });
  const publicacoes = vi.fn().mockReturnValueOnce(ativos).mockReturnValueOnce(novos);
  from.mockImplementation((tabela: string) => ({
    atlas_usage_logs: () => tilo,
    ai_image_generations: () => imagens,
    user_publications: publicacoes,
    subscriptions: () => plano,
  })[tabela]?.());

  renderizar();

  expect(await screen.findByRole("link", { name: "Plano Pro" })).toBeInTheDocument();
  expect(screen.getByRole("progressbar", { name: "Mensagens com o Tilo" })).toHaveAttribute("aria-valuetext", "160 de 150 usados");
  expect(screen.getByText("Limite atingido")).toBeInTheDocument();
  expect(screen.getByText("Consumo indisponível")).toBeInTheDocument();
  expect(screen.getByRole("progressbar", { name: "Anúncios ativos" })).toHaveAttribute("aria-valuenow", "12");
  expect(screen.getByRole("progressbar", { name: "Novas publicações" })).toHaveAttribute("aria-valuenow", "3");
  for (const leitura of [tilo, imagens, ativos, novos, plano]) {
    expect(leitura.eq).toHaveBeenCalledWith("user_id", "minha-conta");
  }
  expect(tilo.gte).toHaveBeenCalledWith("created_at", "2026-11-30T03:00:00.000Z");
  expect(tilo.eq).toHaveBeenCalledWith("origem", "modelo");
  expect(tilo.neq).toHaveBeenCalledWith("etapa", "resumo_contexto");
  expect(imagens.gte).toHaveBeenCalledWith("created_at", "2026-12-01T00:00:00.000Z");
  expect(novos.gte).toHaveBeenCalledWith("created_at", "2026-12-01T00:00:00.000Z");
  expect(ativos.in).toHaveBeenCalledWith("status", ["active", "published"]);
});

it("não consulta consumo sem uma conta autenticada", () => {
  useAuth.mockReturnValue({ user: null });
  renderizar();

  expect(screen.getByText("Entre na sua conta para acompanhar seu uso.")).toBeInTheDocument();
  expect(from).not.toHaveBeenCalled();
});
