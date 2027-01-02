import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Clock, Loader2 } from "lucide-react";
import { metaVeloCompraConcluida } from "@/lib/veloMetaPixel";
import { assinaturaEstaPaga } from "@/lib/assinaturaPaga";
import { esperarLiberacao } from "@/lib/acessoPago";
import { escolheuPlanoNoFunil, limparEscolhaNoFunil } from "@/lib/compraPeloFunil";
import { lerContextoDePlanos, limparContextoDePlanos, rotaParaPublicar } from "@/lib/planosCheckoutContexto";
import { trackMobileHomeEvent } from "@/lib/mobileHomeTracking";
import { linkDoWhatsApp } from "@/lib/contatoSuporte";
import { markOnboardingSeen } from "@/components/onboarding/OnboardingModal";
import { VeloLogo } from "@/components/VeloLogo";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

const esperar = (ms: number) => new Promise<void>((pronto) => window.setTimeout(pronto, ms));

/*
  Quem pagou pelo funil /vender não passa pelo quiz de boas-vindas (pedido do dono,
  01/12/2026). Grava o mesmo que o fim do quiz grava no DashboardLayout, sem as
  respostas: marca local, perfil e a flag do Auth, para valer em qualquer aparelho.
  Roda antes do painel montar, então o Início abre normal, sem esperar o quiz.
*/
function pularQuizDoCadastro(userId: string): void {
  markOnboardingSeen(userId);
  void supabase
    .from("profiles")
    .update({ onboarding_completed: true, onboarding_completed_at: new Date().toISOString() })
    .eq("user_id", userId);
  void supabase.auth.updateUser({ data: { velo_onboarding_pending: false } });
}

/**
 * Volta do pagamento (/assinatura/confirmada), destino do redirect da ValidaPay.
 *
 * Desde 30/12/2026 o painel só abre com plano ativo, então esta tela espera a
 * permissão existir no banco (webhook, ou a conferência do `subscription-sync-self`
 * se ele atrasar) e só então abre o painel, sozinha. Vale para mensal, vitalício e
 * compra pelo funil. Enquanto o Pix não compensa, diz isso em vez de "ativada".
 */
const AssinaturaConfirmadaPage = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [estado, setEstado] = useState<"esperando" | "liberado" | "demorando">("esperando");
  const [rodada, setRodada] = useState(0);
  const compraMedida = useRef<Promise<void> | null>(null);
  const userId = user?.id;
  const sid = params.get("sid")?.trim() ?? "";
  const plano = (params.get("plan") ?? "").toLowerCase();
  const vitalicio = params.get("cycle") === "lifetime";

  // Pixel da Meta da Velo: Purchase (+ Subscribe), uma vez por checkout iniciado,
  // só depois de conferir que a assinatura do ?sid= está paga ("active").
  useEffect(() => {
    compraMedida.current = metaVeloCompraConcluida(assinaturaEstaPaga);
  }, []);

  useEffect(() => {
    if (loading || !userId) return;
    let cancelado = false;
    setEstado("esperando");

    void (async () => {
      const liberado = await esperarLiberacao(userId, {
        sidPago: sid ? () => assinaturaEstaPaga(sid, { limiteMs: 0 }) : undefined,
        corpo: { ...(plano ? { plan: plano } : {}), purchase_kind: vitalicio ? "lifetime" : "recurring" },
        cancelado: () => cancelado,
      });
      if (cancelado) return;
      if (!liberado) {
        setEstado("demorando");
        return;
      }
      setEstado("liberado");
      if (escolheuPlanoNoFunil()) {
        pularQuizDoCadastro(userId);
        limparEscolhaNoFunil();
      }
      // O Purchase lê o ?sid= do endereço: sai antes de trocar de tela (até 4 s).
      await Promise.all([esperar(1200), Promise.race([compraMedida.current ?? Promise.resolve(), esperar(4000)])]);
      if (cancelado) return;
      // Quem pagou para publicar um anúncio volta direto para ele (e conecta o Mercado Livre lá).
      const anuncio = lerContextoDePlanos();
      if (anuncio) {
        limparContextoDePlanos();
        trackMobileHomeEvent(userId, "plans_return_after_payment", { productId: anuncio.productId });
      }
      navigate(anuncio ? rotaParaPublicar(anuncio.productId) : "/dashboard", { replace: true });
    })();

    return () => {
      cancelado = true;
    };
  }, [loading, userId, sid, plano, vitalicio, navigate, rodada]);

  const semLogin = !loading && !userId;
  const textos = semLogin
    ? { titulo: "Entre para abrir o painel", texto: "Use a mesma conta da compra. Se o pagamento já foi confirmado, o painel abre em seguida." }
    : estado === "liberado"
      ? { titulo: "Pagamento confirmado!", texto: "Abrindo o seu painel…" }
      : estado === "demorando"
        ? { titulo: "Seu pagamento ainda não foi confirmado", texto: "O Pix pode levar alguns minutos. Não pague de novo: assim que a confirmação chegar, seu acesso é liberado." }
        : { titulo: "Confirmando seu pagamento", texto: "Costuma levar poucos segundos. O painel abre sozinho." };

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-white px-5 py-16 text-center text-[#0B1B3F]">
      <div className="mb-10"><VeloLogo size="md" /></div>
      <div role="status" className="w-full max-w-[440px]">
        <span className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-[#EAF1FE] text-[#2563EB]">
          {estado === "liberado" || semLogin ? (
            <CheckCircle2 size={32} aria-hidden="true" />
          ) : estado === "demorando" ? (
            <Clock size={32} aria-hidden="true" />
          ) : (
            <Loader2 size={32} className="animate-spin" aria-hidden="true" />
          )}
        </span>
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] sm:text-[30px]">{textos.titulo}</h1>
        <p className="mt-3 text-[16px] leading-[1.55] text-[#41506A]">{textos.texto}</p>
      </div>

      {semLogin && (
        <Link to="/login" className="mt-8 inline-flex h-12 items-center rounded-xl bg-[#2563EB] px-7 text-[16px] font-semibold text-white hover:bg-[#1D4ED8]">
          Entrar na Velo
        </Link>
      )}
      {!semLogin && estado === "demorando" && (
        <div className="mt-8 flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={() => setRodada((n) => n + 1)}
            className="h-12 rounded-xl bg-[#2563EB] px-7 text-[16px] font-semibold text-white hover:bg-[#1D4ED8]"
          >
            Conferir de novo
          </button>
          <a
            href={linkDoWhatsApp("Oi, acabei de assinar a Velo e o pagamento ainda não foi confirmado.")}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[15px] font-medium text-[#1D4ED8] underline underline-offset-2"
          >
            Falar com o suporte
          </a>
        </div>
      )}
    </main>
  );
};

export default AssinaturaConfirmadaPage;
