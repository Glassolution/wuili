import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { InformationCircleIcon } from "hugeicons-react";
import { supabase } from "@/integrations/supabase/client";
import { useUnreadSupportTickets } from "@/hooks/useUnreadSupportTickets";
import { formatSaleAmount, saleAlerts } from "@/lib/adminSaleAlerts";

/**
 * Barra azul do topo do admin novo. No meio fica a busca e, no canto direito,
 * as ferramentas (recebidas prontas da moldura). À esquerda ela diz, ao vivo, o que pede atenção agora — tickets sem
 * resposta e reembolsos esperando análise — e a última venda recebida.
 * O botão leva para a ação mais urgente.
 */

const minutesAgo = (iso: string, now: number) => {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "agora há pouco";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  return `há ${Math.floor(hours / 24)} d`;
};

/** "Qui, 11 de dez · 16:02" no fuso de Belém (o mesmo dos relatórios). */
const belemClock = (now: number) => {
  const date = new Date(now);
  const day = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Belem", weekday: "short", day: "numeric", month: "short" })
    .format(date)
    .replace(/\./g, "");
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Belem", hour: "2-digit", minute: "2-digit" }).format(date);
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${time}`;
};

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;

export const AdminStatusStrip = ({ search, tools }: { search: ReactNode; tools: ReactNode }) => {
  const queryClient = useQueryClient();
  const { data: unreadTickets = 0 } = useUnreadSupportTickets();
  const { data: pendingRefunds = 0 } = useQuery({
    queryKey: ["admin-strip-pending-refunds"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("refund_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending");
      if (error) throw error;
      return count ?? 0;
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  });

  // reembolsos novos ou analisados atualizam a faixa na hora
  useEffect(() => {
    const channel = supabase
      .channel(`admin-strip-refunds-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "refund_requests" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["admin-strip-pending-refunds"] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const { alerts } = useSyncExternalStore(saleAlerts.subscribe, saleAlerts.getSnapshot);
  const lastSale = alerts[0] ?? null;

  // relógio para a hora da faixa e o "há X min"
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const parts: string[] = [];
  if (unreadTickets > 0) parts.push(`${plural(unreadTickets, "ticket", "tickets")} sem resposta no suporte`);
  if (pendingRefunds > 0) parts.push(`${plural(pendingRefunds, "reembolso esperando", "reembolsos esperando")} análise`);

  const message =
    parts.length > 0
      ? `Você tem ${parts.join(" e ")}.`
      : "Tudo em dia: nenhum ticket ou reembolso esperando você.";

  const action =
    unreadTickets > 0
      ? { to: "/admin/suporte", label: "Responder agora" }
      : pendingRefunds > 0
        ? { to: "/admin/reembolsos", label: "Ver reembolsos" }
        : { to: "/admin/vendas", label: "Ver vendas" };

  return (
    <div className="at-strip max-md:hidden">
      <div className="at-strip-left">
        <span className="at-strip-name">{belemClock(now)}</span>
        <span
          className="at-strip-info"
          title="Horário de Belém: é por ele que o painel conta o que é “hoje” nas vendas e nos gráficos."
          aria-label="Horário de Belém: é por ele que o painel conta o que é hoje nas vendas e nos gráficos."
          role="img"
        >
          <InformationCircleIcon aria-hidden="true" size={15} strokeWidth={1.8} />
        </span>
        <p className="at-strip-message" role="status" aria-live="polite" title={message}>
          {message}
          {lastSale ? (
            <span className="at-strip-sale">
              {" "}
              Última venda: {formatSaleAmount(lastSale.amount)} {minutesAgo(lastSale.at, now)}.
            </span>
          ) : null}
        </p>
      </div>

      {search}

      <div className="at-strip-right">
        <Link to={action.to} className="at-strip-cta">
          {action.label}
        </Link>
        {tools}
      </div>
    </div>
  );
};

export default AdminStatusStrip;
