import { createRef, useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Conversa } from "@/components/admin/suporte/Conversa";
import { DadosDoCliente } from "@/components/admin/suporte/DadosDoCliente";
import { carimbo, resumoDaIA } from "@/components/admin/suporte/formatos";
import type { AdminTicket, SupportMessage } from "@/components/admin/suporte/tipos";

vi.mock("@/components/dashboard/MlConnectedAccount", () => ({
  MlConnectedAccount: () => null,
  useMlAccountInfo: () => ({ data: undefined, isLoading: false, isError: false }),
}));

const ticket = {
  id: "t1",
  user_id: "u1",
  status: "open",
  category: "integracao",
  subject: "Não consigo publicar",
  created_at: "2026-12-29T20:00:00Z",
  updated_at: "2026-12-29T20:00:00Z",
  user_name: "Ana",
  user_email: "ana@teste.test",
  user_avatar_url: null,
  ai_paused: false,
  needs_human: true,
} as AdminTicket;

const msg = (id: string, sender: SupportMessage["sender"], message: string, minuto: number, internal = false): SupportMessage => ({
  id,
  ticket_id: "t1",
  user_id: "u1",
  sender,
  message,
  internal,
  created_at: new Date(Date.UTC(2026, 11, 29, 20, minuto)).toISOString(),
});

const AVISO = "IA acionou atendimento humano — motivo: erro_desconhecido. Erro de peso e dimensões ao publicar.";
const mensagens = [
  msg("1", "user", "Oi, preciso de ajuda", 0),
  msg("2", "ai", AVISO, 1, true),
  msg("3", "ai", "Vou chamar a equipe.", 2),
  msg("4", "ai", "Eles respondem por aqui.", 3),
  msg("5", "admin", "Já estou vendo.", 30),
];

const fn = () => vi.fn();
const montar = (extra: Partial<React.ComponentProps<typeof Conversa>> = {}) => {
  const props = { onSend: fn(), onDados: fn(), onReopen: fn(), onReplyMessage: fn(), onRedirectMessage: fn(), onDeleteMessage: fn(), onEditMessage: vi.fn(async (m: SupportMessage) => m) };
  const Tela = () => {
    const [reply, setReply] = useState("");
    return (
      <Conversa
        ticket={ticket}
        messages={mensagens}
        loadingMessages={false}
        reply={reply}
        setReply={setReply}
        replyTarget={null}
        onClearReplyTarget={fn()}
        replyImage={null}
        onReplyImage={fn()}
        onRemoveReplyImage={fn()}
        sending={false}
        reopening={false}
        messageActionPending={false}
        chatEndRef={createRef<HTMLDivElement>()}
        dadosAbertos={false}
        {...props}
        {...extra}
      />
    );
  };
  render(<Tela />);
  return props;
};

const montarDados = (extra: Partial<React.ComponentProps<typeof DadosDoCliente>> = {}) => {
  const props = { onDirectRefund: fn(), onToggleAi: fn(), onResolve: fn(), onReopen: fn(), onFechar: fn() };
  render(
    <DadosDoCliente
      ticket={ticket}
      avisos={mensagens.filter((item) => item.internal)}
      customer={null}
      loading={false}
      refunding={false}
      togglingAi={false}
      resolving={false}
      reopening={false}
      previousTicketCount={0}
      {...props}
      {...extra}
    />,
  );
  return props;
};

describe("conversa do Suporte", () => {
  it("mostra só a conversa: avisos internos da IA ficam de fora", () => {
    montar();
    expect(screen.getAllByRole("article")).toHaveLength(4);
    expect(screen.queryByText(/Erro de peso e dimensões/)).toBeNull();
  });

  it("o perfil em cima abre as informações do cliente", () => {
    const props = montar();
    fireEvent.click(screen.getByRole("button", { name: /Ana.*Informações do cliente/ }));
    expect(props.onDados).toHaveBeenCalledTimes(1);
  });

  it("diz quem respondeu, a IA ou o suporte", () => {
    montar();
    const horas = [...document.querySelectorAll("[data-equipe] time")].map((item) => item.textContent!.split(" · ")[0]);
    expect(horas).toEqual(["IA", "IA", "Suporte"]);
  });

  it("Enter envia só quando há texto; Shift+Enter não", () => {
    const props = montar();
    const campo = screen.getByRole("textbox", { name: "Responder ticket" });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(props.onSend).not.toHaveBeenCalled();
    fireEvent.change(campo, { target: { value: "Olá" } });
    fireEvent.keyDown(campo, { key: "Enter", shiftKey: true });
    expect(props.onSend).not.toHaveBeenCalled();
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(props.onSend).toHaveBeenCalledTimes(1);
  });

  it("responder e redirecionar em todas; editar e excluir só na da equipe", () => {
    const props = montar();
    expect(screen.getAllByRole("button", { name: "Redirecionar" })).toHaveLength(4);
    expect(screen.getAllByRole("button", { name: "Editar" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Excluir" })).toHaveLength(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Responder" })[0]);
    expect(props.onReplyMessage).toHaveBeenCalledWith(mensagens[0]);
  });

  it("editar salva o texto novo", async () => {
    const props = montar();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Editar mensagem" }), { target: { value: "Resolvido!" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(props.onEditMessage).toHaveBeenCalledWith(mensagens[4], "Resolvido!");
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Editar mensagem" })).toBeNull());
  });

  it("ticket fechado troca o campo por reabrir", () => {
    const props = montar({ ticket: { ...ticket, status: "closed" } });
    expect(screen.queryByRole("textbox", { name: "Responder ticket" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reabrir para responder" }));
    expect(props.onReopen).toHaveBeenCalledTimes(1);
  });
});

describe("dados do cliente", () => {
  it("reúnem as ações do ticket, o assunto e o resumo da IA", () => {
    const props = montarDados();
    expect(screen.getByRole("region", { name: "Avisos da IA" }).textContent).toContain("Erro de peso e dimensões ao publicar.");
    expect(screen.getByText("Não consigo publicar")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pausar IA" }));
    fireEvent.click(screen.getByRole("button", { name: "Resolvido" }));
    fireEvent.click(screen.getByRole("button", { name: "Dar reembolso" }));
    [props.onToggleAi, props.onResolve, props.onDirectRefund].forEach((acao) => expect(acao).toHaveBeenCalledTimes(1));
  });

  it("sem avisos não há seção; ticket fechado oferece reabrir", () => {
    const props = montarDados({ avisos: [], ticket: { ...ticket, status: "closed", ai_paused: true } });
    expect(screen.queryByRole("region", { name: "Avisos da IA" })).toBeNull();
    expect(screen.getByRole("button", { name: "Retomar IA" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reabrir" }));
    expect(props.onReopen).toHaveBeenCalledTimes(1);
  });
});

describe("textos", () => {
  it("lê o resumo e o carimbo", () => {
    expect(resumoDaIA(AVISO)).toBe("Erro de peso e dimensões ao publicar.");
    expect(resumoDaIA("IA enviou as opções de reembolso/cancelamento (situação: cancelado).")).toBeNull();
    const agora = new Date(2026, 11, 30, 12, 0);
    expect(carimbo(new Date(2026, 11, 30, 10, 12).toISOString(), agora)).toBe("Hoje · 10:12");
    expect(carimbo(new Date(2026, 11, 29, 20, 54).toISOString(), agora)).toBe("Ontem · 20:54");
  });
});
