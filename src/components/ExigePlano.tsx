import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { VeloLoadingScreen } from "@/components/ui/velo-loading-screen";
import { useAuth } from "@/contexts/AuthContext";
import { useAcessoPago } from "@/hooks/useAcessoPago";
import { ROTA_DOS_PLANOS, rotaLivreSemPlano } from "@/lib/acessoPago";
import { linkDoWhatsApp } from "@/lib/contatoSuporte";

/**
 * Porta do painel (30/12/2026): sem login vai para /login, sem plano pago vai para
 * /planos. O painel nem monta antes da resposta, então nada dele aparece ou carrega.
 */
const ExigePlano = ({ children }: { children: ReactNode }) => {
  const { user, loading } = useAuth();
  const { acesso, conferirDeNovo } = useAcessoPago();
  const { pathname, search } = useLocation();

  if (loading) return <VeloLoadingScreen message="Carregando..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (acesso === "liberado" || rotaLivreSemPlano(pathname)) return <>{children}</>;
  // O retorno da ValidaPay sem pagar é /dashboard/planos?checkout=…: o aviso segue junto.
  if (acesso === "sem_plano") {
    const checkout = new URLSearchParams(search).get("checkout");
    return <Navigate to={checkout ? `${ROTA_DOS_PLANOS}?checkout=${encodeURIComponent(checkout)}` : ROTA_DOS_PLANOS} replace />;
  }

  if (acesso === "erro") {
    return (
      <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-white px-6 text-center">
        <h1 className="text-[22px] font-semibold text-[#0B1B3F]">Não conseguimos conferir sua assinatura</h1>
        <p className="mt-2 max-w-[380px] text-[15px] leading-6 text-[#475569]">
          Pode ser a sua internet ou uma falha nossa. Seu plano não mudou.
        </p>
        <button
          type="button"
          onClick={conferirDeNovo}
          className="mt-6 h-12 rounded-xl bg-[#2563EB] px-6 text-[15px] font-semibold text-white hover:bg-[#1D4ED8]"
        >
          Tentar de novo
        </button>
        <a href={linkDoWhatsApp()} target="_blank" rel="noopener noreferrer" className="mt-4 text-[14px] font-medium text-[#1D4ED8] underline underline-offset-2">
          Falar com o suporte
        </a>
      </main>
    );
  }

  return <VeloLoadingScreen message="Abrindo sua conta..." />;
};

export default ExigePlano;
