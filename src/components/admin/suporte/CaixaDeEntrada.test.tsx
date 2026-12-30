import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  CaixaDeEntrada,
  type ConversaDaCaixa,
  type TicketDateFilter,
  type TicketStatusFilter,
  type TicketView,
} from "@/components/admin/suporte/CaixaDeEntrada";
import { quandoFoi } from "@/components/admin/suporte/formatos";

const ticket = (id: string, extra: Partial<ConversaDaCaixa> = {}): ConversaDaCaixa => ({
  id,
  status: "open",
  subject: "Motivo",
  updated_at: "2026-12-29T20:00:00Z",
  user_name: id,
  user_avatar_url: null,
  last_message: `Mensagem de ${id}`,
  last_message_at: "2026-12-29T20:00:00Z",
  last_message_sender: "user",
  ai_paused: false,
  needs_human: false,
  unread: false,
  ...extra,
});

const onStatus = vi.fn();
const Caixa = ({ tickets, viewInicial = "all" }: { tickets: ConversaDaCaixa[]; viewInicial?: TicketView }) => {
  const [aberto, setAberto] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<TicketView>(viewInicial);
  const [status, setStatus] = useState<TicketStatusFilter>("open");
  const [data, setData] = useState<TicketDateFilter>("all");
  return (
    <CaixaDeEntrada
      tickets={tickets}
      naoLidos={tickets.filter((item) => item.unread).length}
      counts={{ all: 3, new: 2, in_progress: 1, human: 1 }}
      hasMore={false}
      onLoadMore={vi.fn()}
      loading={false}
      selectedId={aberto}
      onSelect={setAberto}
      search={search}
      onSearch={setSearch}
      view={view}
      onView={setView}
      statusFilter={status}
      onStatusFilter={(value) => {
        onStatus(value);
        setStatus(value);
      }}
      dateFilter={data}
      onDateFilter={setData}
    />
  );
};

const lista = [ticket("Ana", { needs_human: true, unread: true }), ticket("Beto"), ticket("Caio", { last_message_sender: "admin" })];

describe("caixa de entrada do Suporte", () => {
  it("separa quem precisa de humano e mostra a última mensagem", () => {
    render(<Caixa tickets={lista} />);
    expect(within(screen.getByRole("region", { name: "Precisam de humano" })).getAllByRole("button")).toHaveLength(1);
    expect(within(screen.getByRole("region", { name: "Outras conversas" })).getAllByRole("button")).toHaveLength(2);
    expect(screen.getByText(/^Suporte:/).textContent).toBe("Suporte: Mensagem de Caio");
  });

  it("sem ninguém pedindo humano, fica uma seção só", () => {
    render(<Caixa tickets={[ticket("Beto")]} />);
    expect(screen.getAllByRole("region").map((secao) => secao.getAttribute("aria-label"))).toEqual(["Todas as conversas"]);
  });

  it("o envelope filtra as não lidas, incluindo fechadas, e volta", () => {
    render(<Caixa tickets={lista} />);
    const envelope = screen.getByRole("button", { name: "Só não lidas (1)" });
    fireEvent.click(envelope);
    expect(onStatus).toHaveBeenLastCalledWith("all");
    expect(screen.queryByText("Beto")).toBeNull();
    fireEvent.click(envelope);
    expect(onStatus).toHaveBeenLastCalledWith("open");
    expect(screen.getByText("Beto")).toBeTruthy();
  });

  it("busca e filtros ficam guardados, mas um filtro ligado aparece e dá para limpar", () => {
    render(<Caixa tickets={lista} viewInicial="new" />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("Novos")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Buscar e filtrar" }));
    fireEvent.click(screen.getByRole("button", { name: "Período: Todos os dias" }));
    fireEvent.click(screen.getByRole("option", { name: "Hoje" }));
    expect(screen.getByText("Novos · Hoje")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect(screen.getByRole("button", { name: "Fila: Todos" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Limpar" })).toBeNull();
  });

  it("mostra a hora de hoje, Ontem ou o dia", () => {
    const agora = new Date(2026, 11, 30, 10, 0);
    expect(quandoFoi(new Date(2026, 11, 30, 9, 5).toISOString(), agora)).toBe("09:05");
    expect(quandoFoi(new Date(2026, 11, 29, 23, 59).toISOString(), agora)).toBe("Ontem");
    expect(quandoFoi(new Date(2026, 11, 28, 23, 53).toISOString(), agora)).toBe("28 dez");
  });
});
