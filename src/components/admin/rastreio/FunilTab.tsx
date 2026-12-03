import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Filter } from "lucide-react";
import { AtSegmented, AtShimmer } from "@/components/admin/AdminAtelier";
import { supabase } from "@/integrations/supabase/client";
import { TrkBarList, TrkCard, TrkInfo, TrkMessage, TrkStats, TrkToolbar } from "./RastreioUi";
import { int, isTimeout } from "@/lib/adminRastreioAcessos";

/*
  Funil POR COORTE: só pessoas que criaram conta no período e ainda não
  assinavam antes. As consultas do funil e da origem passam do tempo limite
  do banco em períodos longos (medido em 03/12/2026: funil até 7 dias, origem
  até 3 dias), por isso os períodos oferecidos aqui são curtos.
*/

type EtapaRow = { ordem: number; etapa: string; definicao: string; pessoas: number; nao_precisava: number; medicao_desde: string | null };
type EntradaRow = { total: number; via_landing: number; direto: number };
type PagouRow = { pagaram: number; ativaram: number; horas_medias: number | null; reembolsos: number };
type ErroRow = { tipo: string; motivo: string; ocorrencias: number; pessoas: number };

type Dias = "1" | "3" | "7";
const PERIODOS: Array<{ value: Dias; label: string }> = [
  { value: "1", label: "24 horas" },
  { value: "3", label: "3 dias" },
  { value: "7", label: "7 dias" },
];
/** A divisão "pela página inicial × direto" só responde até este período. */
const ENTRADA_MAX_DIAS = 3;
const BASE_MINIMA = 30; // abaixo disso não mostramos porcentagem

const ORIGENS = [
  { value: "", label: "Todas" },
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "google", label: "Google" },
  { value: "direto", label: "Direto" },
];
const APARELHOS = [
  { value: "", label: "Todos" },
  { value: "mobile", label: "Celular" },
  { value: "desktop", label: "Computador" },
];
const NAVEGADORES = [
  { value: "", label: "Todos" },
  { value: "interno", label: "Dentro de app" },
  { value: "normal", label: "Navegador normal" },
];

const FASES = [
  { titulo: "Chegada", de: 1, ate: 3 },
  { titulo: "Primeiros passos", de: 4, ate: 7 },
  { titulo: "Mercado Livre e anúncio", de: 8, ate: 10 },
  { titulo: "Pagamento", de: 11, ate: 13 },
  { titulo: "Resultado", de: 14, ate: 15 },
];

const pct = (a: number, base: number, casas = 0) => `${((a / base) * 100).toFixed(casas).replace(".", ",")}%`;
const pctOuNada = (a: number, base: number) => (base >= BASE_MINIMA ? pct(a, base) : null);

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPCs do rastreio ainda não estão nos tipos gerados
const rpc = (name: string, args: Record<string, unknown>) => (supabase as any).rpc(name, args);

const Select = ({ label, value, options, onChange }: { label: string; value: string; options: Array<{ value: string; label: string }>; onChange: (v: string) => void }) => (
  <label className="at-select">
    {label}
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  </label>
);

const FunilTab = () => {
  const [dias, setDias] = useState<Dias>("7");
  const [origem, setOrigem] = useState("");
  const [aparelho, setAparelho] = useState("");
  const [navegador, setNavegador] = useState("");
  const [comparar, setComparar] = useState(false);
  const days = Number(dias);

  const args = { p_days: days, p_origem: origem || null, p_device: aparelho || null, p_browser: navegador || null };

  const atual = useQuery({
    queryKey: ["admin-funil-coorte", days, origem, aparelho, navegador],
    queryFn: async () => {
      const { data, error } = await rpc("rpc_admin_cohort_funnel", { ...args, p_offset_days: 0 });
      if (error) throw error;
      return (data ?? []) as EtapaRow[];
    },
    retry: (count, error) => !isTimeout(error) && count < 1,
    staleTime: 60_000,
  });
  const anterior = useQuery({
    enabled: comparar,
    queryKey: ["admin-funil-coorte-ant", days, origem, aparelho, navegador],
    queryFn: async () => {
      const { data, error } = await rpc("rpc_admin_cohort_funnel", { ...args, p_offset_days: days });
      if (error) throw error;
      return (data ?? []) as EtapaRow[];
    },
    retry: false,
    staleTime: 60_000,
  });
  const entrada = useQuery({
    enabled: days <= ENTRADA_MAX_DIAS,
    queryKey: ["admin-funil-entrada", days],
    queryFn: async () => {
      const { data, error } = await rpc("rpc_admin_cohort_entry", { p_days: days, p_offset_days: 0 });
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as EntradaRow | null;
    },
    retry: false,
    staleTime: 60_000,
  });
  const pagou = useQuery({
    queryKey: ["admin-pagou-sem-vendedor-coorte", days],
    queryFn: async () => {
      const { data, error } = await rpc("rpc_admin_paid_without_seller_cohort", { p_days: days });
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as PagouRow | null;
    },
    staleTime: 60_000,
  });
  const erros = useQuery({
    queryKey: ["admin-erros", days],
    queryFn: async () => {
      const { data, error } = await rpc("rpc_admin_error_breakdown", { p_days: days });
      if (error) throw error;
      return (data ?? []) as ErroRow[];
    },
    staleTime: 60_000,
  });

  const linhas = useMemo(() => {
    const etapas = (atual.data ?? []).slice().sort((a, b) => a.ordem - b.ordem);
    const antes = new Map((anterior.data ?? []).map((e) => [e.ordem, Number(e.pessoas)]));
    const inicio = Number(etapas[0]?.pessoas ?? 0);
    const calc = etapas.map((e, i) => {
      const pessoas = Number(e.pessoas);
      const naoPrecisava = Number(e.nao_precisava ?? 0);
      const avancaram = pessoas + naoPrecisava;
      const anteriorQtd = i === 0 ? avancaram : Number(etapas[i - 1].pessoas) + Number(etapas[i - 1].nao_precisava ?? 0);
      return {
        ...e,
        pessoas,
        naoPrecisava,
        avancaram,
        anteriorQtd,
        perda: Math.max(anteriorQtd - avancaram, 0),
        avanco: i === 0 || avancaram > anteriorQtd ? null : pctOuNada(avancaram, anteriorQtd),
        acumulado: pctOuNada(avancaram, inicio),
        comparado: antes.get(e.ordem) ?? null,
      };
    });
    // etapa com menos gente que a seguinte = o registro daquela tela não está chegando
    const lacuna = calc.map((l, i) => i < calc.length - 1 && l.avancaram < calc[i + 1].avancaram);
    const confiavel = (i: number) => i > 0 && !lacuna[i] && !lacuna[i - 1];
    const maiorPerda = Math.max(0, ...calc.filter((_, i) => confiavel(i)).map((l) => l.perda));
    return calc.map((l, i) => ({ ...l, lacuna: lacuna[i], destaque: confiavel(i) && l.perda > 0 && l.perda >= maiorPerda * 0.6 }));
  }, [atual.data, anterior.data]);

  const etapa = (ordem: number) => linhas.find((l) => l.ordem === ordem);
  const maxPessoas = Math.max(1, ...linhas.map((l) => l.avancaram));
  const baseCoorte = Number(etapa(3)?.pessoas ?? 0);
  const visitantes = Number(etapa(1)?.pessoas ?? 0);
  const pagaram = Number(etapa(13)?.pessoas ?? 0);
  const publicaram = Number(etapa(15)?.pessoas ?? 0);
  const semFiltros = !origem && !aparelho && !navegador;
  const viaLanding = Number(entrada.data?.via_landing ?? 0);
  const direto = Number(entrada.data?.direto ?? 0);
  const totalEntrada = Number(entrada.data?.total ?? 0);
  const daCoorte = (n: number) => (baseCoorte >= BASE_MINIMA ? `${pct(n, baseCoorte, 1)} das contas novas` : "base pequena para porcentagem");
  const lacunas = linhas.filter((l) => l.lacuna).length;
  const loading = atual.isLoading;

  const fases = FASES.map((f) => ({ ...f, linhas: linhas.filter((l) => l.ordem >= f.de && l.ordem <= f.ate) })).filter(
    (f) => f.linhas.length,
  );
  const soltas = linhas.filter((l) => !FASES.some((f) => l.ordem >= f.de && l.ordem <= f.ate));
  if (soltas.length) fases.push({ titulo: "Outras etapas", de: 0, ate: 0, linhas: soltas });

  return (
    <>
      <TrkToolbar
        icon={Filter}
        value={int(baseCoorte)}
        label={`contas novas ${days === 1 ? "nas últimas 24 horas" : `nos últimos ${days} dias`}`}
        loading={loading}
      >
        <AtSegmented<Dias> label="Período" value={dias} onChange={setDias} options={PERIODOS} />
      </TrkToolbar>

      <div className="trk-stack">
        <div className="trk-filters">
          <Select label="Origem" value={origem} options={ORIGENS} onChange={setOrigem} />
          <Select label="Aparelho" value={aparelho} options={APARELHOS} onChange={setAparelho} />
          <Select label="Navegador" value={navegador} options={NAVEGADORES} onChange={setNavegador} />
          {!semFiltros ? (
            <button
              type="button"
              className="trk-text-button"
              onClick={() => {
                setOrigem("");
                setAparelho("");
                setNavegador("");
              }}
            >
              Limpar filtros
            </button>
          ) : null}
          <button type="button" role="switch" aria-checked={comparar} className="trk-switch ml-auto" onClick={() => setComparar((v) => !v)}>
            <span className="trk-switch-track" aria-hidden="true" />
            Comparar com o período anterior
          </button>
        </div>

        {atual.isError ? (
          <TrkMessage tone="error" onRetry={() => void atual.refetch()}>
            {isTimeout(atual.error)
              ? "O banco demorou demais para montar o funil deste período. Escolha um período menor ou tente de novo."
              : "Não foi possível carregar o funil."}
          </TrkMessage>
        ) : null}

        <TrkStats
          loading={loading}
          items={[
            {
              label: "Visitaram a página inicial",
              value: int(visitantes),
              foot:
                semFiltros && totalEntrada && visitantes >= BASE_MINIMA
                  ? `${pct(viaLanding, visitantes, 1)} criaram conta`
                  : "pessoas diferentes",
            },
            {
              label: "Criaram conta",
              value: int(baseCoorte),
              foot: totalEntrada ? `${int(viaLanding)} pela página inicial · ${int(direto)} direto` : "contas novas no período",
            },
            { label: "Pagaram", value: int(pagaram), foot: daCoorte(pagaram) },
            { label: "Publicaram anúncio", value: int(publicaram), foot: daCoorte(publicaram) },
          ]}
        />

        <TrkCard
          title="Etapa por etapa"
          hint="A barra mostra quanta gente chegou até ali. Em vermelho, onde mais gente desiste."
          aside={
            lacunas ? (
              <span className="trk-pill" style={{ color: "#d4922c", background: "color-mix(in srgb, #e5a13a 14%, transparent)" }}>
                {lacunas} {lacunas === 1 ? "etapa com registro incompleto" : "etapas com registro incompleto"}
              </span>
            ) : null
          }
        >
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 8 }, (_, i) => (
                <AtShimmer key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : !linhas.length ? (
            <p className="trk-empty">Sem dados para este período.</p>
          ) : (
            fases.map((fase) => (
              <div key={fase.titulo} className="trk-phase">
                <p className="trk-phase-title">{fase.titulo}</p>
                {fase.linhas.map((l) => {
                  const primeira = l.ordem === linhas[0]?.ordem;
                  const cor = l.lacuna ? "#d4922c" : l.destaque ? "var(--at-bad)" : "var(--at-line-accent)";
                  const diff = l.comparado !== null ? l.pessoas - l.comparado : null;
                  return (
                    <div key={l.ordem} className="trk-step" data-drop={(l.destaque && !l.lacuna) || undefined}>
                      <span className="trk-step-n">{l.ordem}</span>
                      <span className="trk-step-name">
                        <span>{l.etapa}</span>
                        <TrkInfo
                          text={
                            l.lacuna
                              ? `${l.definicao} — Registro incompleto: aparece menos gente do que na etapa seguinte.`
                              : l.definicao
                          }
                        />
                      </span>
                      <span className="trk-step-bar" aria-hidden="true">
                        <span style={{ width: `${Math.max((l.avancaram / maxPessoas) * 100, 1.5)}%`, background: cor }} />
                      </span>
                      <span className="trk-step-people">
                        {int(l.pessoas)}
                        {l.naoPrecisava > 0 ? (
                          <span className="block text-[11px] font-normal text-[color:var(--at-text-4)]" title="Já tinham feito isso antes do período">
                            +{int(l.naoPrecisava)} já tinham
                          </span>
                        ) : null}
                        {comparar && diff !== null ? (
                          <span className="block text-[11px] font-normal text-[color:var(--at-text-4)]">
                            antes {int(l.comparado ?? 0)}{" "}
                            {diff !== 0 ? <span className={diff > 0 ? "trk-up" : "trk-down"}>{diff > 0 ? "↑" : "↓"}</span> : null}
                          </span>
                        ) : null}
                      </span>
                      <span className="trk-step-rate">
                        {primeira
                          ? "início"
                          : l.lacuna || l.avancaram > l.anteriorQtd
                            ? "—"
                            : `${l.avanco ?? "—"}${l.perda > 0 ? ` · ${int(l.perda)} ${l.perda === 1 ? "saiu" : "saíram"}` : ""}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </TrkCard>

        <div className="trk-grid-2">
          <TrkCard title="Por onde as contas novas entraram" info="Quem vem de anúncio pode cair direto no cadastro, sem passar pela página inicial.">
            {days > ENTRADA_MAX_DIAS ? (
              <TrkMessage>Por enquanto esse detalhe só sai para até {ENTRADA_MAX_DIAS} dias: a consulta passa do tempo limite do banco.</TrkMessage>
            ) : entrada.isError ? (
              <TrkMessage tone="error" onRetry={() => void entrada.refetch()}>
                Não foi possível calcular a origem das contas.
              </TrkMessage>
            ) : entrada.isLoading ? (
              <AtShimmer className="h-16 w-full" />
            ) : (
              <>
                <div className="flex h-2.5 overflow-hidden rounded-full bg-[color:var(--at-tray)]" aria-hidden="true">
                  {totalEntrada > 0 ? (
                    <>
                      <div style={{ width: `${(viaLanding / totalEntrada) * 100}%`, background: "var(--trk-visit)" }} />
                      <div style={{ width: `${(direto / totalEntrada) * 100}%`, background: "var(--trk-login)" }} />
                    </>
                  ) : null}
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-3">
                  {[
                    { label: "Contas novas", v: totalEntrada, cor: null },
                    { label: "Pela página inicial", v: viaLanding, cor: "var(--trk-visit)" },
                    { label: "Direto no cadastro", v: direto, cor: "var(--trk-login)" },
                  ].map((k) => (
                    <div key={k.label}>
                      <dt className="flex items-center gap-1.5 text-[12.5px] text-[color:var(--at-text-3)]">
                        {k.cor ? <span className="trk-dot" style={{ background: k.cor }} /> : null}
                        {k.label}
                      </dt>
                      <dd className="mt-1 text-[20px] font-medium tabular-nums text-[color:var(--at-text)]">
                        {int(k.v)}
                        {k.cor && totalEntrada > 0 ? (
                          <span className="ml-1.5 text-[12.5px] font-normal text-[color:var(--at-text-4)]">{pct(k.v, totalEntrada)}</span>
                        ) : null}
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </TrkCard>

          <TrkCard title="Pagou antes de ligar o Mercado Livre" info="Contas novas que assinaram sem a conta do Mercado Livre ligada.">
            {pagou.isLoading ? (
              <AtShimmer className="h-16 w-full" />
            ) : (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
                {[
                  { label: "Pagaram sem conta ligada", v: int(Number(pagou.data?.pagaram ?? 0)) },
                  { label: "Ligaram depois", v: int(Number(pagou.data?.ativaram ?? 0)) },
                  {
                    label: "Tempo até ligar",
                    v: pagou.data?.horas_medias != null ? `${String(pagou.data.horas_medias).replace(".", ",")} h` : "—",
                  },
                  { label: "Pediram reembolso", v: int(Number(pagou.data?.reembolsos ?? 0)) },
                ].map((k) => (
                  <div key={k.label}>
                    <dt className="text-[12.5px] leading-4 text-[color:var(--at-text-3)]">{k.label}</dt>
                    <dd className="mt-1.5 text-[20px] font-medium tabular-nums text-[color:var(--at-text)]">{k.v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </TrkCard>
        </div>

        <TrkCard title="Erros que travam as pessoas" hint="Do mais frequente ao menos frequente, no período.">
          {erros.isLoading ? (
            <AtShimmer className="h-40 w-full" />
          ) : (
            <TrkBarList
              color="var(--at-bad)"
              empty="Nenhum erro registrado no período."
              rows={(erros.data ?? []).slice(0, 12).map((e, i) => ({
                key: `${e.tipo}-${e.motivo}-${i}`,
                name: e.motivo,
                sub: e.tipo,
                value: Number(e.ocorrencias),
                extra: `${int(Number(e.pessoas))} ${Number(e.pessoas) === 1 ? "pessoa" : "pessoas"}`,
              }))}
            />
          )}
        </TrkCard>
      </div>
    </>
  );
};

export default FunilTab;
