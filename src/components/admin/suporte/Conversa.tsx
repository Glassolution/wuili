import { useEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown, Copy, Loader2, Pencil, Plus, Reply, Route, Trash2, X, type LucideIcon } from "lucide-react";
import SupportImagePreview from "@/components/support/SupportImagePreview";
import SupportMessageMedia from "@/components/support/SupportMessageMedia";
import VoiceDictationButton from "@/components/support/VoiceDictationButton";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { parseSupportMessage, type SupportReplyReference } from "@/lib/support";
import { Foto } from "@/components/admin/suporte/Foto";
import { carimbo } from "@/components/admin/suporte/formatos";
import type { AdminTicket, SupportMessage } from "@/components/admin/suporte/tipos";
import "@/styles/admin-suporte-conversa.css";

type AcoesDaMensagem = {
  onEditMessage: (message: SupportMessage, text: string) => Promise<SupportMessage>;
  onDeleteMessage: (message: SupportMessage) => Promise<SupportMessage>;
  onReplyMessage: (message: SupportMessage) => void;
  onRedirectMessage: (message: SupportMessage) => void;
  messageActionPending: boolean;
};

/** Mensagens seguidas do mesmo lado, com até 5 minutos entre elas, viram um grupo só. */
const continua = (anterior: SupportMessage | undefined, atual: SupportMessage | undefined) =>
  !!anterior &&
  !!atual &&
  anterior.sender === atual.sender &&
  new Date(atual.created_at).getTime() - new Date(anterior.created_at).getTime() < 5 * 60_000;

/**
 * Conversa do Suporte (desenho da imagem do dono, 30/12/2026): só as mensagens,
 * numa coluna central. Cliente em balão branco à esquerda, nós em azul à direita.
 * O perfil flutuando em cima abre os dados do cliente, onde ficam as ações do
 * ticket e os avisos internos da IA.
 */
export const Conversa = ({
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
  onReopen,
  reopening,
  chatEndRef,
  dadosAbertos,
  onDados,
  className = "flex",
  ...acoes
}: AcoesDaMensagem & {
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
  onReopen: () => void;
  reopening: boolean;
  chatEndRef: React.RefObject<HTMLDivElement>;
  dadosAbertos: boolean;
  onDados: () => void;
  className?: string;
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const rolagemRef = useRef<HTMLDivElement>(null);
  const colunaRef = useRef<HTMLDivElement>(null);
  const noFimRef = useRef(true);
  const ticketId = ticket?.id;

  useEffect(() => {
    if (!ticketId || loadingMessages) return;

    const irAoFim = () => {
      noFimRef.current = true;
      if (rolagemRef.current) rolagemRef.current.scrollTop = rolagemRef.current.scrollHeight;
    };

    irAoFim();
    const frame = window.requestAnimationFrame(irAoFim);
    const timeout = window.setTimeout(irAoFim, 90);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [loadingMessages, messages.length, ticketId]);

  // Quem está no fim da conversa continua no fim quando algo muda de tamanho
  // (imagem que terminou de carregar, dados do cliente abertos, resposta longa).
  useEffect(() => {
    const rolagem = rolagemRef.current;
    const coluna = colunaRef.current;
    if (!rolagem || !coluna || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (noFimRef.current) rolagem.scrollTop = rolagem.scrollHeight;
    });
    observer.observe(rolagem);
    observer.observe(coluna);
    return () => observer.disconnect();
  }, [ticketId]);

  if (!ticket) {
    return (
      <section className={`ch ch-sem-ticket ${className}`} aria-label="Conversa" data-admin-native>
        <h2>Selecione uma conversa</h2>
        <p>Escolha um cliente na fila para ler e responder.</p>
      </section>
    );
  }

  const closed = ticket.status === "closed";
  // os avisos internos da IA ficam nos dados do cliente, fora da conversa
  const visiveis = messages.filter((item) => !item.internal);
  const podeEnviar = !sending && (!!reply.trim() || !!replyImage);

  return (
    <section className={`ch ${className}`} aria-label="Conversa" data-admin-native>
      <button type="button" className="ch-perfil" aria-expanded={dadosAbertos} title="Ver informações do cliente" onClick={onDados}>
        <Foto image={ticket.user_avatar_url} />
        <span className="ch-nome">{ticket.user_name || ticket.user_email || "Usuário sem nome"}</span>
        <ChevronDown aria-hidden="true" />
        <span className="sr-only">Informações do cliente</span>
      </button>

      <div
        ref={rolagemRef}
        className="ch-mensagens velo-scroll-oculto"
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          noFimRef.current = scrollHeight - scrollTop - clientHeight < 40;
        }}
      >
        <div ref={colunaRef} className="ch-coluna">
          {loadingMessages ? (
            <div role="status" aria-label="Carregando mensagens" className="ch-espera">
              <span />
              <span />
              <span />
            </div>
          ) : visiveis.length === 0 ? (
            <p className="ch-vazia">O usuário ainda não enviou mensagens.</p>
          ) : (
            visiveis.map((message, index) => (
              <Mensagem
                key={message.id}
                message={message}
                primeira={!continua(visiveis[index - 1], message)}
                ultima={!continua(message, visiveis[index + 1])}
                {...acoes}
              />
            ))
          )}
          <div ref={chatEndRef} />
        </div>
      </div>

      {closed ? (
        <div className="ch-resposta ch-fechada">
          <p>Ticket resolvido</p>
          <button type="button" onClick={onReopen} disabled={reopening}>
            {reopening ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            Reabrir para responder
          </button>
        </div>
      ) : (
        <div className="ch-resposta">
          {replyTarget ? (
            <div className="ch-citacao">
              <div>
                <p>{replyTarget.author}</p>
                <span>{replyTarget.text}</span>
              </div>
              <button type="button" onClick={onClearReplyTarget} aria-label="Remover resposta">
                <X aria-hidden="true" />
              </button>
            </div>
          ) : null}
          {replyImage ? <SupportImagePreview file={replyImage} onRemove={onRemoveReplyImage} /> : null}
          <textarea
            aria-label="Responder ticket"
            rows={2}
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            onPaste={(event) => {
              if (sending) return;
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
                if (podeEnviar) onSend();
              }
            }}
            placeholder={`Mensagem para ${ticket.user_name || "o cliente"}`}
          />
          <div className="ch-ferramentas">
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
            <button type="button" className="ch-anexar" onClick={() => fileInputRef.current?.click()} disabled={sending} aria-label="Anexar imagem" title="Anexar imagem (até 8 MB)">
              <Plus aria-hidden="true" />
            </button>
            <VoiceDictationButton value={reply} onChange={setReply} disabled={sending} />
            <button type="button" className="ch-enviar" onClick={onSend} disabled={!podeEnviar} aria-label="Enviar resposta" title="Enviar resposta (Enter)">
              {sending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

const Acao = ({ nome, icone: Icone, ...props }: { nome: string; icone: LucideIcon } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" aria-label={nome} title={nome} {...props}>
    <Icone aria-hidden="true" />
  </button>
);

const Mensagem = ({
  message,
  primeira,
  ultima,
  onEditMessage,
  onDeleteMessage,
  onReplyMessage,
  onRedirectMessage,
  messageActionPending,
}: AcoesDaMensagem & {
  message: SupportMessage;
  /** Primeira do grupo: no cliente, leva a hora em cima. */
  primeira: boolean;
  /** Última do grupo: as ações ficam embaixo dela. */
  ultima: boolean;
}) => {
  const daEquipe = message.sender !== "user";
  const parsed = parseSupportMessage(message.message);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(parsed.text);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => setDraft(parsed.text), [parsed.text]);

  useEffect(() => {
    if (!editing || !textareaRef.current) return;
    textareaRef.current.style.height = "auto";
    textareaRef.current.style.height = `${Math.max(34, textareaRef.current.scrollHeight)}px`;
  }, [draft, editing]);

  const copiar = () => {
    navigator.clipboard
      .writeText((parsed.text || message.message || "").trim())
      .then(() => toast.success("Mensagem copiada"))
      .catch(() => toast.error("Não foi possível copiar"));
  };

  return (
    <article className="ch-msg" data-equipe={daEquipe || undefined} data-primeira={primeira || undefined} data-ultima={ultima || undefined} data-editando={editing || undefined}>
      {primeira && !daEquipe ? <time dateTime={message.created_at}>{carimbo(message.created_at)}</time> : null}
      {/* imagem sozinha e cartão de atalho não ganham balão */}
      <div className="ch-texto" data-solto={!!parsed.redirect || (!!parsed.attachment && !parsed.text) || undefined}>
        {editing ? (
          <div className="ch-editar">
            <textarea ref={textareaRef} aria-label="Editar mensagem" value={draft} onChange={(event) => setDraft(event.target.value)} rows={1} autoFocus />
            <div>
              <button
                type="button"
                onClick={() => {
                  setDraft(parsed.text);
                  setEditing(false);
                }}
              >
                Cancelar
              </button>
              <button type="button" onClick={() => void onEditMessage(message, draft).then(() => setEditing(false))} disabled={messageActionPending}>
                Salvar
              </button>
            </div>
          </div>
        ) : parsed.refundPrompt ? (
          <p>Cartão antigo de cancelamento / reembolso (hoje só pede para o cliente escrever no chat)</p>
        ) : (
          <SupportMessageMedia value={message.message} textClassName="whitespace-pre-wrap" imageClassName="max-h-[420px] max-w-full" />
        )}
      </div>
      {editing ? null : (
        <div className="ch-acoes">
          {daEquipe ? (
            <time dateTime={message.created_at}>
              {message.sender === "admin" ? "Suporte" : "IA"} · {carimbo(message.created_at)}
            </time>
          ) : null}
          <Acao nome="Copiar" icone={Copy} onClick={copiar} />
          <Acao nome="Responder" icone={Reply} onClick={() => onReplyMessage(message)} />
          <Acao nome="Redirecionar" icone={Route} disabled={messageActionPending} onClick={() => onRedirectMessage(message)} />
          {message.sender === "admin" ? (
            <>
              <Acao nome="Editar" icone={Pencil} disabled={messageActionPending} onClick={() => setEditing(true)} />
              <Acao
                nome="Excluir"
                icone={Trash2}
                disabled={messageActionPending}
                onClick={() => {
                  if (window.confirm("Excluir esta mensagem do suporte?")) void onDeleteMessage(message);
                }}
              />
            </>
          ) : null}
        </div>
      )}
    </article>
  );
};
