import { useContext, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { CheckCircle2, Info, Loader2, Lock, XCircle, UserRound, RotateCcw } from "lucide-react";
import BotaoContatoCliente from "@/components/admin/BotaoContatoCliente";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell } from "@/components/admin/AdminShell";
import { AdminSandboxGrant } from "@/components/admin/AdminSandboxGrant";
import { useAdminPolling } from "@/components/admin/adminLayoutContext";
import { useAdminAba } from "@/lib/adminAbas";
import { AdminPageLoading } from "@/components/admin/AdminPageLoading";
import { AdminLayoutContext } from "@/components/admin/adminLayoutContext";
import { RefundReviewDialog, type RefundReviewAction } from "@/components/admin/RefundReviewDialog";

/** Recorte da assinatura que a tabela de reembolsos consulta. */
type RefundSubscription = {
  id: string;
  plan: string | null;
  created_at: string | null;
  amount: number | null;
  validapay_charge_id: string | null;
  payment_method: string | null;
  provider?: string | null;
};

/**
 * Pedido de teste: feito sobre uma assinatura sandbox (sem cobrança real), seja
 * pelo modo sandbox do admin, seja por uma assinatura de teste dada a outra
 * conta. Aparece com faixa listrada e selo TESTE; aprovar não chama a ValidaPay.
 */
const ehPedidoDeTeste = (r: { reason_details: string | null }, s: RefundSubscription | null | undefined) =>
  String(s?.provider ?? "").toLowerCase() === "sandbox" ||
  String(s?.payment_method ?? "").toLowerCase() === "sandbox" ||
  String(s?.validapay_charge_id ?? "").startsWith("sandbox_") ||
  /^\[(sandbox|teste)\]/i.test(r.reason_details ?? "");

// Cores em estilo inline: o tema escuro do admin (velo-admin-surface) sobrescreve as classes de fundo.
const FAIXA_TESTE = {
  backgroundImage: "repeating-linear-gradient(135deg, rgba(245,158,11,0.16) 0 12px, rgba(245,158,11,0.04) 12px 24px)",
};
const SELO_TESTE = { backgroundColor: "#F59E0B", color: "#1C1917" };
const BORDA_TESTE = { borderLeft: "4px solid #F59E0B" };

type RefundRow = {
  id: string;
  user_id: string;
  subscription_id: string | null;
  charge_id: string | null;
  reason: string;
  reason_details: string | null;
  status: string;
  refund_amount: number;
  requested_at: string;
  processed_at: string | null;
  provider_response: Record<string, unknown> | null;
  created_at: string;
  /** Colunas da migration 20261107120000 (ausentes antes dela). */
  admin_response?: string | null;
  source?: string | null;
};

type SubRow = {
  id: string;
  user_id: string;
  validapay_charge_id: string | null;
  payment_method: string | null;
  plan: string;
  status: string;
  amount: number | null;
  created_at: string;
  current_period_end: string | null;
};

type TabKey = "pending" | "processing" | "eligible" | "approved" | "rejected";
type UserProfile = { display_name: string | null; avatar_url: string | null; email: string | null; whatsapp?: string | null };

const REFUND_WINDOW_DAYS = 7;

const fmtDate = (s: string | null) =>
  s
    ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(s))
    : "—";
const fmtMoney = (n: number | null | undefined) =>
  n == null ? "—" : `R$ ${Number(n).toFixed(2).replace(".", ",")}`;
const fmtPaymentMethod = (value: string | null | undefined) => {
  const normalized = normalizeStatus(value);
  if (!normalized) return "—";
  if (normalized.includes("pix")) return "Pix";
  if (normalized.includes("card") || normalized.includes("cartao") || normalized.includes("cartão") || normalized.includes("credit")) {
    return "Cartão";
  }
  if (normalized.includes("boleto")) return "Boleto";
  if (normalized.includes("manual")) return "Manual";
  return value ?? "—";
};

const daysSince = (s: string) => Math.floor((Date.now() - new Date(s).getTime()) / (1000 * 60 * 60 * 24));
const normalizeStatus = (value: unknown) =>
  String(value ?? "")
    .trim()
    .toLowerCase();

const isGenericUserName = (value: string | null | undefined) => {
  const normalized = (value ?? "").trim().toLowerCase();
  return !normalized || normalized === "usuario" || normalized === "usuário";
};

const mergeUserProfile = (base: UserProfile | undefined, incoming: UserProfile | undefined): UserProfile | undefined => {
  if (!base) return incoming;
  if (!incoming) return base;
  return {
    display_name: isGenericUserName(base.display_name) ? incoming.display_name ?? base.display_name : base.display_name,
    avatar_url: base.avatar_url ?? incoming.avatar_url,
    email: base.email ?? incoming.email,
    whatsapp: base.whatsapp ?? incoming.whatsapp ?? null,
  };
};

const getProviderRefundStatus = (refund: RefundRow) => {
  const response = refund.provider_response;
  if (!response) return "";

  // O status consolidado (topo) é o que vale: ele já considera a confirmação
  // da cobrança estornada. O bloco aninhado é só o retorno bruto do provedor.
  const top = normalizeStatus(response.status);
  if (top) return top;

  const nested = response.provider_status_response;
  if (nested && typeof nested === "object" && "status" in nested) {
    return normalizeStatus((nested as Record<string, unknown>).status);
  }

  return "";
};

const isRefundInProgress = (refund: RefundRow) => {
  const status = normalizeStatus(refund.status);
  const providerStatus = getProviderRefundStatus(refund);

  if (["processing", "in_process", "in_progress", "em_processo"].includes(status)) return true;

  return (
    status === "processed" &&
    ["processing", "pending", "in_process", "in_progress", "created", "queued", "requested", "authorized"].includes(providerStatus)
  );
};

const isRefundCompleted = (refund: RefundRow) => {
  if (isRefundInProgress(refund)) return false;
  return ["approved", "processed", "refunded", "completed", "success", "confirmed"].includes(normalizeStatus(refund.status));
};

const fetchAllRefunds = async () => {
  const { data, error } = await supabase
    .from("refund_requests")
    .select("*")
    .order("requested_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data || []) as RefundRow[];
};

const fetchEligibleSubscriptions = async () => {
  const { data, error } = await supabase
    .from("subscriptions")
    .select("id,user_id,validapay_charge_id,payment_method,plan,status,amount,created_at,current_period_end")
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data || []) as SubRow[];
};

/** Dados pré-buscados valem 30s: passar o mouse de novo na aba não refaz a consulta. */
const PREFETCH_STALE_MS = 30_000;

/** Pré-busca usada pelo AdminLayout para a aba abrir já com os pedidos. */
export const prefetchAdminData = (queryClient: QueryClient) =>
  Promise.all([
    queryClient.prefetchQuery({ queryKey: ["admin-refunds-all"], queryFn: fetchAllRefunds , staleTime: PREFETCH_STALE_MS }),
    queryClient.prefetchQuery({ queryKey: ["admin-subs-eligible"], queryFn: fetchEligibleSubscriptions , staleTime: PREFETCH_STALE_MS }),
  ]);

const AdminRefundsPage = () => {
  const polling15s = useAdminPolling(15_000);
  const polling30s = useAdminPolling(30_000);
  const { user, loading } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useAdminAba<TabKey>(["pending", "processing", "eligible", "approved", "rejected"]);
  const [postCancelPreview, setPostCancelPreview] = useState<Array<Record<string, unknown>>>([]);

  const { data: profile, isLoading: loadingProfile } = useQuery({
    queryKey: ["admin-profile-refunds", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      if (!user) return null;
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle();
      return data;
    },
  });
  // dentro da moldura do admin a permissão já foi conferida pelo AdminRoute
  const verifiedAdmin = useContext(AdminLayoutContext);
  const isAdmin = verifiedAdmin || !!profile;

  const { data: allRefunds = [], isLoading: loadingRefunds } = useQuery({
    queryKey: ["admin-refunds-all"],
    enabled: isAdmin,
    queryFn: fetchAllRefunds,
    refetchInterval: polling15s,
  });

  const { data: activeSubs = [], isLoading: loadingSubs } = useQuery({
    queryKey: ["admin-subs-eligible"],
    enabled: isAdmin,
    queryFn: fetchEligibleSubscriptions,
    refetchInterval: polling30s,
  });

  const pending = useMemo(
    () =>
      allRefunds
        .filter((r) => r.status === "pending")
        .slice()
        .sort((a, b) => new Date(a.requested_at).getTime() - new Date(b.requested_at).getTime()),
    [allRefunds],
  );
  const approved = useMemo(
    () => allRefunds.filter(isRefundCompleted),
    [allRefunds],
  );
  const processing = useMemo(
    () => allRefunds.filter(isRefundInProgress),
    [allRefunds],
  );
  const rejected = useMemo(() => allRefunds.filter((r) => ["rejected", "denied"].includes(r.status)), [allRefunds]);

  const requestedUserIds = useMemo(() => new Set(allRefunds.map((r) => r.user_id)), [allRefunds]);
  const eligible = useMemo(
    () =>
      activeSubs.filter((s) => daysSince(s.created_at) <= REFUND_WINDOW_DAYS && !requestedUserIds.has(s.user_id)),
    [activeSubs, requestedUserIds],
  );

  const userIds = useMemo(
    () => Array.from(new Set([...allRefunds.map((r) => r.user_id), ...activeSubs.map((s) => s.user_id)])),
    [allRefunds, activeSubs],
  );
  const subIds = useMemo(
    () => Array.from(new Set(allRefunds.map((r) => r.subscription_id).filter(Boolean) as string[])),
    [allRefunds],
  );

  const { data: profiles = {} } = useQuery({
    queryKey: ["admin-refunds-profiles", userIds.join(",")],
    enabled: isAdmin && userIds.length > 0,
    queryFn: async () => {
      const map: Record<string, UserProfile> = {};
      // Evita exceder o tamanho máximo da URL ao consultar centenas de usuários.
      const CHUNK = 100;
      for (let i = 0; i < userIds.length; i += CHUNK) {
        const { data: directProfiles, error: directError } = await supabase
          .from("profiles")
          .select("user_id, display_name, avatar_url, email, whatsapp")
          .in("user_id", userIds.slice(i, i + CHUNK));

        if (directError) {
          console.error("[admin-refunds] falha ao carregar profiles direto", directError);
          continue;
        }

        (directProfiles || []).forEach((profile) => {
          map[profile.user_id] = {
            display_name: profile.display_name ?? null,
            avatar_url: profile.avatar_url ?? null,
            email: profile.email ?? null,
            whatsapp: profile.whatsapp ?? null,
          };
        });
      }

      const missingIds = userIds.filter((id) => !map[id]?.email || isGenericUserName(map[id]?.display_name));
      if (!missingIds.length) return map;

      const { data, error } = await supabase.functions.invoke("admin-list-profiles", {
        body: { user_ids: missingIds },
      });
      if (error) {
        console.error("[admin-refunds] falha ao carregar perfis", error);
        return map;
      }
      const functionProfiles = ((data as { profiles?: Record<string, UserProfile> })?.profiles ?? {}) as Record<string, UserProfile>;
      Object.entries(functionProfiles).forEach(([userId, profile]) => {
        map[userId] = mergeUserProfile(map[userId], profile) ?? {
          display_name: null,
          avatar_url: null,
          email: null,
        };
      });
      return map;
    },
  });



  const { data: subs = {} } = useQuery({
    queryKey: ["admin-refunds-subs", subIds.join(",")],
    enabled: isAdmin && subIds.length > 0,
    queryFn: async () => {
      const map: Record<string, RefundSubscription> = {};
      const CHUNK = 100;
      for (let i = 0; i < subIds.length; i += CHUNK) {
        const { data, error } = await supabase
          .from("subscriptions")
          .select("id, plan, created_at, amount, validapay_charge_id, payment_method, provider")
          .in("id", subIds.slice(i, i + CHUNK));
        if (error) {
          console.error("[admin-refunds] falha ao carregar assinaturas", error);
          continue;
        }
        (data || []).forEach((row) => {
          const sub = row as RefundSubscription;
          map[sub.id] = sub;
        });
      }
      return map;
    },
  });

  // Confere na ValidaPay os estornos "Em processo" e tira os já devolvidos.
  useQuery({
    queryKey: ["admin-refunds-reconcile"],
    enabled: isAdmin,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("validapay-refund-status", { body: {} });
      if (error) {
        console.error("[admin-refunds] falha ao conferir estornos", error);
        return null;
      }
      if ((data as { confirmados?: number; falhos?: number })?.confirmados || (data as { falhos?: number })?.falhos) {
        qc.invalidateQueries({ queryKey: ["admin-refunds-all"] });
      }
      return data;
    },
  });

  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<RefundRow | null>(null);
  const action = useMutation({
    mutationFn: async ({ id, kind, message }: { id: string; kind: RefundReviewAction; message?: string }) => {
      setBusyId(id);
      const { data, error } = await supabase.functions.invoke("admin-refund-action", {
        body: { refund_id: id, action: kind, message: message || undefined },
      });
      if (error || (data && data.error)) {
        // FunctionsHttpError: a mensagem útil vem no corpo da resposta.
        const ctx = (error as { context?: Response } | null)?.context;
        const body = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
        throw new Error((data && data.error) || body?.error || error?.message || "Falha");
      }
      return data;
    },
    onSuccess: (_d, vars) => {
      const done: Record<RefundReviewAction, string> = {
        approve: "Reembolso aprovado.",
        reject: "Reembolso recusado.",
        respond: "Resposta enviada ao cliente.",
        note: "Anotação salva.",
      };
      toast.success(done[vars.kind]);
      qc.invalidateQueries({ queryKey: ["admin-refunds-all"] });
      qc.invalidateQueries({ queryKey: ["admin-pending-counts"] });
    },
    onError: (e: unknown) => toast.error((e as Error)?.message || "Erro"),
    onSettled: () => setBusyId(null),
  });

  const { data: lifecycleIncidents = [] } = useQuery({
    queryKey: ["admin-post-cancel-incidents"], enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from("payment_incidents")
        .select("id,user_id,subscription_id,charge_id,amount,message,created_at,resolved,details")
        .eq("kind", "post_cancel_renewal").order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: cancellationRequests = [] } = useQuery({
    queryKey: ["admin-provider-cancellation-requests"], enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from("provider_cancellation_requests")
        .select("subscription_id,user_id,state,attempts,last_error,next_retry_at")
        .neq("state", "confirmed").order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
  // Explicit diagnosis only. Opening this screen never executes this scan.
  const postCancel = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("admin-refund-post-cancel", { body: { dry_run: true } });
      if (error || data?.error) throw new Error(data?.error || error?.message || "Falha");
      return data as { results: Array<Record<string, unknown>> };
    },
    onSuccess: (data) => { setPostCancelPreview(data.results); toast.success("Diagnóstico concluído. Nenhum estorno executado."); },
    onError: (e: unknown) => toast.error((e as Error)?.message || "Erro"),
  });

  if (loading || (loadingProfile && !verifiedAdmin)) {
    return <AdminPageLoading message="Carregando reembolsos..." />;
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black p-6 text-white">
        <div className="w-full max-w-md rounded-lg border border-white/10 bg-[#0A0A0A] p-8 text-center">
          <Lock size={24} className="mx-auto" strokeWidth={1.5} />
          <h1 className="mt-4 text-[20px] font-bold">Acesso restrito</h1>
        </div>
      </div>
    );
  }

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: "pending", label: "Pedidos recentes", count: pending.length },
    { key: "processing", label: "Em processo", count: processing.length },
    { key: "eligible", label: "Ativos elegíveis", count: eligible.length },
    { key: "approved", label: "Reembolsados", count: approved.length },
    { key: "rejected", label: "Recusados", count: rejected.length },
  ];

  return (
    <AdminShell
      active="refunds"
      userId={user.id}
      title="Reembolsos"
      subtitle="Contas ativas, pedidos recentes e histórico de reembolsos efetuados."
      actions={
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#8A8A8E]">
          <span className="flex items-center gap-2">
            <RotateCcw size={14} strokeWidth={1.5} />
            Janela de elegibilidade: {REFUND_WINDOW_DAYS} dias
          </span>
          <Button variant="outline" size="sm" disabled={postCancel.isPending} onClick={() => postCancel.mutate()}>
            {postCancel.isPending && <Loader2 className="animate-spin" />} Verificar cobranças após cancelamento
          </Button>
        </div>
      }
    >
      <div className="min-h-full bg-transparent text-[#171715]">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-6">
          <AdminSandboxGrant />
          <RevisaoRenovacoes
            profiles={profiles}
            linhas={[
              ...lifecycleIncidents.map((item): LinhaRevisao => ({
                key: `inc-${item.id}`,
                userId: item.user_id ?? null,
                rotulo: null,
                contrato: item.subscription_id ?? null,
                cobranca: item.charge_id ?? "ID não confirmado",
                valor: item.amount ?? null,
                data: item.created_at ?? null,
                tipo: "Renovação após cancelamento",
                situacao: item.resolved ? "Resolvido" : "Aguardando revisão",
                tom: item.resolved ? "ok" : "alerta",
                detalhe: item.resolved ? null : "Nenhum estorno automático",
              })),
              ...cancellationRequests.map((item): LinhaRevisao => ({
                key: `can-${item.subscription_id}`,
                userId: item.user_id,
                rotulo: null,
                contrato: item.subscription_id,
                cobranca: null,
                valor: null,
                data: null,
                tipo: "Cancelamento na ValidaPay",
                situacao: item.state === "failed" ? "Falha — suporte necessário" : "Aguardando confirmação",
                tom: item.state === "failed" ? "erro" : "alerta",
                detalhe: item.last_error ?? null,
              })),
              ...postCancelPreview.map((item, i): LinhaRevisao => ({
                key: `diag-${i}`,
                userId: null,
                rotulo: String(item.email ?? item.subscription_id ?? "—"),
                contrato: typeof item.subscription_id === "string" ? item.subscription_id : null,
                cobranca: String(item.target_charge ?? item.charge_id ?? "Não localizada"),
                valor: typeof item.target_amount === "number" ? item.target_amount : null,
                data: null,
                tipo: "Diagnóstico",
                situacao: item.skipped ? "Estorno já registrado" : "Somente leitura",
                tom: item.skipped ? "ok" : "neutro",
                detalhe: null,
              })),
            ]}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {tabs.map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  aria-pressed={active}
                  data-active={active}
                  className="admin-metric-card flex items-center justify-between px-4 py-3 text-left transition"
                >
                  <div className="flex items-center gap-3">
                    <span className="admin-metric-icon"><Info /></span>
                    <div>
                      <p className="text-[13px] font-semibold">{t.label}</p>
                      <p className={`text-[11px] ${active ? "text-[#475569]" : "text-[#8A8A8E]"}`}>
                        {t.count} {t.count === 1 ? "conta" : "contas"}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="border-t border-[#EFEFEB] pt-4">
            {loadingRefunds || loadingSubs ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" />
              </div>
            ) : tab === "eligible" ? (
              <EligibleTable rows={eligible} profiles={profiles} />
            ) : tab === "pending" ? (
              <RefundsTable
                rows={pending}
                profiles={profiles}
                subs={subs}
                variant="pending"
                busyId={busyId}
                onOpen={setReviewing}
              />
            ) : tab === "processing" ? (
              <>
                <p className="mb-3 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-[12px] text-blue-800">
                  Reembolsos em processo já foram enviados ao provedor e aguardam confirmação automática.
                </p>
                <RefundsTable rows={processing} profiles={profiles} subs={subs} variant="processing" onOpen={setReviewing} />
              </>
            ) : tab === "approved" ? (
              <RefundsTable rows={approved} profiles={profiles} subs={subs} variant="approved" onOpen={setReviewing} />
            ) : (
              <RefundsTable rows={rejected} profiles={profiles} subs={subs} variant="rejected" onOpen={setReviewing} />
            )}
          </div>
        </div>
      </div>
      {reviewing ? (
        <RefundReviewDialog
          key={reviewing.id}
          // Sempre a versão mais nova da linha (o polling atualiza a lista).
          row={allRefunds.find((r) => r.id === reviewing.id) ?? reviewing}
          teste={ehPedidoDeTeste(reviewing, reviewing.subscription_id ? subs[reviewing.subscription_id] : null)}
          customer={profiles[reviewing.user_id]?.display_name || profiles[reviewing.user_id]?.email || reviewing.user_id.slice(0, 8)}
          busy={busyId === reviewing.id}
          onClose={() => setReviewing(null)}
          onAction={(kind, message) => action.mutateAsync({ id: reviewing.id, kind, message })}
        />
      ) : null}
    </AdminShell>
  );
};

const UserCell = ({
  p,
  fallback,
  chargeId,
  userId,
  contrato,
}: {
  p?: UserProfile;
  fallback: string;
  chargeId?: string | null;
  /** Dono da linha: usado para abrir ticket no nome dele. */
  userId?: string | null;
  /** Quando informado, mostra o ID da assinatura no lugar do charge_id. */
  contrato?: string | null;
}) => {
  const email = p?.email?.trim() || null;
  const rawName = p?.display_name?.trim() || "";
  const displayName =
    rawName && !isGenericUserName(rawName)
      ? rawName
      : email?.split("@")[0] || "Usuário";

  return (
    <div className="flex items-center gap-3">
      {p?.avatar_url ? (
        <img src={p.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" />
      ) : (
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB]">
          <UserRound size={14} strokeWidth={1.5} />
        </div>
      )}
      <div className="min-w-0">
        <p className="truncate font-semibold text-[#171715]">{displayName}</p>
        <p className="truncate text-[11px] text-[#8A8A8E]">{email || fallback}</p>
        {contrato !== undefined ? (
          <p className="mt-0.5 max-w-[220px] truncate font-mono text-[10.5px] text-[#8A8A8E]" title={contrato ?? undefined}>
            assinatura: {contrato || "—"}
          </p>
        ) : (
          <p className="mt-0.5 max-w-[220px] truncate font-mono text-[10.5px] font-semibold text-[#2563EB]">
            charge_id: {chargeId?.trim() ? chargeId : "—"}
          </p>
        )}
        <BotaoContatoCliente clienteId={userId} nome={displayName} whatsapp={p?.whatsapp ?? null} />
      </div>
    </div>
  );
};

type TomRevisao = "ok" | "alerta" | "erro" | "neutro";
type LinhaRevisao = {
  key: string;
  userId: string | null;
  /** Texto do cliente quando não há user_id (linhas do diagnóstico). */
  rotulo: string | null;
  contrato: string | null;
  cobranca: string | null;
  valor: number | null;
  data: string | null;
  tipo: string;
  situacao: string;
  tom: TomRevisao;
  detalhe: string | null;
};

const TONS_REVISAO: Record<TomRevisao, string> = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-700",
  alerta: "border-amber-200 bg-amber-50 text-amber-700",
  erro: "border-red-200 bg-red-50 text-red-700",
  neutro: "border-slate-200 bg-slate-50 text-slate-700",
};

/** Renovações cobradas depois do cancelamento, cancelamentos pendentes na ValidaPay e o diagnóstico manual. */
const RevisaoRenovacoes = ({ linhas, profiles }: { linhas: LinhaRevisao[]; profiles: Record<string, UserProfile> }) => {
  if (linhas.length === 0) return null;
  const pendentes = linhas.filter((l) => l.tom === "alerta" || l.tom === "erro").length;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-semibold text-[#171715]">Renovações e cancelamentos em revisão</h2>
        {pendentes > 0 && (
          <span className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
            {pendentes} {pendentes === 1 ? "pendente" : "pendentes"}
          </span>
        )}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white shadow-sm">
        <table className="w-full min-w-[860px] text-left text-[13px]">
          <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-[#667085]">
            <tr>
              <th className="px-4 py-3 font-medium">Usuário</th>
              <th className="px-4 py-3 font-medium">Tipo</th>
              <th className="px-4 py-3 font-medium">Cobrança</th>
              <th className="px-4 py-3 font-medium">Valor</th>
              <th className="px-4 py-3 font-medium">Situação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F7]">
            {linhas.map((l) => (
              <tr key={l.key} className="align-top hover:bg-[#F8FAFC]">
                <td className="px-4 py-3">
                  {l.userId ? (
                    <UserCell userId={l.userId} p={profiles[l.userId]} fallback={l.userId.slice(0, 8)} contrato={l.contrato} />
                  ) : (
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#171715]">{l.rotulo}</p>
                      {l.contrato && <p className="max-w-[220px] truncate font-mono text-[10.5px] text-[#8A8A8E]">{l.contrato}</p>}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <p className="font-medium text-[#171715]">{l.tipo}</p>
                  {l.data && <p className="mt-0.5 text-[11px] text-[#8A8A8E]">{fmtDate(l.data)}</p>}
                </td>
                <td className="px-4 py-3">
                  {l.cobranca ? (
                    <span className="font-mono text-[11px] font-semibold text-[#2563EB]">{l.cobranca}</span>
                  ) : (
                    <span className="text-[#8A8A8E]">—</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-semibold text-[#171715]">{l.valor != null ? fmtMoney(l.valor) : "—"}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${TONS_REVISAO[l.tom]}`}>
                    {l.situacao}
                  </span>
                  {l.detalhe && <p className="mt-1 max-w-[260px] text-[11px] leading-4 text-[#8A8A8E]">{l.detalhe}</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

const EmptyRow = ({ text }: { text: string }) => (
  <div className="rounded-2xl border border-dashed border-[#D9DDE7] bg-[#F8FAFC] px-6 py-16 text-center text-[13px] text-[#667085]">{text}</div>
);

const PaymentMethodBadge = ({ value }: { value?: string | null }) => {
  const label = fmtPaymentMethod(value);
  const normalized = normalizeStatus(value);
  const className = normalized.includes("pix")
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : normalized.includes("card") || normalized.includes("cartao") || normalized.includes("cartão") || normalized.includes("credit")
      ? "border-blue-200 bg-blue-50 text-blue-700"
      : normalized.includes("manual")
        ? "border-slate-200 bg-slate-50 text-slate-700"
        : "border-[#E5E7EB] bg-white text-[#667085]";

  return (
    <span className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${className}`}>
      {label}
    </span>
  );
};

const EligibleTable = ({
  rows,
  profiles,
}: {
  rows: SubRow[];
  profiles: Record<string, UserProfile>;
}) => {
  if (rows.length === 0) return <EmptyRow text="Nenhuma conta ativa dentro da janela de reembolso." />;
  return (
    <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-sm">
      <table className="w-full text-[13px] text-left">
        <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-[#667085]">
          <tr>
            <th className="px-4 py-3 font-medium">Usuário</th>
            <th className="px-4 py-3 font-medium">Plano</th>
            <th className="px-4 py-3 font-medium">Forma de pagamento</th>
            <th className="px-4 py-3 font-medium">Valor pago</th>
            <th className="px-4 py-3 font-medium">Comprou em</th>
            <th className="px-4 py-3 font-medium">Dias restantes</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EEF2F7]">
          {rows.map((s) => {
            const daysLeft = Math.max(0, REFUND_WINDOW_DAYS - daysSince(s.created_at));
            return (
              <tr key={s.id} className="hover:bg-[#F8FAFC]">
                <td className="px-4 py-3">
                  <UserCell userId={s.user_id} p={profiles[s.user_id]} fallback={s.user_id.slice(0, 8)} chargeId={s.validapay_charge_id} />
                </td>
                <td className="px-4 py-3 font-semibold text-[#171715]">{s.plan || "—"}</td>
                <td className="px-4 py-3">
                  <PaymentMethodBadge value={s.payment_method} />
                </td>
                <td className="px-4 py-3 font-medium text-[#171715]">{fmtMoney(s.amount)}</td>
                <td className="px-4 py-3 text-[#8A8A8E]">{fmtDate(s.created_at)}</td>
                <td className="px-4 py-3">
                  <span className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
                    {daysLeft} {daysLeft === 1 ? "dia" : "dias"}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

const RefundsTable = ({
  rows,
  profiles,
  subs,
  variant,
  busyId,
  onOpen,
}: {
  rows: RefundRow[];
  profiles: Record<string, UserProfile>;
  subs: Record<string, RefundSubscription>;
  variant: "pending" | "processing" | "approved" | "rejected";
  busyId?: string | null;
  onOpen?: (row: RefundRow) => void;
}) => {
  if (rows.length === 0) {
    const t =
      variant === "pending"
        ? "Nenhum pedido de reembolso pendente."
        : variant === "processing"
          ? "Nenhum reembolso em processo."
        : variant === "approved"
          ? "Nenhum reembolso efetuado ainda."
          : "Nenhum pedido recusado.";
    return <EmptyRow text={t} />;
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white shadow-sm">
      <table className="w-full min-w-[1120px] text-left text-[13px]">
        <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-[#667085]">
          <tr>
            <th className="px-4 py-3 font-medium">Usuário</th>
            <th className="px-4 py-3 font-medium">Plano</th>
            <th className="px-4 py-3 font-medium">Forma de pagamento</th>
            <th className="px-4 py-3 font-medium">Pedido em</th>
            {variant === "pending" && <th className="px-4 py-3 font-medium">Aguardando</th>}
            <th className="px-4 py-3 font-medium">Assinatura ativa há</th>
            {variant !== "pending" && <th className="px-4 py-3 font-medium">Processado em</th>}
            <th className="px-4 py-3 font-medium">Motivo</th>
            <th className="px-4 py-3 font-medium">Valor</th>
            {variant === "pending" && <th className="px-4 py-3 font-medium text-right">Ações</th>}
            {variant !== "pending" && <th className="px-4 py-3 font-medium">Status</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EEF2F7]">
          {rows.map((r) => {
            const p = profiles[r.user_id];
            const s = r.subscription_id ? subs[r.subscription_id] : null;
            const busy = busyId === r.id;
            const waitingDays = daysSince(r.requested_at);
            const accountDays = s?.created_at ? daysSince(s.created_at) : null;
            const teste = ehPedidoDeTeste(r, s);
            // Pedido de teste não conta como atrasado: a faixa de teste tem prioridade.
            const overdue = !teste && variant === "pending" && waitingDays >= 2;
            const pastRefundWindow = accountDays != null && accountDays > 7;
            const statusTone =
              variant === "processing"
                ? "border-blue-200 bg-blue-50 text-blue-700"
                : variant === "approved"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-red-200 bg-red-50 text-red-700";
            const statusLabel =
              variant === "processing"
                ? "Em processo"
                : variant === "approved"
                  ? "Reembolsado"
                  : variant === "rejected"
                    ? "Recusado"
                    : r.status;
            return (
              <tr
                key={r.id}
                style={teste ? FAIXA_TESTE : undefined}
                className={`align-top transition ${teste ? "" : "hover:bg-[#F8FAFC]"} ${overdue ? "bg-red-50" : ""}`}
              >
                <td className={`px-4 py-4 ${overdue ? "border-l-4 border-l-red-500" : ""}`} style={teste ? BORDA_TESTE : undefined}>
                  {teste ? (
                    <span
                      title="Pedido feito sobre uma assinatura de teste (sandbox), sem cobrança real. Aprovar não chama a ValidaPay."
                      style={SELO_TESTE}
                      className="mb-2 inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                    >
                      Teste
                    </span>
                  ) : null}
                  <UserCell userId={r.user_id} p={p} fallback={r.user_id.slice(0, 8)} chargeId={r.charge_id ?? s?.validapay_charge_id ?? null} />
                </td>
                <td className="px-4 py-4 font-semibold text-[#171715]">{s?.plan || "—"}</td>
                <td className="px-4 py-4">
                  <PaymentMethodBadge value={s?.payment_method} />
                </td>
                <td className="px-4 py-4 text-[#667085]">{fmtDate(r.requested_at)}</td>
                {variant === "pending" && (
                  <td className="px-4 py-4">
                    <span
                      className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                        overdue ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-700"
                      }`}
                    >
                      {waitingDays === 0
                        ? "hoje"
                        : `há ${waitingDays} ${waitingDays === 1 ? "dia" : "dias"}`}
                    </span>
                  </td>
                )}
                <td className="px-4 py-4">
                  {accountDays == null ? (
                    <span className="text-[#8A8A8E]">—</span>
                  ) : (
                    <span
                      className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                        pastRefundWindow
                          ? "border-red-200 bg-red-50 text-red-700"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700"
                      }`}
                      title={pastRefundWindow ? "Fora da janela de 7 dias — reembolso não obrigatório" : "Dentro da janela de 7 dias"}
                    >
                      {accountDays} {accountDays === 1 ? "dia" : "dias"}
                      {pastRefundWindow ? " • fora do prazo" : ""}
                    </span>
                  )}
                </td>
                {variant !== "pending" && (
                  <td className="px-4 py-4 text-[#667085]">{fmtDate(r.processed_at)}</td>
                )}
                <td className="max-w-[280px] px-4 py-4">
                  <p className="font-semibold text-[#171715]">{r.reason}</p>
                  {r.reason_details && (
                    <p className="mt-1 whitespace-pre-wrap text-[12px] leading-5 text-[#667085]">
                      {r.reason_details}
                    </p>
                  )}
                </td>

                <td className="px-4 py-4 font-semibold text-[#171715]">{fmtMoney(Number(r.refund_amount))}</td>
                {variant === "pending" ? (
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      <button
                        disabled={busy}
                        onClick={() => onOpen?.(r)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-[12px] font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8] disabled:opacity-50"
                      >
                        {busy ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} strokeWidth={1.5} />}
                        Analisar
                      </button>
                    </div>
                  </td>
                ) : (
                  <td className="px-4 py-4">
                    <span
                      className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${statusTone}`}
                    >
                      {statusLabel}
                    </span>
                    {variant === "approved" && (
                      <p className="mt-1 text-[11px] leading-4 text-[#8A8A8E]">
                        Em processo no banco emissor — prazo de até 30 dias para aparecer na fatura do cliente.
                      </p>
                    )}
                    {onOpen ? (
                      <button type="button" onClick={() => onOpen(r)} className="mt-1.5 block text-[11.5px] font-semibold text-[#2563EB] hover:underline">
                        Histórico e resposta
                      </button>
                    ) : null}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default AdminRefundsPage;
