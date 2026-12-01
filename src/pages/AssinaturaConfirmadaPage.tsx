import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { metaVeloCompraConcluida } from "@/lib/veloMetaPixel";
import { assinaturaEstaPaga } from "@/lib/assinaturaPaga";
import { escolheuPlanoNoFunil, limparEscolhaNoFunil } from "@/lib/compraPeloFunil";
import PostPurchaseTutorial from "@/components/dashboard/PostPurchaseTutorial";
import { markOnboardingSeen } from "@/components/onboarding/OnboardingModal";
import { VeloLogo } from "@/components/VeloLogo";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate, useSearchParams } from "react-router-dom";
import SubscriptionConfirmedPage from "./SubscriptionConfirmedPage";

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
 * Página de sucesso pós-pagamento (/assinatura/confirmada).
 *
 * Destino do redirect da ValidaPay depois do pagamento aprovado. É estática de
 * propósito: não consulta status de assinatura. Quem confirma o pagamento é o
 * webhook; esta tela só agradece e leva o usuário para o painel.
 *
 * Não existe página de erro par: a ValidaPay trata falha na própria tela de
 * checkout, sem redirecionar de volta.
 */

const AssinaturaConfirmadaPage = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [veioDoFunil] = useState(() => escolheuPlanoNoFunil());
  const compraMedida = useRef<Promise<void> | null>(null);

  // Pixel da Meta da Velo: Purchase (+ Subscribe), uma vez por checkout iniciado,
  // só depois de conferir que a assinatura do ?sid= está paga ("active").
  // Fica antes do retorno do vitalício para valer nas duas telas.
  useEffect(() => {
    compraMedida.current = metaVeloCompraConcluida(assinaturaEstaPaga);
  }, []);

  /*
    Compra pelo funil: direto para o painel. Espera a confirmação do pagamento que
    o Pixel já faz (até 8 s), para o painel abrir com o plano ativo e o Purchase
    sair antes de trocar de tela (o `sid` é lido na hora, então ele também sai
    depois). Sem conta logada, fica a tela normal abaixo.
  */
  const userId = user?.id;
  useEffect(() => {
    if (!veioDoFunil || loading || !userId) return;
    pularQuizDoCadastro(userId);
    let cancelado = false;
    const pagamentoConferido = Promise.race([compraMedida.current ?? Promise.resolve(), esperar(8000)]);
    void Promise.all([esperar(1200), pagamentoConferido]).then(() => {
      if (cancelado) return;
      limparEscolhaNoFunil();
      navigate("/dashboard", { replace: true });
    });
    return () => {
      cancelado = true;
    };
  }, [veioDoFunil, loading, userId, navigate]);

  if (veioDoFunil && (loading || userId)) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-background px-5 text-center">
        <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-success/10">
          <CheckCircle2 size={32} strokeWidth={2} className="text-success" aria-hidden="true" />
        </span>
        <h1 className="text-[24px] font-semibold leading-tight text-foreground">Pagamento confirmado!</h1>
        <p className="mt-2 flex items-center gap-2 text-[14px] text-muted-foreground" role="status">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          Abrindo o seu painel…
        </p>
      </main>
    );
  }

  if (params.get("cycle") === "lifetime") return <SubscriptionConfirmedPage />;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-5 py-16">
      <div className="mb-10">
        <div className="dark:hidden"><VeloLogo size="md" variant="dark" /></div>
        <div className="hidden dark:block"><VeloLogo size="md" variant="light" /></div>
      </div>

      <div className="w-full max-w-[440px] text-center">
        <span
          className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-success/10"
        >
          <CheckCircle2 size={32} strokeWidth={2} className="text-success" aria-hidden="true" />
        </span>

        <h1 className="text-[26px] font-semibold leading-tight text-foreground sm:text-[30px]">
          Assinatura ativada!
        </h1>
        <p className="mt-2 text-[16px] font-medium text-foreground">Bem-vindo à Velo.</p>

        <p className="mx-auto mt-4 max-w-[380px] text-[13.5px] leading-[1.6] text-muted-foreground">
          Seu pagamento foi confirmado e sua conta já está liberada. É só entrar no painel para começar a montar
          seu catálogo e publicar suas páginas.
        </p>

        <PostPurchaseTutorial />

        <p className="mt-6 text-[12.5px] text-muted-foreground">
          Recebeu o comprovante por e-mail. Precisa de ajuda?{" "}
          <a
            href="https://wa.me/5547999286334?text=Oi%2C%20acabei%20de%20assinar%20a%20Velo%20e%20preciso%20de%20ajuda."
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-foreground underline underline-offset-2"
          >
            Fale com o suporte
          </a>
          .
        </p>
      </div>
    </main>
  );
};

export default AssinaturaConfirmadaPage;
