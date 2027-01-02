import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { startValidaPayCheckout, requestPlanUpgrade, type UpgradeQuote, type VelloPlanId } from "@/lib/validapayCheckout";
import { Dialog, DialogPortal, DialogOverlay, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { isAdminEmail } from "@/lib/adminAccess";
import { useSandboxMode } from "@/lib/sandboxMode";
import { createLocalSandboxSubscription } from "@/lib/localSandbox";
import { Button } from "@/components/ui/button";
import { formatPlanPriceBRL, LIFETIME_PLAN_ENABLED, VELO_PLAN_PRICES } from "@/lib/planPricing";
import { trackMobileHomeEvent } from "@/lib/mobileHomeTracking";
import { trackSignup } from "@/lib/signupFunnel";
import { OFERTA_BOAS_VINDAS, ofertaValendo, precoAnualComOferta } from "@/lib/ofertaBoasVindas";
import { usePlan } from "@/hooks/usePlan";
import { useFimDoTeste } from "@/lib/prazoDoTeste";
import { monthlyRenewalDisclosure } from "../../supabase/functions/_shared/monthlyRenewal";
import { VitrineDosPlanos, type PrecoNaVitrine } from "@/components/planos/VitrineDosPlanos";
import { EsqueletoDaVitrine } from "@/components/planos/EsqueletoDaVitrine";
import { TEMPO_DO_ESQUELETO_MS } from "@/components/Esqueleto";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

/*
  Modal de planos e pagamento da Velo (z-80). Abre por `useUpgradeModal().open()`,
  por /dashboard/planos e, desde 01/12/2026, também por /dashboard/seu-plano (a
  antiga página "Seu plano" virou este modal, pedido do dono). O visual fica em
  `VitrineDosPlanos` (três cartões lado a lado, 02/01/2027); aqui ficam as regras:
  ciclo, oferta anual, Sandbox, upgrade com diferença e checkout da ValidaPay.
*/

// "annual" só aparece com a oferta de boas-vindas (30% no 1º ano, ver ofertaBoasVindas.ts).
type BillingCycle = "monthly" | "annual" | "lifetime";

type PlanId = "base" | "pro" | "business";

const formatBRL = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 }).format(value);

// Preço, unidade e linha de cobrança de cada ciclo.
const precoDoCiclo = (id: PlanId, cycle: BillingCycle) =>
  cycle === "lifetime" ? VELO_PLAN_PRICES[id].lifetime : cycle === "annual" ? precoAnualComOferta(id) : VELO_PLAN_PRICES[id].monthly;
const unidadeDoCiclo = (cycle: BillingCycle) => (cycle === "lifetime" ? "uma vez" : cycle === "annual" ? "/ano" : "/mês");
const linhaDeCobranca = (id: PlanId, cycle: BillingCycle) =>
  cycle === "lifetime"
    ? `Pagamento único de ${formatBRL(VELO_PLAN_PRICES[id].lifetime)} · acesso vitalício`
    : cycle === "annual"
      ? `Cobrança anual · ${OFERTA_BOAS_VINDAS.percentOff}% só no 1º ano`
      : "Cobrado todo mês";

type UpgradeCtx = {
  open: (opts?: { defaultPlan?: PlanId; origin?: string; productId?: string; ciclo?: "annual" }) => void;
  close: () => void;
};

const UpgradeModalContext = createContext<UpgradeCtx | null>(null);

export const useUpgradeModal = () => {
  const ctx = useContext(UpgradeModalContext);
  if (!ctx) throw new Error("useUpgradeModal must be used within UpgradeModalProvider");
  return ctx;
};

export const UpgradeModalProvider = ({ children }: { children: ReactNode }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [defaultPlan, setDefaultPlan] = useState<PlanId | undefined>();
  const [trackingContext, setTrackingContext] = useState<{ origin?: string; productId?: string }>({});
  const [defaultCycle, setDefaultCycle] = useState<"annual" | undefined>();

  const value = useMemo<UpgradeCtx>(
    () => ({
      open: (opts) => {
        setDefaultPlan(opts?.defaultPlan);
        setDefaultCycle(opts?.ciclo);
        setTrackingContext({ origin: opts?.origin, productId: opts?.productId });
        setIsOpen(true);
      },
      close: () => setIsOpen(false),
    }),
    [],
  );

  return (
    <UpgradeModalContext.Provider value={value}>
      {children}
      <PlansUpgradeModal open={isOpen} onClose={() => setIsOpen(false)} defaultPlan={defaultPlan} defaultCycle={defaultCycle} trackingContext={trackingContext} />
    </UpgradeModalContext.Provider>
  );
};

type ModalProps = {
  open: boolean;
  onClose: () => void;
  defaultPlan?: PlanId;
  defaultCycle?: "annual";
  trackingContext?: { origin?: string; productId?: string };
};

const PlansUpgradeModal = ({ open, onClose, defaultPlan, defaultCycle, trackingContext }: ModalProps) => {
  const { session, role } = useAuth();
  // Oferta de boas-vindas (30% no anual): só a vitrine; quem confere é o checkout.
  const { plan: planoAtual } = usePlan();
  const fimDoTeste = useFimDoTeste();
  const [sandboxEnabled] = useSandboxMode(session?.user?.id ?? session?.user?.email ?? null);
  const sandboxPurchaseEnabled = sandboxEnabled && (role === "admin" || isAdminEmail(session?.user?.email));
  // Na conta Sandbox a oferta aparece em prévia (a compra lá é sem cobrança).
  const ofertaAnual = ofertaValendo({
    contaCriadaEm: session?.user?.created_at,
    jaPagou: planoAtual !== "gratis" && !fimDoTeste,
    previa: sandboxPurchaseEnabled,
  });
  const opcoesDeCiclo: { id: BillingCycle; label: string }[] = [
    { id: "monthly", label: "Mensal" },
    ...(ofertaAnual ? [{ id: "annual" as BillingCycle, label: `Anual −${OFERTA_BOAS_VINDAS.percentOff}%` }] : []),
    ...(LIFETIME_PLAN_ENABLED ? [{ id: "lifetime" as BillingCycle, label: "Vitalício" }] : []),
  ];
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [checkingOutPlanId, setCheckingOutPlanId] = useState<PlanId | null>(null);
  const openedAt = useRef(Date.now());
  const painelRef = useRef<HTMLDivElement>(null);
  // Skeleton na abertura (01/12/2026): some depois de um instante curto e o conteúdo entra suave.
  const [esqueleto, setEsqueleto] = useState(true);
  const semMovimento = useReducedMotion();
  const tituloId = useId();
  const [upgrade, setUpgrade] = useState<UpgradeQuote | null>(null);
  const [upgradeBusy, setUpgradeBusy] = useState(false);
  const upgradeInFlight = useRef(false);
  const submitUpgrade = async () => {
    if (!upgrade?.id || upgrade.amount === undefined || upgradeInFlight.current) return;
    upgradeInFlight.current = true;
    setUpgradeBusy(true);
    try {
      const next = await requestPlanUpgrade({ action: upgrade.state === "quoted" ? "confirm_upgrade" : "upgrade_status",
        upgrade_id: upgrade.id, confirmed_amount: upgrade.amount });
      setUpgrade(next);
      if (next.state === "completed") toast.success("Upgrade concluído. A data de renovação foi mantida.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível confirmar o upgrade."); }
    finally { upgradeInFlight.current = false; setUpgradeBusy(false); }
  };

  const closeWithTracking = () => {
    trackMobileHomeEvent(session?.user?.id, "plans_exit", {
      productId: trackingContext?.productId,
      detail: trackingContext?.origin ?? "unknown",
      elapsedMs: Date.now() - openedAt.current,
    });
    onClose();
  };
  const fecharRef = useRef(closeWithTracking);
  fecharRef.current = closeWithTracking;

  useEffect(() => {
    if (!open) return;
    openedAt.current = Date.now();
    trackMobileHomeEvent(session?.user?.id, "plans_open", { productId: trackingContext?.productId, detail: trackingContext?.origin ?? "unknown" });
    // Conta a tela "Planos" na lousa do Trackeamento.
    if (planoAtual === "gratis") trackSignup("plans_view", trackingContext?.origin);
    setCycle(defaultCycle === "annual" && ofertaAnual ? "annual" : "monthly");
    setEsqueleto(true);
    const tempo = window.setTimeout(() => setEsqueleto(false), TEMPO_DO_ESQUELETO_MS);
    // Foco no painel ao abrir, para o teclado começar dentro do modal.
    const quadro = window.requestAnimationFrame(() => painelRef.current?.focus({ preventScroll: true }));
    return () => {
      window.clearTimeout(tempo);
      window.cancelAnimationFrame(quadro);
    };
  }, [open]);

  // Esc fecha (menos com a confirmação de upgrade aberta por cima).
  useEffect(() => {
    if (!open || upgrade !== null) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape" || evento.defaultPrevented) return;
      evento.preventDefault();
      fecharRef.current();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [open, upgrade]);

  if (!open) return null;

  // Fluxo Velo v1: cria a sessão e segue direto para o checkout hospedado da ValidaPay.
  const handleChoose = async (planId: PlanId) => {
    if (checkingOutPlanId) return;
    const checkoutCycle: BillingCycle =
      cycle === "annual" ? (ofertaAnual ? "annual" : "monthly") : LIFETIME_PLAN_ENABLED ? cycle : "monthly";
    // O anual só existe com a oferta: o cupom vai junto e o servidor confere a conta.
    const cupom = checkoutCycle === "annual" ? OFERTA_BOAS_VINDAS.cupom : null;
    setCheckingOutPlanId(planId);
    trackMobileHomeEvent(session?.user?.id, "plan_checkout_clicked", { productId: trackingContext?.productId, detail: `${trackingContext?.origin ?? "unknown"}:${planId}:${checkoutCycle}` });
    try {
      if (sandboxPurchaseEnabled) {
        try {
          const { data, error } = await supabase.functions.invoke("admin-sandbox-subscription", {
            body: { plan: planId, cycle: checkoutCycle },
          });
          if (error || !data?.success) throw new Error(data?.error || data?.message || "Função Sandbox indisponível.");
        } catch (error) {
          if (!import.meta.env.DEV) throw error;
          createLocalSandboxSubscription(session?.user?.id ?? session?.user?.email ?? null, planId, checkoutCycle);
        }
        toast.success("Assinatura Sandbox ativada sem cobrança.");
        setCheckingOutPlanId(null);
        closeWithTracking();
        return;
      }

      const quote = await requestPlanUpgrade({ action: "quote", plan: planId, cycle: checkoutCycle });
      if (quote.upgrade) {
        setUpgrade(quote);
        setCheckingOutPlanId(null);
        return;
      }
      const res = await startValidaPayCheckout(planId as VelloPlanId, checkoutCycle, cupom);
      if (res.ok) return;
      setCheckingOutPlanId(null);
      toast.error(res.error ?? "Não foi possível gerar o pagamento.");
    } catch (error) {
      console.error("checkout error", error);
      setCheckingOutPlanId(null);
      toast.error(sandboxPurchaseEnabled ? "Não foi possível ativar o Sandbox." : "Não foi possível gerar o pagamento.");
    }
  };

  const precoDe = (id: PlanId): PrecoNaVitrine => {
    // No anual (prévia da oferta) o Sandbox mostra o preço real, para conferir o desconto.
    const semCobranca = sandboxPurchaseEnabled && cycle !== "annual";
    return {
      valor: semCobranca ? formatPlanPriceBRL(0) : formatPlanPriceBRL(precoDoCiclo(id, cycle)),
      unidade: unidadeDoCiclo(cycle),
      linha: semCobranca ? "Sandbox: sem cobrança real" : linhaDeCobranca(id, cycle),
      riscado:
        cycle === "annual"
          ? formatBRL(VELO_PLAN_PRICES[id].annual)
          : cycle === "lifetime" && !sandboxPurchaseEnabled
            ? formatBRL(VELO_PLAN_PRICES[id].compareAt)
            : undefined,
    };
  };

  const renovacao = monthlyRenewalDisclosure(cycle);
  const rodapeDireita = sandboxPurchaseEnabled ? (
    "Sandbox ligado: escolha um plano de teste sem cobrança real."
  ) : renovacao ? (
    <>
      {renovacao.text}{" "}
      <a href={renovacao.cancelPath} target="_blank" rel="noopener noreferrer" className="font-medium text-[#111827] underline underline-offset-2 hover:text-[#2563EB] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2563EB]">
        Como cancelar
      </a>
    </>
  ) : cycle === "annual" ? (
    "Depois do 1º ano, renova pelo valor anual cheio. Cancele quando quiser."
  ) : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={tituloId}
      className="fixed inset-0 z-[80] flex items-stretch justify-center p-0 sm:items-center sm:p-4"
    >
      <Dialog open={upgrade !== null} onOpenChange={(value) => { if (!value && !upgradeBusy) setUpgrade(null); }}>
        <DialogPortal>
          <DialogOverlay className="z-[90] bg-background/80" />
          <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-[91] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-background p-6 text-foreground shadow-lg">
            <DialogTitle>Upgrade para {upgrade?.toPlan === "pro" ? "Pro" : "Business"}</DialogTitle>
            <DialogDescription className="mt-3">Diferença a pagar uma única vez: <strong>{formatBRL(upgrade?.amount ?? 0)}</strong>.</DialogDescription>
            <p className="mt-3 text-sm text-muted-foreground">Na próxima renovação: {formatBRL(upgrade?.recurringAmount ?? 0)}/mês, em {upgrade?.nextChargeDate ? new Date(upgrade.nextChargeDate).toLocaleDateString("pt-BR") : "—"}. O contrato atual será atualizado, sem outra assinatura.</p>
            {upgrade?.state === "completed" ? <p className="mt-4 text-sm">Upgrade concluído. Sua data de renovação não mudou.</p> : upgrade?.state !== "quoted" ? <p className="mt-4 text-sm">{upgrade?.state === "review" || upgrade?.state === "charging" ? "Pagamento em conferência. Não pague novamente; fale com o suporte se continuar pendente." : "Aguardando confirmação do pagamento da diferença."}</p> : null}
            {upgrade?.payment?.pix?.emv && <div className="mt-4"><p className="text-sm">Pix copia e cola</p><textarea readOnly aria-label="Pix copia e cola" className="mt-2 w-full rounded border border-input bg-background p-2 text-xs" value={upgrade.payment.pix.emv} /></div>}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button variant="outline" disabled={upgradeBusy} onClick={() => setUpgrade(null)}>Fechar</Button>
              {upgrade?.state !== "completed" && <Button disabled={upgradeBusy || upgrade?.state === "review" || upgrade?.state === "charging"} onClick={() => void submitUpgrade()}>{upgradeBusy ? "Conferindo…" : upgrade?.state === "quoted" ? `Confirmar ${formatBRL(upgrade.amount ?? 0)}` : "Verificar pagamento"}</Button>}
            </div>
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
      <motion.button
        type="button"
        aria-label="Fechar"
        tabIndex={-1}
        onClick={closeWithTracking}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className="absolute inset-0 hidden bg-black/55 backdrop-blur-[3px] sm:block"
      />

      <motion.div
        ref={painelRef}
        tabIndex={-1}
        initial={{ opacity: 0, y: semMovimento ? 0 : 10, scale: semMovimento ? 1 : 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: semMovimento ? 0.15 : 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="relative h-full w-full overflow-y-auto bg-white px-4 pb-5 pt-4 shadow-[0_40px_120px_rgba(0,0,0,0.28)] outline-none sm:h-auto sm:max-h-[calc(100svh-32px)] sm:max-w-[1180px] sm:rounded-[20px] sm:px-6 sm:pb-5 sm:pt-5"
      >
        <div className="relative">
        <motion.div
          initial={false}
          animate={{ opacity: esqueleto ? 0 : 1, y: esqueleto && !semMovimento ? 6 : 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          aria-hidden={esqueleto || undefined}
          className={esqueleto ? "pointer-events-none" : undefined}
        >
        <VitrineDosPlanos
          ciclo={cycle}
          opcoesDeCiclo={opcoesDeCiclo}
          aoTrocarCiclo={setCycle}
          precoDe={precoDe}
          aoEscolher={(id) => void handleChoose(id)}
          escolhendo={checkingOutPlanId}
          sandbox={sandboxPurchaseEnabled}
          planoPedido={defaultPlan}
          aoFechar={closeWithTracking}
          rodapeEsquerda={sandboxPurchaseEnabled ? "Modo Sandbox: nada é cobrado." : "Pagamento seguro via ValidaPay."}
          rodapeDireita={rodapeDireita}
          tituloId={tituloId}
        />
        </motion.div>
        <AnimatePresence>
          {esqueleto && (
            <motion.div
              key="esqueleto"
              className="absolute inset-0 z-20 bg-white"
              initial={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: "easeOut" }}
            >
              <EsqueletoDaVitrine comFaixa={planoAtual === "gratis"} />
            </motion.div>
          )}
        </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
};

export default PlansUpgradeModal;
