import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AtShimmer } from "@/components/admin/AdminAtelier";
import { supabase } from "@/integrations/supabase/client";
import { RasAviso, RasCabeca, RasCorpo, RasLegenda, RasNome, RasNumeros, RasSelect, RasTabela, RasTroca } from "./RasUi";
import { int } from "@/lib/adminRastreioAcessos";

type TrafficRow = { dia: string; sessoes: number; usuarios: number; mobile_usuarios: number; desktop_usuarios: number; page_views: number };
type PayingRow = { dia: string; novos_pagantes: number; cancelamentos: number; reembolsos: number; ativos_no_dia: number; receita: number };
type PageRow = { path: string; views: number; usuarios: number };
type ExitRow = { path: string; saidas: number; percentual: number };
type ReasonRow = { motivo: string; total: number; ultima_pagina: string | null };
type SignupRow = { evento: string; detalhe: string | null; total: number; visitantes: number };

type Dias = "7" | "14" | "30" | "90";
const PERIODOS: Array<{ value: Dias; label: string }> = [
  { value: "7", label: "Últimos 7 dias" },
  { value: "14", label: "Últimos 14 dias" },
  { value: "30", label: "Últimos 30 dias" },
  { value: "90", label: "Últimos 90 dias" },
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

const GRID = "var(--ras-traco)";
const TICK = { fontSize: 11.5, fill: "var(--ras-tinta-3)" };
const EIXO = { tick: TICK, axisLine: false, tickLine: false } as const;
const MARGEM = { top: 6, right: 4, left: -18, bottom: 0 };

/** Um gráfico por vez: o nome de cada série é também a legenda. */
const GRAFICOS = {
  pessoas: { label: "Pessoas por dia", series: [{ key: "usuarios", label: "Pessoas", color: "var(--ras-1)" }, { key: "sessoes", label: "Sessões", color: "var(--ras-2)" }] },
  aparelhos: { label: "Aparelho", series: [{ key: "mobile_usuarios", label: "Celular", color: "var(--ras-1)" }, { key: "desktop_usuarios", label: "Computador", color: "var(--ras-2)" }] },
  assinantes: { label: "Assinantes", series: [{ key: "novos_pagantes", label: "Novos", color: "var(--ras-1)" }, { key: "cancelamentos", label: "Cancelamentos", color: "var(--ras-2)" }, { key: "reembolsos", label: "Reembolsos", color: "var(--ras-4)" }] },
} as const;
type Grafico = keyof typeof GRAFICOS;
const OPCOES_GRAFICO = (Object.keys(GRAFICOS) as Grafico[]).map((value) => ({ value, label: GRAFICOS[value].label }));

type Lista = "telas" | "saidas" | "cadastro" | "reembolso";
const OPCOES_LISTA: Array<{ value: Lista; label: string }> = [
  { value: "telas", label: "Telas mais vistas" },
  { value: "saidas", label: "Onde saem" },
  { value: "cadastro", label: "Cadastro e login" },
  { value: "reembolso", label: "Motivos de reembolso" },
];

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
    background: "var(--ras-cartao)",
    border: "1px solid var(--ras-traco)",
    borderRadius: 12,
    fontSize: 12.5,
    color: "var(--ras-tinta)",
    boxShadow: "0 12px 28px -14px rgba(0,0,0,0.35)",
  },
  labelStyle: { color: "var(--ras-tinta)", fontWeight: 500, marginBottom: 4 },
  itemStyle: { padding: 0 },
  cursor: { stroke: "var(--ras-tinta-3)", strokeDasharray: "3 3" },
};

const NavegacaoTab = () => {
  const [dias, setDias] = useState<Dias>("30");
  const [grafico, setGrafico] = useState<Grafico>("pessoas");
  const [lista, setLista] = useState<Lista>("telas");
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

  const tela = (path: string) => <RasNome nome={nomeTela(path) ?? path} sub={nomeTela(path) ? path : undefined} />;
  const erro = [traffic, paying, topPages, exits, signup, reasons].find((q) => q.isError);
  const { series } = GRAFICOS[grafico];
  const carregandoGrafico = grafico === "assinantes" ? paying.isLoading : traffic.isLoading;
  const n = (valor: number | undefined, consulta: { isError: boolean }) => (consulta.isError ? "—" : int(Number(valor ?? 0)));

  return (
    <>
      <RasCabeca titulo="Como as pessoas usam a Velo" apoio="Quem entrou, por onde navegou e onde parou">
        <RasSelect<Dias> periodo rotulo="Período" valor={dias} opcoes={PERIODOS} onChange={setDias} />
      </RasCabeca>

      <RasNumeros
        carregando={traffic.isLoading || paying.isLoading}
        itens={[
          { rotulo: "Pessoas hoje", valor: n(hoje?.usuarios, traffic), nota: `${n(hoje?.sessoes, traffic)} sessões` },
          {
            rotulo: "Assinantes",
            valor: n(hojePaying?.ativos_no_dia, paying),
            nota: `${n(hojePaying?.novos_pagantes, paying)} ${Number(hojePaying?.novos_pagantes) === 1 ? "novo" : "novos"} hoje`,
            info: "Assinantes pagantes ativos hoje.",
          },
          {
            rotulo: "Pelo celular",
            valor: share(celular),
            parte: aparelhos ? celular / aparelhos : 0,
            info: `No período: ${int(celular)} acessos pelo celular e ${int(computador)} pelo computador (${share(computador)}).`,
          },
          {
            rotulo: "Páginas vistas",
            valor: n(paginasVistas, traffic),
            nota: `em ${days} dias`,
            info: "Quantas telas foram abertas no período, somando todas as pessoas.",
          },
        ]}
      />

      <RasCorpo>
        {erro ? (
          <RasAviso erro onRetry={() => void erro.refetch()}>
            Parte dos números não carregou.
          </RasAviso>
        ) : null}

        <div className="ras-linha">
          <RasTroca<Grafico> rotulo="Gráfico" valor={grafico} opcoes={OPCOES_GRAFICO} onChange={setGrafico} />
          <div className="ras-linha-fim">
            <RasLegenda itens={series} />
          </div>
        </div>
        <div className="ras-caixa">
          {carregandoGrafico ? (
            <AtShimmer className="h-[240px] w-full opacity-60" />
          ) : (
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                {grafico === "aparelhos" ? (
                  <BarChart data={trafficData} margin={MARGEM}>
                    <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="4 4" />
                    <XAxis dataKey="label" {...EIXO} minTickGap={24} />
                    <YAxis {...EIXO} allowDecimals={false} />
                    <Tooltip {...tooltipProps} cursor={{ fill: "rgba(140,140,150,0.08)" }} />
                    {series.map((s, i) => (
                      <Bar
                        key={s.key}
                        dataKey={s.key}
                        name={s.label}
                        stackId="a"
                        fill={s.color}
                        stroke="var(--ras-cartao)"
                        strokeWidth={1}
                        maxBarSize={28}
                        radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
                      />
                    ))}
                  </BarChart>
                ) : (
                  <LineChart key={grafico} data={grafico === "assinantes" ? payingData : trafficData} margin={MARGEM}>
                    <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="4 4" />
                    <XAxis dataKey="label" {...EIXO} minTickGap={24} />
                    <YAxis {...EIXO} allowDecimals={false} />
                    <Tooltip {...tooltipProps} />
                    {series.map((s) => (
                      <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} dot={false} />
                    ))}
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="ras-linha">
          <RasTroca<Lista> rotulo="Lista" valor={lista} opcoes={OPCOES_LISTA} onChange={setLista} />
        </div>
        {lista === "telas" ? (
          <RasTabela
            carregando={topPages.isLoading}
            vazio="Sem dados ainda."
            colunas={[{ titulo: "Tela" }, { titulo: "Visitas", num: true }, { titulo: "Pessoas", num: true }]}
            linhas={(topPages.data ?? []).map((p) => ({ key: p.path, celulas: [tela(p.path), int(Number(p.views)), int(Number(p.usuarios))] }))}
          />
        ) : lista === "saidas" ? (
          <RasTabela
            carregando={exits.isLoading}
            vazio="Sem dados ainda."
            colunas={[{ titulo: "Última tela antes de sair" }, { titulo: "Saídas", num: true }, { titulo: "Do total", num: true }]}
            linhas={(exits.data ?? []).map((p) => ({
              key: p.path,
              celulas: [tela(p.path), int(Number(p.saidas)), `${String(p.percentual).replace(".", ",")}%`],
            }))}
          />
        ) : lista === "cadastro" ? (
          <RasTabela
            carregando={signup.isLoading}
            vazio="Sem dados ainda."
            colunas={[{ titulo: "Passo" }, { titulo: "Pessoas", num: true }, { titulo: "Vezes", num: true }]}
            linhas={eventos.map((e) => ({
              key: e.evento,
              celulas: [
                <RasNome key="n" nome={ROTULO_EVENTO[e.evento] ?? e.evento} sub={e.detalhes.slice(0, 3).join(" · ") || undefined} />,
                int(e.pessoas),
                int(e.total),
              ],
            }))}
          />
        ) : (
          <RasTabela
            carregando={reasons.isLoading}
            vazio="Nenhum pedido de reembolso no período."
            colunas={[{ titulo: "Motivo, nos últimos 90 dias" }, { titulo: "Pedidos", num: true }]}
            linhas={(reasons.data ?? []).map((r) => ({
              key: r.motivo,
              celulas: [
                <RasNome
                  key="n"
                  nome={r.motivo}
                  sub={r.ultima_pagina ? `última tela: ${nomeTela(r.ultima_pagina) ?? r.ultima_pagina}` : undefined}
                />,
                int(Number(r.total)),
              ],
            }))}
          />
        )}
      </RasCorpo>
    </>
  );
};

export default NavegacaoTab;
