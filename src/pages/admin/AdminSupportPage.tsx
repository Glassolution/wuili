/* eslint-disable @typescript-eslint/no-explicit-any -- As tabelas de suporte ainda não constam nos tipos gerados do Supabase; os resultados são normalizados nos tipos locais abaixo. */
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { HandCoins, Loader2, Lock, Route, X } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { useAdminPolling } from "@/components/admin/adminLayoutContext";
import { useAdminAba } from "@/lib/adminAbas";
import { useUnreadSupportTickets } from "@/hooks/useUnreadSupportTickets";
import { usePageVisible } from "@/hooks/usePageVisible";
import { Conversa } from "@/components/admin/suporte/Conversa";
import { DadosDoCliente } from "@/components/admin/suporte/DadosDoCliente";
import type { AdminTicket, CustomerContextData, SupportMessage, TicketCategory } from "@/components/admin/suporte/tipos";
import { CaixaDeEntrada, type TicketDateFilter, type TicketStatusFilter, type TicketView } from "@/components/admin/suporte/CaixaDeEntrada";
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

type MobileSupportPanel = "inbox" | "conversation" | "customer";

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
  const [view, setView] = useAdminAba<TicketView>(["all", "new", "in_progress", "human"]);
  const [statusFilter, setStatusFilter] = useState<TicketStatusFilter>("open");
  const [dateFilter, setDateFilter] = useState<TicketDateFilter>("all");
  const [dadosAbertos, setDadosAbertos] = useState(false);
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
  const { data: naoLidos = 0 } = useUnreadSupportTickets();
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
    <AdminShell active="support" userId={user.id} fullBleed>
      <>
        <div className="sup flex h-full min-h-0 flex-col overflow-hidden lg:grid"
          data-dados={(openTicket && dadosAbertos) || undefined}
        >
          <MobileSupportTabs
            active={mobilePanel}
            hasTicket={!!openTicket}
            openTickets={ticketPage?.openCount ?? 0}
            onChange={setMobilePanel}
          />
          <CaixaDeEntrada
            tickets={visibleTickets}
            naoLidos={naoLidos}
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

          <Conversa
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
            onReopen={() => reopenTicket.mutate()}
            reopening={reopenTicket.isPending}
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
            dadosAbertos={dadosAbertos}
            onDados={() => {
              setDadosAbertos((aberto) => !aberto);
              setMobilePanel("customer");
            }}
            className={mobilePanel === "conversation" ? "flex" : "hidden lg:flex"}
          />

          {openTicket ? (
            <DadosDoCliente
              ticket={openTicket}
              avisos={messages.filter((message) => message.internal)}
              customer={customerContext ?? null}
              loading={loadingCustomerContext}
              refunding={directRefund.isPending}
              previousTicketCount={previousTicketCount}
              onDirectRefund={(ticket, customer) => setDirectRefundTarget({ ticket, customer })}
              onToggleAi={() => toggleAi.mutate()}
              togglingAi={toggleAi.isPending}
              onResolve={() => closeTicket.mutate()}
              resolving={closeTicket.isPending}
              onReopen={() => reopenTicket.mutate()}
              reopening={reopenTicket.isPending}
              onFechar={() => {
                setDadosAbertos(false);
                setMobilePanel("conversation");
              }}
              className={`${mobilePanel === "customer" ? "flex" : "hidden"} ${dadosAbertos ? "lg:flex" : "lg:hidden"}`}
            />
          ) : null}
        </div>

        {directRefundTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/35 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-[0_24px_80px_rgba(15,23,42,0.22)]">
              <div className="flex items-start gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
                  <HandCoins size={19} strokeWidth={2} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#171715]">Dar reembolso agora?</h2>
                  <p className="mt-1 text-[12.5px] leading-5 text-[#667085]">
                    Isso vai processar automaticamente o reembolso da assinatura ativa deste cliente.
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 text-[12px] text-[#475569]">
                <p className="font-semibold text-[#171715]">{directRefundTarget.customer.name || "Cliente sem nome"}</p>
                <p className="mt-0.5">{directRefundTarget.customer.email || "E-mail não informado"}</p>
                <p className="mt-2 text-[11px] text-[#64748B]">Ticket #{directRefundTarget.ticket.id.slice(0, 8)}</p>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDirectRefundTarget(null)}
                  disabled={directRefund.isPending}
                  className="inline-flex h-10 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-4 text-[12px] font-semibold text-[#475569] transition hover:border-[#CBD5E1] hover:bg-[#F8FAFC] disabled:opacity-60"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => directRefund.mutate(directRefundTarget)}
                  disabled={directRefund.isPending}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[12px] font-semibold text-white shadow-[0_10px_24px_rgba(37,99,235,0.22)] transition hover:bg-[#1D4ED8] disabled:opacity-70"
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
    </AdminShell>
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
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#2563EB]">Redirecionar usuário</p>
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
              <span className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8A93A3]">Destino</span>
              {selectedPreset ? (
                <span className="truncate rounded-full bg-[#EEF4FF] px-2.5 py-1 text-[10px] font-bold text-[#2563EB]">
                  {selectedPreset.label}
                </span>
              ) : null}
            </div>
            <div className="grid max-h-[230px] grid-cols-2 gap-1.5 overflow-y-auto rounded-[14px] border border-[#E5EAF3] bg-[#F8FAFC] p-1.5 sm:grid-cols-3">
              {REDIRECT_OPTIONS.map((option) => {
                const selected = option.url === draft.url;
                return (
                  <button
                    key={option.url}
                    type="button"
                    onClick={() => onChange({ ...draft, label: option.label, url: option.url })}
                    className={`min-h-10 rounded-[10px] px-3 py-2 text-left text-[12px] font-semibold transition ${
                      selected
                        ? "bg-[#2563EB] text-white shadow-[0_8px_18px_rgba(37,99,235,0.22)]"
                        : "bg-white text-[#334155] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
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
              <span className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8A93A3]">Texto do botão</span>
              <input
                value={draft.label}
                onChange={(event) => onChange({ ...draft, label: event.target.value })}
                placeholder="Abrir pedidos"
                className="mt-1.5 h-10 w-full rounded-[11px] border border-[#DDE4EF] bg-white px-3 text-[12.5px] font-semibold text-[#111827] outline-none transition placeholder:text-[#A7B0BE] focus:border-[#93B4FF] focus:ring-2 focus:ring-[#DBEAFE]"
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8A93A3]">Link interno</span>
              <input
                value={draft.url}
                onChange={(event) => onChange({ ...draft, url: event.target.value })}
                placeholder="/dashboard/pedidos"
                className="mt-1.5 h-10 w-full rounded-[11px] border border-[#DDE4EF] bg-white px-3 text-[12.5px] font-semibold text-[#111827] outline-none transition placeholder:text-[#A7B0BE] focus:border-[#93B4FF] focus:ring-2 focus:ring-[#DBEAFE]"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8A93A3]">Mensagem curta</span>
            <input
              value={draft.note}
              onChange={(event) => onChange({ ...draft, note: event.target.value })}
              placeholder="Use este atalho para ir direto para a página certa."
              className="mt-1.5 h-10 w-full rounded-[11px] border border-[#DDE4EF] bg-white px-3 text-[12.5px] text-[#111827] outline-none transition placeholder:text-[#A7B0BE] focus:border-[#93B4FF] focus:ring-2 focus:ring-[#DBEAFE]"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 border-t border-[#EEF2F7] px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            className="inline-flex h-10 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-4 text-[12px] font-semibold text-[#475569] transition hover:border-[#CBD5E1] hover:bg-[#F8FAFC] disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onSend}
            disabled={sending || !canSend}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[12px] font-semibold text-white shadow-[0_10px_24px_rgba(37,99,235,0.22)] transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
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
    <div className="shrink-0 border-b border-[#e1e1dd] bg-[#f7f7f5] px-3 py-2 lg:hidden">
      <div className="grid grid-cols-3 gap-1 rounded-[12px] border border-[#deded9] bg-white p-1 shadow-[0_1px_2px_rgba(20,20,16,0.035)]">
        {items.map((item) => {
          const selected = active === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => onChange(item.value)}
              disabled={item.disabled}
              className={`flex h-9 min-w-0 items-center justify-center gap-1 rounded-[9px] px-2 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                selected ? "bg-[#20201e] text-white" : "text-[#686862] hover:bg-[#f1f1ee] hover:text-[#20201e]"
              }`}
            >
              <span className="truncate">{item.label}</span>
              {item.count && item.count > 0 ? (
                <span className={`rounded-full px-1.5 text-[9px] ${selected ? "bg-white/18 text-white" : "bg-[#ecece8] text-[#5d5d57]"}`}>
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

export default AdminSupportPage;
