import { useState } from "react";
import { Check, ChevronDown, ListFilter, Mail, Search } from "lucide-react";
import { Foto } from "@/components/admin/suporte/Foto";
import { quandoFoi } from "@/components/admin/suporte/formatos";
import "@/styles/admin-suporte-caixa.css";

export type TicketView = "all" | "new" | "in_progress" | "human";
export type TicketStatusFilter = "all" | "open" | "closed";
export type TicketDateFilter = "all" | "today" | "7d" | "30d";

/** O que a lista precisa saber de cada ticket. */
export type ConversaDaCaixa = {
  id: string;
  status: "open" | "closed";
  subject: string | null;
  updated_at: string;
  user_name: string | null;
  user_avatar_url: string | null;
  last_message: string | null;
  last_message_at: string | null;
  last_message_sender: "user" | "admin" | "ai" | null;
  ai_paused: boolean;
  needs_human: boolean;
  unread: boolean;
};

type Opcao<T extends string> = { value: T; label: string };

const FILAS: Opcao<TicketView>[] = [
  { value: "all", label: "Todos" },
  { value: "new", label: "Novos" },
  { value: "in_progress", label: "Em andamento" },
  { value: "human", label: "Precisa de humano" },
];
const PERIODOS: Opcao<TicketDateFilter>[] = [
  { value: "all", label: "Todos os dias" },
  { value: "today", label: "Hoje" },
  { value: "7d", label: "7 dias" },
  { value: "30d", label: "30 dias" },
];
const STATUS: Opcao<TicketStatusFilter>[] = [
  { value: "open", label: "Abertos" },
  { value: "closed", label: "Fechados" },
  { value: "all", label: "Abertos e fechados" },
];

const nomeDaOpcao = <T extends string>(opcoes: Opcao<T>[], value: T) =>
  opcoes.find((opcao) => opcao.value === value)?.label ?? "";

/** Bolinha da foto: quem está cuidando da conversa. */
const situacao = (ticket: ConversaDaCaixa) => {
  if (ticket.status === "closed") return { tom: "fechado", texto: "Fechado" };
  if (ticket.needs_human) return { tom: "humano", texto: "Humano solicitado pela IA" };
  if (ticket.ai_paused) return { tom: "pausada", texto: "IA pausada" };
  return { tom: "aberto", texto: "Aberto" };
};

const Linha = ({ ticket, selected, onClick }: { ticket: ConversaDaCaixa; selected: boolean; onClick: () => void }) => {
  const { tom, texto } = situacao(ticket);
  const quando = ticket.last_message_at ?? ticket.updated_at;
  const frase = ticket.last_message || ticket.subject || "Sem mensagem";
  return (
    <li>
      <button type="button" className="cx-linha" aria-current={selected ? "true" : undefined} onClick={onClick}>
        <span className="cx-foto-area" title={texto}>
          <Foto image={ticket.user_avatar_url} />
          <span className="cx-situacao" data-tom={tom} />
          <span className="sr-only">{texto}</span>
        </span>
        <span className="cx-texto">
          <span className="cx-topo">
            <span className="cx-nome">{ticket.user_name || "Usuário sem nome"}</span>
            <time dateTime={quando} title={new Date(quando).toLocaleString("pt-BR", { dateStyle: "long", timeStyle: "short" })}>
              {quandoFoi(quando)}
            </time>
          </span>
          <span className="cx-baixo">
            <span className="cx-frase">
              {ticket.last_message && ticket.last_message_sender === "admin" ? "Suporte: " : ""}
              {frase}
            </span>
            {ticket.unread ? (
              <span className="cx-nova" title="Nova mensagem do cliente">
                <span className="sr-only">Nova mensagem</span>
              </span>
            ) : null}
          </span>
        </span>
      </button>
    </li>
  );
};

const Filtro = <T extends string>({
  label,
  value,
  opcoes,
  numeros,
  onChange,
}: {
  label: string;
  value: T;
  opcoes: Opcao<T>[];
  numeros?: Record<T, number>;
  onChange: (value: T) => void;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="cx-filtro"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      <span>{label}</span>
      <button type="button" aria-label={`${label}: ${nomeDaOpcao(opcoes, value)}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        {nomeDaOpcao(opcoes, value)}
        <ChevronDown aria-hidden="true" />
      </button>
      {open ? (
        <div role="listbox" aria-label={label} className="cx-opcoes">
          {opcoes.map((opcao) => (
            <button
              key={opcao.value}
              type="button"
              role="option"
              aria-selected={opcao.value === value}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange(opcao.value);
                setOpen(false);
              }}
            >
              <span>{opcao.label}</span>
              {numeros ? <span className="cx-opcao-num">{numeros[opcao.value]}</span> : null}
              {opcao.value === value ? <Check aria-hidden="true" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};

/**
 * Caixa de entrada do Suporte (desenho da imagem do dono, 30/12/2026): folha
 * solta com título, duas seções e linhas só com foto, nome, hora e uma frase.
 * Busca e filtros ficam guardados no botão ao lado do título.
 */
export const CaixaDeEntrada = ({
  tickets,
  naoLidos,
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
  tickets: ConversaDaCaixa[];
  naoLidos: number;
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
}) => {
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [soNaoLidas, setSoNaoLidas] = useState(false);

  // a conversa aberta continua na lista mesmo depois de lida
  const visiveis = soNaoLidas ? tickets.filter((ticket) => ticket.unread || ticket.id === selectedId) : tickets;
  const comHumano = visiveis.filter((ticket) => ticket.needs_human && ticket.status === "open");
  const demais = visiveis.filter((ticket) => !comHumano.includes(ticket));
  const secoes = [
    { titulo: "Precisam de humano", itens: comHumano },
    { titulo: comHumano.length > 0 ? "Outras conversas" : "Todas as conversas", itens: demais },
  ].filter((secao) => secao.itens.length > 0);

  const ativos = [
    search.trim() ? `“${search.trim()}”` : "",
    view !== "all" ? nomeDaOpcao(FILAS, view) : "",
    dateFilter !== "all" ? nomeDaOpcao(PERIODOS, dateFilter) : "",
    // "só não lidas" já procura também nas fechadas
    statusFilter !== "open" && !soNaoLidas ? nomeDaOpcao(STATUS, statusFilter) : "",
  ].filter(Boolean);

  const alternarNaoLidas = () => {
    onStatusFilter(soNaoLidas ? "open" : "all");
    setSoNaoLidas(!soNaoLidas);
  };
  const limpar = () => {
    onSearch("");
    onView("all");
    onDateFilter("all");
    onStatusFilter("open");
    setSoNaoLidas(false);
  };

  return (
    <aside className={`cx ${className}`} aria-label="Caixa de entrada" data-admin-native>
      <header className="cx-cabeca">
        <h1>Caixa de entrada</h1>
        <button
          type="button"
          className="cx-acao"
          aria-pressed={soNaoLidas}
          aria-label={`Só não lidas${naoLidos > 0 ? ` (${naoLidos})` : ""}`}
          title="Só não lidas"
          onClick={alternarNaoLidas}
        >
          <Mail aria-hidden="true" />
          {naoLidos > 0 ? <span className="cx-selo">{naoLidos > 99 ? "99+" : naoLidos}</span> : null}
        </button>
        <button
          type="button"
          className="cx-acao"
          aria-expanded={filtrosAbertos}
          aria-label="Buscar e filtrar"
          title="Buscar e filtrar"
          onClick={() => setFiltrosAbertos(!filtrosAbertos)}
        >
          <ListFilter aria-hidden="true" />
        </button>
      </header>

      {filtrosAbertos ? (
        <div className="cx-filtros">
          <label className="cx-busca">
            <Search aria-hidden="true" />
            <input autoFocus value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Buscar cliente ou motivo" aria-label="Buscar cliente ou motivo" />
          </label>
          <Filtro label="Fila" value={view} opcoes={FILAS} numeros={counts} onChange={onView} />
          <Filtro label="Período" value={dateFilter} opcoes={PERIODOS} onChange={onDateFilter} />
          <Filtro
            label="Status"
            value={statusFilter}
            opcoes={STATUS}
            onChange={(value) => {
              setSoNaoLidas(false);
              onStatusFilter(value);
            }}
          />
        </div>
      ) : null}

      {ativos.length > 0 || soNaoLidas ? (
        <p className="cx-resumo">
          <span>{[soNaoLidas ? "Só não lidas" : "", ...ativos].filter(Boolean).join(" · ")}</span>
          <button type="button" onClick={limpar}>
            Limpar
          </button>
        </p>
      ) : null}

      <div className="cx-lista velo-scroll-oculto">
        {loading ? (
          <div role="status" aria-label="Carregando conversas">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="cx-espera">
                <span />
                <div>
                  <span />
                  <span />
                </div>
              </div>
            ))}
          </div>
        ) : secoes.length === 0 ? (
          <div className="cx-vazio">
            <p>{soNaoLidas ? "Nenhuma mensagem nova" : "Nenhuma conversa aqui"}</p>
            <span>{soNaoLidas || ativos.length > 0 ? "Limpe os filtros para ver as outras." : "Os novos chamados aparecem nesta lista."}</span>
          </div>
        ) : (
          secoes.map((secao) => (
            <section key={secao.titulo} aria-label={secao.titulo}>
              <h2>{secao.titulo}</h2>
              <ul>
                {secao.itens.map((ticket) => (
                  <Linha key={ticket.id} ticket={ticket} selected={ticket.id === selectedId} onClick={() => onSelect(ticket.id)} />
                ))}
              </ul>
            </section>
          ))
        )}
        {hasMore && !loading ? (
          <button type="button" className="cx-mais" onClick={onLoadMore}>
            Carregar mais conversas
          </button>
        ) : null}
      </div>
    </aside>
  );
};
