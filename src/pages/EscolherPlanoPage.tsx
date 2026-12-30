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
import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronDown, Info, LogOut, PackageOpen, Plus, ShieldCheck, Truck, Unlock } from "lucide-react";
import { isFreshSignup, markOnboardingPending } from "@/components/onboarding/OnboardingModal";
import { VeloLogo } from "@/components/VeloLogo";
import IconeWhatsApp from "@/components/IconeWhatsApp";
import CartoesDePlano from "@/components/planos/tela/CartoesDePlano";
import TabelaDeComparacao from "@/components/planos/tela/TabelaDeComparacao";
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
import { atribuirCadastroOAuth } from "@/lib/signupFunnel";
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

/* Conta logada, com a saída: sem ela, quem entrou no e-mail errado ficaria preso aqui. */
const MenuDaConta = ({ email }: { email: string }) => {
  const { signOut } = useAuth();
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (evento: PointerEvent) => {
      if (!raiz.current?.contains(evento.target as Node)) setAberto(false);
    };
    const esc = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") setAberto(false);
    };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  const sair = async () => {
    try {
      await signOut();
    } catch {
      // Sessão já inválida no servidor: segue para o login do mesmo jeito.
    }
    window.location.replace("/login");
  };

  return (
    <div ref={raiz} className="absolute right-4 sm:right-6">
      <button
        type="button"
        onClick={() => setAberto((valor) => !valor)}
        aria-expanded={aberto}
        aria-label="Sua conta"
        className="flex h-11 items-center gap-1.5 rounded-xl px-1.5 text-[#0B1B3F] hover:bg-[#F1F5FB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E3A8A] text-[13px] font-semibold text-white">
          {(email.slice(0, 2) || "V").toUpperCase()}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {aberto && (
        <div className="absolute right-0 top-[52px] w-[260px] rounded-2xl border border-[#D5DEEC] bg-white p-2 shadow-[0_20px_50px_-20px_rgba(11,27,63,0.4)]">
          <p className="truncate px-3 py-2 text-[13px] text-[#52627C]">{email}</p>
          <button
            type="button"
            onClick={() => void sair()}
            className="flex h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[15px] font-medium text-[#0B1B3F] hover:bg-[#F1F5FB]"
          >
            <LogOut size={17} aria-hidden="true" />
            Sair da conta
          </button>
        </div>
      )}
    </div>
  );
};

/* Faixa escura: os 7 dias da garantia desenhados em blocos. */
const FaixaDaGarantia = () => (
  <section
    aria-label="Garantia de 7 dias"
    className="grid items-center gap-8 rounded-[24px] bg-[radial-gradient(120%_160%_at_88%_10%,#2563EB_0%,#1E3A8A_38%,#0B1B3F_78%)] px-6 py-8 text-white sm:px-10 sm:py-10 lg:grid-cols-[1.25fr_1fr]"
  >
    <div>
      <h2 className="max-w-[520px] text-[26px] font-semibold leading-[1.18] tracking-[-0.02em] sm:text-[32px]">
        7 dias para conhecer a Velo por dentro e decidir
      </h2>
      <p className="mt-3 max-w-[520px] text-[16px] leading-[1.55] text-[#D3E1FB]">
        Assine, use o painel completo e, se não for para você, peça o reembolso da assinatura nesse prazo.
      </p>
      <a
        href="#planos"
        className="mt-6 inline-flex h-12 items-center rounded-xl bg-white px-6 text-[16px] font-semibold text-[#0B1B3F] hover:bg-[#E8F0FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#1E3A8A]"
      >
        Escolher meu plano
      </a>
    </div>
    <div aria-hidden="true" className="hidden sm:block lg:justify-self-end">
      <div className="flex items-center gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#7DB4FF] px-3.5 py-1.5 text-[14px] font-semibold text-[#0B1B3F]">
          <ShieldCheck size={16} />
          Garantia
        </span>
        <span className="h-0 flex-1 border-t-2 border-dashed border-[#7DB4FF]/60" />
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1.5 sm:gap-2">
        {[1, 2, 3, 4, 5, 6, 7].map((dia) => (
          <span
            key={dia}
            className="flex aspect-square w-full items-center justify-center rounded-[10px] bg-[linear-gradient(160deg,#60A5FA,#2563EB)] text-[15px] font-semibold text-white sm:w-[48px]"
          >
            {dia}
          </span>
        ))}
      </div>
      <p className="mt-3 text-[14px] text-[#D3E1FB]">dias a partir do pagamento</p>
    </div>
  </section>
);

/* Só números do banco; sem resposta, a linha não aparece. */
const NumerosReais = () => {
  const { produtos, assinantesAtivos } = useLandingStats();
  const partes = [
    assinantesAtivos && `${assinantesAtivos.toLocaleString("pt-BR")} lojistas com plano ativo`,
    produtos && `${produtos.toLocaleString("pt-BR")} produtos no catálogo`,
  ].filter(Boolean);
  if (!partes.length) return null;
  return (
    <p className="mx-auto mb-5 w-fit rounded-2xl border border-[#D5DEEC] bg-white px-4 py-1.5 text-[14px] text-[#41506A]">
      {partes.join(" e ")}
    </p>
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
      <header className="sticky top-0 z-30 border-b border-[#E6ECF5] bg-white">
        <div className="relative mx-auto flex h-16 max-w-[1440px] items-center px-4 sm:justify-center sm:px-6">
          <VeloLogo size="sm" />
          <MenuDaConta email={user.email ?? ""} />
        </div>
      </header>

      <main>
        <div className="bg-[linear-gradient(180deg,#FFFFFF_0%,#F3F7FF_28%,#DCE8FE_62%,#FFFFFF_100%)]">
          <div className="mx-auto max-w-[1240px] px-4 pb-14 pt-10 sm:px-6 sm:pt-14">
            {previa && (
              <p className="mx-auto mb-6 flex w-fit items-center gap-2 rounded-xl bg-[#FFF6D3] px-4 py-2 text-[14px] text-[#6B5714]">
                Prévia: sua conta entra no painel sem assinar.
                <a href="/dashboard" className="font-semibold underline underline-offset-2">Abrir o painel</a>
              </p>
            )}
            <div className="text-center">
              <NumerosReais />
              <h1 className="mx-auto max-w-[900px] text-balance text-[38px] font-semibold leading-[1.06] tracking-[-0.035em] sm:text-[56px] lg:text-[64px]">
                Escolha seu plano e comece a vender
              </h1>
              <p className="mx-auto mt-4 max-w-[560px] text-[17px] leading-[1.5] text-[#41506A] sm:text-[19px]">
                O painel abre assim que o pagamento é confirmado.
              </p>
            </div>

            {aviso && (
              <p role="status" className="mx-auto mt-8 flex max-w-[640px] items-start gap-3 rounded-2xl border border-[#F2D8A0] bg-[#FFF9EA] px-5 py-4 text-[15px] leading-[1.5] text-[#6B4E0B]">
                <Info size={19} aria-hidden="true" className="mt-[2px] shrink-0" />
                {aviso}
              </p>
            )}

            <div className="mt-9">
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
