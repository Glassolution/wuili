import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Check, Headset, Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { veloToast } from "@/components/ui/velo-toast";
import { createSupportTicket, protocolo, setActiveSupportTicketId } from "@/lib/support";
import { notifyNewSupportTicketEmail } from "@/lib/supportEmail";
import {
  assuntoDoRelato,
  atendimentoAbertoPeloCartao,
  categoriaDoRelato,
  lembrarAtendimentoDoCartao,
  ROTA_DO_SUPORTE,
} from "@/lib/tiloSuporte";

/*
  Cartão "Abrir atendimento com o suporte" dentro da conversa com o Tilo
  (29/11/2026). Só abre com o clique da pessoa; a mensagem dela vai como a
  primeira do atendimento, que segue em Configurações › Suporte (a IA do suporte
  e o time respondem por lá, como num atendimento aberto pelas Configurações).
*/

type Props = {
  /** Id da mensagem do Tilo que trouxe o cartão (para lembrar o atendimento). */
  mensagemId: string;
  /** Texto da pessoa que abre o atendimento. */
  texto: string;
  compacto?: boolean;
};

const TiloAbrirSuporte = ({ mensagemId, texto, compacto = false }: Props) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [ticketId, setTicketId] = useState<string | null>(() => atendimentoAbertoPeloCartao(mensagemId));
  const [abrindo, setAbrindo] = useState(false);

  const abrir = async () => {
    if (!user?.id || abrindo || ticketId) return;
    setAbrindo(true);
    try {
      const { ticket, messageId } = await createSupportTicket({
        userId: user.id,
        category: categoriaDoRelato(texto),
        subject: assuntoDoRelato(texto),
        firstMessage: texto,
      });
      setActiveSupportTicketId(ticket.id);
      lembrarAtendimentoDoCartao(mensagemId, ticket.id);
      setTicketId(ticket.id);
      // Mesmo aviso por e-mail aos admins do atendimento aberto pelas Configurações.
      notifyNewSupportTicketEmail(ticket.id, messageId).catch((erro) => console.error(erro));
    } catch (erro) {
      console.error(erro);
      veloToast.error("Não foi possível abrir o atendimento. Tente de novo ou use Configurações › Suporte.");
    } finally {
      setAbrindo(false);
    }
  };

  return (
    <div
      className={`w-full rounded-[14px] border !border-[#E4E7EC] bg-white ${compacto ? "p-3" : "p-4"}`}
      data-tilo-suporte={ticketId ? "aberto" : "pendente"}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${ticketId ? "bg-[#F0FDF4] text-[#15803D]" : "bg-[#EFF6FF] text-[#2563EB]"}`}
        >
          {ticketId ? <Check size={17} strokeWidth={2.2} /> : <Headset size={17} strokeWidth={1.8} />}
        </span>
        <div className="min-w-0 flex-1">
          {ticketId ? (
            <>
              <p className="text-[14px] font-semibold text-[#18181B]">Atendimento aberto · {protocolo(ticketId)}</p>
              <p className="mt-0.5 text-[13px] leading-[19px] text-[#71717A]">
                O suporte responde em Configurações › Suporte, e você é avisado em Notificações.
              </p>
            </>
          ) : (
            <>
              <p className="text-[14px] font-semibold text-[#18181B]">Abrir atendimento com o suporte</p>
              <p className="mt-0.5 text-[13px] leading-[19px] text-[#71717A]">Esta mensagem vai para o time da Velo:</p>
              <p className="mt-2 line-clamp-3 rounded-[10px] bg-[#F7F7F8] px-3 py-2 text-[13px] leading-[19px] text-[#3F3F46]">
                {texto}
              </p>
            </>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {ticketId ? (
              <button
                type="button"
                onClick={() => navigate(ROTA_DO_SUPORTE)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border !border-[#E4E7EC] bg-white px-3 text-[12.5px] font-semibold text-[#18181B] transition-colors hover:bg-[#F7F8FA]"
              >
                Ver atendimento
                <ArrowUpRight size={14} strokeWidth={2} className="text-[#2563EB]" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void abrir()}
                disabled={abrindo}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-blue-600 px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-wait disabled:opacity-70"
              >
                {abrindo ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                {abrindo ? "Abrindo…" : "Abrir atendimento"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TiloAbrirSuporte;
