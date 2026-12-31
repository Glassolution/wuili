/*
  Tela de planos depois do login (/planos, 30/12/2026, pedido do dono).

  Quem está sem plano pago não abre o painel: o `ExigePlano` manda para cá. A
  estrutura segue as referências que o dono mandou (em 31/12/2026: título, três planos num
  painel claro e o painel escuro da garantia); textos, preços e limites são da Velo.

  Fora de propósito, porque hoje não são verdade: nota de avaliações, plano anual,
  desconto com contagem regressiva e avisos de "fulano acabou de…". O plano anual
  não está à venda e os descontos foram desligados pelo dono em 03/12/2026.

  Admin também abre esta tela (prévia); cliente com plano é levado ao painel.
*/
import { useCallback, useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Info, Plus } from "lucide-react";
import { isFreshSignup, markOnboardingPending } from "@/components/onboarding/OnboardingModal";
import PainelDePlanos from "@/components/planos/tela/PainelDePlanos";
import TabelaDeComparacao from "@/components/planos/tela/TabelaDeComparacao";
import TopoDosPlanos from "@/components/planos/tela/TopoDosPlanos";
import { PERGUNTAS, POPPINS } from "@/components/planos/tela/dadosDaTela";
import { VeloLoadingScreen } from "@/components/ui/velo-loading-screen";
import { veloToast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useAcessoPago } from "@/hooks/useAcessoPago";
import { conferirPagamentoNaValidaPay, entraSemPagar, temPlanoAtivo } from "@/lib/acessoPago";
import { attachReferralToCurrentUser } from "@/lib/affiliateFunnel";
import { trackMobileHomeEvent } from "@/lib/mobileHomeTracking";
import type { VeloPaidPlanId } from "@/lib/planPricing";
import { atribuirCadastroOAuth, trackSignup } from "@/lib/signupFunnel";
import { startValidaPayCheckout } from "@/lib/validapayCheckout";
import { monthlyRenewalDisclosure } from "../../supabase/functions/_shared/monthlyRenewal";

const ORIGEM = "tela_de_planos";
const renovacao = monthlyRenewalDisclosure("monthly");

const AVISO_DO_CHECKOUT: Record<string, string> = {
  cancelado: "Você voltou sem concluir o pagamento. Escolha um plano para tentar de novo.",
  falha: "O pagamento não foi aprovado. Tente de novo ou use outra forma de pagamento.",
};

const EscolherPlanoPage = () => {
  const { user, role, loading } = useAuth();
  const { acesso } = useAcessoPago();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [escolhendo, setEscolhendo] = useState<VeloPaidPlanId | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const userId = user?.id;
  const previa = entraSemPagar(role, user?.email);
  const aviso = AVISO_DO_CHECKOUT[params.get("checkout") ?? ""];

  /*
    Conta nova para aqui antes de abrir o painel, então o que o painel fazia no primeiro
    acesso roda aqui também (cada um só age uma vez por conta): medição do cadastro com
    Google, indicação do afiliado e a marca do quiz, que só aparece depois do pagamento,
    mesmo que a pessoa pague dias depois.
  */
  useEffect(() => {
    if (!user) return;
    atribuirCadastroOAuth(user);
    void attachReferralToCurrentUser(user.id);
    if (isFreshSignup(user)) markOnboardingPending(user.id);
  }, [user]);

  const conferirPagamento = useCallback(async (): Promise<boolean> => {
    if (!userId) return false;
    await conferirPagamentoNaValidaPay();
    return temPlanoAtivo(userId).catch(() => false);
  }, [userId]);

  // Pagou (Pix, por exemplo) e fechou a aba antes da confirmação: confere ao chegar aqui.
  useEffect(() => {
    if (!userId || acesso !== "sem_plano") return;
    let cancelado = false;
    trackMobileHomeEvent(userId, "plans_open", { detail: ORIGEM });
    trackSignup("plans_view");
    void conferirPagamento().then((pago) => {
      if (pago && !cancelado) navigate("/dashboard", { replace: true });
    });
    return () => {
      cancelado = true;
    };
  }, [userId, acesso, conferirPagamento, navigate]);

  // Voltou da ValidaPay pelo botão do navegador: a página volta congelada em "Abrindo…".
  useEffect(() => {
    const aoVoltar = (evento: PageTransitionEvent) => {
      if (evento.persisted) setEscolhendo(null);
    };
    window.addEventListener("pageshow", aoVoltar);
    return () => window.removeEventListener("pageshow", aoVoltar);
  }, []);

  if (loading) return <VeloLoadingScreen message="Carregando..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (acesso === "conferindo") return <VeloLoadingScreen message="Abrindo sua conta..." />;
  if (acesso === "liberado" && !previa) return <Navigate to="/dashboard" replace />;

  const escolher = async (id: VeloPaidPlanId) => {
    if (escolhendo) return;
    setEscolhendo(id);
    trackMobileHomeEvent(user.id, "plan_checkout_clicked", { detail: `${ORIGEM}:${id}:monthly` });
    const resposta = await startValidaPayCheckout(id, "monthly").catch(() => ({ ok: false, error: undefined }));
    if (resposta.ok) return; // A aba já está indo para a ValidaPay.
    setEscolhendo(null);
    veloToast.error(resposta.error ?? "Não foi possível abrir o pagamento. Tente de novo.");
  };

  const jaPaguei = async () => {
    if (conferindo) return;
    setConferindo(true);
    const pago = await conferirPagamento();
    setConferindo(false);
    if (pago) navigate("/dashboard", { replace: true });
    else veloToast.info("Ainda não encontramos um pagamento confirmado. Se você acabou de pagar, espere um minuto e confira de novo.");
  };

  return (
    <div className="min-h-[100dvh] bg-white text-[#111]">
      <TopoDosPlanos email={user.email ?? ""} />

      <main>
        <div className="mx-auto max-w-[1200px] px-4 pb-16 pt-9 sm:px-6 sm:pb-20 sm:pt-12">
            {previa && (
              <p className="mx-auto mb-6 flex w-fit items-center gap-2 rounded-xl bg-[#FFF6D3] px-4 py-2 text-[14px] text-[#6B5714]">
                Prévia: sua conta entra no painel sem assinar.
                <a href="/dashboard" className="font-semibold underline underline-offset-2">Abrir o painel</a>
              </p>
            )}
            <h1 className={`${POPPINS} text-balance text-center text-[32px] font-normal leading-[1.15] tracking-[-0.02em] text-[#111] sm:text-[42px]`}>
              Um plano para cada fase da sua loja
            </h1>

            {aviso && (
              <p role="status" className="mx-auto mt-8 flex max-w-[640px] items-start gap-3 rounded-2xl border border-[#F2D8A0] bg-[#FFF9EA] px-5 py-4 text-[15px] leading-[1.5] text-[#6B4E0B]">
                <Info size={19} aria-hidden="true" className="mt-[2px] shrink-0" />
                {aviso}
              </p>
            )}

            <section id="planos" aria-label="Planos" className="scroll-mt-16 pt-9 sm:pt-11">
              <PainelDePlanos escolhendo={escolhendo} aoEscolher={(id) => void escolher(id)} />
            </section>

            <div className="mx-auto mt-10 max-w-[680px] text-center text-[14px] leading-[1.6] text-[#444]">
              <p>
                Pagamento seguro pela ValidaPay. {renovacao?.text}{" "}
                {renovacao && (
                  <a href={renovacao.cancelPath} target="_blank" rel="noopener noreferrer" className="font-medium text-[#111] underline underline-offset-2">
                    Como cancelar
                  </a>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void jaPaguei()}
              disabled={conferindo}
              className="mx-auto mt-3 flex min-h-[44px] items-center rounded-md px-3 text-[14px] font-medium text-[#111] underline underline-offset-4 hover:text-[#2563EB] disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            >
              {conferindo ? "Conferindo pagamento…" : "Já paguei, conferir agora"}
            </button>
        </div>

        <TabelaDeComparacao escolhendo={escolhendo} aoEscolher={(id) => void escolher(id)} />

        {/* Cliente real, com autorização: a mesma frase e foto da landing (DEPOIMENTOS em Index.tsx). */}
        <section aria-label="História de cliente" className="border-t border-[#E8E8E8] bg-[#F5F5F5]">
          <figure className="mx-auto grid max-w-[1000px] items-center gap-8 px-4 py-16 sm:px-6 sm:py-20 md:grid-cols-[260px_1fr] md:gap-12">
            <img src="/vender/rafaela.jpg" alt="Rafaela, lojista da Velo" loading="lazy" className="aspect-square w-[180px] rounded-[24px] object-cover md:w-full" />
            <div>
              <blockquote className="text-[22px] font-medium leading-[1.4] tracking-[-0.015em] sm:text-[27px]">
                “Minha maior dificuldade foi ativar a conta do Mercado Livre. No fim deu tudo certo, minhas vendas começaram e não foi tão difícil assim. Eu recomendo.”
              </blockquote>
              <figcaption className="mt-5 text-[15px] text-[#444]">
                <span className="font-semibold text-[#111]">Rafaela</span>, lojista da Velo no Mercado Livre
              </figcaption>
            </div>
          </figure>
        </section>

        <section className="border-t border-[#E8E8E8] bg-white">
          <div className="mx-auto grid max-w-[1240px] gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[0.8fr_1.5fr] lg:gap-14">
            <div className="lg:sticky lg:top-24 lg:self-start">
              <h2 className={`${POPPINS} text-[30px] font-normal leading-[1.15] tracking-[-0.02em] sm:text-[40px]`}>Perguntas frequentes</h2>
              <p className="mt-3 max-w-[360px] text-[16px] leading-[1.5] text-[#5C5C5C]">Pagamento, cancelamento e como o acesso é liberado.</p>
            </div>
            <div className="overflow-hidden rounded-[16px] border border-[#DCDCDC]">
              {PERGUNTAS.map((item, indice) => (
                <details key={item.pergunta} open={indice === 0} className="group border-b border-[#E8E8E8] last:border-b-0 open:bg-[#FAFAFA]">
                  <summary className="flex min-h-[68px] cursor-pointer list-none items-center justify-between gap-5 px-5 py-4 text-[16px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB] sm:px-7 [&::-webkit-details-marker]:hidden">
                    {item.pergunta}
                    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EDEDED] text-[#111] group-open:bg-[#2563EB] group-open:text-white">
                      <Plus size={18} className="transition-transform duration-200 group-open:rotate-45" />
                    </span>
                  </summary>
                  <p className="max-w-[640px] px-5 pb-6 text-[16px] leading-[1.6] text-[#444] sm:px-7">{item.resposta}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E8E8E8] bg-white">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-center gap-x-6 gap-y-2 px-4 py-6 text-[14px] text-[#5C5C5C] sm:px-6">
          <a href="/termos-de-servico" target="_blank" rel="noopener noreferrer" className="hover:text-[#111]">Termos de serviço</a>
          <a href="/politica-de-privacidade" target="_blank" rel="noopener noreferrer" className="hover:text-[#111]">Política de privacidade</a>
        </div>
      </footer>
    </div>
  );
};

export default EscolherPlanoPage;
