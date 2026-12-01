import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { veloToast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import {
  ACTIVE_SUPPORT_TICKET_EVENT,
  playSoftSupportNotification,
  readActiveSupportTicketId,
  setActiveSupportTicketId,
  shouldAnnounceSupportReply,
  type SupportMessage,
  type SupportTicket,
} from "@/lib/support";
import { ROTA_DO_SUPORTE } from "@/lib/tiloSuporte";

/*
  Aviso de "nova resposta do suporte" (29/11/2026). Era feito pelo balão
  flutuante do suporte, que saiu do painel; agora fica neste componente sem tela:
  escuta o atendimento em andamento e, quando o time responde, toca o som e
  mostra um aviso com o atalho para Configurações › Suporte. Na própria aba
  Suporte não avisa (a `SupportTab` já mostra a resposta na conversa).
*/
const AvisoDeRespostaDoSuporte = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [ticketId, setTicketId] = useState<string | null>(() => readActiveSupportTicketId());
  const naAbaSuporte = pathname === "/dashboard/configuracoes" && new URLSearchParams(search).get("tab") === "Suporte";

  useEffect(() => {
    const sincronizar = () => setTicketId(readActiveSupportTicketId());
    window.addEventListener(ACTIVE_SUPPORT_TICKET_EVENT, sincronizar);
    return () => window.removeEventListener(ACTIVE_SUPPORT_TICKET_EVENT, sincronizar);
  }, []);

  useEffect(() => {
    if (!user?.id || !ticketId || naAbaSuporte) return;
    const canal = supabase
      .channel(`aviso-suporte:${ticketId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "support_messages", filter: `ticket_id=eq.${ticketId}` },
        (payload) => {
          const mensagem = payload.new as SupportMessage & { internal?: boolean };
          if (mensagem.internal || !shouldAnnounceSupportReply(mensagem)) return;
          playSoftSupportNotification();
          veloToast.info("Nova resposta do suporte.", {
            action: { label: "Ver", onClick: () => navigate(ROTA_DO_SUPORTE) },
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "support_tickets", filter: `id=eq.${ticketId}` },
        (payload) => {
          if ((payload.new as SupportTicket).status === "closed") setActiveSupportTicketId(null);
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(canal);
    };
  }, [naAbaSuporte, navigate, ticketId, user?.id]);

  return null;
};

export default AvisoDeRespostaDoSuporte;
