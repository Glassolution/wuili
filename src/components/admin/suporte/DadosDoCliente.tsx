import { useState } from "react";
import { CheckCircle2, HandCoins, Loader2, Pause, Play, RefreshCcw, Stethoscope, X, type LucideIcon } from "lucide-react";
import { MlConnectedAccount, useMlAccountInfo } from "@/components/dashboard/MlConnectedAccount";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { supabase } from "@/integrations/supabase/client";
import { Foto } from "@/components/admin/suporte/Foto";
import {
  CATEGORIAS,
  carimbo,
  elapsedTime,
  formatDevice,
  formatPaymentMethod,
  formatPlan,
  formatPreviousTickets,
  formatSubscriptionStatus,
  relativeTime,
  resumoDaIA,
} from "@/components/admin/suporte/formatos";
import type { AdminTicket, CustomerContextData, SupportMessage } from "@/components/admin/suporte/tipos";
import "@/styles/admin-suporte-conversa.css";

const Secao = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <section className="dd-secao" aria-label={titulo}>
    <h3>{titulo}</h3>
    {children}
  </section>
);

const Linhas = ({ dados }: { dados: Array<[string, string]> }) => (
  <dl>
    {dados.map(([nome, valor]) => (
      <div key={nome}>
        <dt>{nome}</dt>
        <dd>{valor}</dd>
      </div>
    ))}
  </dl>
);

const Botao = ({ icone: Icone, ocupado, children, ...props }: { icone: LucideIcon; ocupado: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" className="dd-botao" {...props} disabled={ocupado || props.disabled}>
    {ocupado ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Icone aria-hidden="true" />}
    {children}
  </button>
);

/** Qual conta do ML está ligada à Velo para este cliente (apelido + ID). */
const ContaDoMercadoLivre = ({ userId }: { userId: string }) => {
  const account = useMlAccountInfo(true, userId);
  return (
    <div className="dd-ml">
      <MlConnectedAccount info={account.data} loading={account.isLoading} failed={account.isError} compact />
    </div>
  );
};

type DiagnosticCheck = { key: string; label: string; status: "ok" | "warn" | "fail"; detail: string };
type Diagnostico = { overall?: string; summary?: string; checks?: DiagnosticCheck[]; found?: boolean };

const ConsultaDaConta = ({ ticketId, userEmail }: { ticketId: string; userEmail: string | null }) => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Diagnostico | null>(null);

  const run = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("admin-user-diagnostics", {
        body: { query: userEmail || ticketId },
      });
      if (error) throw error;
      setResult(data as Diagnostico);
      if ((data as Diagnostico | null)?.found === false) toast.error("Não encontramos a conta deste usuário.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível consultar a conta.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Secao titulo="Consulta da conta">
      <Botao icone={Stethoscope} ocupado={loading} onClick={() => void run()}>
        {loading ? "Consultando..." : "Consultar conta do cliente"}
      </Botao>
      {result?.found ? (
        <div className="dd-consulta">
          <p data-tom={result.overall}>{result.summary}</p>
          {(result.checks ?? []).map((check) => (
            <p key={check.key} data-tom={check.status}>
              <strong>{check.label}</strong>
              {check.detail}
            </p>
          ))}
        </div>
      ) : null}
    </Secao>
  );
};

/** Dados do cliente e ações do ticket, abertos pelo perfil no topo da conversa. */
export const DadosDoCliente = ({
  ticket,
  avisos,
  customer,
  loading,
  refunding,
  previousTicketCount,
  onDirectRefund,
  onToggleAi,
  togglingAi,
  onResolve,
  resolving,
  onReopen,
  reopening,
  onFechar,
  className = "flex",
}: {
  ticket: AdminTicket;
  /** Mensagens internas que a IA grava para a equipe. */
  avisos: SupportMessage[];
  customer: CustomerContextData | null;
  loading: boolean;
  refunding: boolean;
  previousTicketCount: number;
  onDirectRefund: (ticket: AdminTicket, customer: CustomerContextData) => void;
  onToggleAi: () => void;
  togglingAi: boolean;
  onResolve: () => void;
  resolving: boolean;
  onReopen: () => void;
  reopening: boolean;
  onFechar: () => void;
  className?: string;
}) => {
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
  const ativa = ["active", "paid", "approved", "authorized"].includes((data.subscription_status ?? "").toLowerCase());

  return (
    <aside className={`dd ${className}`} aria-label="Dados do cliente" data-admin-native>
      <header className="dd-cabeca">
        <h2>Dados do cliente</h2>
        {loading ? <Loader2 className="animate-spin" aria-label="Atualizando informações" /> : null}
        <button type="button" onClick={onFechar} aria-label="Fechar dados do cliente" title="Fechar">
          <X aria-hidden="true" />
        </button>
      </header>

      <div className="dd-rolagem velo-scroll-oculto">
        <div className="dd-quem">
          <Foto image={data.avatar_url} />
          <div>
            <p>{data.name || "Usuário sem nome"}</p>
            <span>{data.email || "E-mail não informado"}</span>
          </div>
        </div>
        <div className="dd-acoes">
          {ticket.status === "closed" ? (
            <Botao icone={RefreshCcw} ocupado={reopening} onClick={onReopen}>
              Reabrir
            </Botao>
          ) : (
            <Botao icone={CheckCircle2} ocupado={resolving} onClick={onResolve}>
              Resolvido
            </Botao>
          )}
          <Botao
            icone={ticket.ai_paused ? Play : Pause}
            ocupado={togglingAi}
            onClick={onToggleAi}
            title={ticket.ai_paused ? "A IA não responde esta conversa" : "A IA responde esta conversa até alguém da equipe responder"}
          >
            {ticket.ai_paused ? "Retomar IA" : "Pausar IA"}
          </Botao>
          <Botao icone={HandCoins} ocupado={refunding} disabled={loading} onClick={() => onDirectRefund(ticket, data)}>
            Dar reembolso
          </Botao>
        </div>

        {avisos.length ? (
          <Secao titulo="Avisos da IA">
            <ul className="dd-avisos">
              {[...avisos].reverse().map((aviso) => (
                <li key={aviso.id}>
                  {resumoDaIA(aviso.message) ?? aviso.message}
                  <time dateTime={aviso.created_at}>{carimbo(aviso.created_at)}</time>
                </li>
              ))}
            </ul>
          </Secao>
        ) : null}

        <Secao titulo="Cliente">
          <Linhas
            dados={[
              ["Cliente há", elapsedTime(data.customer_since)],
              ["Última atividade", relativeTime(data.last_seen_at)],
              ["Dispositivo", formatDevice(data.user_agent)],
            ]}
          />
        </Secao>

        <Secao titulo="Assinatura">
          <Linhas
            dados={[
              ["Plano atual", formatPlan(data.plan)],
              ["Status", formatSubscriptionStatus(data.subscription_status)],
              ["Assinante há", elapsedTime(data.subscription_started_at)],
              ["Pagamento", formatPaymentMethod(data.payment_method)],
              ...(data.cancel_at_period_end ? ([["Renovação", "Cancelada"]] as Array<[string, string]>) : []),
              ...(data.cancel_at_period_end && ativa && data.current_period_end
                ? ([["Acesso até", new Date(data.current_period_end).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })]] as Array<[string, string]>)
                : []),
            ]}
          />
        </Secao>

        <Secao titulo="Conta do Mercado Livre">
          <ContaDoMercadoLivre userId={ticket.user_id} />
        </Secao>

        <Secao titulo="Atendimento">
          {ticket.subject ? <p className="dd-assunto">{ticket.subject}</p> : null}
          <Linhas
            dados={[
              ["Motivo", CATEGORIAS[ticket.category]],
              ["Ticket", `#${ticket.id.slice(0, 8)}`],
              ["Aberto há", elapsedTime(ticket.created_at)],
              ["Mensagens", String(ticket.message_count)],
              ["Já abriu ticket antes", formatPreviousTickets(previousTicketCount)],
            ]}
          />
        </Secao>

        {/* a chave zera a consulta ao trocar de ticket */}
        <ConsultaDaConta key={ticket.id} ticketId={ticket.id} userEmail={data.email} />
      </div>
    </aside>
  );
};
