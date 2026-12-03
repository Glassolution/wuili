import { useEffect, useState } from "react";
import { BellRing, CircleDollarSign, type LucideIcon, Search, SunMoon } from "lucide-react";
import {
  ADMIN_SETUP_CHANGED_EVENT,
  ADMIN_SETUP_STEPS,
  completedAdminSetupSteps,
  hideAdminSetup,
  isAdminSetupHidden,
  markAdminSetupStep,
  type AdminSetupStepId,
} from "@/lib/adminSetup";
import { saleAlerts } from "@/lib/adminSaleAlerts";
import { playSaleSound, unlockSaleSound } from "@/lib/saleSound";
import type { AdminTheme } from "@/components/admin/AdminShell";

type Step = { icon: LucideIcon; tone: string; description: string; cta: string };

const STEPS: Record<AdminSetupStepId, Step> = {
  avisos: {
    icon: BellRing,
    tone: "#e48a2c",
    description: "Ative os avisos de venda no computador.",
    cta: "Ativar",
  },
  teste: {
    icon: CircleDollarSign,
    tone: "#1f9d55",
    description: "Veja e ouça como chega uma venda.",
    cta: "Testar",
  },
  aparencia: {
    icon: SunMoon,
    tone: "#2d6bcf",
    description: "Escolha o tema claro ou noturno.",
    cta: "Trocar tema",
  },
  busca: {
    icon: Search,
    tone: "#8a63e8",
    description: "Aperte / em qualquer tela para buscar.",
    cta: "Abrir busca",
  },
};

/** Anel de progresso pequeno, como o "2 of 4" da referência. */
const ProgressRing = ({ done, total }: { done: number; total: number }) => {
  const r = 6.5;
  const length = 2 * Math.PI * r;
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="-rotate-90">
      <circle cx="9" cy="9" r={r} fill="none" stroke="var(--at-line)" strokeWidth="2" />
      <circle
        cx="9"
        cy="9"
        r={r}
        fill="none"
        stroke="var(--at-blue)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={`${(done / total) * length} ${length}`}
        style={{ transition: "stroke-dasharray 400ms ease" }}
      />
    </svg>
  );
};

/**
 * Cartão "Concluir configuração" do rodapé da sidebar. Mostra o próximo
 * passo pendente; some quando todos terminam ou quando o admin pula.
 */
export const AdminSetupCard = ({
  theme,
  onToggleTheme,
  onOpenSearch,
}: {
  theme: AdminTheme;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
}) => {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const refresh = () => setVersion((value) => value + 1);
    window.addEventListener(ADMIN_SETUP_CHANGED_EVENT, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener(ADMIN_SETUP_CHANGED_EVENT, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  // relido a cada renderização: `version` (eventos) e `theme` (tema escolhido) disparam a releitura
  void version;
  void theme;
  const done = completedAdminSetupSteps();
  const hidden = isAdminSetupHidden();
  const pending = ADMIN_SETUP_STEPS.filter((id) => !done.has(id));

  if (hidden || pending.length === 0) return null;

  const current = pending[0];
  const step = STEPS[current];
  const Icon = step.icon;

  const run = async () => {
    if (current === "avisos") {
      if (typeof Notification !== "undefined") await Notification.requestPermission();
      setVersion((value) => value + 1);
    } else if (current === "teste") {
      unlockSaleSound();
      if (saleAlerts.getSnapshot().soundOn) void playSaleSound();
      saleAlerts.showTest({
        id: "teste",
        subscriptionId: "teste",
        userId: null,
        amount: 39.9,
        plan: "base",
        customer: "Teste de aviso",
        at: new Date().toISOString(),
        read: true,
      });
      markAdminSetupStep("teste");
    } else if (current === "aparencia") {
      onToggleTheme();
    } else {
      onOpenSearch();
    }
  };

  return (
    <div className="at-promo">
      <div className="flex items-start gap-3">
        <span className="at-promo-mark" aria-hidden="true" style={{ color: step.tone }}>
          <Icon strokeWidth={2} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="at-promo-title">Concluir configuração</p>
          <p className="at-promo-text">{step.description}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-1">
        <span className="at-promo-meta" aria-label={`${done.size} de ${ADMIN_SETUP_STEPS.length} passos concluídos`}>
          <ProgressRing done={done.size} total={ADMIN_SETUP_STEPS.length} />
          {done.size} de {ADMIN_SETUP_STEPS.length}
        </span>
        <button type="button" className="at-promo-ghost ml-auto" onClick={hideAdminSetup}>
          Pular
        </button>
        <button type="button" className="at-promo-cta" onClick={() => void run()}>
          {step.cta}
        </button>
      </div>
    </div>
  );
};

export default AdminSetupCard;
