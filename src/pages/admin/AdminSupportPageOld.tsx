/* eslint-disable @typescript-eslint/no-explicit-any -- As tabelas de suporte ainda não constam nos tipos gerados do Supabase; os resultados são normalizados nos tipos locais abaixo. */
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Pause,
  Play,
  Archive,
  ArrowLeft,
  Bug,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Ellipsis,
  HandCoins,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  Pencil,
  Plug,
  RefreshCcw,
  Reply,
  Copy,
  Route,
  Search,
  ArrowUp,
  Stethoscope,
  Trash2,
  UserCircle2,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { OldAdminShell } from "@/components/admin/OldAdminShell";
import { useAdminPolling } from "@/components/admin/adminLayoutContext";
import { usePageVisible } from "@/hooks/usePageVisible";
import AtlasAvatarIcon from "@/components/dashboard/AtlasAvatarIcon";
import { AdminPageLoading } from "@/components/admin/AdminPageLoading";
import { AdminLayoutContext } from "@/components/admin/adminLayoutContext";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { isAdminEmail } from "@/lib/adminAccess";
import { notifyTicketReplyEmail } from "@/lib/supportEmail";
import {
  buildSupportImageMessage,
  buildSupportRedirectMessage,
  buildSupportReplyMessage,
  parseSupportMessage,
  removeSupportImage,
  supportMessagePreview,
  touchSupportTicket,
  type SupportReplyReference,
  uploadSupportImage,
  validateSupportImage,
} from "@/lib/support";
import SupportImagePreview from "@/components/support/SupportImagePreview";
import SupportMessageMedia from "@/components/support/SupportMessageMedia";
import VoiceDictationButton from "@/components/support/VoiceDictationButton";
import { MlConnectedAccount, useMlAccountInfo } from "@/components/dashboard/MlConnectedAccount";

type TicketCategory = "financeiro" | "bug" | "integracao" | "conta" | "reembolso" | "outros";
type TicketView = "all" | "new" | "in_progress" | "human";
type TicketStatusFilter = "all" | "open" | "closed";
type TicketDateFilter = "all" | "today" | "7d" | "30d";
type MobileSupportPanel = "inbox" | "conversation" | "customer";

type AdminTicket = {
  id: string;
  user_id: string;
  status: "open" | "closed";
  category: TicketCategory;
  subject: string | null;
  created_at: string;
  updated_at: string;
  user_name: string | null;
  user_email: string | null;
  user_avatar_url: string | null;
  last_message: string | null;
  last_message_at: string | null;
  last_message_sender: "user" | "admin" | "ai" | null;
  message_count: number;
  has_admin_reply: boolean;
  ai_paused: boolean;
  needs_human: boolean;
  needs_human_reason: string | null;
  admin_last_seen_at: string | null;
  /** Última mensagem (não interna, não da IA) é do cliente e mais nova que a última visita do admin. */
  unread: boolean;
  previous_ticket_count?: number;
};

type SupportMessage = {
  id: string;
  ticket_id: string;
  user_id: string;
  message: string;
  sender: "user" | "admin" | "ai";
  created_at: string;
  internal?: boolean;
};

type CustomerContextData = {
  name: string | null;
  email: string | null;
  avatar_url: string | null;
  plan: string | null;
  subscription_status: string | null;
  subscription_started_at: string | null;
  cancel_at_period_end: boolean;
  current_period_end: string | null;
  customer_since: string | null;
  last_seen_at: string | null;
  payment_method: string | null;
  user_agent: string | null;
};

type DirectRefundTarget = {
  ticket: AdminTicket;
  customer: CustomerContextData;
};

type RedirectDraft = {
  ticket: AdminTicket;
  sourceMessage: SupportMessage;
  label: string;
  url: string;
  note: string;
};

const CATEGORY_META: Record<
  TicketCategory,
  { label: string; icon: LucideIcon; dot: string }
> = {
  financeiro: {
    label: "Financeiro",
    icon: CreditCard,
    dot: "bg-[#64748b]",
  },
  bug: {
    label: "Bug / Erro",
    icon: Bug,
    dot: "bg-[#ef5b67]",
  },
  integracao: {
    label: "Integração",
    icon: Plug,
    dot: "bg-[#4f7cff]",
  },
  conta: {
    label: "Conta",
    icon: UserCircle2,
    dot: "bg-[#8b6ee8]",
  },
  reembolso: {
    label: "Reembolso",
    icon: Archive,
    dot: "bg-[#e49a31]",
  },
  outros: {
    label: "Outros",
    icon: AlertTriangle,
    dot: "bg-[#8a8f98]",
  },
};

const VIEW_OPTIONS: Array<{ value: TicketView; label: string; short: string }> = [
  { value: "all", label: "Todos", short: "Todos" },
  { value: "new", label: "Novos", short: "Novos" },
  { value: "in_progress", label: "Em andamento", short: "Andamento" },
  { value: "human", label: "Precisa de humano", short: "Humano" },
];

const STATUS_OPTIONS: Array<{ value: TicketStatusFilter; label: string }> = [
  { value: "all", label: "Abertos e fechados" },
  { value: "open", label: "Abertos" },
  { value: "closed", label: "Fechados" },
];

const DATE_OPTIONS: Array<{ value: TicketDateFilter; label: string }> = [
  { value: "all", label: "Todos os dias" },
  { value: "today", label: "Hoje" },
  { value: "7d", label: "7 dias" },
  { value: "30d", label: "30 dias" },
];

const REDIRECT_OPTIONS = [
  { label: "Início", url: "/dashboard" },
  { label: "Catálogo", url: "/dashboard/catalogo" },
  { label: "Pedidos", url: "/dashboard/pedidos" },
  { label: "Publicações", url: "/dashboard/publicacoes" },
  { label: "Afiliados", url: "/dashboard/afiliados" },
  { label: "Imagens com IA", url: "/dashboard/imagens-ia" },
  { label: "Lojas", url: "/dashboard/integracoes" },
  { label: "Configurações", url: "/dashboard/configuracoes" },
  { label: "Config. Perfil", url: "/dashboard/configuracoes?tab=Perfil" },
  { label: "Config. Lojas", url: "/dashboard/configuracoes?tab=Minhas%20Lojas" },
  { label: "Config. Integrações", url: "/dashboard/configuracoes?tab=Integra%C3%A7%C3%B5es" },
  { label: "Config. Plano", url: "/dashboard/configuracoes?tab=Plano" },
  { label: "Config. Notificações", url: "/dashboard/configuracoes?tab=Notifica%C3%A7%C3%B5es" },
  { label: "Config. Segurança", url: "/dashboard/configuracoes?tab=Seguran%C3%A7a" },
  { label: "Config. Suporte", url: "/dashboard/configuracoes?tab=Suporte" },
];

type FilterOption<T extends string> = {
  value: T;
  label: string;
};

const formatDateTime = (value: string | null) => {
  if (!value) return "Sem data";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sem data";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(date)
    .replace(".", "");
};

const relativeTime = (value: string | null) => {
  if (!value) return "Sem atividade";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "Sem atividade";
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `${minutes} min atrás`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h atrás`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "ontem" : `${days} dias atrás`;
};

const elapsedTime = (value: string | null) => {
  if (!value) return "Não informado";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "Não informado";
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (minutes < 2) return "menos de 2 minutos";
  if (minutes < 60) return `${minutes} minutos`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hora" : `${hours} horas`;
  const days = Math.floor(hours / 24);
  if (days < 30) return days === 1 ? "1 dia" : `${days} dias`;
  const months = Math.floor(days / 30);
  if (months < 12) return months === 1 ? "1 mês" : `${months} meses`;
  const years = Math.floor(months / 12);
  return years === 1 ? "1 ano" : `${years} anos`;
};

const formatPlan = (plan: string | null) => {
  const normalized = (plan ?? "gratuito").toLowerCase();
  if (normalized === "business") return "Business";
  if (normalized === "pro") return "Pro";
  if (["base", "starter"].includes(normalized)) return "Base";
  if (["free", "gratis", "gratuito"].includes(normalized)) return "Gratuito";
  return plan || "Não informado";
};

const formatSubscriptionStatus = (status: string | null) => {
  const normalized = (status ?? "").toLowerCase();
  if (["active", "paid", "approved", "authorized"].includes(normalized)) return "Ativa";
  if (["pending", "in_process", "waiting_payment"].includes(normalized)) return "Pendente";
  if (["cancelled", "canceled", "inactive"].includes(normalized)) return "Cancelada";
  if (["past_due", "overdue"].includes(normalized)) return "Em atraso";
  return status || "Sem assinatura";
};

const formatPaymentMethod = (method: string | null) => {
  const normalized = (method ?? "").toLowerCase();
  if (!normalized) return "Não informado";
  if (normalized.includes("pix")) return "Pix";
  if (normalized.includes("credit") || normalized.includes("credito") || normalized.includes("cartao")) return "Cartão de crédito";
  if (normalized.includes("debit") || normalized.includes("debito")) return "Cartão de débito";
  if (normalized.includes("boleto")) return "Boleto";
  return method ?? "Não informado";
};

const formatDevice = (userAgent: string | null) => {
  if (!userAgent) return "Não identificado";
  if (/mobile|android|iphone|ipad|ipod|windows phone/i.test(userAgent)) return "Celular";
  return "PC";
};

const formatPreviousTickets = (count: number) => {
  if (count <= 0) return "Não";
  if (count === 1) return "Sim, 1 ticket anterior";
  return `Sim, ${count} tickets anteriores`;
};

const getInitials = (name?: string | null, email?: string | null) =>
  (name || email || "Velo")
    .split(/[\s._@-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

type SupportTicketFilters = { search: string; status: TicketStatusFilter; view: TicketView; date: TicketDateFilter; limit: number };
type SupportTicketPage = {
  rows: AdminTicket[];
  total: number;
  openCount: number;
  counts: Record<TicketView, number>;
};
const DEFAULT_TICKET_FILTERS: SupportTicketFilters = { search: "", status: "open", view: "all", date: "all", limit: 50 };
const ticketsQueryKey = (filters: SupportTicketFilters) => ["admin-support-tickets-crm", filters] as const;

/**
 * Uma única chamada ao banco: abertos + 50 fechados mais recentes (ou todos, se
 * houver busca), já com nome/e-mail do perfil, última mensagem e contadores.
 * O histórico completo só é baixado ao abrir o ticket.
 */
const fetchSupportTickets = async (filters: SupportTicketFilters): Promise<SupportTicketPage> => {
  const { data, error } = await (supabase as any).rpc("admin_support_tickets_page", {
    p_search: filters.search || null,
    p_status: filters.status,
    p_view: filters.view,
    p_date: filters.date,
    p_limit: filters.limit,
    p_offset: 0,
  });
  if (error) throw error;
  const result = (data ?? {}) as any;
  const rows = ((result.rows ?? []) as any[]).map((ticket) => ({
    id: ticket.id,
    user_id: ticket.user_id,
    status: ticket.status,
    category: (ticket.category ?? "outros") as TicketCategory,
    subject: ticket.subject ?? null,
    created_at: ticket.created_at,
    updated_at: ticket.updated_at,
    user_name: ticket.display_name ?? null,
    user_email: ticket.email ?? null,
    user_avatar_url: ticket.avatar_url ?? null,
    last_message: ticket.last_message ? supportMessagePreview(ticket.last_message) : null,
    last_message_at: ticket.last_message_at ?? null,
    last_message_sender: ticket.last_message_sender ?? null,
    message_count: Number(ticket.message_count ?? 0),
    has_admin_reply: ticket.has_admin_reply === true,
    ai_paused: ticket.ai_paused === true,
    needs_human: ticket.needs_human === true,
    needs_human_reason: ticket.needs_human_reason ?? null,
    admin_last_seen_at: ticket.admin_last_seen_at ?? null,
    previous_ticket_count: Number(ticket.previous_ticket_count ?? 0),
    // calculado no banco (support_ticket_is_unread), mesma regra do contador do menu
    unread: ticket.unread === true,
  })) as AdminTicket[];
  const counts = result.counts ?? {};
  return {
    rows,
    total: Number(result.total ?? rows.length),
    openCount: Number(result.open_count ?? 0),
    counts: { all: Number(counts.all ?? 0), new: Number(counts.new ?? 0), in_progress: Number(counts.in_progress ?? 0), human: Number(counts.human ?? 0) },
  };
};

/** Dados pré-buscados valem 30s: passar o mouse de novo na aba não refaz a consulta. */
const PREFETCH_STALE_MS = 30_000;

/** Pré-busca usada pelo AdminLayout para a aba abrir já com os tickets. */
export const prefetchAdminData = (queryClient: QueryClient) =>
  queryClient.prefetchQuery({ queryKey: ticketsQueryKey(DEFAULT_TICKET_FILTERS), queryFn: () => fetchSupportTickets(DEFAULT_TICKET_FILTERS), staleTime: PREFETCH_STALE_MS });

const AdminSupportPage = () => {
  const pageVisible = usePageVisible();
  const polling = useAdminPolling(60_000);
  const pollingWhenVisible = pageVisible ? polling : false;
  const { user, loading } = useAuth();
  const qc = useQueryClient();
  const chatEndRef = useRef<HTMLDivElement>(null);
  // ?ticket=<id> vem do "Ver no suporte" (contato pelo reembolso): o admin pediu para abrir esse ticket.
  const [openTicketId, setOpenTicketId] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("ticket"),
  );
  const [reply, setReply] = useState("");
  const [replyTarget, setReplyTarget] = useState<SupportReplyReference | null>(null);
  const [replyImage, setReplyImage] = useState<File | null>(null);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<TicketView>("all");
  const [statusFilter, setStatusFilter] = useState<TicketStatusFilter>("open");
  const [dateFilter, setDateFilter] = useState<TicketDateFilter>("all");
  const [mobilePanel, setMobilePanel] = useState<MobileSupportPanel>("inbox");
  const [directRefundTarget, setDirectRefundTarget] = useState<DirectRefundTarget | null>(null);
  const [redirectDraft, setRedirectDraft] = useState<RedirectDraft | null>(null);

  const fallbackAdmin = isAdminEmail(user?.email);
  // dentro da moldura do admin a permissão já foi conferida pelo AdminRoute
  const verifiedAdmin = useContext(AdminLayoutContext);

  const { data: profile, isLoading: loadingProfile } = useQuery({
    queryKey: ["admin-profile", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("profiles")
        .select("role, display_name")
        .or(`id.eq.${user!.id},user_id.eq.${user!.id}`)
        .maybeSingle();
      if (error) throw error;
      return data as { role: string | null; display_name: string | null } | null;
    },
  });

  const isAdmin = verifiedAdmin || profile?.role === "admin" || fallbackAdmin;

  useEffect(() => {
    setReply("");
    setReplyTarget(null);
    setReplyImage(null);
  }, [openTicketId]);

  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [ticketLimit, setTicketLimit] = useState(50);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  useEffect(() => setTicketLimit(50), [debouncedSearch, statusFilter, view, dateFilter]);
  const ticketFilters: SupportTicketFilters = { search: debouncedSearch, status: statusFilter, view, date: dateFilter, limit: ticketLimit };

  const { data: ticketPage, isLoading: loadingTickets } = useQuery({
    queryKey: ticketsQueryKey(ticketFilters),
    enabled: !!user?.id && isAdmin,
    queryFn: () => fetchSupportTickets(ticketFilters),
    placeholderData: (previous) => previous,
    // Reserva caso o tempo real caia; pausa com a aba escondida.
    refetchInterval: pollingWhenVisible,
    retry: false,
  });
  const tickets = useMemo(() => ticketPage?.rows ?? [], [ticketPage]);
  const visibleTickets = tickets;

  useEffect(() => {
    // Lista ainda carregando: não fecha o ticket pedido por ?ticket=.
    if (!ticketPage) return;
    if (visibleTickets.length === 0) {
      setOpenTicketId(null);
      return;
    }
    // Nunca abre um ticket sozinho: abrir marca como lido, e isso só pode
    // acontecer quando o admin clica. Se o aberto saiu da lista, fecha.
    if (openTicketId && !visibleTickets.some((ticket) => ticket.id === openTicketId)) {
      setOpenTicketId(null);
    }
  }, [openTicketId, visibleTickets, ticketPage]);

  useEffect(() => {
    if (!openTicketId && mobilePanel !== "inbox") {
      setMobilePanel("inbox");
    }
  }, [mobilePanel, openTicketId]);

  const openTicket = useMemo(
    () => tickets.find((ticket) => ticket.id === openTicketId) ?? null,
    [openTicketId, tickets],
  );
  const previousTicketCount = openTicket?.previous_ticket_count ?? 0;

  /**
   * Marca o ticket como visto no banco (vale para todos os admins). Só é
   * chamado quando o admin clica no ticket ou responde: uma mensagem nova do
   * cliente com o ticket já aberto na tela continua acendendo a bolinha.
   */
  const markTicketSeen = useCallback(
    async (ticketId: string) => {
      const seenAt = new Date().toISOString();
      qc.setQueriesData<SupportTicketPage>({ queryKey: ["admin-support-tickets-crm"] }, (previous) =>
        previous
          ? {
              ...previous,
              rows: previous.rows.map((ticket) =>
                ticket.id === ticketId ? { ...ticket, admin_last_seen_at: seenAt, unread: false } : ticket,
              ),
            }
          : previous,
      );
      const { error } = await (supabase as any).rpc("admin_mark_support_ticket_seen", { p_ticket_id: ticketId });
      if (error) console.warn("Não foi possível marcar o ticket como visto", error);
      void qc.invalidateQueries({ queryKey: ["admin-support-unread-count"] });
    },
    [qc],
  );

  const { data: customerContext, isLoading: loadingCustomerContext } = useQuery({
    queryKey: ["admin-support-customer-context", openTicket?.user_id],
    enabled: !!openTicket?.user_id && isAdmin,
    queryFn: async (): Promise<CustomerContextData> => {
      const userId = openTicket?.user_id;
      if (!userId) throw new Error("Selecione um atendimento.");
      const [profileResult, subscriptionsResult, sessionResult] = await Promise.all([
        (supabase as any)
          .from("profiles")
          .select("user_id,display_name,avatar_url,plano,created_at")
          .eq("user_id", userId)
          .maybeSingle(),
        (supabase as any)
          .from("subscriptions")
          .select("plan,status,created_at,updated_at,payment_method,cancel_at_period_end,current_period_end")
          .eq("user_id", userId)
          .order("updated_at", { ascending: false })
          .limit(20),
        (supabase as any)
          .from("user_sessions")
          .select("last_seen_at,user_agent")
          .eq("user_id", userId)
          .order("last_seen_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (profileResult.error) console.warn("Não foi possível carregar o perfil do atendimento", profileResult.error);
      if (subscriptionsResult.error) console.warn("Não foi possível carregar a assinatura do atendimento", subscriptionsResult.error);
      if (sessionResult.error) console.warn("Não foi possível carregar a atividade do atendimento", sessionResult.error);

      const profileRow = profileResult.data as any | null;
      const subscriptionRows = (subscriptionsResult.data ?? []) as Array<{
        plan: string | null;
        status: string | null;
        created_at: string | null;
        updated_at: string | null;
        payment_method: string | null;
        cancel_at_period_end: boolean | null;
        current_period_end: string | null;
      }>;
      const activeStatuses = new Set(["active", "paid", "approved", "authorized"]);
      const subscription =
        subscriptionRows.find((item) => activeStatuses.has((item.status ?? "").toLowerCase())) ??
        subscriptionRows[0] ??
        null;

      return {
        name: profileRow?.display_name ?? openTicket?.user_name ?? null,
        email: openTicket?.user_email ?? null,
        avatar_url: profileRow?.avatar_url ?? openTicket?.user_avatar_url ?? null,
        plan: subscription?.plan ?? profileRow?.plano ?? null,
        subscription_status: subscription?.status ?? null,
        subscription_started_at: subscription?.created_at ?? null,
        cancel_at_period_end: subscription?.cancel_at_period_end === true,
        current_period_end: subscription?.current_period_end ?? null,
        customer_since: profileRow?.created_at ?? null,
        last_seen_at: sessionResult.data?.last_seen_at ?? openTicket?.last_message_at ?? openTicket?.updated_at ?? null,
        payment_method: subscription?.payment_method ?? null,
        user_agent: sessionResult.data?.user_agent ?? null,
      };
    },
    refetchInterval: pollingWhenVisible,
    retry: false,
  });

  const { data: messages = [], isLoading: loadingMessages } = useQuery({
    queryKey: ["admin-support-messages", openTicket?.id],
    enabled: !!openTicket?.id && isAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("support_messages")
        .select("*")
        .eq("ticket_id", openTicket!.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as SupportMessage[];
    },
  });

  useEffect(() => {
    if (loadingMessages) return;
    const scrollToBottom = () => chatEndRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
    scrollToBottom();
    const frame = window.requestAnimationFrame(scrollToBottom);
    const timeout = window.setTimeout(scrollToBottom, 80);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [chatEndRef, loadingMessages, messages.length, openTicketId]);

  useEffect(() => {
    if (!isAdmin) return;
    const channel = supabase
      .channel("admin-support-crm")
      .on("postgres_changes", { event: "*", schema: "public", table: "support_tickets" }, () => {
        void qc.invalidateQueries({ queryKey: ["admin-support-tickets-crm"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "support_messages" }, (payload) => {
        const message = payload.new as SupportMessage;
        void qc.invalidateQueries({ queryKey: ["admin-support-tickets-crm"] });
        if (payload.eventType === "INSERT") {
          qc.setQueryData<SupportMessage[]>(
            ["admin-support-messages", message.ticket_id],
            (previous = []) => (previous.some((item) => item.id === message.id) ? previous : [...previous, message]),
          );
        } else {
          void qc.invalidateQueries({ queryKey: ["admin-support-messages", message.ticket_id] });
        }
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isAdmin, qc]);

  const sendReply = useMutation({
    mutationFn: async () => {
      const trimmed = reply.trim();
      if ((!trimmed && !replyImage) || !openTicket?.id || !user?.id) return null;

      let uploadedPath: string | null = null;
      try {
        const attachment = replyImage
          ? await uploadSupportImage({ file: replyImage, ticketId: openTicket.id, userId: user.id })
          : null;
        uploadedPath = attachment?.path ?? null;
        const messageValue = replyTarget
          ? buildSupportReplyMessage({ text: trimmed, reply: replyTarget, attachment })
          : attachment
            ? buildSupportImageMessage(attachment, trimmed)
            : trimmed;
        const { data, error } = await (supabase as any)
          .from("support_messages")
          .insert({ ticket_id: openTicket.id, user_id: user.id, message: messageValue, sender: "admin" })
          .select("*")
          .single();
        if (error) throw error;
        await touchSupportTicket(openTicket.id);
        if (openTicket.needs_human) {
          await (supabase as any).from("support_tickets").update({ needs_human: false }).eq("id", openTicket.id);
        }
        return data as SupportMessage;
      } catch (error) {
        if (uploadedPath) await removeSupportImage(uploadedPath);
        throw error;
      }
    },
    onSuccess: (message) => {
      if (!message) return;
      void markTicketSeen(message.ticket_id);
      setReply("");
      setReplyTarget(null);
      setReplyImage(null);
      qc.setQueryData<SupportMessage[]>(
        ["admin-support-messages", message.ticket_id],
        (previous = []) =>
          previous.some((item) => item.id === message.id) ? previous : [...previous, message],
      );
      void qc.invalidateQueries({ queryKey: ["admin-support-tickets-crm"] });
      notifyTicketReplyEmail(message.ticket_id, message.id).catch((error) => {
        console.error(error);
        toast.error(error instanceof Error ? error.message : "Resposta enviada, mas o email não foi notificado.");
      });
    },
    onError: (error) => {
      console.error(error);
      toast.error("Não foi possível enviar a resposta.");
    },
  });

  const editMessage = useMutation({
    mutationFn: async ({ message, text }: { message: SupportMessage; text: string }) => {
      const parsed = parseSupportMessage(message.message);
      const trimmed = text.trim();
      if (!trimmed && !parsed.attachment) throw new Error("A mensagem não pode ficar vazia.");
      const nextMessage = parsed.reply
        ? buildSupportReplyMessage({ text: trimmed, reply: parsed.reply, attachment: parsed.attachment })
        : parsed.attachment
          ? buildSupportImageMessage(parsed.attachment, trimmed)
          : trimmed;
      const { data, error } = await (supabase as any)
        .from("support_messages")
        .update({ message: nextMessage })
        .eq("id", message.id)
        .in("sender", ["admin", "ai"])
        .select("*");
      if (error) throw error;
      // Update que não casa nenhuma linha (filtro ou RLS) não gera erro, só volta vazio.
      if (!data?.length) throw new Error("mensagem não encontrada ou sem permissão para editá-la.");
      return data[0] as SupportMessage;
    },
    onSuccess: (updated) => {
      qc.setQueryData<SupportMessage[]>(
        ["admin-support-messages", updated.ticket_id],
        (previous = []) => previous.map((item) => (item.id === updated.id ? updated : item)),
      );
      void qc.invalidateQueries({ queryKey: ["admin-support-tickets-crm"] });
      toast.success("Mensagem atualizada.");
    },
    onError: (error) => {
      console.error(error);
      const detail = (error as { message?: string } | null)?.message;
      toast.error(detail ? `Não foi possível editar a mensagem: ${detail}` : "Não foi possível editar a mensagem.");
    },
  });

  const deleteMessage = useMutation({
    mutationFn: async (message: SupportMessage) => {
      const parsed = parseSupportMessage(message.message);
      const { error } = await (supabase as any)
        .from("support_messages")
        .delete()
        .eq("id", message.id)
        .eq("sender", "admin");
      if (error) throw error;
      if (parsed.attachment?.path) await removeSupportImage(parsed.attachment.path);
      return message;
    },
    onSuccess: (removed) => {
      qc.setQueryData<SupportMessage[]>(
        ["admin-support-messages", removed.ticket_id],
        (previous = []) => previous.filter((item) => item.id !== removed.id),
      );
      void qc.invalidateQueries({ queryKey: ["admin-support-tickets-crm"] });
      toast.success("Mensagem excluída.");
    },
    onError: () => toast.error("Não foi possível excluir a mensagem."),
  });

  const sendRedirect = useMutation({
    mutationFn: async (draft: RedirectDraft) => {
      if (!user?.id) return null;
      const label = draft.label.trim();
      const url = draft.url.trim();
      if (!label || !url.startsWith("/") || url.startsWith("//")) {
        throw new Error("Escolha uma página interna válida.");
      }

      const messageValue = buildSupportRedirectMessage({
        label,
        url,
        note: draft.note,
      });
      const { data, error } = await (supabase as any)
        .from("support_messages")
        .insert({ ticket_id: draft.ticket.id, user_id: user.id, message: messageValue, sender: "admin" })
        .select("*")
        .single();
      if (error) throw error;
      await touchSupportTicket(draft.ticket.id);
      return data as SupportMessage;
    },
    onSuccess: (message) => {
      if (!message) return;
      setRedirectDraft(null);
      qc.setQueryData<SupportMessage[]>(
        ["admin-support-messages", message.ticket_id],
        (previous = []) =>
          previous.some((item) => item.id === message.id) ? previous : [...previous, message],
      );
      void qc.invalidateQueries({ queryKey: ["admin-support-tickets-crm"] });
      notifyTicketReplyEmail(message.ticket_id, message.id).catch((error) => {
        console.error(error);
        toast.error(error instanceof Error ? error.message : "Atalho enviado, mas o email não foi notificado.");
      });
      toast.success("Atalho enviado.");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar o atalho.");
    },
  });

  const closeTicket = useMutation({
    mutationFn: async () => {
      if (!openTicket?.id) return;
      const { error } = await (supabase as any)
        .from("support_tickets")
        .update({ status: "closed" })
        .eq("id", openTicket.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Ticket marcado como resolvido.");
      setOpenTicketId(null);
      void qc.invalidateQueries({ queryKey: ["admin-support-tickets-crm"] });
    },
    onError: () => toast.error("Não foi possível resolver o ticket."),
  });

  const toggleAi = useMutation({
    mutationFn: async () => {
      if (!openTicket?.id) return;
      const { error } = await (supabase as any)
        .from("support_tickets")
        .update({ ai_paused: !openTicket.ai_paused })
        .eq("id", openTicket.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(openTicket?.ai_paused ? "IA retomada nesta conversa." : "IA pausada nesta conversa.");
      void qc.invalidateQueries({ queryKey: ["admin-support-tickets-crm"] });
    },
    onError: () => toast.error("Não foi possível alterar a IA desta conversa."),
  });

  const reopenTicket = useMutation({
    mutationFn: async () => {
      if (!openTicket?.id) return;
      const { error } = await (supabase as any)
        .from("support_tickets")
        .update({ status: "open" })
        .eq("id", openTicket.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Ticket reaberto.");
      void qc.invalidateQueries({ queryKey: ["admin-support-tickets-crm"] });
    },
    onError: () => toast.error("Não foi possível reabrir o ticket."),
  });

  const directRefund = useMutation({
    mutationFn: async (target: DirectRefundTarget) => {
      const { data, error } = await supabase.functions.invoke("admin-refund-action", {
        body: {
          action: "approve",
          user_id: target.ticket.user_id,
          reason: "Reembolso direto pelo suporte",
          reason_details: `Reembolso direto confirmado no suporte pelo admin no ticket #${target.ticket.id.slice(0, 8)} para ${target.customer.email || "cliente sem e-mail"}.`,
        },
      });
      if (error || (data && data.error)) {
        // supabase-js esconde o corpo do erro atrás de "non-2xx status code";
        // aqui lemos a resposta real para mostrar o motivo ao admin.
        let detail = (data && data.error) || "";
        const response = (error as { context?: Response } | null)?.context;
        if (!detail && response && typeof response.json === "function") {
          try {
            const body = await response.clone().json();
            detail = body?.error || body?.message || "";
          } catch {
            /* corpo não é JSON */
          }
        }
        throw new Error(detail || error?.message || "Não foi possível processar o reembolso.");
      }
      return data;
    },

    onSuccess: () => {
      toast.success("Reembolso enviado para processamento.");
      void qc.invalidateQueries({ queryKey: ["admin-refunds-all"] });
      void qc.invalidateQueries({ queryKey: ["admin-subs-eligible"] });
      void qc.invalidateQueries({ queryKey: ["admin-pending-counts"] });
      void qc.invalidateQueries({ queryKey: ["admin-support-customer-context", directRefundTarget?.ticket.user_id] });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Não foi possível processar o reembolso.");
    },
    onSettled: () => setDirectRefundTarget(null),
  });

  if (loading) return <AdminPageLoading message="Carregando suporte..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (loadingProfile && !verifiedAdmin) return <AdminPageLoading message="Carregando suporte..." />;

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white p-6 text-[#181817]">
        <div className="w-full max-w-md rounded-3xl border border-[#e6e6e2] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f2f2ef]">
            <Lock size={21} />
          </div>
          <h1 className="mt-5 text-[20px] font-bold">Acesso restrito</h1>
          <p className="mt-2 text-[14px] leading-6 text-[#777772]">Esta página é exclusiva para administradores.</p>
        </div>
      </div>
    );
  }

  return (
    <OldAdminShell active="support" userId={user.id} fullBleed>
      <>
        <div className="flex h-full min-h-0 flex-col overflow-hidden text-[#303030] lg:grid lg:grid-cols-[290px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[290px_minmax(0,1fr)_290px]">
          <MobileSupportTabs
            active={mobilePanel}
            hasTicket={!!openTicket}
            openTickets={ticketPage?.openCount ?? 0}
            onChange={setMobilePanel}
          />
          <TicketInbox
            tickets={visibleTickets}
            counts={ticketPage?.counts}
            hasMore={(ticketPage?.total ?? 0) > tickets.length}
            onLoadMore={() => setTicketLimit((limit) => limit + 50)}
            loading={loadingTickets}
            selectedId={openTicketId}
            onSelect={(id) => {
              setOpenTicketId(id);
              setMobilePanel("conversation");
              void markTicketSeen(id);
            }}
            search={search}
            onSearch={setSearch}
            view={view}
            onView={setView}
            statusFilter={statusFilter}
            onStatusFilter={setStatusFilter}
            dateFilter={dateFilter}
            onDateFilter={setDateFilter}
            className={mobilePanel === "inbox" ? "flex" : "hidden lg:flex"}
          />

          <ConversationPanel
            ticket={openTicket}
            messages={messages}
            loadingMessages={loadingMessages}
            reply={reply}
            setReply={setReply}
            replyTarget={replyTarget}
            onClearReplyTarget={() => setReplyTarget(null)}
            replyImage={replyImage}
            onReplyImage={(file) => {
              const validationError = validateSupportImage(file);
              if (validationError) {
                toast.error(validationError);
                return;
              }
              setReplyImage(file);
            }}
            onRemoveReplyImage={() => setReplyImage(null)}
            onSend={() => sendReply.mutate()}
            sending={sendReply.isPending}
            onResolve={() => closeTicket.mutate()}
            resolving={closeTicket.isPending}
            onReopen={() => reopenTicket.mutate()}
            reopening={reopenTicket.isPending}
            onToggleAi={() => toggleAi.mutate()}
            togglingAi={toggleAi.isPending}
            onEditMessage={(message, text) => editMessage.mutateAsync({ message, text })}
            onDeleteMessage={(message) => deleteMessage.mutateAsync(message)}
            onReplyMessage={(message) => {
              const preview = supportMessagePreview(message.message).replace(/\s+/g, " ").trim();
              const author =
                message.sender === "admin"
                  ? "Suporte"
                  : message.sender === "ai"
                    ? "Atendimento automático"
                    : openTicket?.user_name || "cliente";
              setReplyTarget({
                author,
                text: preview,
                sender: message.sender,
              });
            }}
            onRedirectMessage={(message) => {
              if (!openTicket) return;
              setRedirectDraft({
                ticket: openTicket,
                sourceMessage: message,
                label: REDIRECT_OPTIONS[0].label,
                url: REDIRECT_OPTIONS[0].url,
                note: "",
              });
            }}
            messageActionPending={editMessage.isPending || deleteMessage.isPending || sendRedirect.isPending}
            chatEndRef={chatEndRef}
            onShowCustomerMobile={() => setMobilePanel("customer")}
            className={mobilePanel === "conversation" ? "flex" : mobilePanel === "customer" ? "hidden xl:flex" : "hidden lg:flex"}
          />

          <CustomerContextPanel
            ticket={openTicket}
            customer={customerContext ?? null}
            loading={loadingCustomerContext}
            refunding={directRefund.isPending}
            previousTicketCount={previousTicketCount}
            onDirectRefund={(ticket, customer) => setDirectRefundTarget({ ticket, customer })}
            onBackMobile={() => setMobilePanel("conversation")}
            className={mobilePanel === "customer" ? "flex" : "hidden xl:flex"}
          />
        </div>

        {directRefundTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/35 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_24px_80px_rgba(15,23,42,0.22)]">
              <div className="flex items-start gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-[#f1f1f1] text-[#303030]">
                  <HandCoins size={19} strokeWidth={2} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#171715]">Dar reembolso agora?</h2>
                  <p className="mt-1 text-[12.5px] leading-5 text-[#667085]">
                    Isso vai processar automaticamente o reembolso da assinatura ativa deste cliente.
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-[10px] bg-[#f7f7f7] px-4 py-3 text-[12.5px] text-[#4a4a4a]">
                <p className="font-semibold text-[#171715]">{directRefundTarget.customer.name || "Cliente sem nome"}</p>
                <p className="mt-0.5">{directRefundTarget.customer.email || "E-mail não informado"}</p>
                <p className="mt-2 text-[11px] text-[#64748B]">Ticket #{directRefundTarget.ticket.id.slice(0, 8)}</p>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDirectRefundTarget(null)}
                  disabled={directRefund.isPending}
                  className="inline-flex h-10 items-center justify-center rounded-[10px] border border-[#e3e3e3] bg-white px-4 text-[13px] font-medium transition hover:bg-[#f7f7f7] disabled:opacity-60"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => directRefund.mutate(directRefundTarget)}
                  disabled={directRefund.isPending}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-[#303030] px-4 text-[13px] font-medium text-white transition hover:bg-[#1a1a1a] disabled:opacity-70"
                >
                  {directRefund.isPending ? <Loader2 size={14} className="animate-spin" /> : <HandCoins size={14} />}
                  Confirmar reembolso
                </button>
              </div>
            </div>
          </div>
        )}

        <RedirectShortcutModal
          draft={redirectDraft}
          sending={sendRedirect.isPending}
          onChange={setRedirectDraft}
          onClose={() => setRedirectDraft(null)}
          onSend={() => {
            if (redirectDraft) sendRedirect.mutate(redirectDraft);
          }}
        />
      </>
    </OldAdminShell>
  );
};

const RedirectShortcutModal = ({
  draft,
  sending,
  onChange,
  onClose,
  onSend,
}: {
  draft: RedirectDraft | null;
  sending: boolean;
  onChange: (draft: RedirectDraft | null) => void;
  onClose: () => void;
  onSend: () => void;
}) => {
  if (!draft) return null;

  const selectedPreset = REDIRECT_OPTIONS.find((option) => option.url === draft.url);
  const preview = supportMessagePreview(draft.sourceMessage.message).replace(/\s+/g, " ").trim();
  const canSend = draft.label.trim().length > 0 && draft.url.trim().startsWith("/") && !draft.url.trim().startsWith("//");

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#111827]/38 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-[560px] overflow-hidden rounded-[18px] border border-[#E5E7EB] bg-white shadow-[0_24px_80px_rgba(15,23,42,0.22)]">
        <div className="flex items-start justify-between gap-4 border-b border-[#EEF2F7] px-5 py-4">
          <div className="min-w-0">
            <h2 className="mt-1 text-[16px] font-semibold tracking-[-0.02em] text-[#111827]">Enviar atalho na conversa</h2>
            <p className="mt-1 max-w-sm truncate text-[11px] text-[#64748B]">
              Referência: {preview || "mensagem sem texto"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#E5E7EB] text-[#64748B] transition hover:bg-[#F8FAFC] hover:text-[#111827] disabled:opacity-60"
            aria-label="Fechar"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <section>
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-[12.5px] font-medium text-[#4a4a4a]">Destino</span>
              {selectedPreset ? (
                <span className="truncate rounded-full bg-[#EEF4FF] px-2.5 py-1 text-[10px] font-bold text-[#2563EB]">
                  {selectedPreset.label}
                </span>
              ) : null}
            </div>
            <div className="grid max-h-[230px] grid-cols-2 gap-1.5 overflow-y-auto rounded-[14px] bg-[#f7f7f7] p-1.5 sm:grid-cols-3">
              {REDIRECT_OPTIONS.map((option) => {
                const selected = option.url === draft.url;
                return (
                  <button
                    key={option.url}
                    type="button"
                    onClick={() => onChange({ ...draft, label: option.label, url: option.url })}
                    className={`min-h-10 rounded-[10px] px-3 py-2 text-left text-[12px] font-semibold transition ${
                      selected
                        ? "bg-[#303030] text-white"
                        : "bg-white text-[#303030] hover:bg-[#ebebeb]"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </section>

          <div className="grid gap-3 sm:grid-cols-[0.85fr_1.15fr]">
            <label className="block">
              <span className="text-[12.5px] font-medium text-[#4a4a4a]">Texto do botão</span>
              <input
                value={draft.label}
                onChange={(event) => onChange({ ...draft, label: event.target.value })}
                placeholder="Abrir pedidos"
                className="mt-1.5 h-10 w-full rounded-[11px] border border-[#e3e3e3] bg-white px-3 text-[12.5px] font-semibold text-[#111827] outline-none transition placeholder:text-[#A7B0BE] focus:border-[#8a8a8a]"
              />
            </label>
            <label className="block">
              <span className="text-[12.5px] font-medium text-[#4a4a4a]">Link interno</span>
              <input
                value={draft.url}
                onChange={(event) => onChange({ ...draft, url: event.target.value })}
                placeholder="/dashboard/pedidos"
                className="mt-1.5 h-10 w-full rounded-[11px] border border-[#e3e3e3] bg-white px-3 text-[12.5px] font-semibold text-[#111827] outline-none transition placeholder:text-[#A7B0BE] focus:border-[#8a8a8a]"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-[12.5px] font-medium text-[#4a4a4a]">Mensagem curta</span>
            <input
              value={draft.note}
              onChange={(event) => onChange({ ...draft, note: event.target.value })}
              placeholder="Use este atalho para ir direto para a página certa."
              className="mt-1.5 h-10 w-full rounded-[11px] border border-[#e3e3e3] bg-white px-3 text-[12.5px] text-[#111827] outline-none transition placeholder:text-[#A7B0BE] focus:border-[#8a8a8a]"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 border-t border-[#EEF2F7] px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            className="inline-flex h-10 items-center justify-center rounded-[10px] border border-[#e3e3e3] bg-white px-4 text-[13px] font-medium transition hover:bg-[#f7f7f7] disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onSend}
            disabled={sending || !canSend}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-[#303030] px-4 text-[13px] font-medium text-white transition hover:bg-[#1a1a1a] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? <Loader2 size={14} className="animate-spin" /> : <Route size={14} />}
            Enviar atalho
          </button>
        </div>
      </div>
    </div>
  );
};

const MobileSupportTabs = ({
  active,
  hasTicket,
  openTickets,
  onChange,
}: {
  active: MobileSupportPanel;
  hasTicket: boolean;
  openTickets: number;
  onChange: (panel: MobileSupportPanel) => void;
}) => {
  const items: Array<{ value: MobileSupportPanel; label: string; count?: number; disabled?: boolean }> = [
    { value: "inbox", label: "Fila", count: openTickets },
    { value: "conversation", label: "Conversa", disabled: !hasTicket },
    { value: "customer", label: "Cliente", disabled: !hasTicket },
  ];

  return (
    <div className="shrink-0 border-b border-[#e3e3e3] px-3 py-2 lg:hidden">
      <div className="grid grid-cols-3 gap-1 rounded-[10px] bg-[#f1f1f1] p-1">
        {items.map((item) => {
          const selected = active === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => onChange(item.value)}
              disabled={item.disabled}
              className={`flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-[8px] px-2 text-[13px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                selected ? "bg-white text-[#303030] shadow-[0_1px_2px_rgba(26,26,26,0.12)]" : "text-[#616161]"
              }`}
            >
              <span className="truncate">{item.label}</span>
              {item.count && item.count > 0 ? (
                <span className={`rounded-[5px] bg-[#1d4ed8] px-1.5 text-[11px] leading-[18px] text-white`}>
                  {item.count > 99 ? "99+" : item.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
};

const TicketInbox = ({
  tickets,
  counts,
  hasMore,
  onLoadMore,
  loading,
  selectedId,
  onSelect,
  search,
  onSearch,
  view,
  onView,
  statusFilter,
  onStatusFilter,
  dateFilter,
  onDateFilter,
  className = "flex",
}: {
  tickets: AdminTicket[];
  counts?: Record<TicketView, number>;
  hasMore: boolean;
  onLoadMore: () => void;
  loading: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  search: string;
  onSearch: (value: string) => void;
  view: TicketView;
  onView: (value: TicketView) => void;
  statusFilter: TicketStatusFilter;
  onStatusFilter: (value: TicketStatusFilter) => void;
  dateFilter: TicketDateFilter;
  onDateFilter: (value: TicketDateFilter) => void;
  className?: string;
}) => (
  <aside className={`${className} min-h-0 flex-1 flex-col border-r border-[#e3e3e3] lg:flex-none`}>
    <div className="px-4 pt-4">
      <h1 className="text-[18px] font-semibold tracking-[-0.03em]">Suporte</h1>
      <label className="mt-3 flex h-10 items-center gap-2 rounded-[10px] border border-[#e3e3e3] bg-white px-3 focus-within:border-[#8a8a8a]">
        <Search size={15} className="shrink-0 text-[#616161]" />
        <input
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder="Buscar cliente ou motivo"
          className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-[#757575] lg:text-[13px]"
        />
      </label>
    </div>

    <div className="mt-3 grid grid-cols-4 border-b border-[#e3e3e3] px-2" role="group" aria-label="Filtrar a fila">
      {VIEW_OPTIONS.map((option) => {
        const selected = view === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onView(option.value)}
            aria-pressed={selected}
            aria-label={`${option.label}: ${counts?.[option.value] ?? 0}`}
            title={option.label}
            className={`relative flex min-w-0 flex-col items-center pb-2.5 pt-1.5 transition ${selected ? "text-[#303030]" : "text-[#616161] hover:text-[#303030]"}`}
          >
            <span className="text-[16px] font-semibold leading-5 tabular-nums">{counts?.[option.value] ?? 0}</span>
            <span className="text-[11.5px] leading-4">{option.short}</span>
            {selected ? <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-[#4f6bff]" /> : null}
          </button>
        );
      })}
    </div>

    <div className="flex items-center justify-between gap-2 px-2.5 pt-2">
      <FilterDropdown
        label="Filtrar por status"
        value={statusFilter}
        options={STATUS_OPTIONS}
        onChange={onStatusFilter}
      />
      <FilterDropdown
        label="Filtrar por período"
        value={dateFilter}
        options={DATE_OPTIONS}
        onChange={onDateFilter}
        alignRight
      />
    </div>

    <div className="velo-scroll-oculto min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2 pt-1">
      {loading ? (
        <TicketListSkeleton />
      ) : tickets.length === 0 ? (
        <div className="flex h-full min-h-[320px] flex-col items-center justify-center px-8 text-center">
          <MessageCircle size={23} strokeWidth={1.5} className="text-[#b0b0aa]" />
          <p className="mt-3 text-[13.5px] font-medium">Nenhuma conversa encontrada</p>
          <p className="mt-1 text-[12.5px] leading-5 text-[#616161]">Ajuste a busca ou aguarde um novo chamado.</p>
        </div>
      ) : (
        <>
          {tickets.map((ticket) => (
            <TicketListItem
              key={ticket.id}
              ticket={ticket}
              selected={ticket.id === selectedId}
              onClick={() => onSelect(ticket.id)}
            />
          ))}
          {hasMore && (
            <button
              onClick={onLoadMore}
              className="mt-1 h-10 w-full rounded-[10px] text-[13px] font-medium text-[#1d4ed8] hover:bg-[#f7f7f7]"
            >
              Carregar mais conversas
            </button>
          )}
        </>
      )}
    </div>
  </aside>
);

/** Qual conta do ML está ligada à Velo para este cliente (apelido + ID). */
const SupportMlAccount = ({ userId }: { userId: string }) => {
  const account = useMlAccountInfo(true, userId);
  return (
    <div>
      <MlConnectedAccount info={account.data} loading={account.isLoading} failed={account.isError} compact />
    </div>
  );
};

const CustomerContextPanel = ({
  ticket,
  customer,
  loading,
  refunding,
  previousTicketCount,
  onDirectRefund,
  onBackMobile,
  className = "flex",
}: {
  ticket: AdminTicket | null;
  customer: CustomerContextData | null;
  loading: boolean;
  refunding: boolean;
  previousTicketCount: number;
  onDirectRefund: (ticket: AdminTicket, customer: CustomerContextData) => void;
  onBackMobile: () => void;
  className?: string;
}) => {
  if (!ticket) {
    return (
      <aside className={`${className} min-h-0 flex-1 items-center justify-center border-l border-[#e3e3e3] px-8 text-center lg:flex-none`}>
        <div>
          <UserCircle2 size={24} strokeWidth={1.4} className="mx-auto text-[#afafa9]" />
          <p className="mt-3 text-[12.5px] leading-5 text-[#616161]">Selecione um atendimento para visualizar os dados do cliente.</p>
        </div>
      </aside>
    );
  }

  const data: CustomerContextData = customer ?? {
    name: ticket.user_name,
    email: ticket.user_email,
    avatar_url: ticket.user_avatar_url,
    plan: null,
    subscription_status: null,
    subscription_started_at: null,
    cancel_at_period_end: false,
    current_period_end: null,
    customer_since: null,
    last_seen_at: ticket.last_message_at ?? ticket.updated_at,
    payment_method: null,
    user_agent: null,
  };
  const subscriptionActive = ["active", "paid", "approved", "authorized"].includes(
    (data.subscription_status ?? "").toLowerCase(),
  );

  return (
    <aside className={`${className} min-h-0 flex-1 velo-scroll-oculto flex-col overflow-y-auto border-l border-[#e3e3e3] lg:flex-none`}>
      <div className="px-5 pb-5 pt-4">
        <button
          type="button"
          onClick={onBackMobile}
          className="mb-4 inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-[#e3e3e3] bg-white px-3 text-[12.5px] font-medium transition hover:bg-[#f7f7f7] xl:hidden"
        >
          <ArrowLeft size={14} />
          Voltar à conversa
        </button>
        <div className="flex items-center gap-3">
          <Avatar name={data.name} email={data.email} image={data.avatar_url} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold tracking-[-0.02em]">{data.name || "Usuário sem nome"}</p>
            <p className="mt-0.5 truncate text-[12.5px] text-[#616161]" title={data.email || undefined}>{data.email || "E-mail não informado"}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11.5px] font-medium">
          <span className="rounded-[6px] bg-[#f1f1f1] px-2 py-1 text-[#4a4a4a]">Plano {formatPlan(data.plan)}</span>
          <span className={`rounded-[6px] px-2 py-1 ${subscriptionActive ? "bg-[#e8f5ee] text-[#0c6b44]" : "bg-[#f1f1f1] text-[#616161]"}`}>
            {formatSubscriptionStatus(data.subscription_status)}
          </span>
          {data.cancel_at_period_end && (
            <span className="rounded-[6px] bg-[#fff4df] px-2 py-1 text-[#8a5300]">Renovação cancelada</span>
          )}
        </div>
        {data.cancel_at_period_end && subscriptionActive && data.current_period_end && (
          <p className="mt-2 text-[12px] text-[#616161]">
            Acesso até {new Date(data.current_period_end).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
          </p>
        )}
        <button
          type="button"
          onClick={() => onDirectRefund(ticket, data)}
          disabled={refunding || loading}
          className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-[#e3e3e3] bg-white text-[13px] font-medium shadow-[0_1px_0_rgba(26,26,26,0.07)] transition hover:bg-[#f7f7f7] disabled:opacity-60"
        >
          {refunding ? <Loader2 size={14} className="animate-spin" /> : <HandCoins size={15} strokeWidth={1.8} />}
          Dar reembolso
        </button>
      </div>

      <div className="border-t border-[#e3e3e3]">
        <ContextCard title="Informações do cliente">
          <ContextRow label="Cliente há" value={elapsedTime(data.customer_since)} />
          <ContextRow label="Última atividade" value={relativeTime(data.last_seen_at)} />
          <ContextRow label="Dispositivo" value={formatDevice(data.user_agent)} />
        </ContextCard>

        <ContextCard title="Assinatura">
          <ContextRow label="Plano atual" value={formatPlan(data.plan)} />
          <ContextRow label="Status" value={formatSubscriptionStatus(data.subscription_status)} />
          <ContextRow label="Assinante há" value={elapsedTime(data.subscription_started_at)} />
          <ContextRow label="Método de pagamento" value={formatPaymentMethod(data.payment_method)} />
        </ContextCard>

        <ContextCard title="Conta do Mercado Livre">
          <SupportMlAccount userId={ticket.user_id} />
        </ContextCard>

        <ContextCard title="Atendimento">
          <ContextRow label="Motivo" value={CATEGORY_META[ticket.category].label} />
          <ContextRow label="Ticket" value={`#${ticket.id.slice(0, 8)}`} />
          <ContextRow label="Aberto há" value={elapsedTime(ticket.created_at)} />
          <ContextRow label="Mensagens" value={String(ticket.message_count)} />
          <ContextRow label="Já abriu ticket antes" value={formatPreviousTickets(previousTicketCount)} />
        </ContextCard>

        <TicketDiagnostics ticketId={ticket.id} userEmail={data.email} />

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-3 text-[12px] text-[#616161]">
            <Loader2 size={12} className="animate-spin" /> Atualizando informações
          </div>
        ) : null}
      </div>
    </aside>
  );
};

type DiagnosticCheck = { key: string; label: string; status: "ok" | "warn" | "fail"; detail: string };

const TicketDiagnostics = ({ ticketId, userEmail }: { ticketId: string; userEmail: string | null }) => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ overall?: string; summary?: string; checks?: DiagnosticCheck[]; found?: boolean } | null>(null);

  const run = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("admin-user-diagnostics", {
        body: { query: userEmail || ticketId },
      });
      if (error) throw error;
      setResult(data as { overall?: string; summary?: string; checks?: DiagnosticCheck[]; found?: boolean });
      if (data && (data as { found?: boolean }).found === false) {
        toast.error("Não encontramos a conta deste usuário.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível consultar a conta.");
    } finally {
      setLoading(false);
    }
  };

  const tone = (status: string) =>
    status === "ok"
      ? "bg-[#e8f5ee] text-[#0c6b44]"
      : status === "warn"
        ? "bg-[#fff4df] text-[#8a5300]"
        : "bg-[#fdeeee] text-[#a32020]";

  return (
    <ContextCard title="Consulta da conta">
      <div>
        <button
          type="button"
          onClick={run}
          disabled={loading}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-[#e3e3e3] bg-white text-[13px] font-medium shadow-[0_1px_0_rgba(26,26,26,0.07)] transition hover:bg-[#f7f7f7] disabled:opacity-60"
        >
          {loading ? <Loader2 size={13} className="animate-spin" /> : <Stethoscope size={13} strokeWidth={2.1} />}
          {loading ? "Consultando..." : "Consultar conta do cliente"}
        </button>

        {result?.found ? (
          <div className="mt-3 space-y-1.5">
            <p className={`rounded-[8px] px-3 py-2 text-[12px] font-medium leading-[18px] ${tone(String(result.overall))}`}>
              {result.summary}
            </p>
            {(result.checks ?? []).map((check) => (
              <div key={check.key} className={`rounded-[8px] px-3 py-2 ${tone(check.status)}`}>
                <p className="text-[12px] font-semibold">{check.label}</p>
                <p className="mt-0.5 text-[12px] leading-[18px]">{check.detail}</p>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </ContextCard>
  );
};

const ContextCard = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="border-b border-[#ebebeb] px-5 py-4 last:border-b-0">
    <h3 className="mb-2.5 text-[13px] font-semibold tracking-[-0.01em]">{title}</h3>
    <div className="space-y-2">{children}</div>
  </section>
);

const ContextRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-start justify-between gap-4 text-[12.5px] leading-[18px]">
    <span className="shrink-0 text-[#616161]">{label}</span>
    <span className="min-w-0 break-words text-right font-medium">{value}</span>
  </div>
);

const FilterDropdown = <T extends string,>({
  label,
  value,
  options,
  onChange,
  alignRight = false,
}: {
  label: string;
  value: T;
  options: Array<FilterOption<T>>;
  onChange: (value: T) => void;
  alignRight?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const selectedOption = options.find((option) => option.value === value) ?? options[0];

  return (
    <div
      className="relative min-w-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex h-9 max-w-full items-center gap-1.5 rounded-[8px] px-2 text-left text-[12.5px] font-medium text-[#616161] transition hover:bg-[#f1f1f1] lg:h-8"
      >
        <span className="truncate">{selectedOption.label}</span>
        <ChevronDown size={12} className={`shrink-0 text-[#616161] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div
          role="listbox"
          aria-label={label}
          className={`absolute top-[calc(100%+4px)] z-40 w-[176px] overflow-hidden rounded-[10px] border border-[#e3e3e3] bg-white p-1 shadow-[0_12px_28px_rgba(26,26,26,0.14)] ${alignRight ? "right-0" : "left-0"}`}
        >
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={selected}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={`flex h-9 w-full items-center justify-between rounded-[7px] px-2 text-left text-[12.5px] font-medium transition ${
                  selected
                    ? "bg-[#f1f1f1] text-[#303030]"
                    : "text-[#4a4a4a] hover:bg-[#f7f7f7]"
                }`}
              >
                <span className="truncate">{option.label}</span>
                {selected ? <CheckCircle2 size={13} className="shrink-0 text-[#1d4ed8]" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

const TicketListItem = ({
  ticket,
  selected,
  onClick,
}: {
  ticket: AdminTicket;
  selected: boolean;
  onClick: () => void;
}) => {
  const meta = CATEGORY_META[ticket.category];
  const when = ticket.last_message_at ?? ticket.updated_at;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected ? "true" : undefined}
      className={`flex w-full gap-3 rounded-[10px] px-2.5 py-3 text-left transition ${selected ? "bg-[#ebebeb]" : "hover:bg-[#f7f7f7]"}`}
    >
      <Avatar name={ticket.user_name} email={ticket.user_email} image={ticket.user_avatar_url} size="md" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <p className={`min-w-0 flex-1 truncate text-[13.5px] ${ticket.unread ? "font-semibold" : "font-medium"}`}>{ticket.user_name || "Usuário sem nome"}</p>
          <span className="shrink-0 text-[11.5px] text-[#616161]" title={formatDateTime(when)}>{relativeTime(when)}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <p className={`min-w-0 flex-1 truncate text-[12.5px] leading-5 ${ticket.unread ? "text-[#303030]" : "text-[#616161]"}`}>{ticket.subject || ticket.last_message || meta.label}</p>
          {ticket.unread ? <span className="h-2 w-2 shrink-0 rounded-full bg-[#1d4ed8]" role="img" aria-label="Nova mensagem do cliente" title="Nova mensagem do cliente" /> : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-[#616161]">
          <span className="inline-flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
            {meta.label}
          </span>
          {ticket.needs_human ? <span className="font-medium text-[#8a5300]" title="Humano solicitado pela IA">Pede humano</span> : null}
          {ticket.ai_paused ? <span>IA pausada</span> : null}
        </div>
      </div>
    </button>
  );
};

const HEADER_BUTTON =
  "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] border border-[#e3e3e3] bg-white px-3 text-[12.5px] font-medium shadow-[0_1px_0_rgba(26,26,26,0.07)] transition hover:bg-[#f7f7f7] disabled:opacity-50";

const ConversationPanel = ({
  ticket,
  messages,
  loadingMessages,
  reply,
  setReply,
  replyTarget,
  onClearReplyTarget,
  replyImage,
  onReplyImage,
  onRemoveReplyImage,
  onSend,
  sending,
  onResolve,
  onToggleAi,
  togglingAi,
  resolving,
  onReopen,
  reopening,
  onEditMessage,
  onDeleteMessage,
  onReplyMessage,
  onRedirectMessage,
  messageActionPending,
  chatEndRef,
  onShowCustomerMobile,
  className = "flex",
}: {
  ticket: AdminTicket | null;
  messages: SupportMessage[];
  loadingMessages: boolean;
  reply: string;
  setReply: (value: string) => void;
  replyTarget: SupportReplyReference | null;
  onClearReplyTarget: () => void;
  replyImage: File | null;
  onReplyImage: (file: File) => void;
  onRemoveReplyImage: () => void;
  onSend: () => void;
  sending: boolean;
  onResolve: () => void;
  resolving: boolean;
  onReopen: () => void;
  reopening: boolean;
  onToggleAi: () => void;
  togglingAi: boolean;
  onEditMessage: (message: SupportMessage, text: string) => Promise<SupportMessage>;
  onDeleteMessage: (message: SupportMessage) => Promise<SupportMessage>;
  onReplyMessage: (message: SupportMessage) => void;
  onRedirectMessage: (message: SupportMessage) => void;
  messageActionPending: boolean;
  chatEndRef: React.RefObject<HTMLDivElement>;
  onShowCustomerMobile: () => void;
  className?: string;
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messageScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ticket || loadingMessages) return;

    const scrollToBottom = () => {
      if (messageScrollRef.current) {
        messageScrollRef.current.scrollTop = messageScrollRef.current.scrollHeight;
      }
      chatEndRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
    };

    scrollToBottom();
    const frame = window.requestAnimationFrame(scrollToBottom);
    const timeout = window.setTimeout(scrollToBottom, 90);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [chatEndRef, loadingMessages, messages.length, ticket?.id]);

  if (!ticket) {
    return (
      <section className={`${className} min-h-0 flex-1 items-center justify-center lg:flex-none`}>
        <div className="max-w-sm text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#f1f1f1] text-[#616161]">
            <MessageCircle size={21} strokeWidth={1.5} />
          </div>
          <h2 className="mt-4 text-[16px] font-semibold tracking-[-0.02em]">Selecione uma conversa</h2>
          <p className="mt-1.5 text-[13px] leading-5 text-[#616161]">Escolha um cliente na fila para ler e responder ao atendimento.</p>
        </div>
      </section>
    );
  }

  const meta = CATEGORY_META[ticket.category];
  const closed = ticket.status === "closed";

  return (
    <section className={`${className} min-h-0 min-w-0 flex-1 flex-col lg:flex-none`}>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-b border-[#e3e3e3] px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1 basis-[180px]">
          <h2 className="truncate text-[15px] font-semibold tracking-[-0.02em]" title={ticket.subject || meta.label}>
            {ticket.subject || meta.label}
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-[#616161]">
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
              {meta.label}
            </span>
            <span>#{ticket.id.slice(0, 8)}</span>
            <span>{ticket.message_count} {ticket.message_count === 1 ? "mensagem" : "mensagens"}</span>
            <span>aberto {relativeTime(ticket.created_at)}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onShowCustomerMobile} className={`${HEADER_BUTTON} xl:hidden`}>
            <UserCircle2 size={14} />
            Cliente
          </button>
          <button
            type="button"
            onClick={onToggleAi}
            disabled={togglingAi}
            title={ticket.ai_paused ? "A IA não responde esta conversa" : "A IA responde esta conversa até alguém da equipe responder"}
            className={HEADER_BUTTON}
          >
            {togglingAi ? <Loader2 size={14} className="animate-spin" /> : ticket.ai_paused ? <Play size={14} /> : <Pause size={14} />}
            {ticket.ai_paused ? "Retomar IA" : "Pausar IA"}
          </button>
          {closed ? (
            <button type="button" onClick={onReopen} disabled={reopening} className={HEADER_BUTTON}>
              {reopening ? <Loader2 size={14} className="animate-spin" /> : <RefreshCcw size={14} />}
              Reabrir ticket
            </button>
          ) : (
            <button type="button" onClick={onResolve} disabled={resolving} className={HEADER_BUTTON}>
              {resolving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
              Resolvido
            </button>
          )}
        </div>
      </header>

      <div ref={messageScrollRef} className="velo-scroll-oculto min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-6 sm:px-6">
        {loadingMessages ? (
          <MessageSkeleton />
        ) : messages.length === 0 ? (
          <div className="flex h-full min-h-[320px] items-center justify-center text-center">
            <div>
              <MessageCircle size={22} className="mx-auto text-[#b1b1ab]" strokeWidth={1.5} />
              <p className="mt-3 text-[13.5px] font-medium text-[#616161]">O usuário ainda não enviou mensagens.</p>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-[720px]">
            {messages.map((message, index) => message.internal ? (
              <div key={message.id} className="mt-6 flex items-start gap-2 rounded-[10px] bg-[#fff4df] px-3.5 py-2.5 text-[12.5px] leading-5 text-[#7a4a00]">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">Aviso interno · visível só para a equipe</p>
                  <p>{message.message}</p>
                  <p className="mt-0.5 text-[11.5px] text-[#8a5300]">{formatDateTime(message.created_at)}</p>
                </div>
              </div>
            ) : (
              <ThreadMessage
                key={message.id}
                message={message}
                index={index}
                startsGroup={messages[index - 1]?.sender !== message.sender || !!messages[index - 1]?.internal}
                customerName={ticket.user_name}
                customerEmail={ticket.user_email}
                customerAvatar={ticket.user_avatar_url}
                onEditMessage={onEditMessage}
                onDeleteMessage={onDeleteMessage}
                onReplyMessage={onReplyMessage}
                onRedirectMessage={onRedirectMessage}
                actionPending={messageActionPending}
              />
            ))}
            <div ref={chatEndRef} />
          </div>
        )}
      </div>

      <div className="px-3 pb-3 sm:px-6 sm:pb-5">
        <div className="mx-auto max-w-[720px] overflow-hidden rounded-[20px] border border-[#e3e3e3] bg-white shadow-[0_4px_20px_rgba(0,0,0,0.22)] transition focus-within:border-[#d4d4d4]">
          {replyTarget ? (
            <div className="mx-3 mt-3 flex items-start gap-2 rounded-[8px] border-l-[3px] border-l-[#1d4ed8] bg-[#f7f7f7] px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold leading-4">{replyTarget.author}</p>
                <p className="mt-0.5 line-clamp-2 text-[12px] leading-4 text-[#616161]">{replyTarget.text}</p>
              </div>
              <button
                type="button"
                onClick={onClearReplyTarget}
                className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[#8a94a5] transition hover:bg-white hover:text-[#1f2937]"
                aria-label="Remover resposta"
              >
                <X size={13} />
              </button>
            </div>
          ) : null}
          <textarea
            aria-label="Responder ticket"
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            onPaste={(event) => {
              if (closed || sending) return;
              const item = Array.from(event.clipboardData?.items ?? []).find((i) => i.kind === "file" && i.type.startsWith("image/"));
              const file = item?.getAsFile();
              if (file) {
                event.preventDefault();
                onReplyImage(file);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                if ((reply.trim() || replyImage) && !sending && !closed) onSend();
              }
            }}
            disabled={closed}
            placeholder={closed ? "Ticket resolvido" : `Responder para ${ticket.user_name || "o cliente"}...`}
            className="block max-h-[220px] min-h-[52px] w-full resize-none bg-transparent px-4 pb-1 pt-4 text-[16px] leading-6 outline-none [field-sizing:content] placeholder:text-[#757575] disabled:text-[#8a8a8a] sm:text-[15px]"
          />
          {replyImage ? <SupportImagePreview file={replyImage} onRemove={onRemoveReplyImage} /> : null}
          <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
            <div className="flex items-center gap-1">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onReplyImage(file);
                  event.currentTarget.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={sending || closed}
                className={`flex h-8 w-8 items-center justify-center rounded-[8px] transition ${replyImage ? "bg-[#eaf0ff] text-[#1d4ed8]" : "text-[#616161] hover:bg-[#f1f1f1] hover:text-[#303030]"}`}
                aria-label="Anexar imagem"
                title="Anexar imagem (até 8 MB)"
              >
                <Plus size={18} strokeWidth={1.8} />
              </button>
              <VoiceDictationButton value={reply} onChange={setReply} disabled={sending || closed} />
            </div>
            <span className="ml-auto hidden truncate text-[12px] text-[#616161] sm:inline">Suporte Velo</span>
            <button
              type="button"
              onClick={onSend}
              disabled={closed || sending || (!reply.trim() && !replyImage)}
              aria-label="Enviar resposta"
              title="Enviar resposta (Enter)"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-[#303030] text-white transition disabled:cursor-not-allowed disabled:opacity-35"
            >
              {sending ? <Loader2 size={16} className="animate-spin" /> : <ArrowUp size={18} strokeWidth={2.2} />}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

const ThreadMessage = ({
  message,
  index,
  startsGroup,
  customerName,
  customerEmail,
  customerAvatar,
  onEditMessage,
  onDeleteMessage,
  onReplyMessage,
  onRedirectMessage,
  actionPending,
}: {
  message: SupportMessage;
  index: number;
  /** Primeira de uma sequência da mesma pessoa: só ela leva o nome. */
  startsGroup: boolean;
  customerName: string | null;
  customerEmail: string | null;
  customerAvatar: string | null;
  onEditMessage: (message: SupportMessage, text: string) => Promise<SupportMessage>;
  onDeleteMessage: (message: SupportMessage) => Promise<SupportMessage>;
  onReplyMessage: (message: SupportMessage) => void;
  onRedirectMessage: (message: SupportMessage) => void;
  actionPending: boolean;
}) => {
  const admin = message.sender === "admin";
  const automatic = message.sender === "ai";
  const supportSide = admin || automatic;
  const parsed = parseSupportMessage(message.message);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(parsed.text);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [contextMenuPlacement, setContextMenuPlacement] = useState<"above" | "below">("above");
  const [editWidth, setEditWidth] = useState<number | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current === null) return;
    window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = null;
    longPressStartRef.current = null;
  };

  const openContextMenu = () => {
    const rect = bubbleRef.current?.getBoundingClientRect();
    const estimatedMenuHeight = admin ? 160 : 82;
    const scrollContainer = bubbleRef.current?.closest(".velo-scroll-oculto");
    const boundaryTop = scrollContainer?.getBoundingClientRect().top ?? 0;
    const availableAbove = rect ? rect.top - boundaryTop : Number.POSITIVE_INFINITY;
    setContextMenuPlacement(availableAbove < estimatedMenuHeight + 14 ? "below" : "above");
    setContextMenuOpen(true);
  };

  useEffect(() => {
    setDraft(parsed.text);
    setEditWidth(null);
  }, [parsed.text]);

  useEffect(() => {
    if (!editing || !textareaRef.current) return;
    textareaRef.current.style.height = "auto";
    textareaRef.current.style.height = `${Math.max(34, textareaRef.current.scrollHeight)}px`;
  }, [draft, editing]);

  useEffect(() => {
    if (!contextMenuOpen) return;

    const close = () => setContextMenuOpen(false);
    document.addEventListener("click", close);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("click", close);
      window.removeEventListener("blur", close);
    };
  }, [contextMenuOpen]);

  useEffect(() => clearLongPressTimer, []);

  const saveEdit = async () => {
    await onEditMessage(message, draft);
    setEditing(false);
    setEditWidth(null);
  };

  const deleteCurrentMessage = async () => {
    if (!window.confirm("Excluir esta mensagem do suporte?")) return;
    await onDeleteMessage(message);
  };

  return (
    <motion.article
      initial={{ opacity: 0, y: 8, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.28, delay: Math.min(index * 0.025, 0.18), ease: [0.22, 1, 0.36, 1] }}
      className={`group/message flex first:mt-0 ${startsGroup ? "mt-7" : "mt-2"} ${supportSide ? "justify-end" : "justify-start"}`}
      onContextMenu={(event) => {
        if (editing) return;
        event.preventDefault();
        openContextMenu();
      }}
      onClick={(event) => {
        if (!suppressNextClickRef.current) return;
        event.stopPropagation();
        suppressNextClickRef.current = false;
      }}
    >
      <div className={`relative flex min-w-0 max-w-[85%] flex-col ${supportSide ? "items-end" : "items-start"}`}>
        {startsGroup ? (
          <div className="mb-2 flex items-center gap-2 text-[12.5px] font-medium text-[#616161]">
            {!supportSide ? <Avatar name={customerName} email={customerEmail} image={customerAvatar} size="xs" /> : (
              // Fundo branco fixo (por style, para o tema escuro não trocar): o Tilo some no escuro.
              <span className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full" style={{ backgroundColor: "#ffffff" }}>
                <AtlasAvatarIcon size={24} />
              </span>
            )}
            <span className="truncate">{automatic ? "Atendimento automático" : admin ? "Suporte Velo" : customerName || "Usuário"}</span>
          </div>
        ) : null}
        <div
          ref={bubbleRef}
          style={editing && editWidth ? { width: `${editWidth}px` } : undefined}
          onPointerDown={(event) => {
            if (editing || event.pointerType === "mouse") return;
            clearLongPressTimer();
            longPressStartRef.current = { x: event.clientX, y: event.clientY };
            longPressTimerRef.current = window.setTimeout(() => {
              openContextMenu();
              suppressNextClickRef.current = true;
              longPressTimerRef.current = null;
            }, 520);
          }}
          onPointerUp={clearLongPressTimer}
          onPointerCancel={clearLongPressTimer}
          onPointerLeave={clearLongPressTimer}
          onPointerMove={(event) => {
            if (!longPressStartRef.current) return;
            const distance = Math.hypot(event.clientX - longPressStartRef.current.x, event.clientY - longPressStartRef.current.y);
            if (distance > 8) clearLongPressTimer();
          }}
          className={`max-w-full select-text rounded-[18px] px-4 py-2.5 text-[#303030] ${supportSide ? "bg-white" : "bg-[#e6e6e6]"}`}
        >
          {editing ? (
            <div className="space-y-3">
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                rows={1}
                className="block min-h-[34px] w-full resize-none overflow-hidden bg-transparent text-[16px] leading-6 outline-none sm:text-[15px]"
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraft(parsed.text);
                    setEditing(false);
                    setEditWidth(null);
                  }}
                  className="h-8 rounded-[8px] px-3 text-[12.5px] font-medium transition hover:bg-[#e3e3e3]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void saveEdit()}
                  disabled={actionPending}
                  className="h-8 rounded-[8px] bg-[#303030] px-3 text-[12.5px] font-medium text-white transition disabled:opacity-50"
                >
                  Salvar
                </button>
              </div>
            </div>
          ) : (
            <SupportMessageMedia
              value={message.message}
              textClassName="whitespace-pre-wrap break-words text-[15px] leading-[1.6] text-[#303030]"
              imageClassName="max-h-[300px] max-w-full w-full sm:max-h-[340px] sm:max-w-[460px]"
              tone="admin"
            />
          )}
        </div>
        {!editing ? (
          <div className={`mt-1 flex h-7 items-center gap-1 px-1 text-[#616161] ${supportSide ? "flex-row-reverse" : ""}`}>
            <span className="text-[11.5px]">{formatDateTime(message.created_at)}</span>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                if (contextMenuOpen) setContextMenuOpen(false);
                else openContextMenu();
              }}
              className={`grid h-7 w-7 place-items-center rounded-[7px] transition hover:bg-[#f1f1f1] hover:text-[#303030] focus-visible:opacity-100 ${
                contextMenuOpen ? "opacity-100" : "opacity-100 lg:opacity-0 lg:group-hover/message:opacity-100"
              }`}
              aria-label="Abrir opções da mensagem"
              aria-expanded={contextMenuOpen}
            >
              <Ellipsis size={15} />
            </button>
          </div>
        ) : null}
        {contextMenuOpen ? (
          <div
            className={`absolute z-[70] w-44 overflow-hidden rounded-[10px] border border-[#e3e3e3] bg-white py-1.5 shadow-[0_12px_28px_rgba(26,26,26,0.16)] ${
              contextMenuPlacement === "above" ? "bottom-8" : "top-[calc(100%+2px)]"
            } ${supportSide ? "right-0" : "left-0"}`}
            onClick={(event) => event.stopPropagation()}
            onContextMenu={(event) => event.preventDefault()}
          >
            <button
              type="button"
              onClick={() => {
                setContextMenuOpen(false);
                const text = (parsed.text || message.message || "").trim();
                navigator.clipboard
                  .writeText(text)
                  .then(() => toast.success("Mensagem copiada"))
                  .catch(() => toast.error("Não foi possível copiar"));
              }}
              className="flex h-9 w-full items-center gap-2 px-3 text-left text-[13px] font-medium transition hover:bg-[#f1f1f1]"
            >
              <Copy size={13} />
              Copiar
            </button>
            <button
              type="button"
              onClick={() => {
                setContextMenuOpen(false);
                onReplyMessage(message);
              }}
              className="flex h-9 w-full items-center gap-2 px-3 text-left text-[13px] font-medium transition hover:bg-[#f1f1f1] disabled:opacity-50"
            >
              <Reply size={13} />
              Responder
            </button>
            <button
              type="button"
              onClick={() => {
                setContextMenuOpen(false);
                onRedirectMessage(message);
              }}
              disabled={actionPending}
              className="flex h-9 w-full items-center gap-2 px-3 text-left text-[13px] font-medium transition hover:bg-[#f1f1f1] disabled:opacity-50"
            >
              <Route size={13} />
              Redirecionar
            </button>
            {admin ? (
              <>
                <div className="my-1 h-px bg-[#eef1f6]" />
                <button
                  type="button"
                  onClick={() => {
                    setContextMenuOpen(false);
                    setEditWidth(bubbleRef.current?.offsetWidth ?? null);
                    setEditing(true);
                  }}
                  disabled={actionPending}
                  className="flex h-9 w-full items-center gap-2 px-3 text-left text-[13px] font-medium transition hover:bg-[#f1f1f1] disabled:opacity-50"
                >
                  <Pencil size={13} />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenuOpen(false);
                    void deleteCurrentMessage();
                  }}
                  disabled={actionPending}
                  className="flex h-9 w-full items-center gap-2 px-3 text-left text-[12px] font-semibold text-[#B91C1C] transition hover:bg-[#FEF2F2] disabled:opacity-50"
                >
                  <Trash2 size={13} />
                  Excluir
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </motion.article>
  );
};

const Avatar = ({
  name,
  email,
  image,
  size,
}: {
  name?: string | null;
  email?: string | null;
  image?: string | null;
  size: "xs" | "sm" | "md" | "lg";
}) => {
  const sizeClass =
    size === "lg"
      ? "h-11 w-11 text-[14px]"
      : size === "md"
        ? "h-9 w-9 text-[12px]"
        : size === "sm"
          ? "h-8 w-8 text-[11px]"
          : "h-6 w-6 text-[9px]";
  return (
    <div className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#e3e3e3] font-semibold text-[#4a4a4a] ${sizeClass}`}>
      <span>{getInitials(name, email)}</span>
      {image ? (
        <img
          src={image}
          alt={`Foto de ${name || "cliente"}`}
          className="absolute inset-0 h-full w-full object-cover"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ) : null}
    </div>
  );
};

const TicketListSkeleton = () => (
  <div className="divide-y divide-[#ebebeb]">
    {Array.from({ length: 7 }, (_, index) => (
      <div key={index} className="flex gap-3 px-4 py-4">
        <div className="h-8 w-8 animate-pulse rounded-full bg-[#e9e9e5]" />
        <div className="flex-1">
          <div className="h-2.5 w-2/3 animate-pulse rounded bg-[#e5e5e1]" />
          <div className="mt-2 h-2 w-4/5 animate-pulse rounded bg-[#eeeeeb]" />
          <div className="mt-3 h-4 w-20 animate-pulse rounded-full bg-[#e9e9e5]" />
        </div>
      </div>
    ))}
  </div>
);

const MessageSkeleton = () => (
  <div className="mx-auto max-w-[760px] space-y-4">
    {Array.from({ length: 3 }, (_, index) => (
      <div key={index} className="rounded-[13px] border border-[#e6e6e2] bg-white p-4">
        <div className="flex gap-3">
          <div className="h-8 w-8 animate-pulse rounded-full bg-[#e9e9e5]" />
          <div className="flex-1">
            <div className="h-2.5 w-28 animate-pulse rounded bg-[#e5e5e1]" />
            <div className="mt-4 h-2.5 w-full animate-pulse rounded bg-[#eeeeeb]" />
            <div className="mt-2 h-2.5 w-4/5 animate-pulse rounded bg-[#eeeeeb]" />
          </div>
        </div>
      </div>
    ))}
  </div>
);

export default AdminSupportPage;
