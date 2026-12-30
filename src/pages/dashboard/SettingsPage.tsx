/* Conteúdo das Configurações. Desde 30/11/2026 ele aparece dentro do modal com
   moldura (`src/components/configuracoes/ConfiguracoesEmModal.tsx`), que cuida
   do título, da navegação e de fechar. Visual: cartões brancos de campo,
   avisos cinza e botão preto (`CamposDasConfiguracoes.tsx`). Só dados reais. */
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FlaskConical,
  Loader2,
} from "lucide-react";
import {
  Alert02Icon,
  ArrowRight01Icon,
  Chemistry01Icon,
  LockKeyIcon,
  PlusSignIcon,
  Shield01Icon,
  SparklesIcon,
  Store01Icon,
} from "hugeicons-react";
import { useProfile } from "@/lib/profileContext";
import { useAuth } from "@/contexts/AuthContext";
import { isAdminEmail } from "@/lib/adminAccess";
import { supabase } from "@/integrations/supabase/client";
import PlatformLogo from "@/components/dashboard/PlatformLogo";
import { usePlan } from "@/hooks/usePlan";
import { CardsDosPlanos } from "@/components/planos/CardsDosPlanos";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import SupportTab from "@/components/dashboard/SupportTab";
import UsoDaConta from "@/components/dashboard/UsoDaConta";
import UpgradeLimitModal from "@/components/UpgradeLimitModal";
import { fetchUserProjects, type UserProject } from "@/lib/userProjects";
import { veloToast } from "@/components/ui/velo-toast";
import { loadAdminPanelStyle, saveAdminPanelStyle, type AdminPanelStyle } from "@/lib/adminPanelStyle";
import { useSandboxMode } from "@/lib/sandboxMode";
import MercadoPagoIntegrationCard from "@/components/dashboard/MercadoPagoIntegrationCard";
import ShopifyIntegrationCard from "@/components/dashboard/ShopifyIntegrationCard";
import { MlConnectedAccount, useMlAccountInfo } from "@/components/dashboard/MlConnectedAccount";
import { useIntegracoesMarketplace } from "@/hooks/useIntegracoesMarketplace";
import { PreferenciasDeNotificacao } from "@/pages/dashboard/NotificacoesPage";
import type { AbaDasConfiguracoes } from "@/lib/abasDasConfiguracoes";
import {
  Aviso,
  BotaoLapis,
  CampoCurto,
  CampoEmLinha,
  CampoTexto,
  Etiqueta,
  Nota,
  RodapeDeAcoes,
  TituloDaSecao,
  botaoClaro,
  botaoPequeno,
  botaoPreto,
  cartaoBranco,
  entradaCurta,
  estiloDaSerifa,
} from "@/components/configuracoes/CamposDasConfiguracoes";

const ConteudoDasConfiguracoes = ({ aba }: { aba: AbaDasConfiguracoes }) => {
  switch (aba) {
    case "Perfil":
      return <ProfileTab />;
    case "Minhas Lojas":
      return <StoresTab />;
    case "Integrações":
      return <IntegrationsTab />;
    case "Plano":
      return <PlanTab />;
    case "Uso":
      return (
        <div className={`${cartaoBranco} px-5 pb-3 sm:px-7`}>
          <UsoDaConta />
        </div>
      );
    case "Notificações":
      return (
        <div className={`${cartaoBranco} px-5 py-5 sm:px-7`}>
          <PreferenciasDeNotificacao />
        </div>
      );
    case "Segurança":
      return <SecurityTab />;
    case "Suporte":
      // O suporte já vem em cartões próprios; outro cartão em volta pesava.
      return <SupportTab />;
  }
};

export default ConteudoDasConfiguracoes;

/* ──── conta: admin e sandbox ──── */
const useEhAdmin = () => {
  const { user, role } = useAuth();
  const papelNoCadastro =
    (user?.app_metadata?.role as string | undefined) ??
    (user?.user_metadata?.role as string | undefined) ??
    null;
  return role === "admin" || papelNoCadastro === "admin" || isAdminEmail(user?.email);
};

const NOME_DO_PLANO: Record<string, string> = { go: "Go", base: "Base", pro: "Pro", business: "Business" };

/* Seletor de duas opções (controles de admin), no tom preto do novo visual. */
const Alternador = <T extends string | boolean>({
  opcoes,
  valor,
  onChange,
}: {
  opcoes: { rotulo: string; valor: T }[];
  valor: T;
  onChange: (valor: T) => void;
}) => (
  <div className="grid h-9 w-full grid-cols-2 gap-1 rounded-[9px] border border-[#E6E6E3] bg-[#F4F4F2] p-1 sm:w-[220px] dark:border-white/10 dark:bg-white/5">
    {opcoes.map((opcao) => {
      const ativo = valor === opcao.valor;
      return (
        <button
          key={opcao.rotulo}
          type="button"
          aria-pressed={ativo}
          onClick={() => onChange(opcao.valor)}
          className={`rounded-[6px] text-[13px] font-medium transition ${
            ativo
              ? "bg-white text-[#141414] shadow-[0_1px_3px_rgba(0,0,0,0.08)] dark:bg-white dark:text-black"
              : "text-[#8A8A86] hover:text-[#141414] dark:text-zinc-500 dark:hover:text-white"
          }`}
        >
          {opcao.rotulo}
        </button>
      );
    })}
  </div>
);

const AdminPanelStyleField = () => {
  const { user } = useAuth();
  const userId = user?.id;
  // null = ainda lendo a escolha da conta: nenhum dos dois aparece marcado.
  const [estilo, setEstilo] = useState<AdminPanelStyle | null>(null);
  const salvando = useRef(false);
  useEffect(() => {
    if (!userId) return;
    let ativo = true;
    void loadAdminPanelStyle(userId).then((e) => {
      if (ativo) setEstilo(e);
    });
    return () => {
      ativo = false;
    };
  }, [userId]);
  const escolher = async (novo: AdminPanelStyle | null) => {
    if (!userId || !novo || novo === estilo || salvando.current) return;
    const antes = estilo;
    salvando.current = true;
    setEstilo(novo);
    try {
      await saveAdminPanelStyle(userId, novo);
      veloToast.success("Salvo na sua conta. Vale em qualquer aparelho.");
    } catch {
      setEstilo(antes);
      veloToast.error("Não foi possível salvar agora.");
    } finally {
      salvando.current = false;
    }
  };
  return (
    <CampoEmLinha rotulo="Painel admin">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span>Estilo do painel de administração.</span>
        <Alternador
          opcoes={[
            { rotulo: "Antigo", valor: "old" as AdminPanelStyle | null },
            { rotulo: "Atual", valor: "current" as AdminPanelStyle | null },
          ]}
          valor={estilo}
          onChange={(novo) => void escolher(novo)}
        />
      </div>
    </CampoEmLinha>
  );
};

const SandboxField = ({ accountKey }: { accountKey?: string | null }) => {
  const [ligado, setLigado] = useSandboxMode(accountKey);
  return (
    <CampoEmLinha rotulo="Sandbox">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span className={ligado ? "text-[#2563EB]" : ""}>
          {ligado
            ? "Ligado só nesta conta: checkout de teste e reembolso fora dos 7 dias."
            : "Desligado. Pagamentos e reembolsos seguem as regras normais."}
        </span>
        <Alternador
          opcoes={[
            { rotulo: "Desligada", valor: false },
            { rotulo: "Ligada", valor: true },
          ]}
          valor={ligado}
          onChange={setLigado}
        />
      </div>
    </CampoEmLinha>
  );
};

/* ══ Perfil ═════════════════════════════════════════════ */
const ProfileTab = () => {
  const { nome, foto, setNome, setFoto } = useProfile();
  const { user } = useAuth();
  const { plan, status, loading: carregandoPlano } = usePlan();
  const isAdmin = useEhAdmin();
  const [sandboxEnabled] = useSandboxMode(user?.id ?? user?.email ?? null);
  const sandbox = isAdmin && sandboxEnabled;
  const [nomeEditado, setNomeEditado] = useState(nome);
  const [telefone, setTelefone] = useState("");
  const [telefoneOriginal, setTelefoneOriginal] = useState("");
  const [fotoPreview, setFotoPreview] = useState<string | null>(foto);
  const [fotoFile, setFotoFile] = useState<string | null>(null);
  const [fotoRemovida, setFotoRemovida] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => setNomeEditado(nome), [nome]);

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

  const handleCancelar = () => {
    setNomeEditado(nome);
    setTelefone(telefoneOriginal);
    setFotoPreview(foto);
    setFotoFile(null);
    setFotoRemovida(false);
  };

  const handleSalvar = async () => {
    if (salvando) return;
    setSalvando(true);
    const toastId = veloToast.loading("Salvando alterações...");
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
          const { error: insertError } = await supabase.from("profiles").insert({ user_id: user.id, ...profilePayload });
          if (insertError) throw insertError;
        }
      }
      setNome(nomeEditado);
      if (fotoRemovida) setFoto("");
      else if (fotoFile) setFoto(fotoFile);
      setTelefoneOriginal(telefone);
      setFotoRemovida(false);
      setFotoFile(null);
      veloToast.success("Alterações salvas.", { id: toastId });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível salvar as alterações.";
      veloToast.error(message, { id: toastId });
    } finally {
      setSalvando(false);
    }
  };

  const alterado = nomeEditado !== nome || telefone !== telefoneOriginal || fotoFile !== null || fotoRemovida;
  const avatarSrc = fotoRemovida ? null : (fotoPreview ?? foto);
  const iniciais = (nome || user?.email || "U")
    .split(/[\s@]/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  const planoVisivel = sandbox
    ? "Sandbox"
    : carregandoPlano
      ? "…"
      : status === "active" && NOME_DO_PLANO[plan]
        ? NOME_DO_PLANO[plan]
        : "Sem plano ativo";
  const provedores = (user?.identities ?? []).map((item) => item.provider);
  const acesso = [
    provedores.includes("google") ? "Google" : null,
    provedores.includes("email") ? "E-mail e senha" : null,
  ].filter(Boolean).join(" e ") || "E-mail";
  const criadaEm = user?.created_at
    ? new Date(user.created_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

  return (
    <div data-dashboard-tour="configuracoes-perfil">
      <div className="space-y-2.5">
        {sandbox && (
          <Aviso Icone={Chemistry01Icon}>
            Você está testando na <strong>Conta Sandbox</strong>. Seu nome, e-mail, plano real e cobranças reais não serão alterados.
          </Aviso>
        )}

        <div className={`${cartaoBranco} flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7`}>
          <div className="flex min-w-0 items-center gap-3.5">
            <div className={`grid size-12 shrink-0 place-items-center overflow-hidden rounded-full text-[15px] font-semibold ${
              sandbox ? "bg-blue-50 text-[#2563EB] dark:bg-blue-500/10 dark:text-blue-300" : "bg-[#2F2F2F] text-white dark:bg-white dark:text-black"
            }`}>
              {sandbox ? <FlaskConical size={20} /> : avatarSrc ? <img src={avatarSrc} alt="Foto de perfil" className="size-full object-cover" /> : iniciais}
            </div>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-[#141414] dark:text-white">
                {sandbox ? "Conta Sandbox" : nomeEditado || nome || (user?.email?.split("@")[0] ?? "Sua conta")}
              </p>
              <p className="mt-0.5 truncate text-[13.5px] text-[#6B6B68] dark:text-zinc-400">
                {sandbox ? "sandbox@velo.test" : user?.email ?? ""}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => inputRef.current?.click()} className={botaoPequeno}>
              Enviar foto
            </button>
            {avatarSrc && (
              <button type="button" onClick={handleRemoverFoto} className={botaoPequeno}>
                Remover
              </button>
            )}
          </div>
          <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFoto} />
        </div>

        <CampoTexto rotulo="Nome" valor={nomeEditado} onChange={setNomeEditado} vazio="Seu nome" autoComplete="name" />
        <CampoTexto
          rotulo="Telefone"
          valor={telefone}
          onChange={setTelefone}
          tipo="tel"
          placeholder="(00) 00000-0000"
          autoComplete="tel"
        />
        <CampoEmail />

        <div className="grid gap-2.5 sm:grid-cols-3">
          <CampoCurto rotulo="Plano">{planoVisivel}</CampoCurto>
          <CampoCurto rotulo="Conta criada em">{criadaEm}</CampoCurto>
          <CampoCurto rotulo="Acesso">{acesso}</CampoCurto>
        </div>
      </div>

      <Nota className="mt-4">
        A foto deve ser quadrada (1:1) e ter até 900 KB. O telefone é usado para contato e recuperação da conta.
      </Nota>

      <RodapeDeAcoes>
        {alterado && (
          <button type="button" onClick={handleCancelar} className={botaoClaro}>
            Descartar
          </button>
        )}
        <button type="button" onClick={handleSalvar} disabled={!alterado || salvando} className={botaoPreto}>
          {salvando ? "Salvando..." : "Salvar alterações"}
        </button>
      </RodapeDeAcoes>

      {isAdmin && (
        <section className="mt-12">
          <TituloDaSecao className="mb-4">Administração</TituloDaSecao>
          <div className="space-y-2.5">
            <AdminPanelStyleField />
            <SandboxField accountKey={user?.id ?? user?.email ?? null} />
          </div>
        </section>
      )}
    </div>
  );
};

/* E-mail: valor em cinza; o lápis abre a troca (confirmada por link). */
function CampoEmail() {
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
      veloToast.error(m);
      return;
    }
    veloToast.success("Enviamos um link de confirmação para o novo e-mail (e um aviso para o atual). A troca só vale depois de confirmar.");
    setEditando(false);
    setNovo("");
  };

  return (
    <CampoEmLinha
      rotulo="E-mail"
      acao={editando ? undefined : <BotaoLapis rotulo="Trocar e-mail" onClick={() => setEditando(true)} />}
    >
      {editando ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="email"
            autoFocus
            aria-label="Novo e-mail"
            placeholder="novo@email.com"
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); void enviar(); }
              if (e.key === "Escape") { e.preventDefault(); setEditando(false); setNovo(""); }
            }}
            className="w-full min-w-0 rounded-[7px] border border-[#E2E2DF] bg-[#FAFAF9] px-2.5 py-1.5 text-[14px] text-[#141414] outline-none focus:border-[#2563EB] focus:bg-white dark:border-white/15 dark:bg-white/5 dark:text-white"
          />
          <div className="flex shrink-0 gap-1.5">
            <button type="button" disabled={enviando} onClick={enviar} className={`${botaoPequeno} !border-[#111111] !bg-[#111111] !text-white hover:!bg-[#2A2A2A]`}>
              {enviando ? <Loader2 size={14} className="animate-spin" /> : "Enviar link"}
            </button>
            <button type="button" onClick={() => { setEditando(false); setNovo(""); }} className={botaoPequeno}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <>
          <span className="block truncate">{user?.email ?? ""}</span>
          {pendente && <span className="mt-0.5 block text-[12.5px] text-[#2563EB]">Aguardando confirmação de {pendente}.</span>}
        </>
      )}
    </CampoEmLinha>
  );
}

/* ══ Minhas Lojas ═══════════════════════════════════════ */
const formatProjectDate = (value: string) =>
  new Date(value).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });

/* Os projetos (lojas completas e páginas de venda) moram no Supabase, em
   user_projects (RPC get_user_projects). */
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
        setProjects([...data].sort((a, b) => new Date(b.last_edited_at).getTime() - new Date(a.last_edited_at).getTime()));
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

  const novoProjeto = (
    <button type="button" onClick={() => navigate("/dashboard/minha-loja")} className={botaoPreto}>
      <PlusSignIcon size={16} strokeWidth={1.8} aria-hidden="true" />
      Novo projeto
    </button>
  );

  if (loading) {
    return (
      <div className={`${cartaoBranco} flex items-center gap-2 px-7 py-6 text-[14px] text-[#8A8A86]`}>
        <Loader2 size={15} className="animate-spin" />
        Carregando suas lojas...
      </div>
    );
  }

  if (erro) {
    return <Aviso Icone={Alert02Icon} tom="perigo">{erro} Tente abrir esta seção de novo em instantes.</Aviso>;
  }

  if (projects.length === 0) {
    return (
      <>
        <Aviso Icone={Store01Icon}>
          <strong>Nenhuma loja criada ainda.</strong> Crie uma loja completa ou uma página de venda com IA para ela aparecer aqui.
        </Aviso>
        <RodapeDeAcoes>{novoProjeto}</RodapeDeAcoes>
      </>
    );
  }

  return (
    <>
      <ul className="space-y-2.5">
        {projects.map((project) => {
          const isLoja = project.tipo_projeto === "loja_completa";
          const publicado = project.status === "publicado";
          return (
            <li key={project.id}>
              <button
                type="button"
                onClick={() =>
                  navigate(`/minha-loja/editor/${project.id}`, {
                    state: { projectId: project.id, sourceId: project.source_id },
                  })
                }
                className={`${cartaoBranco} flex w-full items-center gap-3.5 px-5 py-3.5 text-left transition-colors hover:border-[#D6D6D2] sm:px-7`}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-[9px] border border-[#E6E6E3] bg-[#F6F6F4] text-[#3A3A37] dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
                  {isLoja ? <Store01Icon size={17} strokeWidth={1.5} /> : <SparklesIcon size={17} strokeWidth={1.5} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-[#141414] dark:text-white">
                    {project.nome || (isLoja ? "Minha loja" : "Página de venda")}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-[#7A7A76] dark:text-zinc-500">
                    {isLoja ? "Loja completa" : "Página de venda"} · editada em {formatProjectDate(project.last_edited_at)}
                  </span>
                </span>
                <Etiqueta tom={publicado ? "ok" : "neutro"}>
                  <span className="size-1.5 rounded-full bg-current" />
                  {publicado ? "Publicada" : "Rascunho"}
                </Etiqueta>
                <ArrowRight01Icon size={17} strokeWidth={1.6} aria-hidden="true" className="hidden shrink-0 text-[#8A8A86] sm:block" />
              </button>
            </li>
          );
        })}
      </ul>
      <Nota className="mt-4">Clique numa loja para abrir o editor, onde ela é configurada e publicada.</Nota>
      <RodapeDeAcoes>{novoProjeto}</RodapeDeAcoes>
    </>
  );
};

/* ══ Integrações ════════════════════════════════════════ */
const IntegrationsTab = () => {
  const { user } = useAuth();
  const isAdmin = useEhAdmin();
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
    <div>
      <ul className="space-y-2.5">
        {integrations.map((i) => (
          <li
            key={i.platform}
            title={i.comingSoon ? "Disponível em breve" : undefined}
            className={`${cartaoBranco} flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7`}
          >
            <div className={`flex min-w-0 items-center gap-3.5 ${i.comingSoon ? "opacity-60" : ""}`}>
              <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-[9px] border border-[#E6E6E3] bg-white p-1 dark:border-white/10">
                <PlatformLogo platform={i.label} size={28} />
              </span>
              <div className="min-w-0">
                <span className="block truncate text-[14px] font-semibold text-[#141414] dark:text-white">{i.label}</span>
                {i.platform === "mercadolivre" && i.connected && !i.loading ? (
                  <MlConnectedAccount info={mlAccount.data} loading={mlAccount.isLoading} failed={mlAccount.isError} />
                ) : (
                  <span className="block text-[13px] text-[#7A7A76] dark:text-zinc-500">
                    {i.comingSoon ? "Disponível em breve" : i.connected ? "Conectado" : "Não conectado"}
                  </span>
                )}
              </div>
            </div>
            {i.loading ? (
              <Loader2 size={16} className="animate-spin text-[#A8A8A4]" />
            ) : i.comingSoon ? (
              <Etiqueta>Em breve</Etiqueta>
            ) : i.connected ? (
              <div className="flex items-center gap-2">
                <Etiqueta tom="ok">Conectado</Etiqueta>
                <button type="button" onClick={() => handleDisconnect(i.platform)} className={botaoPequeno}>
                  Desconectar
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => handleConnect(i.platform)} className={`${botaoPreto} !h-8 w-fit !px-3.5 !text-[13px]`}>
                Conectar
              </button>
            )}
          </li>
        ))}
      </ul>

      <Nota className="mt-4">
        Mercado Livre é a única integração disponível agora. Shopee, Amazon e Shopify chegam em breve.
      </Nota>

      {isAdmin && (
        <section className="mt-12 space-y-6">
          <TituloDaSecao>Pagamentos e loja</TituloDaSecao>
          <MercadoPagoIntegrationCard />
          <ShopifyIntegrationCard />
        </section>
      )}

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

/* ══ Plano ══════════════════════════════════════════════ */
/* Cards no modelo da página "Seu plano" (pedido do dono, 30/11/2026). */
const PlanTab = () => {
  const { plan, status, loading } = usePlan();
  const upgradeModal = useUpgradeModal();
  const { user } = useAuth();
  const isAdmin = useEhAdmin();
  const [sandboxEnabled] = useSandboxMode(user?.id ?? user?.email ?? null);
  const sandboxPlansEnabled = sandboxEnabled && isAdmin;
  const planoAtual = sandboxPlansEnabled
    ? "Sandbox (compras sem cobrança)"
    : loading
      ? "…"
      : status === "active" && NOME_DO_PLANO[plan]
        ? NOME_DO_PLANO[plan]
        : "Sem plano ativo";

  return (
    <div>
      <CampoEmLinha
        rotulo="Plano atual"
        acao={
          <button
            type="button"
            className={botaoPequeno}
            onClick={() => upgradeModal.open({ origin: "configuracoes-plano" })}
          >
            Ver detalhes
          </button>
        }
      >
        {planoAtual}
      </CampoEmLinha>

      <div className="mt-4">
        <CardsDosPlanos sandbox={sandboxPlansEnabled} origem="configuracoes-plano" />
      </div>
    </div>
  );
};

/* ══ Segurança ══════════════════════════════════════════ */
const SecurityTab = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [deleting, setDeleting] = useState(false);
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [conf, setConf] = useState("");
  const [salvando, setSalvando] = useState(false);
  const soGoogle = !(user?.identities ?? []).some((i) => i.provider === "email");

  const salvarSenha = async () => {
    if (!user?.email || salvando) return;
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
        veloToast.error(m, { id: t });
        return;
      }
      veloToast.success("Senha atualizada com sucesso.", { id: t });
      setAtual(""); setNova(""); setConf("");
    } finally {
      setSalvando(false);
    }
  };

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

  const preenchido = (soGoogle || atual) && nova && conf;

  return (
    <div>
      <div className="grid gap-2.5 sm:grid-cols-3">
        <Aviso Icone={LockKeyIcon}>
          {soGoogle ? (
            <>Você entra com o <strong>Google</strong>. Crie uma senha abaixo para também entrar com e-mail e senha.</>
          ) : (
            <>Você entra com <strong>e-mail e senha</strong>. Para trocar a senha, confirme a atual.</>
          )}
        </Aviso>
        <Aviso Icone={Alert02Icon}>
          Use uma <strong>senha forte</strong>, com pelo menos 8 caracteres, que você não usa em outros lugares.
        </Aviso>
        <Aviso Icone={Shield01Icon}>
          <strong>Verificação em duas etapas</strong> chega em breve: um código extra no login, além da senha.
        </Aviso>
      </div>

      <form
        className="mt-10"
        onSubmit={(evento) => {
          evento.preventDefault();
          void salvarSenha();
        }}
      >
        <TituloDaSecao className="mb-4">Senha</TituloDaSecao>
        {/* Campo de usuário escondido: ajuda o gerenciador de senhas a ligar a senha à conta. */}
        <input type="email" autoComplete="username" value={user?.email ?? ""} readOnly hidden />
        <div className={`grid gap-2.5 ${soGoogle ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
          {!soGoogle && (
            <CampoCurto rotulo="Senha atual">
              <input type="password" aria-label="Senha atual" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} placeholder="••••••••" className={entradaCurta} />
            </CampoCurto>
          )}
          <CampoCurto rotulo="Nova senha">
            <input type="password" aria-label="Nova senha" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} placeholder="Mínimo de 8 caracteres" className={entradaCurta} />
          </CampoCurto>
          <CampoCurto rotulo="Confirmar">
            <input type="password" aria-label="Confirmar nova senha" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} placeholder="••••••••" className={entradaCurta} />
          </CampoCurto>
        </div>
        <Nota className="mt-4">Se não lembrar a senha atual, saia da conta e use "Esqueci minha senha" no login.</Nota>
        <RodapeDeAcoes>
          <button type="submit" disabled={!preenchido || salvando} className={botaoPreto}>
            {salvando ? "Salvando..." : "Salvar senha"}
          </button>
        </RodapeDeAcoes>
      </form>

      <section className="mt-12">
        <TituloDaSecao className="mb-4">Excluir conta</TituloDaSecao>
        <CampoEmLinha
          rotulo="Excluir conta"
          acao={
            <button
              type="button"
              onClick={handleExcluirConta}
              disabled={deleting}
              className="inline-flex h-8 shrink-0 items-center rounded-[8px] border border-[#FCA5A5] bg-white px-3 text-[13px] font-medium text-[#DC2626] transition-colors hover:bg-[#FEF2F2] disabled:opacity-60 dark:bg-transparent"
            >
              {deleting ? "Excluindo..." : "Excluir"}
            </button>
          }
        >
          Todos os seus dados são removidos para sempre. Não dá para desfazer.
        </CampoEmLinha>
      </section>
    </div>
  );
};
