import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Compass } from "lucide-react";
import { AtSegmented, AtShimmer } from "@/components/admin/AdminAtelier";
import { supabase } from "@/integrations/supabase/client";
import { TrkBarList, TrkCard, TrkMessage, TrkStats, TrkToolbar } from "./RastreioUi";
import { int } from "@/lib/adminRastreioAcessos";

type TrafficRow = { dia: string; sessoes: number; usuarios: number; mobile_usuarios: number; desktop_usuarios: number; page_views: number };
type PayingRow = { dia: string; novos_pagantes: number; cancelamentos: number; reembolsos: number; ativos_no_dia: number; receita: number };
type PageRow = { path: string; views: number; usuarios: number };
type ExitRow = { path: string; saidas: number; percentual: number };
type ReasonRow = { motivo: string; total: number; ultima_pagina: string | null };
type SignupRow = { evento: string; detalhe: string | null; total: number; visitantes: number };

type Dias = "7" | "14" | "30" | "90";
const PERIODOS: Array<{ value: Dias; label: string }> = [
  { value: "7", label: "7 dias" },
  { value: "14", label: "14 dias" },
  { value: "30", label: "30 dias" },
  { value: "90", label: "90 dias" },
];

const ROTULO_EVENTO: Record<string, string> = {
  signup_view: "Viu a tela de cadastro",
  signup_start: "Começou a preencher",
  signup_submit: "Enviou o cadastro",
  signup_success: "Conta criada",
  signup_error: "Erro no cadastro",
  signup_google_click: "Clicou em entrar com Google",
  signup_inapp_browser: "Abriu dentro de app (Instagram/TikTok)",
  login_submit: "Tentou entrar",
  login_success: "Entrou",
  login_error: "Erro ao entrar",
  onboarding_question_view: "Viu uma pergunta do onboarding",
  onboarding_answer: "Respondeu o onboarding",
  onboarding_complete: "Concluiu o onboarding",
};

/** Nome amigável das telas mais comuns; o caminho continua visível embaixo. */
const NOME_TELA: Array<[RegExp, string]> = [
  [/^\/$/, "Página inicial"],
  [/^\/vender/, "Página de vendas"],
  [/^\/(login|cadastro)/, "Entrar / cadastro"],
  [/^\/dashboard\/catalogo\/:id/, "Produto do catálogo"],
  [/^\/dashboard\/catalogo/, "Catálogo"],
  [/^\/dashboard\/produtos/, "Meus produtos"],
  [/^\/dashboard\/pedidos/, "Pedidos"],
  [/^\/dashboard\/configuracoes/, "Configurações"],
  [/^\/dashboard\/minha-conta/, "Minha conta"],
  [/^\/dashboard\/publicacoes/, "Publicações"],
  [/^\/dashboard\/ajuda|^\/ajuda/, "Central de ajuda"],
  [/^\/checkout|^\/assinatura/, "Checkout"],
  [/^\/dashboard\/?$/, "Início do painel"],
];
const nomeTela = (path: string) => NOME_TELA.find(([re]) => re.test(path))?.[1] ?? null;

const COR = { azul: "#3b82f6", cinza: "#8b8b93", verde: "#22c55e", vermelho: "#ef4444", laranja: "#f59e0b" };
const GRID = "rgba(140,140,150,0.16)";
const TICK = { fontSize: 11.5, fill: "#8b8b93" };

const fmtDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

/** RPCs do rastreio: ainda não estão nos tipos gerados do Supabase. */
const rpc = async <T,>(name: string, args: Record<string, unknown>): Promise<T[]> => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
  const { data, error } = await (supabase as any).rpc(name, args);
  if (error) throw error;
  return (data ?? []) as T[];
};

const tooltipProps = {
  contentStyle: {
    background: "var(--at-card)",
    border: "1px solid var(--at-card-line)",
    borderRadius: 12,
    fontSize: 12.5,
    color: "var(--at-text)",
    boxShadow: "0 14px 30px -12px rgba(0,0,0,0.45)",
  },
  labelStyle: { color: "var(--at-text)", fontWeight: 500, marginBottom: 4 },
  itemStyle: { padding: 0 },
  cursor: { stroke: "var(--at-text-4)", strokeDasharray: "3 3" },
};

const Legend = ({ items }: { items: Array<{ label: string; color: string }> }) => (
  <ul className="trk-legend">
    {items.map((item) => (
      <li key={item.label}>
        <span className="h-[3px] w-4 rounded-full" style={{ background: item.color }} aria-hidden="true" />
        {item.label}
      </li>
    ))}
  </ul>
);

const NavegacaoTab = () => {
  const [dias, setDias] = useState<Dias>("30");
  const days = Number(dias);

  const traffic = useQuery({ queryKey: ["admin-traffic", days], queryFn: () => rpc<TrafficRow>("rpc_admin_traffic_daily", { p_days: days }) });
  const paying = useQuery({ queryKey: ["admin-paying", days], queryFn: () => rpc<PayingRow>("rpc_admin_paying_daily", { p_days: days }) });
  const topPages = useQuery({ queryKey: ["admin-top-pages", days], queryFn: () => rpc<PageRow>("rpc_admin_top_pages", { p_days: days, p_limit: 10 }) });
  const exits = useQuery({ queryKey: ["admin-exits", days], queryFn: () => rpc<ExitRow>("rpc_admin_exit_pages", { p_days: days, p_limit: 10 }) });
  const signup = useQuery({ queryKey: ["admin-signup-funnel", days], queryFn: () => rpc<SignupRow>("rpc_admin_signup_funnel", { p_days: days }) });
  const reasons = useQuery({
    queryKey: ["admin-refund-reasons", Math.max(days, 90)],
    queryFn: () => rpc<ReasonRow>("rpc_admin_refund_reasons", { p_days: Math.max(days, 90) }),
  });

  const trafficData = useMemo(() => (traffic.data ?? []).map((r) => ({ ...r, label: fmtDay(r.dia) })), [traffic.data]);
  const payingData = useMemo(() => (paying.data ?? []).map((r) => ({ ...r, label: fmtDay(r.dia) })), [paying.data]);
  const hoje = trafficData[trafficData.length - 1];
  const hojePaying = payingData[payingData.length - 1];
  const celular = trafficData.reduce((acc, r) => acc + Number(r.mobile_usuarios || 0), 0);
  const computador = trafficData.reduce((acc, r) => acc + Number(r.desktop_usuarios || 0), 0);
  const aparelhos = celular + computador;
  const paginasVistas = trafficData.reduce((acc, r) => acc + Number(r.page_views || 0), 0);
  const share = (n: number) => (aparelhos ? `${Math.round((n / aparelhos) * 100)}%` : "—");

  /** Cadastro e login: soma os detalhes de cada evento, mais frequente primeiro. */
  const eventos = useMemo(() => {
    const map = new Map<string, { total: number; pessoas: number; detalhes: string[] }>();
    for (const row of signup.data ?? []) {
      const cur = map.get(row.evento) ?? { total: 0, pessoas: 0, detalhes: [] };
      cur.total += Number(row.total);
      cur.pessoas += Number(row.visitantes);
      if (row.detalhe) cur.detalhes.push(`${row.detalhe} (${int(Number(row.total))})`);
      map.set(row.evento, cur);
    }
    return [...map.entries()]
      .map(([evento, v]) => ({ evento, ...v }))
      .sort((a, b) => b.pessoas - a.pessoas);
  }, [signup.data]);

  const erro = [traffic, paying, topPages, exits, signup, reasons].find((q) => q.isError);
  const chartLoading = (q: { isLoading: boolean }) => (q.isLoading ? <AtShimmer className="h-[240px] w-full opacity-60" /> : null);

  return (
    <>
      <TrkToolbar
        icon={Compass}
        value={int(Number(hoje?.usuarios ?? 0))}
        label={`pessoas usaram a Velo hoje · ${int(Number(hoje?.sessoes ?? 0))} sessões`}
        loading={traffic.isLoading}
      >
        <AtSegmented<Dias> label="Período" value={dias} onChange={setDias} options={PERIODOS} />
      </TrkToolbar>

      <div className="trk-stack">
        {erro ? (
          <TrkMessage tone="error" onRetry={() => void erro.refetch()}>
            Parte dos números não carregou.
          </TrkMessage>
        ) : null}

        <TrkStats
          loading={traffic.isLoading || paying.isLoading}
          items={[
            {
              label: "Assinantes pagantes",
              value: int(Number(hojePaying?.ativos_no_dia ?? 0)),
              foot: `${int(Number(hojePaying?.novos_pagantes ?? 0))} novos hoje`,
            },
            { label: "Pelo celular", color: COR.azul, value: share(celular), foot: `${int(celular)} acessos no período` },
            { label: "Pelo computador", color: COR.cinza, value: share(computador), foot: `${int(computador)} acessos no período` },
            {
              label: "Páginas vistas",
              value: int(paginasVistas),
              foot: `nos últimos ${days} dias`,
              info: "Quantas telas foram abertas no período, somando todas as pessoas.",
            },
          ]}
        />

        <TrkCard
          title="Pessoas por dia"
          info="Pessoas diferentes que entraram na Velo em cada dia, e quantas sessões abriram."
          aside={<Legend items={[{ label: "Pessoas", color: COR.azul }, { label: "Sessões", color: COR.verde }]} />}
        >
          {chartLoading(traffic) ?? (
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trafficData} margin={{ top: 6, right: 4, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="trk-nav-fill" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor={COR.azul} stopOpacity={0.25} />
                      <stop offset="100%" stopColor={COR.azul} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="4 4" />
                  <XAxis dataKey="label" tick={TICK} axisLine={false} tickLine={false} minTickGap={24} />
                  <YAxis tick={TICK} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip {...tooltipProps} />
                  <Area type="monotone" dataKey="sessoes" name="Sessões" stroke={COR.verde} strokeWidth={2} fill="transparent" />
                  <Area type="monotone" dataKey="usuarios" name="Pessoas" stroke={COR.azul} strokeWidth={2} fill="url(#trk-nav-fill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </TrkCard>

        <div className="trk-grid-2">
          <TrkCard
            title="Celular × computador"
            aside={<Legend items={[{ label: "Celular", color: COR.azul }, { label: "Computador", color: COR.cinza }]} />}
          >
            {chartLoading(traffic) ?? (
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trafficData} margin={{ top: 6, right: 4, left: -18, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="4 4" />
                    <XAxis dataKey="label" tick={TICK} axisLine={false} tickLine={false} minTickGap={24} />
                    <YAxis tick={TICK} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip {...tooltipProps} cursor={{ fill: "rgba(140,140,150,0.08)" }} />
                    <Bar dataKey="mobile_usuarios" name="Celular" stackId="a" fill={COR.azul} />
                    <Bar dataKey="desktop_usuarios" name="Computador" stackId="a" fill={COR.cinza} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </TrkCard>

          <TrkCard
            title="Assinantes"
            aside={
              <Legend
                items={[
                  { label: "Novos", color: COR.azul },
                  { label: "Cancelamentos", color: COR.laranja },
                  { label: "Reembolsos", color: COR.vermelho },
                ]}
              />
            }
          >
            {chartLoading(paying) ?? (
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={payingData} margin={{ top: 6, right: 4, left: -18, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="4 4" />
                    <XAxis dataKey="label" tick={TICK} axisLine={false} tickLine={false} minTickGap={24} />
                    <YAxis tick={TICK} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip {...tooltipProps} />
                    <Line type="monotone" dataKey="novos_pagantes" name="Novos" stroke={COR.azul} strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="cancelamentos" name="Cancelamentos" stroke={COR.laranja} strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="reembolsos" name="Reembolsos" stroke={COR.vermelho} strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </TrkCard>
        </div>

        <div className="trk-grid-2">
          <TrkCard title="Telas mais acessadas" hint="Visitas no período e quantas pessoas abriram cada tela.">
            {topPages.isLoading ? (
              <AtShimmer className="h-60 w-full" />
            ) : (
              <TrkBarList
                empty="Sem dados ainda."
                rows={(topPages.data ?? []).map((p) => ({
                  key: p.path,
                  name: nomeTela(p.path) ?? p.path,
                  sub: nomeTela(p.path) ? p.path : undefined,
                  value: Number(p.views),
                  extra: `${int(Number(p.usuarios))} pessoas`,
                }))}
              />
            )}
          </TrkCard>

          <TrkCard title="Onde as pessoas saem" hint="Última tela vista antes de fechar a Velo.">
            {exits.isLoading ? (
              <AtShimmer className="h-60 w-full" />
            ) : (
              <TrkBarList
                color="var(--at-bad)"
                empty="Sem dados ainda."
                rows={(exits.data ?? []).map((p) => ({
                  key: p.path,
                  name: nomeTela(p.path) ?? p.path,
                  sub: nomeTela(p.path) ? p.path : undefined,
                  value: Number(p.saidas),
                  extra: `${String(p.percentual).replace(".", ",")}% das saídas`,
                }))}
              />
            )}
          </TrkCard>
        </div>

        <div className="trk-grid-2">
          <TrkCard title="Cadastro e login" hint="Pessoas diferentes em cada passo da tela de entrar e criar conta.">
            {signup.isLoading ? (
              <AtShimmer className="h-60 w-full" />
            ) : (
              <TrkBarList
                empty="Sem dados ainda."
                rows={eventos.map((e) => ({
                  key: e.evento,
                  name: ROTULO_EVENTO[e.evento] ?? e.evento,
                  sub: e.detalhes.length ? e.detalhes.slice(0, 3).join(" · ") : undefined,
                  value: e.pessoas,
                  extra: `${int(e.total)} vezes`,
                }))}
              />
            )}
          </TrkCard>

          <TrkCard title="Motivos de reembolso" hint="Últimos 90 dias (ou mais), com a última tela vista antes do pedido.">
            {reasons.isLoading ? (
              <AtShimmer className="h-60 w-full" />
            ) : (
              <TrkBarList
                color={COR.laranja}
                empty="Nenhum pedido de reembolso no período."
                rows={(reasons.data ?? []).map((r) => ({
                  key: r.motivo,
                  name: r.motivo,
                  sub: r.ultima_pagina ? `última tela: ${nomeTela(r.ultima_pagina) ?? r.ultima_pagina}` : undefined,
                  value: Number(r.total),
                  extra: Number(r.total) === 1 ? "pedido" : "pedidos",
                }))}
              />
            )}
          </TrkCard>
        </div>
      </div>
    </>
  );
};

export default NavegacaoTab;
