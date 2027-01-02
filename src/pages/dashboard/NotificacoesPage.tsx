import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  CreditCard,
  LifeBuoy,
  Loader2,
  Megaphone,
  RotateCcw,
  ShoppingBag,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { ComputerIcon, InboxDownloadIcon, VolumeHighIcon } from "hugeicons-react";
import DashboardPageShell from "@/components/dashboard/DashboardPageShell";
import { RostoDoTilo } from "@/components/tilo/RostoDoTilo";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { veloToast } from "@/components/ui/velo-toast";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  fetchNotificationPreferences,
  formatNotificationTime,
  saveNotificationPreferences,
  type NotificationPreferenceKey,
  type NotificationPreferences,
  type NotificationRow,
} from "@/lib/notifications";

/*
  Página de notificações (29/11/2026, pedido do dono, modelo "Notifications" do
  TeamTask que ele mandou). Duas abas:

  - Recebidas: a lista real da tabela `notifications` (vendas, pedidos,
    anúncios, reembolsos, assinatura, suporte e avisos da conta), com filtro por
    assunto, "marcar como lida" e o atalho de cada aviso.
  - Preferências: como na referência, primeiro "por onde" (canais) e depois
    "sobre o quê" (eventos). Só aparece o que a Velo faz de verdade: a lista do
    painel sempre recebe tudo; aviso na tela e som podem ser desligados; e-mail
    e celular não existem para esses eventos, então não aparecem.

  Sem caixa com borda em volta do conteúdo (o dono não quer moldura dentro da
  moldura da página): as seções são separadas por filetes.
*/

type Categoria = "vendas" | "pedidos" | "anuncios" | "reembolsos" | "assinatura" | "suporte" | "avisos";

const CATEGORIAS: Record<Categoria, { rotulo: string; Icone: LucideIcon; cor: string; fundo: string }> = {
  vendas: { rotulo: "Vendas", Icone: ShoppingBag, cor: "#15803D", fundo: "#F0FDF4" },
  pedidos: { rotulo: "Pedidos", Icone: Truck, cor: "#1D4ED8", fundo: "#EFF6FF" },
  anuncios: { rotulo: "Anúncios", Icone: Megaphone, cor: "#6D28D9", fundo: "#F5F3FF" },
  reembolsos: { rotulo: "Reembolsos", Icone: RotateCcw, cor: "#C2410C", fundo: "#FFF7ED" },
  assinatura: { rotulo: "Assinatura", Icone: CreditCard, cor: "#0F766E", fundo: "#F0FDFA" },
  suporte: { rotulo: "Suporte", Icone: LifeBuoy, cor: "#0369A1", fundo: "#F0F9FF" },
  avisos: { rotulo: "Avisos da conta", Icone: AlertTriangle, cor: "#B45309", fundo: "#FFFBEB" },
};

const ORDEM_DAS_CATEGORIAS: Categoria[] = ["vendas", "pedidos", "anuncios", "reembolsos", "assinatura", "suporte", "avisos"];

// Tipos gravados pelas funções do servidor (ml-orders-webhook, ml-sync-orders,
// dropship-worker, request-refund, payments-reconcile etc.).
const categoriaDoTipo = (tipo: string): Categoria => {
  const t = tipo.toLowerCase();
  if (["new_sale", "sale", "order_paid"].includes(t)) return "vendas";
  if (["order_in_transit", "shipping_update"].includes(t)) return "pedidos";
  if (
    [
      "product_published",
      "publication_success",
      "publication_error",
      "publish_error",
      "product_paused",
      "publication_paused",
      "product_activated",
      "publication_activated",
      "ml_seller_pending",
      "ml_publication_review",
    ].includes(t)
  )
    return "anuncios";
  if (t === "refund") return "reembolsos";
  if (["subscription", "billing", "payment", "payment_confirmed", "subscription_active"].includes(t)) return "assinatura";
  if (["support", "support_reply"].includes(t)) return "suporte";
  return "avisos";
};

const POR_PAGINA = 50;

type Aba = "recebidas" | "preferencias";

const NotificacoesPage = () => {
  const [params, setParams] = useSearchParams();
  const aba: Aba = params.get("aba") === "preferencias" ? "preferencias" : "recebidas";

  const trocarAba = (proxima: Aba) => {
    const novos = new URLSearchParams(params);
    if (proxima === "recebidas") novos.delete("aba");
    else novos.set("aba", proxima);
    setParams(novos, { replace: true });
  };

  return (
    <DashboardPageShell title="Notificações" bare className="max-w-[880px]">
      <p className="-mt-2 mb-6 text-[14.5px] text-[#71717A]">
        Vendas, pedidos, anúncios, reembolsos, assinatura e suporte num lugar só. Em Preferências você escolhe o que
        quer receber.
      </p>

      <div role="tablist" aria-label="Notificações" className="mb-6 inline-flex items-center gap-1 rounded-[12px] bg-[#F4F4F5] p-1">
        {([
          { chave: "recebidas" as const, rotulo: "Recebidas" },
          { chave: "preferencias" as const, rotulo: "Preferências" },
        ]).map((item) => (
          <button
            key={item.chave}
            type="button"
            role="tab"
            aria-selected={aba === item.chave}
            onClick={() => trocarAba(item.chave)}
            className={`inline-flex h-8 items-center rounded-[9px] px-3.5 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/35 ${
              aba === item.chave
                ? "bg-white font-medium text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.06),0_0_0_1px_rgba(0,0,0,0.04)]"
                : "text-[#71717A] hover:text-[#18181B]"
            }`}
          >
            {item.rotulo}
          </button>
        ))}
      </div>

      {aba === "recebidas" ? <Recebidas /> : <PreferenciasDeNotificacao />}
    </DashboardPageShell>
  );
};

/* ─────────────────────────── Recebidas ─────────────────────────── */

const Recebidas = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState<Categoria | "todas" | "nao_lidas">("todas");
  const [limite, setLimite] = useState(POR_PAGINA);

  // A chave começa com ["notifications", userId]: o aviso em tempo real
  // (NotificationBannerStack) e o sino invalidam esta lista também.
  const consulta = useQuery<NotificationRow[]>({
    queryKey: ["notifications", user?.id, "pagina", limite],
    enabled: !!user?.id,
    refetchInterval: 60_000,
    queryFn: async () => {
      // A tabela notifications não está no types.ts gerado; mesmo cast do NotificacoesPopover.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("notifications")
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(limite + 1);
      if (error) throw error;
      return (data ?? []) as NotificationRow[];
    },
  });

  const todas = consulta.data ?? [];
  const temMais = todas.length > limite;
  const lista = temMais ? todas.slice(0, limite) : todas;

  const contagem = useMemo(() => {
    const porCategoria = Object.fromEntries(ORDEM_DAS_CATEGORIAS.map((c) => [c, 0])) as Record<Categoria, number>;
    let naoLidas = 0;
    for (const n of lista) {
      porCategoria[categoriaDoTipo(n.type)] += 1;
      if (!n.read) naoLidas += 1;
    }
    return { porCategoria, naoLidas };
  }, [lista]);

  const visiveis = useMemo(
    () =>
      lista.filter((n) =>
        filtro === "todas" ? true : filtro === "nao_lidas" ? !n.read : categoriaDoTipo(n.type) === filtro,
      ),
    [lista, filtro],
  );

  const marcarLida = useMutation({
    mutationFn: async (id: string) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase as any).from("notifications").update({ read: true }).eq("id", id);
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["notifications", user?.id] }),
  });

  const marcarTodas = useMutation({
    mutationFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await (supabase as any)
        .from("notifications")
        .update({ read: true })
        .eq("user_id", user!.id)
        .eq("read", false);
      if (error) throw error;
    },
    onSuccess: () => veloToast.success("Tudo marcado como lido."),
    onError: () => veloToast.error("Não foi possível marcar como lidas. Tente de novo."),
    onSettled: () => qc.invalidateQueries({ queryKey: ["notifications", user?.id] }),
  });

  const abrir = (n: NotificationRow) => {
    if (!n.read) marcarLida.mutate(n.id);
    const url = n.action_url?.trim();
    if (!url) return;
    if (url.startsWith("/")) navigate(url);
    else if (/^https?:\/\//i.test(url)) window.open(url, "_blank", "noopener,noreferrer");
  };

  const filtros: Array<{ chave: Categoria | "todas" | "nao_lidas"; rotulo: string; total: number }> = [
    { chave: "todas", rotulo: "Todas", total: lista.length },
    { chave: "nao_lidas", rotulo: "Não lidas", total: contagem.naoLidas },
    ...ORDEM_DAS_CATEGORIAS.filter((c) => contagem.porCategoria[c] > 0).map((c) => ({
      chave: c,
      rotulo: CATEGORIAS[c].rotulo,
      total: contagem.porCategoria[c],
    })),
  ];

  if (consulta.isLoading) {
    return (
      <div className="space-y-1" aria-busy="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-start gap-4 border-b border-[#F1F1F3] py-4">
            <span className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-[#F4F4F5]" />
            <span className="flex-1 space-y-2 pt-1">
              <span className="block h-3.5 w-1/3 animate-pulse rounded bg-[#F4F4F5]" />
              <span className="block h-3 w-2/3 animate-pulse rounded bg-[#F4F4F5]" />
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (consulta.isError) {
    return (
      <div className="flex min-h-56 flex-col items-center justify-center rounded-[12px] bg-[#FAFAFA] p-6 text-center">
        <p className="text-[15px] font-medium text-[#18181B]">Não foi possível carregar suas notificações</p>
        <button
          type="button"
          onClick={() => void consulta.refetch()}
          className="mt-3 h-9 rounded-[10px] border border-[#E4E4E7] bg-white px-3.5 text-[13.5px] font-medium text-[#18181B] hover:bg-[#FAFAFA]"
        >
          Tentar de novo
        </button>
      </div>
    );
  }

  if (lista.length === 0) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center rounded-[12px] bg-[#FAFAFA] p-6 text-center">
        <RostoDoTilo expressao="dormindo" largura={72} className="text-[#2563EB]" />
        <p className="mt-3 text-[15px] font-medium text-[#18181B]">Nenhuma notificação ainda</p>
        <p className="mt-1 max-w-md text-[13.5px] text-[#71717A]">
          Quando chegar uma venda, um pedido mudar de etapa, um reembolso andar ou o suporte responder, o aviso aparece aqui.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {filtros.map((f) => (
            <button
              key={f.chave}
              type="button"
              aria-pressed={filtro === f.chave}
              onClick={() => setFiltro(f.chave)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13.5px] transition-colors ${
                filtro === f.chave
                  ? "border-zinc-900 bg-zinc-900 text-white"
                  : "border-[#E4E4E7] bg-white text-[#3F3F46] hover:border-[#D4D4D8] hover:text-[#18181B]"
              }`}
            >
              {f.rotulo}
              <span className={`tabular-nums ${filtro === f.chave ? "text-white/70" : "text-[#A1A1AA]"}`}>{f.total}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={contagem.naoLidas === 0 || marcarTodas.isPending}
          onClick={() => marcarTodas.mutate()}
          className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium text-[#2563EB] transition-colors hover:bg-[#EFF6FF] disabled:cursor-default disabled:text-[#A1A1AA] disabled:hover:bg-transparent"
        >
          {marcarTodas.isPending ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} strokeWidth={2} />}
          Marcar todas como lidas
        </button>
      </div>

      {visiveis.length === 0 ? (
        <p className="rounded-[12px] bg-[#FAFAFA] px-4 py-10 text-center text-[14px] text-[#71717A]">
          Nada por aqui neste filtro.
        </p>
      ) : (
        <ul className="border-t border-[#EDEDEF]">
          {visiveis.map((n) => {
            const categoria = CATEGORIAS[categoriaDoTipo(n.type)];
            const { Icone } = categoria;
            const temAtalho = Boolean(n.action_url?.trim());
            return (
              <li key={n.id} className="border-b border-[#F1F1F3]">
                <button
                  type="button"
                  onClick={() => abrir(n)}
                  className="group flex w-full items-start gap-4 rounded-[10px] px-2 py-4 text-left transition-colors hover:bg-[#FAFAFA]"
                >
                  <span
                    aria-hidden="true"
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full"
                    style={{ background: categoria.fundo, color: categoria.cor }}
                  >
                    <Icone size={18} strokeWidth={1.8} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span
                        className={`truncate text-[14.5px] ${n.read ? "text-[#3F3F46]" : "font-semibold text-[#18181B]"}`}
                      >
                        {n.title}
                      </span>
                    </span>
                    <span className="mt-0.5 line-clamp-2 block text-[13.5px] leading-[20px] text-[#71717A]">{n.message}</span>
                    <span className="mt-1.5 flex items-center gap-2 text-[12.5px] text-[#A1A1AA]">
                      <span>{categoria.rotulo}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatNotificationTime(n.created_at)}</span>
                      {temAtalho ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#2563EB] group-hover:underline">Abrir</span>
                        </>
                      ) : null}
                    </span>
                  </span>
                  {!n.read ? (
                    <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#2563EB]" aria-label="Não lida" />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {temMais ? (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => setLimite((l) => l + POR_PAGINA)}
            disabled={consulta.isFetching}
            className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-[#E4E4E7] bg-white px-4 text-[13.5px] font-medium text-[#18181B] hover:bg-[#FAFAFA] disabled:opacity-60"
          >
            {consulta.isFetching ? <Loader2 size={14} className="animate-spin" /> : null}
            Carregar mais
          </button>
        </div>
      ) : null}
    </div>
  );
};

/* ─────────────────────────── Preferências ─────────────────────────── */

const Interruptor = ({
  ligado,
  onClick,
  rotulo,
  travado = false,
  ocupado = false,
}: {
  ligado: boolean;
  onClick?: () => void;
  rotulo: string;
  travado?: boolean;
  ocupado?: boolean;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={ligado}
    aria-label={rotulo}
    disabled={travado || ocupado}
    onClick={onClick}
    className={`grid h-9 w-11 shrink-0 place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${travado ? "cursor-not-allowed" : ocupado ? "cursor-wait opacity-60" : "cursor-pointer"}`}
  >
    <span
      aria-hidden="true"
      className={`relative h-5 w-9 rounded-full transition-colors ${ligado ? "bg-[#16834B] dark:bg-[#1A824C]" : "bg-slate-300 dark:bg-zinc-600"}`}
    >
      <span className={`absolute left-[3px] top-[3px] size-3.5 rounded-full bg-white shadow-sm transition-transform ${ligado ? "translate-x-4" : ""}`} />
    </span>
  </button>
);

const Caixinha = ({
  marcada,
  onClick,
  rotulo,
  travada = false,
}: {
  marcada: boolean;
  onClick?: () => void;
  rotulo: string;
  travada?: boolean;
}) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={marcada}
    aria-label={rotulo}
    disabled={travada}
    onClick={onClick}
    className={`group grid size-9 place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${travada ? "cursor-not-allowed opacity-60" : ""}`}
  >
    <span
      aria-hidden="true"
      className={`grid size-4 place-items-center rounded border transition-colors ${
        marcada
          ? "border-slate-800 bg-slate-800 text-white dark:border-blue-400 dark:bg-blue-400 dark:text-slate-950"
          : "border-slate-300 bg-white group-hover:border-slate-500 dark:border-zinc-600 dark:bg-transparent dark:group-hover:border-zinc-400"
      }`}
    >
      {marcada && <Check size={11} strokeWidth={2.5} />}
    </span>
  </button>
);

// Eventos em grupos, na ordem do dia a dia de quem vende.
const GRUPOS_DE_EVENTOS: Array<{
  titulo: string;
  itens: Array<{ chave: NotificationPreferenceKey; rotulo: string; texto: string }>;
}> = [
  {
    titulo: "Vendas e pedidos",
    itens: [
      { chave: "new_sale", rotulo: "Nova venda", texto: "Quando um pedido novo entrar." },
      { chave: "order_in_transit", rotulo: "Pedido em trânsito", texto: "Quando o pedido ganhar envio ou código de rastreio." },
      { chave: "refund_update", rotulo: "Reembolsos", texto: "Quando um pedido de reembolso mudar de situação." },
    ],
  },
  {
    titulo: "Anúncios no Mercado Livre",
    itens: [
      { chave: "product_published", rotulo: "Anúncio publicado", texto: "Quando um anúncio for ao ar." },
      { chave: "publication_error", rotulo: "Erro de publicação", texto: "Quando o Mercado Livre recusar ou travar uma publicação." },
      { chave: "product_paused", rotulo: "Anúncio pausado", texto: "Quando um anúncio ficar pausado." },
      { chave: "product_activated", rotulo: "Anúncio reativado", texto: "Quando um anúncio voltar a ficar ativo." },
    ],
  },
  {
    titulo: "Conta",
    itens: [
      { chave: "subscription_update", rotulo: "Assinatura e pagamentos", texto: "Pagamento confirmado, renovação ou cancelamento do plano." },
      { chave: "support_reply", rotulo: "Respostas do suporte", texto: "Quando o time responder um atendimento seu." },
      { chave: "weekly_report", rotulo: "Relatório semanal", texto: "Resumo de vendas, anúncios e pendências da semana." },
    ],
  },
];

const CANAIS: Array<{
  chave: NotificationPreferenceKey | null;
  rotulo: string;
  texto: string;
  Icone: typeof ComputerIcon;
}> = [
  {
    chave: null,
    rotulo: "Lista de notificações",
    texto: "Tudo o que acontece na sua conta fica guardado na aba Recebidas e no sino. Esta lista está sempre ligada.",
    Icone: InboxDownloadIcon,
  },
  {
    chave: "screen_banner",
    rotulo: "Aviso na tela",
    texto: "Um cartão aparece no canto da tela quando algo novo chega, enquanto o painel está aberto.",
    Icone: ComputerIcon,
  },
  {
    chave: "notification_sound",
    rotulo: "Som",
    texto: "Um toque curto acompanha o aviso na tela.",
    Icone: VolumeHighIcon,
  },
];

// Também usada na aba Notificações das Configurações (29/11/2026).
export const PreferenciasDeNotificacao = () => {
  const { user } = useAuth();
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState<NotificationPreferenceKey | null>(null);

  useEffect(() => {
    if (!user?.id) {
      setCarregando(false);
      return;
    }
    let cancelado = false;
    setCarregando(true);
    fetchNotificationPreferences(user.id)
      .then((p) => {
        if (!cancelado) setPrefs(p);
      })
      .catch(() => {
        if (!cancelado) veloToast.error("Não foi possível carregar suas preferências.");
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [user?.id]);

  const alternar = async (chave: NotificationPreferenceKey) => {
    if (!user?.id || salvando) return;
    const anterior = prefs;
    const proximo = { ...prefs, [chave]: !prefs[chave] };
    setPrefs(proximo);
    setSalvando(chave);
    try {
      await saveNotificationPreferences(user.id, proximo);
    } catch {
      setPrefs(anterior);
      veloToast.error("Não foi possível salvar essa preferência.");
    } finally {
      setSalvando(null);
    }
  };

  const bloqueado = carregando || Boolean(salvando);

  return (
    <div aria-busy={carregando}>
      <h2 className="text-[15px] font-semibold text-slate-900 dark:text-zinc-100">Canais de notificação</h2>

      <ul className="mt-2">
        {CANAIS.map(({ chave, rotulo, texto, Icone }) => {
          const ligado = chave ? prefs[chave] : true;
          const somSemAviso = chave === "notification_sound" && !prefs.screen_banner;
          return (
            <li key={rotulo} className="flex items-start gap-3 py-3.5 sm:gap-4">
              <Icone size={22} strokeWidth={1.6} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-700 dark:text-zinc-300" />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-slate-900 dark:text-zinc-100">{rotulo}</span>
                <span className="mt-0.5 block text-[13px] leading-5 text-slate-600 dark:text-zinc-400">
                  {texto}
                  {somSemAviso ? " Ligue o aviso na tela para ouvir o som." : ""}
                </span>
              </span>
              <Interruptor
                ligado={ligado}
                rotulo={rotulo}
                travado={!chave || somSemAviso}
                ocupado={bloqueado}
                onClick={chave ? () => void alternar(chave) : undefined}
              />
            </li>
          );
        })}
      </ul>

      <div className="mt-5 flex items-center justify-between gap-4 border-t border-slate-200/80 pt-5 dark:border-white/10">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-zinc-100">Sobre o que avisar</h2>
          <p className="mt-1 text-[13px] leading-5 text-slate-600 dark:text-zinc-400">
            Desmarcado, o aviso para de aparecer na tela. Ele continua guardado na aba Recebidas.
          </p>
        </div>
        {carregando || salvando ? <Loader2 size={16} className="shrink-0 animate-spin text-slate-500" aria-label={carregando ? "Carregando preferências" : "Salvando preferências"} /> : null}
      </div>

      <div className="mt-5">
        {GRUPOS_DE_EVENTOS.map((grupo) => (
          <div key={grupo.titulo} className="mb-4 last:mb-0">
            <div className="flex min-h-9 items-center justify-between gap-2 rounded-md bg-slate-50 pl-3 pr-1 text-[13px] text-slate-700 dark:bg-white/5 dark:text-zinc-300">
              <h3 className="font-medium">{grupo.titulo}</h3>
              <span className="grid w-9 shrink-0 place-items-center" title="Avisos no painel">
                <ComputerIcon size={16} strokeWidth={1.6} aria-hidden="true" />
                <span className="sr-only">Avisos no painel</span>
              </span>
            </div>
            <ul>
              {grupo.itens.map((item) => (
                <li key={item.chave} className="flex items-center gap-3 border-b border-slate-100 py-1.5 pl-3 pr-1 last:border-b-0 dark:border-white/10">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-slate-900 dark:text-zinc-100">{item.rotulo}</span>
                    <span className="block text-[12px] leading-[18px] text-slate-600 dark:text-zinc-400">{item.texto}</span>
                  </span>
                  <Caixinha
                    marcada={prefs[item.chave]}
                    rotulo={item.rotulo}
                    travada={bloqueado}
                    onClick={() => void alternar(item.chave)}
                  />
                </li>
              ))}
              {grupo.titulo === "Conta" ? (
                <li className="flex items-center gap-3 py-1.5 pl-3 pr-1">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-slate-900 dark:text-zinc-100">Avisos importantes da conta</span>
                    <span className="block text-[12px] leading-[18px] text-slate-600 dark:text-zinc-400">
                      Reconectar o Mercado Livre, etiqueta pendente, problema com fornecedor. Sempre ligado.
                    </span>
                  </span>
                  <Caixinha marcada rotulo="Avisos importantes da conta (sempre ligado)" travada />
                </li>
              ) : null}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
};

export default NotificacoesPage;
