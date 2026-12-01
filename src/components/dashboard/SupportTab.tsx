/* Configurações › Suporte (refeito em 30/11/2026, pedido do dono: "simples").
 *
 * Duas telas dentro do próprio modal das Configurações:
 * 1. Abrir: texto curto e infos à esquerda; à direita um cartão cinza com
 *    "Sobre o quê?" + "Sua dúvida" e o botão preto (modelo "Talk to our support
 *    team" que o dono mandou, só estrutura e estilo). Embaixo, os atendimentos.
 * 2. Chat: ao enviar (ou clicar num atendimento) a conversa abre no lugar, com
 *    "Voltar". Tempo real, anexo de imagem e "digitando" seguem como antes.
 * O assunto do ticket é o começo da dúvida (o admin vê assunto + categoria).
 */
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, ArrowUp, ChevronRight, Loader2, Paperclip } from "lucide-react";
import { Mail01Icon, Message01Icon, Notification03Icon } from "hugeicons-react";
import { veloToast as toast } from "@/components/ui/velo-toast";
import AtlasAvatarIcon from "@/components/dashboard/AtlasAvatarIcon";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { notifyNewSupportTicketEmail } from "@/lib/supportEmail";
import {
  ACTIVE_SUPPORT_TICKET_EVENT,
  CATEGORY_LABEL,
  formatTicketDate as formatDate,
  playSoftSupportNotification,
  protocolo,
  readActiveSupportTicketId,
  setActiveSupportTicketId,
  shouldAnnounceSupportReply,
  SUPPORT_CATEGORIES,
  buildSupportImageMessage,
  removeSupportImage,
  supportDb as db,
  touchSupportTicket,
  uploadSupportImage,
  validateSupportImage,
  type SupportMessage,
  type SupportTicket,
  type TicketCategory,
} from "@/lib/support";
import SupportImagePreview from "@/components/support/SupportImagePreview";
import SupportMessageMedia from "@/components/support/SupportMessageMedia";

const TRIAL_REASON_MESSAGES: Record<string, string> = {
  bug: "Olá! Estou no período de trial e encontrei um bug na plataforma. Poderiam me ajudar?",
  refund: "Olá! Estou no período de trial e gostaria de solicitar um reembolso. Poderiam me orientar?",
  billing: "Olá! Tenho uma dúvida sobre cobrança relacionada ao meu trial. Podem me ajudar?",
  other: "Olá! Preciso de ajuda com um assunto relacionado ao meu trial.",
};

const TRIAL_REASON_CATEGORY: Record<string, TicketCategory> = {
  bug: "bug",
  refund: "reembolso",
  billing: "financeiro",
  other: "outros",
};

const announceSupportReply = (message: SupportMessage) => {
  if (!shouldAnnounceSupportReply(message)) return;
  playSoftSupportNotification();
  toast.info("Nova resposta do suporte recebida.");
};

/* Assunto = primeira linha da dúvida, cortada sem quebrar palavra. */
const assuntoDaDuvida = (texto: string) => {
  const linha = texto.split("\n").find((item) => item.trim())?.trim() ?? texto.trim();
  if (linha.length <= 80) return linha;
  const corte = linha.slice(0, 80);
  return `${corte.slice(0, corte.lastIndexOf(" ") > 40 ? corte.lastIndexOf(" ") : 80)}…`;
};

/* ──── estilos ──── */
const foco = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40";
const rotulo = "mb-1.5 block text-[13px] font-medium text-[#2A2A28] dark:text-zinc-300";
const campo =
  "w-full rounded-[9px] border border-transparent bg-white px-3.5 text-[14px] text-[#141414] outline-none transition placeholder:text-[#A8A8A4] focus:border-[#D6D6D2] focus:ring-2 focus:ring-black/[0.04] dark:bg-[#18181B] dark:text-white";
const botaoPreto =
  `${foco} inline-flex h-10 items-center justify-center gap-2 rounded-[9px] bg-[#111111] px-4 text-[14px] font-medium text-white transition-colors hover:bg-[#2A2A2A] disabled:cursor-default disabled:bg-[#B9B9B6] dark:bg-white dark:text-black`;

const SupportTab = () => {
  const { user } = useAuth();

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);

  // Formulário
  const [formCategory, setFormCategory] = useState<TicketCategory>("outros");
  const [formDescription, setFormDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Conversa do atendimento aberto na tela
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [input, setInput] = useState("");
  const [messageImage, setMessageImage] = useState<File | null>(null);
  const [sending, setSending] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();
  const trialAutoOpenRef = useRef(false);

  const selectedTicket = tickets.find((t) => t.id === selectedId) ?? null;
  const assistantIsReplying = Boolean(
    selectedTicket?.status === "open" && messages.length > 0 && messages[messages.length - 1]?.sender === "user",
  );

  /* ── carrega os atendimentos da pessoa ── */
  useEffect(() => {
    if (!user?.id) {
      setTickets([]);
      return;
    }

    let active = true;

    const loadTickets = async () => {
      setTicketsLoading(true);
      try {
        const { data, error } = await db
          .from("support_tickets")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false });

        if (!active) return;
        if (error) throw error;

        const nextTickets = (data ?? []) as SupportTicket[];
        setTickets(nextTickets);

        const activeTicketId = readActiveSupportTicketId();
        const activeTicket = nextTickets.find((ticket) => ticket.id === activeTicketId && ticket.status === "open");
        if (activeTicket) {
          setSelectedId(activeTicket.id);
        } else if (activeTicketId) {
          setActiveSupportTicketId(null);
        }
      } catch (error) {
        console.error(error);
        if (active) toast.error("Não foi possível carregar seus atendimentos.");
      } finally {
        if (active) setTicketsLoading(false);
      }
    };

    void loadTickets();

    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    const syncActiveTicket = (event: Event) => {
      const ticketId =
        event instanceof CustomEvent && typeof event.detail?.ticketId === "string"
          ? event.detail.ticketId
          : readActiveSupportTicketId();

      if (ticketId) setSelectedId(ticketId);
    };

    window.addEventListener(ACTIVE_SUPPORT_TICKET_EVENT, syncActiveTicket);
    return () => window.removeEventListener(ACTIVE_SUPPORT_TICKET_EVENT, syncActiveTicket);
  }, []);

  /* ── mensagens + tempo real do atendimento aberto ── */
  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }

    let cancelled = false;

    const loadMessages = async () => {
      setMessagesLoading(true);
      const { data, error } = await db
        .from("support_messages")
        .select("*")
        .eq("ticket_id", selectedId)
        .eq("internal", false)
        .order("created_at", { ascending: true });

      if (cancelled) return;
      setMessagesLoading(false);

      if (error) {
        toast.error("Não foi possível carregar a conversa.");
        return;
      }

      setMessages((data ?? []) as SupportMessage[]);
    };

    void loadMessages();

    const channel = supabase
      .channel(`support-ticket:${selectedId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "support_messages",
          filter: `ticket_id=eq.${selectedId}`,
        },
        (payload) => {
          const message = payload.new as SupportMessage;
          if ((message as { internal?: boolean }).internal) return;
          setMessages((prev) => (prev.some((item) => item.id === message.id) ? prev : [...prev, message]));
          announceSupportReply(message);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "support_tickets",
          filter: `id=eq.${selectedId}`,
        },
        (payload) => {
          const updated = payload.new as SupportTicket;
          setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
          if (updated.status === "closed" && readActiveSupportTicketId() === updated.id) {
            setActiveSupportTicketId(null);
          }
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [selectedId]);

  /* ── abrir atendimento ── */
  const createTicket = async (opts: {
    category: TicketCategory;
    subject: string;
    firstMessage: string;
  }): Promise<SupportTicket | null> => {
    if (!user?.id) {
      toast.error("Faça login para falar com o suporte.");
      return null;
    }

    try {
      const { data, error } = await db
        .from("support_tickets")
        .insert({
          user_id: user.id,
          status: "open",
          ai_active: false,
          category: opts.category,
          subject: opts.subject,
        })
        .select("*")
        .single();

      if (error) throw error;

      const created = data as SupportTicket;

      const { data: message, error: messageError } = await db
        .from("support_messages")
        .insert({
          ticket_id: created.id,
          user_id: user.id,
          message: opts.firstMessage,
          sender: "user",
        })
        .select("*")
        .single();

      if (messageError) throw messageError;

      await touchSupportTicket(created.id);

      setTickets((prev) => [created, ...prev]);
      setActiveSupportTicketId(created.id);

      notifyNewSupportTicketEmail(created.id, message.id).catch((err) => {
        console.error(err);
        toast.error(
          err instanceof Error ? err.message : "Atendimento aberto, mas não foi possível avisar os admins por e-mail.",
        );
      });

      return created;
    } catch (error) {
      console.error(error);
      toast.error("Não foi possível abrir o atendimento.");
      return null;
    }
  };

  const handleSubmitTicket = async () => {
    const description = formDescription.trim();
    if (!description) {
      toast.error("Escreva sua dúvida para o suporte entender seu caso.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await createTicket({
        category: formCategory,
        subject: assuntoDaDuvida(description),
        firstMessage: description,
      });
      if (created) {
        setFormDescription("");
        setFormCategory("outros");
        setSelectedId(created.id);
        setActiveSupportTicketId(created.id);
      }
    } finally {
      setSubmitting(false);
    }
  };

  /* ── mensagem dentro da conversa ── */
  const sendMessage = async () => {
    const trimmed = input.trim();
    if ((!trimmed && !messageImage) || sending || !user?.id || !selectedTicket || selectedTicket.status !== "open") return;

    setInput("");
    setSending(true);

    let uploadedPath: string | null = null;
    try {
      const attachment = messageImage
        ? await uploadSupportImage({ file: messageImage, ticketId: selectedTicket.id, userId: user.id })
        : null;
      uploadedPath = attachment?.path ?? null;
      const { data, error } = await db
        .from("support_messages")
        .insert({
          ticket_id: selectedTicket.id,
          user_id: user.id,
          message: attachment ? buildSupportImageMessage(attachment, trimmed) : trimmed,
          sender: "user",
        })
        .select("*")
        .single();

      if (error) throw error;

      await touchSupportTicket(selectedTicket.id);
      setMessages((prev) =>
        prev.some((item) => item.id === data.id) ? prev : [...prev, data as SupportMessage],
      );
      setMessageImage(null);
      setActiveSupportTicketId(selectedTicket.id);
    } catch (error) {
      if (uploadedPath) await removeSupportImage(uploadedPath);
      console.error(error);
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar sua mensagem ao suporte.");
      setInput(trimmed);
    } finally {
      setSending(false);
    }
  };

  /* ── abertura automática vinda do banner de trial ── */
  useEffect(() => {
    const reason = searchParams.get("trial_reason");
    if (!reason || !user?.id || ticketsLoading || trialAutoOpenRef.current) return;
    trialAutoOpenRef.current = true;

    const message = TRIAL_REASON_MESSAGES[reason] ?? TRIAL_REASON_MESSAGES.other;
    const category = TRIAL_REASON_CATEGORY[reason] ?? "outros";

    (async () => {
      const created = await createTicket({ category, subject: message.slice(0, 80), firstMessage: message });
      if (created) {
        setSelectedId(created.id);
        setActiveSupportTicketId(created.id);
      }
      const next = new URLSearchParams(searchParams);
      next.delete("trial_reason");
      setSearchParams(next, { replace: true });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, user?.id, ticketsLoading]);

  if (selectedTicket) {
    return (
      <ConversaDoAtendimento
        ticket={selectedTicket}
        messages={messages}
        loading={messagesLoading}
        sending={sending}
        assistantIsReplying={assistantIsReplying}
        input={input}
        image={messageImage}
        onInputChange={setInput}
        onImageChange={(file) => {
          const validationError = validateSupportImage(file);
          if (validationError) {
            toast.error(validationError);
            return;
          }
          setMessageImage(file);
        }}
        onImageRemove={() => setMessageImage(null)}
        onSend={sendMessage}
        onVoltar={() => {
          setSelectedId(null);
          setMessageImage(null);
          setInput("");
          setActiveSupportTicketId(null);
        }}
      />
    );
  }

  return (
    <div>
      <div className="grid gap-8 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)] md:gap-10">
        {/* Esquerda: o que acontece e onde chega a resposta. */}
        <div className="flex flex-col">
          <h2 className="text-[26px] font-semibold leading-[1.15] tracking-[-0.03em] text-[#141414] dark:text-white">
            Fale com o time da Velo
          </h2>
          <p className="mt-3 text-[14px] leading-[1.6] text-[#6B6B68] dark:text-zinc-400">
            Escreva sua dúvida e envie. O atendimento abre num chat aqui mesmo, onde você recebe a resposta.
          </p>
          <ul className="mt-8 space-y-3.5 md:mt-auto md:pt-8">
            <InfoDoSuporte Icone={Message01Icon}>Resposta no chat do atendimento</InfoDoSuporte>
            <InfoDoSuporte Icone={Notification03Icon}>Aviso no painel quando responderem</InfoDoSuporte>
            {user?.email && <InfoDoSuporte Icone={Mail01Icon}>{user.email}</InfoDoSuporte>}
          </ul>
        </div>

        {/* Direita: o formulário, num cartão cinza com campos brancos. */}
        <form
          className="rounded-[16px] bg-[#EDEDEB] p-5 dark:bg-white/[0.05] sm:p-6"
          onSubmit={(evento) => {
            evento.preventDefault();
            void handleSubmitTicket();
          }}
        >
          <label htmlFor="suporte-assunto" className={rotulo}>Sobre o quê?</label>
          <select
            id="suporte-assunto"
            value={formCategory}
            onChange={(e) => setFormCategory(e.target.value as TicketCategory)}
            className={`${campo} h-11 cursor-pointer`}
          >
            {SUPPORT_CATEGORIES.map((cat) => (
              <option key={cat.key} value={cat.key}>
                {cat.label}
              </option>
            ))}
          </select>

          <label htmlFor="suporte-duvida" className={`${rotulo} mt-4`}>Sua dúvida</label>
          <textarea
            id="suporte-duvida"
            value={formDescription}
            onChange={(e) => setFormDescription(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void handleSubmitTicket();
              }
            }}
            rows={6}
            placeholder="Conte o que aconteceu, com o máximo de detalhes que puder."
            className={`${campo} min-h-[150px] resize-none py-3 leading-[1.5]`}
          />

          <button type="submit" disabled={submitting || !formDescription.trim()} className={`${botaoPreto} mt-5`}>
            {submitting ? <Loader2 size={15} className="animate-spin" /> : null}
            Enviar
            {!submitting && <ArrowRight size={16} strokeWidth={1.8} aria-hidden="true" />}
          </button>
        </form>
      </div>

      {(ticketsLoading || tickets.length > 0) && (
        <section className="mt-12">
          <h3 className="text-[15px] font-semibold text-[#141414] dark:text-white">Seus atendimentos</h3>
          {ticketsLoading ? (
            <div className="mt-3 flex items-center gap-2 text-[13.5px] text-[#8A8A86]">
              <Loader2 size={14} className="animate-spin" />
              Carregando...
            </div>
          ) : (
            <ul className="mt-3 space-y-2">
              {tickets.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(t.id);
                      if (t.status === "open") setActiveSupportTicketId(t.id);
                    }}
                    className={`${foco} flex w-full items-center gap-3 rounded-[12px] border border-[#E6E6E3] bg-white px-5 py-3.5 text-left transition-colors hover:border-[#D6D6D2] dark:border-white/10 dark:bg-[#18181B]`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-[#141414] dark:text-white">
                        {t.subject || CATEGORY_LABEL[t.category]}
                      </span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-[#8A8A86] dark:text-zinc-500">
                        {CATEGORY_LABEL[t.category]} · {formatDate(t.created_at)} · {protocolo(t.id)}
                      </span>
                    </span>
                    <StatusPill status={t.status} />
                    <ChevronRight size={16} className="shrink-0 text-[#A8A8A4]" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
};

const InfoDoSuporte = ({ Icone, children }: { Icone: typeof Mail01Icon; children: React.ReactNode }) => (
  <li className="flex items-center gap-3 text-[13.5px] leading-[1.4] text-[#2A2A28] dark:text-zinc-300">
    <span className="grid size-8 shrink-0 place-items-center rounded-[8px] bg-[#EDEDEB] text-[#2A2A28] dark:bg-white/10 dark:text-zinc-200">
      <Icone size={16} strokeWidth={1.6} aria-hidden="true" />
    </span>
    <span className="min-w-0 break-words">{children}</span>
  </li>
);

const StatusPill = ({ status }: { status: SupportTicket["status"] }) => (
  <span
    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${
      status === "open"
        ? "bg-[#EFF4FF] text-[#1E3A8A] dark:bg-blue-500/15 dark:text-blue-300"
        : "bg-[#F1F1EF] text-[#5E5E5B] dark:bg-white/10 dark:text-zinc-400"
    }`}
  >
    <span className="size-1.5 rounded-full bg-current" />
    {status === "open" ? "Em aberto" : "Resolvido"}
  </span>
);

const ConversaDoAtendimento = ({
  ticket,
  messages,
  loading,
  sending,
  assistantIsReplying,
  input,
  image,
  onInputChange,
  onImageChange,
  onImageRemove,
  onSend,
  onVoltar,
}: {
  ticket: SupportTicket;
  messages: SupportMessage[];
  loading: boolean;
  sending: boolean;
  assistantIsReplying: boolean;
  input: string;
  image: File | null;
  onInputChange: (v: string) => void;
  onImageChange: (file: File) => void;
  onImageRemove: () => void;
  onSend: () => void;
  onVoltar: () => void;
}) => {
  const closed = ticket.status === "closed";
  const hasAdminReply = messages.some((m) => m.sender === "admin");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);

  // Rola só a lista da conversa (scrollIntoView rolava o modal inteiro junto).
  useEffect(() => {
    const lista = listaRef.current;
    if (lista) lista.scrollTop = lista.scrollHeight;
  }, [assistantIsReplying, messages, sending, loading]);

  return (
    <div>
      <button
        type="button"
        onClick={onVoltar}
        className={`${foco} -ml-2 inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2 text-[13.5px] font-medium text-[#4A4A47] transition-colors hover:bg-black/[0.04] hover:text-[#141414] dark:text-zinc-400 dark:hover:text-white`}
      >
        <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
        Voltar
      </button>

      <div className="mt-3 flex h-[min(620px,calc(100svh-300px))] min-h-[420px] flex-col overflow-hidden rounded-[16px] border border-[#E6E6E3] bg-white dark:border-white/10 dark:bg-[#18181B]">
        <div className="flex shrink-0 items-center gap-3 border-b border-[#EFEFEC] px-5 py-4 dark:border-white/10">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#F4F4F2] dark:bg-white">
            <AtlasAvatarIcon size={26} animated={false} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14.5px] font-semibold text-[#141414] dark:text-white">
              {ticket.subject || CATEGORY_LABEL[ticket.category]}
            </p>
            <p className="mt-0.5 truncate text-[12.5px] text-[#8A8A86] dark:text-zinc-500">
              {CATEGORY_LABEL[ticket.category]} · aberto em {formatDate(ticket.created_at)} · {protocolo(ticket.id)}
            </p>
          </div>
          <StatusPill status={ticket.status} />
        </div>

        <div ref={listaRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-[#FAFAF9] px-4 py-5 dark:bg-transparent sm:px-5">
          {loading && (
            <div className="flex items-center gap-2 text-[13px] text-[#8A8A86]">
              <Loader2 size={14} className="animate-spin" />
              Carregando conversa...
            </div>
          )}

          {!loading && !closed && !hasAdminReply && (
            <p className="mx-auto w-fit rounded-full bg-[#F1F1EF] px-3.5 py-1.5 text-center text-[12.5px] font-medium text-[#5E5E5B] dark:bg-white/10 dark:text-zinc-300">
              Atendimento aberto. O time da Velo responde por aqui.
            </p>
          )}

          {closed && (
            <p className="mx-auto w-fit rounded-full bg-[#F1F1EF] px-3.5 py-1.5 text-center text-[12.5px] font-medium text-[#5E5E5B] dark:bg-white/10 dark:text-zinc-300">
              Este atendimento foi marcado como resolvido.
            </p>
          )}

          {messages.map((m) => (
            <Mensagem key={m.id} msg={m} />
          ))}

          {(sending || assistantIsReplying) && <Digitando />}
        </div>

        <div className="shrink-0 border-t border-[#EFEFEC] bg-white px-3 py-3 dark:border-white/10 dark:bg-[#18181B] sm:px-4">
          {image ? <SupportImagePreview file={image} onRemove={onImageRemove} /> : null}
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onImageChange(file);
                event.currentTarget.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending || closed}
              className={`${foco} grid size-10 shrink-0 place-items-center rounded-full text-[#6B6B68] transition-colors hover:bg-black/[0.05] hover:text-[#141414] disabled:opacity-50 ${image ? "bg-[#EFF4FF] text-[#1E3A8A]" : ""}`}
              aria-label="Anexar imagem"
              title="Anexar imagem (até 8 MB)"
            >
              <Paperclip size={18} />
            </button>
            <input
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onSend();
                }
              }}
              placeholder={closed ? "Atendimento resolvido" : "Escreva sua mensagem..."}
              disabled={sending || closed}
              aria-label="Mensagem para o suporte"
              className="h-10 min-w-0 flex-1 rounded-full border border-[#E6E6E3] bg-[#FAFAF9] px-4 text-[14px] text-[#141414] outline-none transition-colors placeholder:text-[#A8A8A4] focus:border-[#C9C9C5] focus:bg-white disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
            <button
              type="button"
              onClick={onSend}
              disabled={sending || closed || (!input.trim() && !image)}
              aria-label="Enviar"
              className={`${foco} grid size-10 shrink-0 place-items-center rounded-full bg-[#111111] text-white transition-colors hover:bg-[#2A2A2A] disabled:cursor-default disabled:bg-[#D4D4D1] dark:bg-white dark:text-black`}
            >
              {sending ? <Loader2 size={16} className="animate-spin" /> : <ArrowUp size={18} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const Mensagem = ({ msg }: { msg: SupportMessage }) => {
  // Mesma distinção do painel admin: IA = "Suporte automático"; humano = "Suporte Velo".
  const automatic = msg.sender === "ai";

  if (msg.sender === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-[18px_6px_18px_18px] bg-[#111111] px-4 py-2.5 text-[14px] leading-[1.55] text-white dark:bg-white dark:text-black">
          <SupportMessageMedia value={msg.message} textClassName="whitespace-pre-wrap" imageClassName="max-h-[300px] max-w-[420px] w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border border-[#E6E6E3] bg-white">
        <AtlasAvatarIcon size={22} animated={false} />
      </span>
      <div
        className={`max-w-[80%] rounded-[6px_18px_18px_18px] border px-4 py-2.5 text-[14px] leading-[1.55] ${
          automatic
            ? "border-transparent bg-[#EFEFED] text-[#2A2A28] dark:bg-white/10 dark:text-zinc-200"
            : "border-[#E6E6E3] bg-white text-[#141414] dark:border-white/10 dark:bg-white/5 dark:text-white"
        }`}
      >
        <p className="mb-0.5 text-[11.5px] font-semibold text-[#8A8A86] dark:text-zinc-400">
          {automatic ? "Suporte automático" : "Suporte Velo"}
        </p>
        <SupportMessageMedia value={msg.message} textClassName="whitespace-pre-wrap" imageClassName="max-h-[300px] max-w-[420px] w-full" />
      </div>
    </div>
  );
};

const Digitando = () => (
  <div className="flex items-start gap-2">
    <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border border-[#E6E6E3] bg-white">
      <AtlasAvatarIcon size={22} animated={false} />
    </span>
    <div className="flex items-center gap-1.5 rounded-[6px_18px_18px_18px] border border-[#E6E6E3] bg-white px-4 py-3 dark:border-white/10 dark:bg-white/5">
      {[0, 150, 300].map((d) => (
        <span
          key={d}
          className="size-1.5 animate-bounce rounded-full bg-[#8A8A86]"
          style={{ animationDelay: `${d}ms` }}
        />
      ))}
    </div>
  </div>
);

export default SupportTab;
