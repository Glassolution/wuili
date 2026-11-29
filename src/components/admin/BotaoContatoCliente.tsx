import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ExternalLink, Loader2, MessageCircle, MessagesSquare, Send, Ticket } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { supportDb, touchSupportTicket } from "@/lib/support";

/** Número do perfil no formato do wa.me (com DDI 55 quando vier só DDD + número). */
const linkWhatsApp = (whatsapp: string | null, mensagem: string) => {
  let digitos = (whatsapp ?? "").replace(/\D/g, "");
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`;
  if (digitos.length < 12) return null;
  return `https://wa.me/${digitos}?text=${encodeURIComponent(mensagem)}`;
};

/**
 * Abre sempre um ticket novo em nome do cliente (sem IA, categoria reembolso) com a
 * mensagem do admin. Nunca reaproveita ticket aberto: cada contato fica separado.
 */
export const enviarPorTicket = async ({
  clienteId,
  adminId,
  mensagem,
}: {
  clienteId: string;
  adminId: string;
  mensagem: string;
}) => {
  const { data, error } = await supportDb
    .from("support_tickets")
    .insert({
      user_id: clienteId,
      status: "open",
      ai_active: false,
      category: "reembolso",
      subject: "Seu pedido de reembolso",
    })
    .select("id")
    .single();
  if (error) throw error;
  const ticketId = data.id as string;

  // Mesmo formato da resposta do admin em /admin/suporte.
  const { error: erroMensagem } = await supportDb
    .from("support_messages")
    .insert({ ticket_id: ticketId, user_id: adminId, message: mensagem, sender: "admin" });
  if (erroMensagem) throw erroMensagem;
  await touchSupportTicket(ticketId);

  return { ticketId };
};

type Etapa = "escolha" | "ticket" | "enviado";

/** Botão "Contatar": deixa o admin escolher entre WhatsApp e ticket de suporte. */
const BotaoContatoCliente = ({
  clienteId,
  nome,
  whatsapp,
}: {
  clienteId?: string | null;
  nome: string;
  whatsapp: string | null;
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [etapa, setEtapa] = useState<Etapa>("escolha");
  const primeiroNome = nome.split(" ")[0];
  const mensagemPadrao = `Olá, ${primeiroNome}! Aqui é da equipe Velo, sobre o seu pedido de reembolso.`;
  const [mensagem, setMensagem] = useState(mensagemPadrao);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ ticketId: string } | null>(null);

  const wa = linkWhatsApp(whatsapp, mensagemPadrao);
  const podeTicket = !!clienteId && !!user?.id;
  if (!wa && !podeTicket) return null;

  const abrir = () => {
    setEtapa("escolha");
    setMensagem(mensagemPadrao);
    setResultado(null);
    setAberto(true);
  };

  const enviar = async () => {
    if (!clienteId || !user?.id || !mensagem.trim()) return;
    setEnviando(true);
    try {
      const r = await enviarPorTicket({ clienteId, adminId: user.id, mensagem: mensagem.trim() });
      setResultado(r);
      setEtapa("enviado");
    } catch (error) {
      console.error("[contato-cliente] falha ao enviar pelo ticket", error);
      toast.error("Não foi possível enviar pelo ticket. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  };

  const opcao =
    "flex w-full items-center gap-3 rounded-xl border border-[#E5E7EB] bg-white p-3 text-left transition hover:border-[#2563EB] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#2563EB] transition hover:bg-blue-100"
      >
        <MessagesSquare size={12} strokeWidth={1.75} />
        Contatar
      </button>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Contatar {primeiroNome}</DialogTitle>
            <DialogDescription>
              {etapa === "escolha"
                ? "Escolha por onde falar com a pessoa."
                : etapa === "ticket"
                  ? "A mensagem aparece para a pessoa no suporte da Velo."
                  : "Mensagem enviada."}
            </DialogDescription>
          </DialogHeader>

          {etapa === "escolha" && (
            <div className="flex flex-col gap-2">
              <button type="button" className={opcao} disabled={!podeTicket} onClick={() => setEtapa("ticket")}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#2563EB]">
                  <Ticket size={16} strokeWidth={1.75} />
                </span>
                <span>
                  <span className="block text-[13px] font-semibold text-[#171715]">Abrir ticket</span>
                  <span className="block text-[12px] text-[#667085]">Fala pelo suporte da Velo, fica registrado.</span>
                </span>
              </button>
              {wa ? (
                <a href={wa} target="_blank" rel="noopener noreferrer" className={opcao} onClick={() => setAberto(false)}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                    <MessageCircle size={16} strokeWidth={1.75} />
                  </span>
                  <span>
                    <span className="block text-[13px] font-semibold text-[#171715]">WhatsApp</span>
                    <span className="block text-[12px] text-[#667085]">Abre a conversa com a mensagem pronta.</span>
                  </span>
                </a>
              ) : (
                <button type="button" className={opcao} disabled>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-400">
                    <MessageCircle size={16} strokeWidth={1.75} />
                  </span>
                  <span>
                    <span className="block text-[13px] font-semibold text-[#171715]">WhatsApp</span>
                    <span className="block text-[12px] text-[#667085]">A pessoa não cadastrou WhatsApp.</span>
                  </span>
                </button>
              )}
            </div>
          )}

          {etapa === "ticket" && (
            <div className="flex flex-col gap-3">
              <textarea
                value={mensagem}
                onChange={(e) => setMensagem(e.target.value)}
                rows={5}
                className="w-full resize-none rounded-xl border border-[#E5E7EB] bg-white p-3 text-[13px] text-[#171715] outline-none focus:border-[#2563EB]"
              />
              <p className="text-[11px] text-[#8A8A8E]">Abre um ticket novo para a pessoa, separado dos que ela já tem.</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEtapa("escolha")}
                  className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-[12px] font-semibold text-[#171715] hover:bg-[#F8FAFC]"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  onClick={enviar}
                  disabled={enviando || !mensagem.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-2 text-[12px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  {enviando ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                  Enviar no ticket
                </button>
              </div>
            </div>
          )}

          {etapa === "enviado" && resultado && (
            <div className="flex flex-col gap-3">
              <p className="text-[13px] text-[#171715]">
                Abrimos um ticket para {primeiroNome} com a sua mensagem.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAberto(false)}
                  className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-[12px] font-semibold text-[#171715] hover:bg-[#F8FAFC]"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/admin/suporte?ticket=${resultado.ticketId}`)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-2 text-[12px] font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  <ExternalLink size={13} />
                  Ver no suporte
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default BotaoContatoCliente;
