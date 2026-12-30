import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, atribuirCadastroOAuth, attachReferralToCurrentUser, trackSignup } = vi.hoisted(() => ({
  auth: { user: null as unknown, role: "user", loading: false },
  atribuirCadastroOAuth: vi.fn(),
  attachReferralToCurrentUser: vi.fn(),
  trackSignup: vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {}, isSupabaseEnabled: true }));
vi.mock("@/hooks/useAcessoPago", () => ({ useAcessoPago: () => ({ acesso: "sem_plano", conferirDeNovo: vi.fn() }) }));
vi.mock("@/hooks/useLandingStats", () => ({ useLandingStats: () => ({}) }));
vi.mock("@/lib/mobileHomeTracking", () => ({ trackMobileHomeEvent: vi.fn() }));
vi.mock("@/lib/validapayCheckout", () => ({ startValidaPayCheckout: vi.fn() }));
vi.mock("@/lib/signupFunnel", () => ({ atribuirCadastroOAuth, trackSignup }));
vi.mock("@/lib/affiliateFunnel", () => ({ attachReferralToCurrentUser }));
vi.mock("@/lib/acessoPago", async (original) => ({
  ...(await original<typeof import("@/lib/acessoPago")>()),
  conferirPagamentoNaValidaPay: vi.fn(),
  temPlanoAtivo: vi.fn().mockResolvedValue(false),
}));

import { shouldShowOnboarding } from "@/components/onboarding/OnboardingModal";
import EscolherPlanoPage from "./EscolherPlanoPage";

const abrir = () => render(<MemoryRouter><EscolherPlanoPage /></MemoryRouter>);
const conta = (criada: string, entrou: string) => ({
  id: "u1", email: "a@b.com", created_at: criada, last_sign_in_at: entrou, user_metadata: {}, app_metadata: { provider: "google" },
});

beforeEach(() => {
  window.localStorage.clear();
  atribuirCadastroOAuth.mockReset();
  attachReferralToCurrentUser.mockReset();
});

describe("tela de planos na conta nova", () => {
  it("guarda o quiz para depois do pagamento, mesmo entrando de novo dias depois", async () => {
    auth.user = conta("2026-12-30T10:00:00Z", "2026-12-30T10:00:05Z");
    abrir();
    expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
    expect(shouldShowOnboarding(conta("2026-12-30T10:00:00Z", "2027-01-02T09:00:00Z"))).toBe(true);
  });

  it("não cria quiz para conta antiga", async () => {
    auth.user = conta("2026-10-01T10:00:00Z", "2026-12-30T10:00:00Z");
    abrir();
    await screen.findByRole("heading", { level: 1 });
    expect(shouldShowOnboarding(auth.user as never)).toBe(false);
  });

  it("mede o cadastro e liga a indicação antes do pagamento", () => {
    auth.user = conta("2026-12-30T10:00:00Z", "2026-12-30T10:00:05Z");
    abrir();
    expect(atribuirCadastroOAuth).toHaveBeenCalledWith(auth.user);
    expect(attachReferralToCurrentUser).toHaveBeenCalledWith("u1");
    expect(trackSignup).toHaveBeenCalledWith("plans_view");
  });
});
