import { useEffect, useState } from "react";
import { useAdminPolling } from "@/components/admin/adminLayoutContext";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Clock,
  Mail,
  MapPin,
  Package,
  Phone,
  Receipt,
  ShoppingCart,
  Store,
  type LucideIcon,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

type Props = { userId: string | null; onClose: () => void };

type Profile = {
  user: {
    id: string;
    email: string | null;
    phone: string | null;
    created_at: string | null;
    last_sign_in_at: string | null;
    name: string | null;
    avatar_url: string | null;
  };
  subscriptions: Array<{ plan: string | null; status: string | null; amount: number | null; is_trial: boolean | null; updated_at: string | null }>;
  integrations: Array<{ platform: string; created_at: string; ml_user_id?: string | null; expires_at?: string | null }>;
  orders: Array<{ id: string; sale_price: number | null; product_title: string | null; platform: string | null; created_at: string; status: string | null }>;
  orders_summary: { count: number; revenue: number };
  activity: {
    total_online_seconds: number;
    sessions_count: number;
    last_seen_at: string | null;
    is_online: boolean;
    sessions: Array<{ started_at: string; last_seen_at: string; user_agent: string | null }>;
  };
  page_views: Array<{ path: string; title: string | null; product_id: string | null; product_title: string | null; viewed_at: string }>;
  last_page: { path: string; title: string | null; viewed_at: string } | null;
  product_clicks: Array<{ product_id: string; product_title: string | null; count: number; last_at: string }>;
  product_clicks_total: number;
};

const formatDuration = (seconds: number) => {
  if (!seconds || seconds < 1) return "0s";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
};

const formatBRL = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v || 0));

const formatWhen = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(d)
    .replace(".", "");
};

const relative = (iso: string | null) => {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s atrás`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m atrás`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h atrás`;
  const d = Math.floor(h / 24);
  return `${d}d atrás`;
};

const getInitials = (name?: string | null, email?: string | null) =>
  (name || email || "?")
    .split(/[\s._@-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

const formatPlan = (plan?: string | null) => {
  if (!plan) return "—";
  return plan.charAt(0).toUpperCase() + plan.slice(1);
};

const subscriptionStatus: Record<string, { label: string; className: string }> = {
  active: { label: "Ativa", className: "bg-[#ECFDF3] text-[#087443]" },
  pending: { label: "Pendente", className: "bg-[#FFF7E6] text-[#B7791F]" },
  past_due: { label: "Atrasada", className: "bg-[#FFF7E6] text-[#B7791F]" },
  expired: { label: "Vencida", className: "bg-[#FEF2F2] text-[#B91C1C]" },
  cancelled: { label: "Cancelada", className: "bg-[#F1F5F9] text-[#475569]" },
  canceled: { label: "Cancelada", className: "bg-[#F1F5F9] text-[#475569]" },
  refunded: { label: "Reembolsada", className: "bg-[#F1F5F9] text-[#475569]" },
};

const StatusPill = ({ status }: { status: string | null }) => {
  if (!status) return <>—</>;
  const s = subscriptionStatus[status] ?? { label: status, className: "bg-[#F1F5F9] text-[#475569]" };
  return <span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-medium", s.className)}>{s.label}</span>;
};

export const AdminUserDetailModal = ({ userId, onClose }: Props) => {
  const polling15s = useAdminPolling(15_000);
  const open = !!userId;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["admin-user-profile", userId],
    enabled: !!userId,
    refetchInterval: polling15s,
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await supabase.functions.invoke("admin-user-profile", {
        body: { user_id: userId },
      });
      if (error) throw error;
      return data as Profile;
    },
  });

  if (!open) return null;

  const ml = data?.integrations.find((i) => i.platform === "mercadolivre");
  const sub = data?.subscriptions[0];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/40 backdrop-blur-[2px]" onClick={onClose}>
      {/* data-admin-native: estilo próprio, igual nos dois estilos do painel */}
      <div
        data-admin-native
        role="dialog"
        aria-modal="true"
        aria-label="Detalhes do usuário"
        onClick={(e) => e.stopPropagation()}
        className="h-full w-full max-w-[640px] overflow-y-auto bg-[#F8FAFC] text-[#171715] shadow-[0_0_60px_rgba(15,23,42,0.18)]"
      >
        {/* Barra de cima */}
        <div className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-[#E6EAF2] bg-white/95 px-4 backdrop-blur sm:px-6">
          {data?.activity.is_online ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-[#BBF7D0] bg-[#ECFDF3] px-2.5 py-1 text-[11.5px] font-semibold text-[#087443]">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#22C55E] opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#22C55E]" />
              </span>
              Online agora
            </span>
          ) : (
            <span className="text-[13px] font-medium text-[#64748B]">Detalhes do usuário</span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#171715]"
          >
            <X size={18} />
          </button>
        </div>

        {isLoading ? (
          <div className="flex min-h-[400px] items-center justify-center">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#DCE7FF] border-t-[#2563EB]" />
          </div>
        ) : isError ? (
          <div className="p-8 text-center text-[13px] text-[#64748B]">
            Não foi possível carregar o perfil. {error instanceof Error ? error.message : ""}
          </div>
        ) : data ? (
          <div className="space-y-4 px-4 py-5 sm:px-6">
            {/* Identidade */}
            <section className="flex items-start gap-3.5">
              <UserAvatar url={data.user.avatar_url} name={data.user.name} email={data.user.email} />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[19px] font-semibold tracking-[-0.015em]">
                  {data.user.name || "Usuário sem nome"}
                </h2>
                <p className="mt-0.5 text-[12.5px] text-[#64748B]">
                  Cadastro {formatWhen(data.user.created_at)} · Último login {relative(data.user.last_sign_in_at)}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <InfoChip icon={Mail} value={data.user.email || "Sem e-mail"} muted={!data.user.email} />
                  <InfoChip icon={Phone} value={data.user.phone || "Sem telefone"} muted={!data.user.phone} />
                </div>
              </div>
            </section>

            {/* Números */}
            <section className="grid grid-cols-3 gap-2 sm:gap-3">
              <StatCard label="Tempo online" value={formatDuration(data.activity.total_online_seconds)} hint={`${data.activity.sessions_count} sessões`} />
              <StatCard label="Cliques" value={String(data.product_clicks_total)} hint={`${data.product_clicks.length} produtos`} />
              <StatCard label="Receita" value={formatBRL(data.orders_summary.revenue)} hint={`${data.orders_summary.count} pedidos`} />
            </section>

            {/* Mercado Livre e assinatura */}
            <section className="grid gap-3 sm:grid-cols-2">
              <Panel title="Mercado Livre" icon={Store}>
                {ml ? (
                  <div className="space-y-2">
                    <Row label="Status" value={<span className="rounded-full bg-[#ECFDF3] px-2 py-0.5 text-[11.5px] font-medium text-[#087443]">Conectado</span>} />
                    <Row label="ID ML" value={ml.ml_user_id ?? "—"} />
                    <Row label="Desde" value={formatWhen(ml.created_at ?? null)} />
                  </div>
                ) : (
                  <Empty>Não conectou o Mercado Livre.</Empty>
                )}
              </Panel>

              <Panel title="Assinatura" icon={Receipt}>
                {sub ? (
                  <div className="space-y-2">
                    <Row label="Plano" value={`${formatPlan(sub.plan)}${sub.is_trial ? " (teste)" : ""}`} />
                    <Row label="Status" value={<StatusPill status={sub.status} />} />
                    <Row label="Valor" value={sub.amount ? formatBRL(Number(sub.amount)) : "—"} />
                    <Row label="Atualizado" value={formatWhen(sub.updated_at ?? null)} />
                  </div>
                ) : (
                  <Empty>Sem assinatura.</Empty>
                )}
              </Panel>
            </section>

            {/* Última página */}
            <Panel title="Última página" icon={MapPin}>
              {data.last_page ? (
                <ListItem
                  title={data.last_page.title || data.last_page.path}
                  sub={data.last_page.path}
                  right={relative(data.last_page.viewed_at)}
                />
              ) : (
                <Empty>Sem histórico ainda.</Empty>
              )}
            </Panel>

            {/* Produtos clicados */}
            <Panel title="Produtos clicados" icon={Package}>
              {data.product_clicks.length === 0 ? (
                <Empty>Nenhum produto clicado.</Empty>
              ) : (
                <ul className="-my-1 divide-y divide-[#EEF1F6]">
                  {data.product_clicks.map((p) => (
                    <li key={p.product_id}>
                      <ListItem
                        title={p.product_title || "Produto sem nome"}
                        sub={p.product_title ? undefined : p.product_id}
                        right={
                          <>
                            {relative(p.last_at)}
                            <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 font-medium text-[#475569]">{p.count}×</span>
                          </>
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            {/* Histórico */}
            <Panel title="Histórico de navegação" icon={Activity}>
              {data.page_views.length === 0 ? (
                <Empty>Sem histórico registrado.</Empty>
              ) : (
                <ul className="-my-1 divide-y divide-[#EEF1F6]">
                  {data.page_views.map((v, i) => (
                    <li key={i}>
                      <ListItem title={v.title || v.path} sub={v.title ? v.path : undefined} right={formatWhen(v.viewed_at)} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            {/* Sessões */}
            <Panel title="Sessões" icon={Clock}>
              {data.activity.sessions.length === 0 ? (
                <Empty>Nenhuma sessão registrada ainda.</Empty>
              ) : (
                <ul className="-my-1 divide-y divide-[#EEF1F6]">
                  {data.activity.sessions.map((s, i) => {
                    const dur = Math.max(
                      0,
                      Math.floor((new Date(s.last_seen_at).getTime() - new Date(s.started_at).getTime()) / 1000)
                    );
                    return (
                      <li key={i} className="flex items-center justify-between gap-3 py-2.5 text-[12.5px]">
                        <span className="text-[#334155]">
                          {formatWhen(s.started_at)} <span className="text-[#A0A7B4]">→ {formatWhen(s.last_seen_at)}</span>
                        </span>
                        <span className="shrink-0 rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[11.5px] font-medium text-[#475569]">
                          {formatDuration(dur)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>

            {/* Pedidos */}
            {data.orders.length > 0 && (
              <Panel title="Pedidos recentes" icon={ShoppingCart}>
                <ul className="-my-1 divide-y divide-[#EEF1F6]">
                  {data.orders.map((o) => (
                    <li key={o.id}>
                      <ListItem
                        title={o.product_title || o.id.slice(0, 8)}
                        sub={formatWhen(o.created_at)}
                        right={<span className="font-semibold text-[#171715]">{formatBRL(Number(o.sale_price ?? 0))}</span>}
                      />
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};

const UserAvatar = ({ url, name, email }: { url: string | null; name: string | null; email: string | null }) => {
  const [broken, setBroken] = useState(false);
  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#EEF4FF] text-[16px] font-semibold text-[#2563EB] ring-1 ring-[#DDE7FF]">
      {url && !broken ? (
        <img src={url} alt="" className="h-full w-full object-cover" onError={() => setBroken(true)} />
      ) : (
        getInitials(name, email)
      )}
    </span>
  );
};

const StatCard = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div className="min-w-0 rounded-[14px] border border-[#E6EAF2] bg-white p-3 sm:p-4">
    <p className="truncate text-[11.5px] font-medium text-[#64748B] sm:text-[12.5px]">{label}</p>
    <p className="mt-1 truncate text-[17px] font-semibold tracking-[-0.02em] tabular-nums sm:text-[20px]">{value}</p>
    {hint && <p className="mt-0.5 truncate text-[11px] text-[#94A3B8]">{hint}</p>}
  </div>
);

const Panel = ({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: React.ReactNode }) => (
  <section className="rounded-[14px] border border-[#E6EAF2] bg-white p-4">
    <header className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-[#171715]">
      <Icon size={15} strokeWidth={1.9} className="text-[#2563EB]" />
      {title}
    </header>
    <div className="text-[13px]">{children}</div>
  </section>
);

const ListItem = ({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-3 py-2.5">
    <div className="min-w-0">
      <p className="truncate text-[13px] text-[#171715]">{title}</p>
      {sub ? <p className="mt-0.5 truncate font-mono text-[11px] text-[#94A3B8]">{sub}</p> : null}
    </div>
    {right ? <div className="flex shrink-0 items-center gap-2 text-[11.5px] text-[#94A3B8]">{right}</div> : null}
  </div>
);

const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-[13px] text-[#94A3B8]">{children}</p>;

const InfoChip = ({ icon: Icon, value, muted }: { icon: LucideIcon; value: string; muted?: boolean }) => (
  <span
    className={cn(
      "inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#E6EAF2] bg-white px-2.5 py-1 text-[12px]",
      muted ? "text-[#A0A7B4]" : "text-[#334155]"
    )}
  >
    <Icon size={13} className="shrink-0 text-[#94A3B8]" />
    <span className="truncate">{value}</span>
  </span>
);

const Row = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-[#64748B]">{label}</span>
    <span className="truncate text-right font-medium text-[#171715]">{value}</span>
  </div>
);

export default AdminUserDetailModal;
