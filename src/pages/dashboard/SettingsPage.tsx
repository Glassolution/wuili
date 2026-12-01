import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import {
  BadgeCheck,
  ChartNoAxesCombined,
  CheckCircle2,
  FlaskConical,
  Headphones,
  Image,
  LayoutTemplate,
  Loader2,
  MessageCircle,
  Package,
  Plus,
  Sparkles,
  Store,
} from "lucide-react";
import {
  Call02Icon,
  Chemistry01Icon,
  DashboardSquare01Icon,
  Delete02Icon,
  File01Icon,
  LockKeyIcon,
  Mail01Icon,
  Shield01Icon,
  UserIcon,
} from "hugeicons-react";
import { useProfile } from "@/lib/profileContext";
import { useAuth } from "@/contexts/AuthContext";
import { isAdminEmail } from "@/lib/adminAccess";
import { supabase } from "@/integrations/supabase/client";
import PlatformLogo from "@/components/dashboard/PlatformLogo";
import { usePlan } from "@/hooks/usePlan";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import { MonthlyRenewalNotice } from "@/components/MonthlyRenewalNotice";
import { PLAN_LIMITS } from "@/lib/planLimits";
import { formatPlanPriceBRL, VELO_PLAN_PRICES } from "@/lib/planPricing";
import { getPlanCardAction } from "@/lib/planCardAction";
import { SettingsHeader, SettingsNavigation } from "@/components/dashboard/SettingsNavigation";
import SupportTab from "@/components/dashboard/SupportTab";
import UsoDaConta from "@/components/dashboard/UsoDaConta";
import UpgradeLimitModal from "@/components/UpgradeLimitModal";
import { fetchUserProjects, type UserProject } from "@/lib/userProjects";
import { veloToast } from "@/components/ui/velo-toast";
import { getAdminPanelStyle, setAdminPanelStyle, type AdminPanelStyle } from "@/lib/adminPanelStyle";
import { useSandboxMode } from "@/lib/sandboxMode";
import MercadoPagoIntegrationCard from "@/components/dashboard/MercadoPagoIntegrationCard";
import ShopifyIntegrationCard from "@/components/dashboard/ShopifyIntegrationCard";
import { MlConnectedAccount, useMlAccountInfo } from "@/components/dashboard/MlConnectedAccount";
import { useIntegracoesMarketplace } from "@/hooks/useIntegracoesMarketplace";
import { PreferenciasDeNotificacao } from "@/pages/dashboard/NotificacoesPage";
import {
  ABAS_DAS_CONFIGURACOES,
  abaAtualDasConfiguracoes,
} from "@/lib/abasDasConfiguracoes";

const SettingsPage = () => {
  const [searchParams] = useSearchParams();
  const { hash } = useLocation();
  const returnTo = useOutletContext<string | undefined>();
  const tab = abaAtualDasConfiguracoes(searchParams.get("tab"));
  const subtitulo = ABAS_DAS_CONFIGURACOES.find((item) => item.id === tab)?.subtitulo ?? "";
  const [menuOpen, setMenuOpen] = useState(false);
  const contentRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const anchor = hash && document.getElementById(hash.slice(1));
    if (anchor) {
      anchor.scrollIntoView();
    } else {
      contentRef.current?.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
    }
  }, [tab, hash]);

  return (
    <div className="flex min-h-svh flex-col bg-white text-[#18181B] dark:bg-[#111113] dark:text-white md:h-svh md:overflow-hidden">
      <SettingsHeader
        returnTo={returnTo ?? "/dashboard"}
        aberto={menuOpen}
        alternar={() => setMenuOpen((open) => !open)}
      />
      <div className="flex flex-1 flex-col md:min-h-0 md:flex-row">
        <SettingsNavigation aba={tab} aberto={menuOpen} fechar={() => setMenuOpen(false)} />
        <main ref={contentRef} className="min-w-0 flex-1 px-4 pb-16 pt-7 sm:px-8 md:overflow-y-auto md:px-10 md:pt-10 lg:pt-12">
          <div className={`mx-auto w-full ${tab === "Plano" ? "max-w-[1180px]" : "max-w-[680px]"}`}>
            <div className={`border-b border-slate-200/80 pb-5 dark:border-white/10 ${tab === "Plano" ? "text-center" : ""}`}>
              <h1 className="text-[27px] font-semibold leading-[1.2] tracking-[-0.035em] sm:text-[30px]">{tab}</h1>
              <p className="mt-2 text-[14px] leading-5 text-slate-600 dark:text-zinc-400">{tab === "Plano" ? "Compare os planos da Velo e escolha o nível ideal para sua operação." : subtitulo}</p>
            </div>
            {tab === "Perfil" && <ProfileTab />}
            {tab === "Minhas Lojas" && <StoresTab />}
            {tab === "Integrações" && <IntegrationsTab />}
            {tab === "Plano" && <PlanTab />}
            {tab === "Uso" && <UsoDaConta />}
            {tab === "Notificações" && (
              <div className="pt-6">
                <PreferenciasDeNotificacao />
              </div>
            )}
            {tab === "Segurança" && <SecurityTab />}
            {tab === "Suporte" && (
              <div className="pt-6">
                <SupportTab />
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

/* ──── shared field styles ──── */
const secondaryBtn =
  "inline-flex items-center justify-center px-5 py-2.5 rounded-full border border-black text-[14px] font-medium text-black bg-transparent hover:bg-black hover:text-white transition-colors dark:border-white dark:text-white dark:hover:bg-white dark:hover:text-black";

/* ──── mockup profile: underline fields + solid/outline buttons ──── */
const saveBtn =
  "inline-flex items-center justify-center rounded-[6px] bg-[#2563EB] px-6 py-2 text-[13px] font-medium text-white transition hover:bg-[#1D4ED8] dark:bg-[#2563EB] dark:text-white dark:hover:bg-[#1D4ED8]";
const cancelBtn =
  "inline-flex items-center justify-center rounded-[6px] border border-[#DFDFDF] bg-white px-6 py-2 text-[13px] font-medium text-[#111113] transition hover:border-[#111113] dark:border-white/20 dark:bg-transparent dark:text-white dark:hover:border-white";

/* ──── enterprise settings: linhas de duas colunas + input com borda ──── */
const enterpriseInput =
  "w-full h-[38px] rounded-[9px] border border-[#E6E6E6] bg-white px-3 text-[13px] text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.03)] placeholder:text-[#B5B5B5] outline-none transition focus:border-[#2563EB] dark:border-white/15 dark:bg-transparent dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-[#60A5FA]";
const inputLabel = "mb-1.5 block text-[12px] font-medium tracking-[-0.005em] text-[#4A4A4A] dark:text-zinc-400";
const photoUploadBtn =
  "inline-flex items-center justify-center rounded-[9px] bg-[#2563EB] px-3.5 py-[7px] text-[12.5px] font-medium text-white transition hover:bg-[#1D4ED8] dark:bg-[#2563EB] dark:text-white dark:hover:bg-[#1D4ED8]";
const photoRemoveBtn =
  "inline-flex items-center justify-center rounded-[9px] border border-[#E6E6E6] bg-white px-3.5 py-[7px] text-[12.5px] font-medium text-[#111113] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition hover:border-[#111113] dark:border-white/20 dark:bg-transparent dark:text-white dark:hover:border-white";

/* Linha no modelo da referência: ícone de linha, título, descrição em cinza e o
   controle à direita (no celular, o controle desce para baixo do texto). */
const Linha = ({
  Icone,
  titulo,
  texto,
  children,
  abaixo,
  perigo = false,
  larguraDoControle = "lg:w-[250px]",
}: {
  Icone: typeof UserIcon;
  titulo: string;
  texto: React.ReactNode;
  children?: React.ReactNode;
  abaixo?: React.ReactNode;
  perigo?: boolean;
  larguraDoControle?: string;
}) => (
  <div className="border-b border-slate-100 py-4 dark:border-white/10">
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-5">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Icone
          size={20}
          strokeWidth={1.6}
          aria-hidden="true"
          className={`mt-0.5 shrink-0 ${perigo ? "text-[#DC2626]" : "text-[#3F3F46] dark:text-zinc-300"}`}
        />
        <span className="min-w-0">
          <span className="block text-[14.5px] font-medium text-[#18181B] dark:text-white">{titulo}</span>
          <span className="mt-0.5 block text-[13.5px] leading-[20px] text-[#71717A] dark:text-zinc-400">{texto}</span>
        </span>
      </div>
      {children ? <div className={`w-full pl-8 lg:shrink-0 lg:pl-0 ${larguraDoControle}`}>{children}</div> : null}
    </div>
    {abaixo ? <div className="mt-4 pl-8">{abaixo}</div> : null}
  </div>
);

const FieldRow = ({
  Icone,
  label,
  desc,
  children,
}: {
  Icone: typeof UserIcon;
  label: string;
  desc: string;
  children: React.ReactNode;
}) => (
  <Linha Icone={Icone} titulo={label} texto={desc}>
    {children}
  </Linha>
);

/* Selo do plano exibido ao lado do nome. Assinantes ganham o selo colorido do
   plano; quem não tem assinatura vê apenas o texto "Gratuito". */
const PLAN_BADGE: Record<string, { label: string; className: string }> = {
  go: {
    label: "Go",
    className:
      "border-white/85 bg-gradient-to-br from-[#fbfbfa] via-[#ececea] to-[#c8c8c4] text-[#383835] shadow-[inset_0_1px_0_rgba(255,255,255,0.95)]",
  },
  base: {
    label: "Base",
    className:
      "border-white/85 bg-gradient-to-br from-[#fbfbfa] via-[#ececea] to-[#c8c8c4] text-[#383835] shadow-[inset_0_1px_0_rgba(255,255,255,0.95)]",
  },
  pro: {
    label: "Pro",
    className:
      "border-white/75 bg-gradient-to-br from-[#9287ff] via-[#6953ef] to-[#4925df] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38)]",
  },
  business: {
    label: "Business",
    className:
      "border-white/70 bg-gradient-to-br from-[#313131] via-[#181818] to-[#050505] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]",
  },
};

const PlanSeal = () => {
  const { plan, status, loading } = usePlan();
  if (loading) return null;

  const badge = status === "active" ? PLAN_BADGE[plan] : undefined;

  if (!badge) {
    return (
      <span className="text-[12px] font-medium text-[#9A9A9A] dark:text-zinc-400">Gratuito</span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-[3px] text-[11px] font-semibold leading-none ${badge.className}`}
    >
      <BadgeCheck size={11} strokeWidth={2.5} />
      {badge.label}
    </span>
  );
};

const AdminPanelStyleField = () => {
  const [selectedStyle, setSelectedStyle] = useState<AdminPanelStyle>(() => getAdminPanelStyle());
  const options: Array<{ label: "Old" | "Atual"; value: AdminPanelStyle }> = [
    { label: "Old", value: "old" },
    { label: "Atual", value: "current" },
  ];

  const handleStyleChange = (style: AdminPanelStyle) => {
    setSelectedStyle(style);
    setAdminPanelStyle(style);
  };

  return (
    <FieldRow Icone={DashboardSquare01Icon} label="Estilo de painel admin" desc="Controle reservado para administradores.">
      <div className="grid h-[38px] grid-cols-2 gap-1 rounded-[9px] border border-[#E6E6E6] bg-[#F7F7F7] p-1 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:border-white/15 dark:bg-white/5">
        {options.map((option) => {
          const active = selectedStyle === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => handleStyleChange(option.value)}
              className={`rounded-[6px] text-[12.5px] font-medium transition ${
                active
                  ? "bg-white text-[#111113] shadow-[0_1px_3px_rgba(0,0,0,0.08)] dark:bg-white dark:text-black"
                  : "text-[#8A8A8A] hover:text-[#111113] dark:text-zinc-500 dark:hover:text-white"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </FieldRow>
  );
};

const SandboxField = ({ accountKey }: { accountKey?: string | null }) => {
  const [enabled, setEnabled] = useSandboxMode(accountKey);
  const options = [
    { label: "Desligada", value: false },
    { label: "Ligada", value: true },
  ];

  return (
    <FieldRow
      Icone={Chemistry01Icon}
      label="Sandbox"
      desc="Controle reservado para esta conta admin testar assinatura sem pagamento e reembolso fora do prazo."
    >
      <div className="space-y-2">
        <div className="grid h-[38px] grid-cols-2 gap-1 rounded-[9px] border border-[#E6E6E6] bg-[#F7F7F7] p-1 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:border-white/15 dark:bg-white/5">
          {options.map((option) => {
            const active = enabled === option.value;
            return (
              <button
                key={option.label}
                type="button"
                aria-pressed={active}
                onClick={() => setEnabled(option.value)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-[6px] text-[12.5px] font-medium transition ${
                  active
                    ? option.value
                      ? "bg-[#2563EB] text-white shadow-[0_2px_8px_rgba(37,99,235,0.25)]"
                      : "bg-white text-[#111113] shadow-[0_1px_3px_rgba(0,0,0,0.08)] dark:bg-white dark:text-black"
                    : "text-[#8A8A8A] hover:text-[#111113] dark:text-zinc-500 dark:hover:text-white"
                }`}
              >
                {option.value && <FlaskConical size={13} />}
                {option.label}
              </button>
            );
          })}
        </div>
        <p className={`text-[11.5px] leading-[1.4] ${enabled ? "text-[#2563EB]" : "text-[#9A9A9A] dark:text-zinc-500"}`}>
          {enabled
            ? "Ligado só para esta conta. O checkout muda para ativação de teste e o reembolso aceita fora dos 7 dias."
            : "Desligado. Pagamentos e reembolsos seguem as regras normais."}
        </p>
      </div>
    </FieldRow>
  );
};

/* ══ Profile ════════════════════════════════════════════ */
const ProfileTab = () => {
  const { nome, foto, setNome, setFoto } = useProfile();
  const { user, role } = useAuth();
  const [nomeEditado, setNomeEditado] = useState(nome);
  const [telefone, setTelefone] = useState("");
  const [telefoneOriginal, setTelefoneOriginal] = useState("");
  const [cpfCnpj, setCpfCnpj] = useState("");
  const [fotoPreview, setFotoPreview] = useState<string | null>(foto);
  const [fotoFile, setFotoFile] = useState<string | null>(null);
  const [fotoRemovida, setFotoRemovida] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 900_000) {
      veloToast.error("Escolha uma imagem menor que 900 KB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || "");
      setFotoPreview(url);
      setFotoFile(url);
      setFotoRemovida(false);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoverFoto = () => {
    setFotoPreview(null);
    setFotoFile(null);
    setFotoRemovida(true);
    if (inputRef.current) inputRef.current.value = "";
  };

  useEffect(() => {
    if (!user?.id) return;
    supabase
      .from("profiles")
      .select("whatsapp")
      .eq("user_id", user.id)
      .single()
      .then(({ data }) => {
        if (data?.whatsapp) {
          setTelefone(data.whatsapp);
          setTelefoneOriginal(data.whatsapp);
        }
      });
  }, [user?.id]);

  const handleCancelar = () => {
    setNomeEditado(nome);
    setTelefone(telefoneOriginal);
    setFotoPreview(foto);
    setFotoFile(null);
    setFotoRemovida(false);
  };

  const handleSalvar = async () => {
    const toastId = veloToast.loading("Salvando configurações...");
    try {
      if (user?.id) {
        const profilePayload = {
          display_name: nomeEditado,
          whatsapp: telefone,
          ...(fotoRemovida ? { avatar_url: null } : fotoFile ? { avatar_url: fotoFile } : {}),
        };

        const { data: updated, error } = await supabase
          .from("profiles")
          .update(profilePayload)
          .eq("user_id", user.id)
          .select("user_id");

        if (error) throw error;

        if (!updated || updated.length === 0) {
          const { error: insertError } = await supabase.from("profiles").insert({
            user_id: user.id,
            ...profilePayload,
          });

          if (insertError) throw insertError;
        }
      }

      setNome(nomeEditado);
      if (fotoRemovida) setFoto("");
      else if (fotoFile) setFoto(fotoFile);
      setFotoRemovida(false);
      setFotoFile(null);
      veloToast.success("Configurações salvas com sucesso.", { id: toastId });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível salvar as configurações.";
      veloToast.error(message, { id: toastId });
    }
  };

  const avatarSrc = fotoRemovida ? null : (fotoPreview ?? foto);
  // Fallback de iniciais quando não há foto (evita imagem padrão externa quebrada).
  const iniciais = (nome || user?.email || "U")
    .split(/[\s@]/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  const metadataRole =
    (user?.app_metadata?.role as string | undefined) ??
    (user?.user_metadata?.role as string | undefined) ??
    null;
  const isAdmin = role === "admin" || metadataRole === "admin" || isAdminEmail(user?.email);
  const [sandboxEnabled] = useSandboxMode(user?.id ?? user?.email ?? null);
  const sandboxIdentityEnabled = isAdmin && sandboxEnabled;

  return (
    <div data-dashboard-tour="configuracoes-perfil">
      {/* Identidade: foto, nome com selo do plano e e-mail; ações da foto à direita. */}
      <div className="border-b border-[#F1F1F3] py-6 dark:border-white/10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full text-[16px] font-semibold ${
              sandboxIdentityEnabled
                ? "bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-blue-300"
                : "bg-[#2F2F2F] text-white dark:bg-white dark:text-black"
            }`}>
              {sandboxIdentityEnabled ? <FlaskConical size={21} /> : avatarSrc ? <img src={avatarSrc} alt="Foto de perfil" className="h-full w-full object-cover" /> : iniciais}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-[15.5px] font-semibold tracking-[-0.01em] text-[#18181B] dark:text-white">
                  {sandboxIdentityEnabled ? "Conta Sandbox" : nomeEditado || nome || (user?.email?.split("@")[0] ?? "Sua conta")}
                </p>
                {sandboxIdentityEnabled ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-[3px] text-[11px] font-semibold leading-none text-[#2563EB]">
                    <FlaskConical size={11} strokeWidth={2.5} />
                    Sandbox
                  </span>
                ) : (
                  <PlanSeal />
                )}
              </div>
              <p className="mt-0.5 truncate text-[13.5px] text-[#71717A] dark:text-zinc-400">
                {sandboxIdentityEnabled ? "sandbox@velo.test" : user?.email ?? ""}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-1.5 sm:items-end">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => inputRef.current?.click()} className={photoUploadBtn}>
                Enviar foto
              </button>
              <button type="button" onClick={handleRemoverFoto} className={photoRemoveBtn}>
                Remover
              </button>
            </div>
            <p className="text-[12px] text-[#A1A1AA] dark:text-zinc-500">Quadrada (1:1), até 900 KB.</p>
          </div>
        </div>

        {sandboxIdentityEnabled && (
          <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-3 text-[13px] leading-[1.45] text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200">
            Você está testando na Conta Sandbox. Seu nome, e-mail, plano real e cobranças reais não serão alterados.
          </div>
        )}

        <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFoto} />
      </div>

      <FieldRow Icone={UserIcon} label="Nome" desc="Como você aparece na sua conta e nas suas lojas.">
        <input
          aria-label="Nome completo"
          className={enterpriseInput}
          placeholder="Seu nome"
          value={nomeEditado}
          onChange={(e) => setNomeEditado(e.target.value)}
        />
      </FieldRow>

      <FieldRow Icone={Call02Icon} label="Telefone" desc="Usado para contato e recuperação da sua conta.">
        <input
          aria-label="Telefone"
          className={enterpriseInput}
          placeholder="(00) 00000-0000"
          value={telefone}
          onChange={(e) => setTelefone(e.target.value)}
        />
      </FieldRow>

      <FieldRow Icone={File01Icon} label="CPF/CNPJ" desc="Necessário para emissão de notas fiscais e repasses.">
        <input
          aria-label="CPF ou CNPJ"
          className={enterpriseInput}
          placeholder="000.000.000-00"
          value={cpfCnpj}
          onChange={(e) => setCpfCnpj(e.target.value)}
        />
      </FieldRow>

      <FieldRow Icone={Mail01Icon} label="E-mail" desc="Endereço de login. Para trocar, confirme pelo link enviado ao novo e-mail.">
        <TrocarEmailField />
      </FieldRow>

      {isAdmin && (
        <>
          <AdminPanelStyleField />
          <SandboxField accountKey={user?.id ?? user?.email ?? null} />
        </>
      )}

      {/* Ações */}
      <div className="mt-6 flex items-center justify-end gap-2.5">
        <button onClick={handleCancelar} className={cancelBtn}>Cancelar</button>
        <button onClick={handleSalvar} className={saveBtn}>Salvar alterações</button>
      </div>
    </div>
  );
};

/* ══ Stores ═════════════════════════════════════════════ */
const LegacyStoresTab = () => (
  <div className="space-y-4">
    <h2 className="text-[18px] font-semibold text-[#0A0A0A] dark:text-white mb-1">Minhas lojas</h2>
    <p className="text-[13px] text-[#737373] dark:text-zinc-400 mb-4">Gerencie as lojas conectadas à sua conta.</p>

    <div className="p-4 rounded-2xl border border-[#E5E5E5] dark:border-zinc-800 dark:bg-zinc-950 sm:p-5">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2.5">
          <p className="font-normal text-[#0A0A0A] dark:text-white">Velo</p>
          <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-black text-white font-semibold dark:bg-white dark:text-black">Ativa</span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-sm sm:gap-4">
        <div><p className="text-[#A3A3A3] dark:text-zinc-500 text-xs uppercase tracking-wider">Template</p><p className="font-medium text-[#0A0A0A] dark:text-white mt-0.5">Moderno</p></div>
        <div><p className="text-[#A3A3A3] dark:text-zinc-500 text-xs uppercase tracking-wider">Produtos</p><p className="font-medium text-[#0A0A0A] dark:text-white mt-0.5">8</p></div>
        <div><p className="text-[#A3A3A3] dark:text-zinc-500 text-xs uppercase tracking-wider">Vendas</p><p className="font-medium text-[#0A0A0A] dark:text-white mt-0.5">23</p></div>
      </div>
    </div>
    <button className={secondaryBtn}>+ Nova loja</button>
  </div>
);

/* ══ Integrations ════════════════════════════════════════ */
const formatProjectDate = (value: string) =>
  new Date(value).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });

/* Os projetos (lojas completas e páginas de venda) moram no Supabase, em
   user_projects. Antes esta aba lia uma lista do localStorage escrita pelo
   onboarding, então quem criava página com IA continuava vendo "nenhuma loja". */
const StoresTab = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [projects, setProjects] = useState<UserProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) {
      setProjects([]);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setErro(null);

    void (async () => {
      try {
        const data = await fetchUserProjects();
        if (!active) return;
        setProjects(
          [...data].sort(
            (a, b) => new Date(b.last_edited_at).getTime() - new Date(a.last_edited_at).getTime(),
          ),
        );
      } catch (error) {
        console.error("Falha ao carregar projetos:", error);
        if (active) setErro("Não foi possível carregar suas lojas agora.");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [user?.id]);

  return (
    <div className="pt-6">
      <Cartao
        titulo="Seus projetos"
        acao={
          <button
            type="button"
            onClick={() => navigate("/dashboard/minha-loja")}
            className="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-[#E4E4E7] bg-white px-3 text-[13px] font-medium text-[#18181B] transition-colors hover:bg-[#F7F7F8] dark:border-white/15 dark:bg-transparent dark:text-white"
          >
            <Plus size={14} aria-hidden="true" />
            Novo projeto
          </button>
        }
      >
        {loading ? (
          <div className="flex items-center gap-2 px-5 py-8 text-[13.5px] text-[#A1A1AA]">
            <Loader2 size={14} className="animate-spin" />
            Carregando suas lojas...
          </div>
        ) : erro ? (
          <p className="px-5 py-6 text-[13.5px] text-[#B42318] dark:text-red-300">{erro}</p>
        ) : projects.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-[14px] font-medium text-[#18181B] dark:text-white">Nenhuma loja criada ainda.</p>
            <p className="mt-1 text-[13px] text-[#71717A] dark:text-zinc-400">
              Crie uma loja completa ou uma página de venda com IA para ela aparecer aqui.
            </p>
          </div>
        ) : (
          <ul>
            {projects.map((project) => {
              const isLoja = project.tipo_projeto === "loja_completa";
              const publicado = project.status === "publicado";
              return (
                <li key={project.id} className="border-b border-[#F1F1F3] last:border-b-0 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/minha-loja/editor/${project.id}`, {
                        state: { projectId: project.id, sourceId: project.source_id },
                      })
                    }
                    className="flex w-full items-center gap-3.5 px-5 py-3.5 text-left transition-colors hover:bg-[#FAFAFA] dark:hover:bg-white/5"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[#F4F4F5] text-[#52525B] dark:bg-white/5 dark:text-zinc-300">
                      {isLoja ? <Store size={16} /> : <Sparkles size={16} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-[#18181B] dark:text-white">
                        {project.nome || (isLoja ? "Minha loja" : "Página de venda")}
                      </span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-[#A1A1AA] dark:text-zinc-500">
                        {isLoja ? "Loja completa" : "Página de venda"} · editada em {formatProjectDate(project.last_edited_at)}
                      </span>
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${
                        publicado
                          ? "bg-[#ECFDF3] text-[#15803D] dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-[#F4F4F5] text-[#52525B] dark:bg-white/10 dark:text-zinc-300"
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {publicado ? "Publicada" : "Rascunho"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>
    </div>
  );
};

/* Cartão com cabeçalho, como o "Project notifications" da referência. */
const Cartao = ({
  titulo,
  acao,
  children,
}: {
  titulo: string;
  acao?: React.ReactNode;
  children: React.ReactNode;
}) => (
  <section className="overflow-hidden rounded-[14px] border border-[#E4E4E7] bg-white dark:border-white/10 dark:bg-transparent">
    <div className="flex items-center justify-between gap-3 border-b border-[#F1F1F3] px-5 py-4 dark:border-white/10">
      <h2 className="text-[15px] font-semibold text-[#18181B] dark:text-white">{titulo}</h2>
      {acao}
    </div>
    {children}
  </section>
);

const IntegrationsTab = () => {
  const { user, role } = useAuth();
  const isAdmin = role === "admin" || isAdminEmail(user?.email);
  // Mesma regra da página própria de Integrações (`/dashboard/conexoes`).
  const {
    integrations,
    handleConnect,
    handleDisconnect,
    upgradeModalOpen,
    setUpgradeModalOpen,
    marketplaceUpgradeTargetPlan,
    marketplaceUpgradeBenefits,
  } = useIntegracoesMarketplace();

  const mlConnected = integrations.some((item) => item.platform === "mercadolivre" && item.connected);
  const mlAccount = useMlAccountInfo(!!user && mlConnected);

  return (
    <div className="space-y-6 pt-6">
      {isAdmin && (
        <div>
          <h3 className="mb-2 text-[13.5px] font-medium text-[#71717A] dark:text-zinc-400">Pagamentos</h3>
          <MercadoPagoIntegrationCard />
        </div>
      )}

      {isAdmin && (
        <div>
          <h3 className="mb-2 text-[13.5px] font-medium text-[#71717A] dark:text-zinc-400">Loja</h3>
          <ShopifyIntegrationCard />
        </div>
      )}

      <Cartao titulo="Marketplaces">
        <ul>
          {integrations.map((i) => (
            <li
              key={i.platform}
              title={i.comingSoon ? "Disponível em breve" : undefined}
              className="flex flex-col gap-3 border-b border-[#F1F1F3] px-5 py-4 last:border-b-0 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className={`flex min-w-0 items-center gap-3.5 ${i.comingSoon ? "opacity-60" : ""}`}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-[#EDEDEF] bg-white p-1 dark:border-white/10">
                  <PlatformLogo platform={i.label} size={30} />
                </span>
                <div className="min-w-0">
                  <span className="block truncate text-[14px] font-medium text-[#18181B] dark:text-white">{i.label}</span>
                  {i.platform === "mercadolivre" && i.connected && !i.loading ? (
                    <MlConnectedAccount info={mlAccount.data} loading={mlAccount.isLoading} failed={mlAccount.isError} />
                  ) : (
                    <span className="block text-[12.5px] text-[#A1A1AA] dark:text-zinc-500">
                      {i.comingSoon ? "Disponível em breve" : i.connected ? "Conectado" : "Não conectado"}
                    </span>
                  )}
                </div>
              </div>
              {i.loading ? (
                <Loader2 size={16} className="animate-spin text-[#A1A1AA]" />
              ) : i.comingSoon ? (
                <span className="w-fit rounded-full bg-[#F4F4F5] px-2.5 py-1 text-[11.5px] font-medium text-[#71717A] dark:bg-white/10 dark:text-zinc-400">
                  Em breve
                </span>
              ) : i.connected ? (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF3] px-2.5 py-1 text-[11.5px] font-medium text-[#15803D] dark:bg-emerald-500/15 dark:text-emerald-300">
                    <CheckCircle2 size={12} /> Conectado
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDisconnect(i.platform)}
                    className="h-8 rounded-[9px] border border-[#E4E4E7] bg-white px-3 text-[13px] font-medium text-[#18181B] transition-colors hover:bg-[#F7F7F8] dark:border-white/15 dark:bg-transparent dark:text-white"
                  >
                    Desconectar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => handleConnect(i.platform)}
                  className="h-8 w-fit rounded-[9px] bg-blue-600 px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-blue-700"
                >
                  Conectar
                </button>
              )}
            </li>
          ))}
        </ul>
      </Cartao>

      <p className="text-[12.5px] text-[#A1A1AA] dark:text-zinc-500">
        Mercado Livre é a única integração disponível agora. Shopee, Amazon e Shopify chegam em breve.
      </p>

      <UpgradeLimitModal
        open={upgradeModalOpen}
        onClose={() => setUpgradeModalOpen(false)}
        title="Limite de marketplaces atingido"
        message="Seu plano atual não permite conectar outro marketplace. Faça upgrade para liberar mais integrações."
        cta={marketplaceUpgradeTargetPlan === "business" ? "Upgrade Business" : "Desbloquear operação completa"}
        targetPlan={marketplaceUpgradeTargetPlan}
        benefits={marketplaceUpgradeBenefits}
      />
    </div>
  );
};

/* ══ Plan ════════════════════════════════════════════════ */
const PLAN_DATA = [
  { id: "base", name: "Base", description: "O essencial para começar a vender com organização.", popular: false,
    features: [
      { icon: Package, text: `Até ${PLAN_LIMITS.base.products} anúncios ativos e ${PLAN_LIMITS.base.productsPerMonth} publicações por mês` },
      { icon: Store, text: "1 marketplace conectado · publicação manual" },
      { icon: LayoutTemplate, text: `${PLAN_LIMITS.base.salesPages} página de vendas com IA · sem lojas` },
      { icon: Image, text: `${PLAN_LIMITS.base.aiImagesPerMonth} imagens com IA por mês` },
      { icon: MessageCircle, text: `${PLAN_LIMITS.base.aiCharacters} avatares · ${PLAN_LIMITS.base.atlasMessagesPerDay} mensagens/dia com o Tilo` },
      { icon: ChartNoAxesCombined, text: "Analytics básico e suporte por e-mail" },
    ] },
  { id: "pro", name: "Pro", description: "Mais automação e capacidade para sua operação crescer.", popular: true,
    features: [
      { icon: Package, text: `Até ${PLAN_LIMITS.pro.products} anúncios ativos e ${PLAN_LIMITS.pro.productsPerMonth} publicações por mês` },
      { icon: Store, text: `Até ${PLAN_LIMITS.pro.marketplaces} marketplaces · lote, variações e sincronização` },
      { icon: LayoutTemplate, text: `${PLAN_LIMITS.pro.salesPages} páginas de vendas e ${PLAN_LIMITS.pro.stores} lojas com IA` },
      { icon: Image, text: `${PLAN_LIMITS.pro.aiImagesPerMonth} imagens e ${PLAN_LIMITS.pro.aiVideosPerMonth} vídeos com IA por mês` },
      { icon: MessageCircle, text: `${PLAN_LIMITS.pro.aiCharacters} avatares · ${PLAN_LIMITS.pro.atlasMessagesPerDay} mensagens/dia com o Tilo` },
      { icon: ChartNoAxesCombined, text: "Analytics básico, relatórios avançados e suporte prioritário" },
    ] },
  { id: "business", name: "Business", description: "Escala, análise avançada e suporte dedicado.", popular: false,
    features: [
      { icon: Package, text: "Anúncios ativos e publicações ilimitados" },
      { icon: Store, text: "Marketplaces ilimitados · lote, variações e sincronização" },
      { icon: LayoutTemplate, text: "Páginas de vendas e lojas ilimitadas com IA" },
      { icon: Image, text: `${PLAN_LIMITS.business.aiImagesPerMonth} imagens e ${PLAN_LIMITS.business.aiVideosPerMonth} vídeos com IA por mês` },
      { icon: MessageCircle, text: `${PLAN_LIMITS.business.aiCharacters} avatares · ${PLAN_LIMITS.business.atlasMessagesPerDay} mensagens/dia com o Tilo` },
      { icon: ChartNoAxesCombined, text: "Analytics premium, relatórios avançados e acesso à API" },
    ] },
];

const PlanTab = () => {
  const upgradeModal = useUpgradeModal();
  const { plan, loading } = usePlan();
  const { user, role } = useAuth();
  const [sandboxEnabled] = useSandboxMode(user?.id ?? user?.email ?? null);
  const sandboxPlansEnabled = sandboxEnabled && (role === "admin" || isAdminEmail(user?.email));
  const normalizedPlan = plan === "go" ? "base" : plan;
  const openPlan = (planId: string) => {
    upgradeModal.open({ defaultPlan: planId === "business" ? "business" : planId === "base" ? "base" : "pro" });
  };

  return (
    <div className="pt-7 pb-8">
      <div className="grid items-stretch gap-4 lg:grid-cols-3 lg:gap-5">
        {PLAN_DATA.map((p) => {
          const isCurrent = p.id === normalizedPlan;
          const action = getPlanCardAction(normalizedPlan as "gratis" | "base" | "pro" | "business", p.id as "base" | "pro" | "business", { loading, sandbox: sandboxPlansEnabled });
          const price = VELO_PLAN_PRICES[p.id as "base" | "pro" | "business"].monthly;
          return (
            <article key={p.id} className={`relative flex min-h-[100%] flex-col rounded-[18px] border bg-white p-5 transition duration-150 hover:-translate-y-0.5 hover:border-slate-300 focus-within:ring-2 focus-within:ring-[#2563EB]/20 sm:p-6 dark:bg-[#151518] ${p.popular ? "border-[#2563EB] ring-1 ring-[#2563EB]/20" : "border-slate-200 dark:border-white/10"}`}>
              <div className="flex min-h-[30px] items-center justify-between gap-2">
                <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#18181B] dark:text-white">{p.name}</h2>
                <span className="flex items-center gap-1.5">
                  {isCurrent && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-medium text-slate-600 dark:bg-white/10 dark:text-zinc-300">Seu plano</span>}
                  {p.popular && <span className="rounded-full bg-[#EFF4FF] px-2.5 py-1 text-[10px] font-semibold text-[#1E3A8A]">Mais escolhido</span>}
                </span>
              </div>
              <p className="mt-2 min-h-[44px] text-[13px] leading-[21px] text-slate-600 dark:text-zinc-400">{p.description}</p>
              <div className="mt-5 flex items-baseline gap-1.5">
                <span className="text-[30px] font-semibold leading-none tracking-[-0.04em] text-[#171B24] dark:text-white">{formatPlanPriceBRL(price)}</span>
                <span className="text-[13px] text-slate-500 dark:text-zinc-400">/mês</span>
              </div>
              <button type="button" disabled={action.disabled} onClick={() => openPlan(p.id)} className={`mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-[10px] px-4 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 disabled:cursor-default ${sandboxPlansEnabled ? "bg-[#2563EB] text-white hover:bg-[#1D4ED8]" : action.disabled ? "border border-slate-200 bg-slate-50 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400" : "bg-[#2563EB] text-white hover:bg-[#1D4ED8] active:bg-[#1E40AF]"}`}>
                {action.label}
              </button>
              <ul className="mt-6 flex-1 space-y-3.5 border-t border-slate-100 pt-5 dark:border-white/10">
                {p.features.map(({ icon: Icon, text }) => (
                  <li key={text} className="flex items-start gap-2.5 text-[12.5px] leading-[19px] text-slate-700 dark:text-zinc-300">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" strokeWidth={1.7} aria-hidden="true" />
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </div>
      {!sandboxPlansEnabled && <div className="mx-auto mt-4 max-w-[660px] rounded-xl bg-slate-50 px-4 py-3 text-center dark:bg-white/[0.04]"><MonthlyRenewalNotice cycle="monthly" /></div>}
    </div>
  );
};

/* ══ Security ════════════════════════════════════════════ */
const SecurityTab = () => {
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);

  const handleExcluirConta = async () => {
    if (deleting) return;
    if (!window.confirm("Tem certeza? Essa ação não pode ser desfeita. Sua conta e todos os dados serão excluídos permanentemente.")) return;
    if (!window.confirm("Confirmação final: excluir sua conta agora?")) return;
    setDeleting(true);
    try {
      const { error } = await supabase.functions.invoke("delete-account", { body: {} });
      if (error) throw error;
      await supabase.auth.signOut();
      veloToast.success("Sua conta foi excluída.");
      navigate("/", { replace: true });
    } catch (e) {
      console.error("[delete-account] falha", e);
      veloToast.error("Não foi possível excluir a conta. Tente novamente.");
      setDeleting(false);
    }
  };

  return (
    <div>
      <Linha
        Icone={LockKeyIcon}
        titulo="Senha"
        texto="Use uma senha forte que você não usa em outros lugares."
        abaixo={<TrocarSenhaForm labelClass={inputLabel} inputClass={enterpriseInput} btnClass={saveBtn} />}
      />

      {/* Ainda não existe na Velo: aparece como "Em breve", sem chave falsa. */}
      <Linha
        Icone={Shield01Icon}
        titulo="Verificação em duas etapas"
        texto="Um código extra no login, além da senha."
        larguraDoControle="lg:w-auto"
      >
        <span className="inline-flex w-fit rounded-full bg-[#F4F4F5] px-2.5 py-1 text-[11.5px] font-medium text-[#71717A] dark:bg-white/10 dark:text-zinc-400">
          Em breve
        </span>
      </Linha>

      <Linha
        Icone={Delete02Icon}
        perigo
        titulo="Excluir conta"
        texto="Todos os seus dados são removidos para sempre. Esta ação não pode ser desfeita."
        larguraDoControle="lg:w-auto"
      >
        <button
          type="button"
          onClick={handleExcluirConta}
          disabled={deleting}
          className="inline-flex h-9 items-center gap-2 rounded-[9px] border border-[#FCA5A5] bg-white px-3.5 text-[13px] font-medium text-[#DC2626] transition-colors hover:bg-[#FEF2F2] disabled:opacity-60 dark:bg-transparent"
        >
          {deleting ? "Excluindo..." : "Excluir conta"}
        </button>
      </Linha>
    </div>
  );
};

export default SettingsPage;


function TrocarEmailField() {
  const { user } = useAuth();
  const [editando, setEditando] = useState(false);
  const [novo, setNovo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const pendente = (user as { new_email?: string } | null)?.new_email;

  const enviar = async () => {
    const email = novo.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { veloToast.error("Digite um e-mail válido."); return; }
    if (email === user?.email?.toLowerCase()) { veloToast.error("Esse já é o seu e-mail atual."); return; }
    setEnviando(true);
    const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: `${window.location.origin}/dashboard/configuracoes` });
    setEnviando(false);
    if (error) {
      const m = /already|registered|exists/i.test(error.message) ? "Esse e-mail já está em uso em outra conta." : "Não foi possível solicitar a troca. Tente novamente.";
      veloToast.error(m); return;
    }
    veloToast.success("Enviamos um link de confirmação para o novo e-mail (e um aviso para o atual). A troca só vale depois de confirmar.");
    setEditando(false); setNovo("");
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input readOnly value={user?.email ?? ""} className="w-full rounded-md border border-black/10 bg-transparent px-3 py-2 text-[14px] text-[#8A8A8A] dark:border-white/10 dark:text-zinc-400" />
        {!editando && (
          <button type="button" onClick={() => setEditando(true)} className="shrink-0 rounded-md border border-black/10 px-3 text-[13px] font-medium dark:border-white/10">Alterar</button>
        )}
      </div>
      {pendente && <p className="text-[12px] text-[#737373]">Aguardando confirmação de {pendente}.</p>}
      {editando && (
        <div className="flex gap-2">
          <input type="email" autoFocus placeholder="novo@email.com" value={novo} onChange={(e) => setNovo(e.target.value)} className="w-full rounded-md border border-black/10 bg-transparent px-3 py-2 text-[14px] dark:border-white/10" />
          <button type="button" disabled={enviando} onClick={enviar} className="shrink-0 rounded-md bg-[#171717] px-3 text-[13px] font-medium text-white disabled:opacity-60 dark:bg-white dark:text-black">
            {enviando ? <Loader2 size={14} className="animate-spin" /> : "Enviar"}
          </button>
          <button type="button" onClick={() => { setEditando(false); setNovo(""); }} className="shrink-0 px-2 text-[13px] text-[#737373]">Cancelar</button>
        </div>
      )}
    </div>
  );
}

function TrocarSenhaForm({ labelClass, inputClass, btnClass }: { labelClass: string; inputClass: string; btnClass: string }) {
  const { user } = useAuth();
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [conf, setConf] = useState("");
  const [salvando, setSalvando] = useState(false);
  const soGoogle = !(user?.identities ?? []).some((i) => i.provider === "email");

  const salvar = async () => {
    if (!user?.email) return;
    if (!soGoogle && !atual) { veloToast.error("Digite sua senha atual."); return; }
    if (nova.length < 8) { veloToast.error("A nova senha precisa ter pelo menos 8 caracteres."); return; }
    if (nova !== conf) { veloToast.error("A confirmação não confere com a nova senha."); return; }
    if (!soGoogle && nova === atual) { veloToast.error("A nova senha deve ser diferente da atual."); return; }
    setSalvando(true);
    const t = veloToast.loading("Atualizando senha...");
    try {
      if (!soGoogle) {
        const { error: e1 } = await supabase.auth.signInWithPassword({ email: user.email, password: atual });
        if (e1) { veloToast.error("Senha atual incorreta.", { id: t }); return; }
      }
      const { error } = await supabase.auth.updateUser({ password: nova });
      if (error) {
        const m = /pwned|leak|compromised|weak/i.test(error.message)
          ? "Essa senha é muito comum ou já apareceu em vazamentos. Escolha outra."
          : /reauth|nonce/i.test(error.message)
            ? "Por segurança, use \"Esqueci minha senha\" no login para definir a senha."
            : "Não foi possível atualizar a senha. Tente novamente.";
        veloToast.error(m, { id: t }); return;
      }
      veloToast.success("Senha atualizada com sucesso.", { id: t });
      setAtual(""); setNova(""); setConf("");
    } finally { setSalvando(false); }
  };

  return (
    <>
      <div className="grid max-w-[360px] gap-4">
        {soGoogle ? (
          <p className="text-[13px] text-[#737373] dark:text-zinc-400">Você entra com o Google. Crie uma senha abaixo para também poder entrar com e-mail e senha.</p>
        ) : (
          <div><label className={labelClass}>Senha atual</label><input type="password" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} placeholder="••••••••" className={inputClass} /></div>
        )}
        <div><label className={labelClass}>Nova senha</label><input type="password" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} placeholder="Mínimo de 8 caracteres" className={inputClass} /></div>
        <div><label className={labelClass}>Confirmar nova senha</label><input type="password" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} placeholder="••••••••" className={inputClass} /></div>
      </div>
      <div className="mt-5">
        <button type="button" disabled={salvando} onClick={salvar} className={`${btnClass} disabled:opacity-60`}>{salvando ? "Salvando..." : "Salvar"}</button>
      </div>
    </>
  );
}
