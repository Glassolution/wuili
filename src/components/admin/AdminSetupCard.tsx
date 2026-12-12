import { useEffect, useState } from "react";
import { BellRing, Check, CircleDollarSign, type LucideIcon, Search, SunMoon, X } from "lucide-react";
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

type SetupActions = { onToggleTheme: () => void; onOpenSearch: () => void };

/** Relê os passos quando algum muda (eventos) ou quando a janela volta ao foco. */
const useSetupVersion = () => {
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
  return [version, () => setVersion((value) => value + 1)] as const;
};

/** Faz um passo de verdade: pede a permissão, mostra o aviso de teste, troca o tema ou abre a busca. */
const runSetupStep = async (id: AdminSetupStepId, { onToggleTheme, onOpenSearch }: SetupActions, refresh: () => void) => {
  if (id === "avisos") {
    if (typeof Notification !== "undefined") await Notification.requestPermission();
    refresh();
  } else if (id === "teste") {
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
  } else if (id === "aparencia") {
    onToggleTheme();
  } else {
    onOpenSearch();
  }
};

/** Textos curtos da lista do modo Work (como a lista "Configure" do Notion). */
const CHECKLIST_LABELS: Record<AdminSetupStepId, string> = {
  avisos: "Ative os avisos de venda",
  teste: "Veja como chega uma venda",
  aparencia: "Escolha o tema claro ou noturno",
  busca: "Aperte / para buscar",
};

/**
 * Lista "Configure o Velo Work" no pé da sidebar do Work: os mesmos passos do
 * cartão do painel, todos à vista, com bolinha marcada nos concluídos. Some
 * quando todos terminam ou quando o admin fecha.
 */
export const WorkSetupChecklist = ({ theme, ...actions }: SetupActions & { theme?: AdminTheme }) => {
  const [version, refresh] = useSetupVersion();
  // relido a cada renderização: `version` (eventos) e `theme` (tema escolhido) disparam a releitura
  void version;
  void theme;
  const done = completedAdminSetupSteps();
  if (isAdminSetupHidden() || done.size >= ADMIN_SETUP_STEPS.length) return null;

  return (
    <section className="nt-setup" aria-label="Configure o Velo Work">
      <div className="nt-setup-head">
        <p className="nt-setup-title">Configure o Velo Work</p>
        <button type="button" className="nt-setup-close" onClick={hideAdminSetup} aria-label="Esconder a lista de configuração" title="Esconder">
          <X aria-hidden="true" size={14} strokeWidth={1.75} />
        </button>
      </div>
      <div
        className="nt-setup-bar"
        role="progressbar"
        aria-label="Configuração"
        aria-valuemin={0}
        aria-valuemax={ADMIN_SETUP_STEPS.length}
        aria-valuenow={done.size}
      >
        <span style={{ width: `${(done.size / ADMIN_SETUP_STEPS.length) * 100}%` }} />
      </div>
      <ul className="nt-setup-list">
        {ADMIN_SETUP_STEPS.map((id) => {
          const finished = done.has(id);
          return (
            <li key={id}>
              <button
                type="button"
                className="nt-setup-step"
                data-done={finished || undefined}
                disabled={finished}
                onClick={() => void runSetupStep(id, actions, refresh)}
              >
                <span className="nt-setup-dot" aria-hidden="true">
                  {finished ? <Check size={10} strokeWidth={3} /> : null}
                </span>
                <span className="nt-side-label">{CHECKLIST_LABELS[id]}</span>
                {finished ? <span className="sr-only">(feito)</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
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
  const [version, refresh] = useSetupVersion();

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

  const run = () => runSetupStep(current, { onToggleTheme, onOpenSearch }, refresh);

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
