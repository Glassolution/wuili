/*
  Tela de planos depois do login (/planos, 30/12/2026, pedido do dono).

  Quem está sem plano pago não abre o painel: o `ExigePlano` manda para cá. A
  estrutura segue a referência que o dono mandou (faixa escura, três cartões,
  comparação, história de cliente e perguntas); textos, preços e limites são da Velo.

  Fora de propósito, porque hoje não são verdade: nota de avaliações, plano anual,
  desconto com contagem regressiva e avisos de "fulano acabou de…". O plano anual
  não está à venda e os descontos foram desligados pelo dono em 03/12/2026.

  Admin também abre esta tela (prévia); cliente com plano é levado ao painel.
*/
import { useCallback, useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Info, PackageOpen, Plus, Store, Truck, Unlock } from "lucide-react";
import { isFreshSignup, markOnboardingPending } from "@/components/onboarding/OnboardingModal";
import IconeWhatsApp from "@/components/IconeWhatsApp";
import CartoesDePlano from "@/components/planos/tela/CartoesDePlano";
import FaixaDaGarantia from "@/components/planos/tela/FaixaDaGarantia";
import TabelaDeComparacao from "@/components/planos/tela/TabelaDeComparacao";
import TopoDosPlanos from "@/components/planos/tela/TopoDosPlanos";
import { PERGUNTAS } from "@/components/planos/tela/dadosDaTela";
import { VeloLoadingScreen } from "@/components/ui/velo-loading-screen";
import { veloToast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useAcessoPago } from "@/hooks/useAcessoPago";
import { useLandingStats } from "@/hooks/useLandingStats";
import { conferirPagamentoNaValidaPay, entraSemPagar, temPlanoAtivo } from "@/lib/acessoPago";
import { attachReferralToCurrentUser } from "@/lib/affiliateFunnel";
import { linkDoWhatsApp } from "@/lib/contatoSuporte";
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

const VANTAGENS = [
  { Icone: PackageOpen, titulo: "Sem comprar estoque", texto: "Você paga o fornecedor só depois que o cliente compra de você." },
  { Icone: Truck, titulo: "Fornecedores brasileiros", texto: "O fornecedor embala e envia. Você acompanha tudo em Pedidos." },
  { Icone: Unlock, titulo: "Sem fidelidade", texto: "Cancele a renovação quando quiser e use até o fim do período pago." },
];

/* Letra dos títulos deste topo: a mesma da página inicial nova e da referência. */
const POPPINS = "[font-family:'Poppins',ui-sans-serif,system-ui,sans-serif]";

/*
  Selo no lugar da nota "4,7 / 5" da referência: a Velo não tem nota de avaliação, então
  entram só números do banco. A altura fica reservada para o título não pular.
*/
const NumerosReais = () => {
  const { produtos, assinantesAtivos } = useLandingStats();
  const lojistas = assinantesAtivos ? `${assinantesAtivos.toLocaleString("pt-BR")} lojistas ativos` : "";
  const catalogo = produtos ? `${produtos.toLocaleString("pt-BR")} produtos` : "";
  return (
    <div className="flex min-h-[28px] justify-center">
      {(lojistas || catalogo) && (
        <p className="flex h-[28px] items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E4EAF2] bg-white px-3 text-[12px] text-[#4A5C7A] shadow-[0_1px_3px_rgba(4,32,79,0.07)] sm:gap-2 sm:px-3.5 sm:text-[14px]">
          <Store size={15} strokeWidth={2.25} aria-hidden="true" className="shrink-0 text-[#F59E0B]" />
          {lojistas && <span className="font-semibold text-[#04204F]">{lojistas}</span>}
          {lojistas && catalogo && <span aria-hidden="true" className="size-1 shrink-0 rounded-full bg-[#A9B8CE]" />}
          {catalogo && (
            <span>
              {catalogo}
              <span className="max-[359px]:hidden"> no catálogo</span>
            </span>
          )}
        </p>
      )}
    </div>
  );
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
    <div className="min-h-[100dvh] bg-white text-[#0B1B3F]">
      <TopoDosPlanos email={user.email ?? ""} />

      <main>
        <div className="relative isolate bg-[linear-gradient(180deg,#FBFCFF_0%,#F3F7FF_28%,#DCE8FE_62%,#FFFFFF_100%)]">
          {/* Listras finas nas laterais do topo, como na referência. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] bg-[repeating-linear-gradient(90deg,rgba(120,170,225,0.16)_0_1px,transparent_1px_37px)] [mask-composite:intersect] [mask-image:linear-gradient(90deg,#000,transparent_30%,transparent_70%,#000),linear-gradient(180deg,#000_35%,transparent)]"
          />
          <div className="mx-auto max-w-[1280px] px-4 pb-14 pt-8 sm:px-6 sm:pt-11">
            {previa && (
              <p className="mx-auto mb-6 flex w-fit items-center gap-2 rounded-xl bg-[#FFF6D3] px-4 py-2 text-[14px] text-[#6B5714]">
                Prévia: sua conta entra no painel sem assinar.
                <a href="/dashboard" className="font-semibold underline underline-offset-2">Abrir o painel</a>
              </p>
            )}
            <div className="text-center">
              <NumerosReais />
              <h1 className={`${POPPINS} mx-auto mt-4 text-balance text-[34px] font-semibold leading-[1.12] tracking-[-0.025em] text-[#04204F] sm:text-[46px] lg:text-[56px]`}>
                Um plano para cada fase da sua loja
              </h1>
              <p className="mx-auto mt-3 max-w-[560px] text-balance text-[16px] leading-[1.5] text-[#3D4F6E] sm:text-[18px]">
                Garantia de 7 dias e acesso assim que o pagamento cair
              </p>
            </div>

            {aviso && (
              <p role="status" className="mx-auto mt-8 flex max-w-[640px] items-start gap-3 rounded-2xl border border-[#F2D8A0] bg-[#FFF9EA] px-5 py-4 text-[15px] leading-[1.5] text-[#6B4E0B]">
                <Info size={19} aria-hidden="true" className="mt-[2px] shrink-0" />
                {aviso}
              </p>
            )}

            <div className="mt-7">
              <FaixaDaGarantia />
            </div>

            <section id="planos" aria-label="Planos" className="scroll-mt-20 pt-10">
              <CartoesDePlano escolhendo={escolhendo} aoEscolher={(id) => void escolher(id)} />
            </section>

            <div className="mx-auto mt-10 max-w-[680px] text-center text-[14px] leading-[1.6] text-[#41506A]">
              <p>
                Pix ou cartão, com pagamento seguro pela ValidaPay. {renovacao?.text}{" "}
                {renovacao && (
                  <a href={renovacao.cancelPath} target="_blank" rel="noopener noreferrer" className="font-medium text-[#1D4ED8] underline underline-offset-2">
                    Como cancelar
                  </a>
                )}
              </p>
            </div>
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => void jaPaguei()}
                disabled={conferindo}
                className="h-12 rounded-xl border border-[#CBD5E5] bg-white px-5 text-[15px] font-semibold hover:bg-[#F8FAFD] disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                {conferindo ? "Conferindo pagamento…" : "Já paguei, conferir agora"}
              </button>
              <a
                href={linkDoWhatsApp("Olá! Tenho uma dúvida sobre os planos da Velo.")}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-12 items-center gap-2 rounded-xl px-5 text-[15px] font-semibold text-[#1D4ED8] hover:underline"
              >
                <IconeWhatsApp className="h-5 w-5" />
                Tirar dúvida no WhatsApp
              </a>
            </div>
          </div>
        </div>

        <section aria-label="Como a Velo funciona" className="bg-white">
          <ul className="mx-auto grid max-w-[1240px] gap-9 px-4 pb-16 pt-6 sm:px-6 md:grid-cols-3">
            {VANTAGENS.map(({ Icone, titulo, texto }) => (
              <li key={titulo} className="flex gap-4">
                <Icone size={26} strokeWidth={1.8} aria-hidden="true" className="mt-0.5 shrink-0 text-[#2563EB]" />
                <div>
                  <h2 className="text-[18px] font-semibold tracking-[-0.01em]">{titulo}</h2>
                  <p className="mt-1.5 text-[15px] leading-[1.55] text-[#41506A]">{texto}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <TabelaDeComparacao escolhendo={escolhendo} aoEscolher={(id) => void escolher(id)} />

        {/* Cliente real, com autorização: a mesma frase e foto da landing (DEPOIMENTOS em Index.tsx). */}
        <section aria-label="História de cliente" className="border-t border-[#E6ECF5] bg-[#F5F8FE]">
          <figure className="mx-auto grid max-w-[1000px] items-center gap-8 px-4 py-16 sm:px-6 sm:py-20 md:grid-cols-[260px_1fr] md:gap-12">
            <img src="/vender/rafaela.jpg" alt="Rafaela, lojista da Velo" loading="lazy" className="aspect-square w-[180px] rounded-[24px] object-cover md:w-full" />
            <div>
              <blockquote className="text-[22px] font-medium leading-[1.4] tracking-[-0.015em] sm:text-[27px]">
                “Minha maior dificuldade foi ativar a conta do Mercado Livre. No fim deu tudo certo, minhas vendas começaram e não foi tão difícil assim. Eu recomendo.”
              </blockquote>
              <figcaption className="mt-5 text-[15px] text-[#41506A]">
                <span className="font-semibold text-[#0B1B3F]">Rafaela</span>, lojista da Velo no Mercado Livre
              </figcaption>
            </div>
          </figure>
        </section>

        <section className="border-t border-[#E6ECF5] bg-white">
          <div className="mx-auto grid max-w-[1240px] gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[0.8fr_1.5fr] lg:gap-14">
            <div className="lg:sticky lg:top-24 lg:self-start">
              <h2 className="text-[32px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[44px]">Perguntas frequentes</h2>
              <p className="mt-3 max-w-[360px] text-[16px] leading-[1.5] text-[#52627C]">Pagamento, cancelamento e como o acesso é liberado.</p>
            </div>
            <div className="overflow-hidden rounded-[20px] border border-[#D5DEEC]">
              {PERGUNTAS.map((item, indice) => (
                <details key={item.pergunta} open={indice === 0} className="group border-b border-[#E6ECF5] last:border-b-0 open:bg-[#F7FAFF]">
                  <summary className="flex min-h-[68px] cursor-pointer list-none items-center justify-between gap-5 px-5 py-4 text-[17px] font-semibold tracking-[-0.01em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB] sm:px-7 [&::-webkit-details-marker]:hidden">
                    {item.pergunta}
                    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#EAF1FE] text-[#1E3A8A] group-open:bg-[#2563EB] group-open:text-white">
                      <Plus size={18} className="transition-transform duration-200 group-open:rotate-45" />
                    </span>
                  </summary>
                  <p className="max-w-[640px] px-5 pb-6 text-[16px] leading-[1.6] text-[#41506A] sm:px-7">{item.resposta}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E6ECF5] bg-white">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-center gap-x-6 gap-y-2 px-4 py-6 text-[14px] text-[#52627C] sm:px-6">
          <a href="/termos-de-servico" target="_blank" rel="noopener noreferrer" className="hover:text-[#0B1B3F]">Termos de serviço</a>
          <a href="/politica-de-privacidade" target="_blank" rel="noopener noreferrer" className="hover:text-[#0B1B3F]">Política de privacidade</a>
        </div>
      </footer>
    </div>
  );
};

export default EscolherPlanoPage;
