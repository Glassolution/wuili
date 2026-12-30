import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminDateRangePicker, type DateRange } from "@/components/admin/AdminDateRangePicker";
import { AtShimmer } from "@/components/admin/AdminAtelier";
import {
  PRESETS,
  belemKey,
  bucketTitle,
  int,
  buildWindow,
  dayLabel,
  fetchAccessData,
  hourLabel,
  summarize,
  toSeries,
  type Grouping,
  type Point,
  type Preset,
} from "@/lib/adminRastreioAcessos";
import { RasAviso, RasCabeca, RasCorpo, RasInfo, RasLegenda, RasNumeros, RasTabela, RasTroca } from "./RasUi";

const SERIES = [
  { key: "visitantes", label: "Visitantes", color: "var(--ras-1)" },
  { key: "entraram", label: "Entraram na conta", color: "var(--ras-2)" },
  { key: "contas", label: "Contas criadas", color: "var(--ras-3)" },
] as const;

/** Topo do eixo: quatro faixas de número redondo (1, 2, 5, 10, 20…). */
const niceTop = (value: number) => {
  const step = Math.max(1, value / 4);
  const exponent = 10 ** Math.floor(Math.log10(step));
  const fraction = step / exponent;
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * exponent * 4;
};

/** Curva suave que não passa do valor real entre dois pontos (Fritsch–Carlson). */
const smooth = (pts: Array<[number, number]>) => {
  if (pts.length < 3) return pts.map(([px, py], i) => `${i ? "L" : "M"}${px},${py}`).join(" ");
  const n = pts.length;
  const dx = pts.slice(1).map((p, i) => p[0] - pts[i][0]);
  const slope = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (dx[i] || 1));
  const tan = pts.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    return slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  });
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i += 1) {
    const h = dx[i] / 3;
    d += ` C${pts[i][0] + h},${pts[i][1] + tan[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - tan[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
};

const AccessChart = ({ points, grouping, loading }: { points: Point[]; grouping: Grouping; loading: boolean }) => {
  const plotRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 1000;
  const H = 240;
  const n = points.length;
  const top = niceTop(Math.max(0, ...points.flatMap((p) => [p.visitantes, p.entraram, p.contas])));
  const ticks = [1, 0.75, 0.5, 0.25, 0].map((r) => Math.round(top * r));
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * W : W / 2);
  const y = (v: number) => H - (v / top) * (H - 6) - 3;
  const active = hover === null ? null : Math.min(hover, n - 1);
  const point = active === null ? null : points[active];
  const leftPct = active === null ? 0 : (x(active) / W) * 100;
  const axisStep = Math.max(1, Math.ceil(n / 8));
  const label = (t: number) => (grouping === "hour" ? hourLabel(t) : dayLabel(t));

  const indexFromClientX = (clientX: number) => {
    const rect = plotRef.current?.getBoundingClientRect();
    if (!rect || n < 2) return 0;
    return Math.round(Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1) * (n - 1));
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const base = active ?? n - 1;
    setHover(Math.min(Math.max(base + (event.key === "ArrowRight" ? 1 : -1), 0), n - 1));
  };

  if (loading) return <AtShimmer className="h-[268px] w-full opacity-60" />;

  return (
    <div className="flex gap-2">
      <div className="relative h-[240px] w-9 shrink-0 text-[12px] text-[color:var(--ras-tinta-3)] tabular-nums" aria-hidden="true">
        {ticks.map((tick, i) => (
          <span key={i} className="absolute right-1.5 -translate-y-1/2" style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}>
            {int(tick)}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div
          ref={plotRef}
          role="img"
          tabIndex={0}
          aria-label={
            point
              ? `${bucketTitle(point.start, grouping)}: ${point.visitantes} visitantes, ${point.entraram} entraram, ${point.contas} contas criadas.`
              : "Gráfico de acessos. Use as setas para percorrer."
          }
          onKeyDown={onKeyDown}
          onPointerMove={(e) => setHover(indexFromClientX(e.clientX))}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          className="relative h-[240px] cursor-crosshair outline-none"
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id="ras-visit-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--ras-1)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--ras-1)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((_, i) => (
              <line
                key={i}
                x1={0}
                x2={W}
                y1={(i / (ticks.length - 1)) * H}
                y2={(i / (ticks.length - 1)) * H}
                style={{ stroke: "var(--ras-traco)" }}
                strokeDasharray={i === ticks.length - 1 ? undefined : "4 4"}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {n > 1 ? (
              <path
                d={`${smooth(points.map((p, i) => [x(i), y(p.visitantes)]))} L${W},${H} L0,${H} Z`}
                fill="url(#ras-visit-fill)"
              />
            ) : null}
            {active !== null ? (
              <line x1={x(active)} x2={x(active)} y1={0} y2={H} style={{ stroke: "var(--ras-tinta-3)" }} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
            ) : null}
            {SERIES.map((s) => (
              <path
                key={s.key}
                d={smooth(points.map((p, i) => [x(i), y(p[s.key])]))}
                fill="none"
                style={{ stroke: s.color }}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {point ? (
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              {SERIES.map((s) => (
                <span
                  key={s.key}
                  className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
                  style={{ left: `${leftPct}%`, top: `${(y(point[s.key]) / H) * 100}%`, background: s.color, borderColor: "var(--ras-cartao)" }}
                />
              ))}
              <div className="ras-dica" style={{ left: `${leftPct}%`, transform: `translateX(${leftPct > 65 ? "calc(-100% - 14px)" : "14px"})` }}>
                <p className="mb-1.5 font-medium text-[color:var(--ras-tinta)]">{bucketTitle(point.start, grouping)}</p>
                {SERIES.map((s) => (
                  <p key={s.key} className="flex items-center gap-2">
                    <span className="ras-ponto" style={{ background: s.color }} />
                    <span className="flex-1">{s.label}</span>
                    <span className="font-medium tabular-nums text-[color:var(--ras-tinta)]">{int(point[s.key])}</span>
                  </p>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <div className="relative mt-3 h-4 text-[12px] text-[color:var(--ras-tinta-3)]" aria-hidden="true">
          {points.map((p, i) =>
            i % axisStep === 0 ? (
              <span
                key={p.start}
                className="absolute whitespace-nowrap"
                style={{
                  left: `${(x(i) / W) * 100}%`,
                  transform: `translateX(${x(i) / W > 0.95 ? "-100%" : x(i) / W < 0.05 ? "0%" : "-50%"})`,
                }}
              >
                {label(p.start)}
              </span>
            ) : null,
          )}
        </div>
      </div>
    </div>
  );
};

type View = "grafico" | "tabela";
const VER_COMO = [
  { value: "grafico", label: "Gráfico" },
  { value: "tabela", label: "Tabela" },
] as const;

const AcessosTab = () => {
  const [preset, setPreset] = useState<Preset | "custom">("today");
  const [custom, setCustom] = useState<DateRange | null>(null);
  const [view, setView] = useState<View>("grafico");
  // relógio de minuto em minuto: "hoje" e "24 horas" andam sozinhos
  const [now, setNow] = useState(() => Math.floor(Date.now() / 60_000) * 60_000);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Math.floor(Date.now() / 60_000) * 60_000), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const win = useMemo(() => buildWindow(preset, custom, now), [preset, custom, now]);
  const prevFrom = win.from - win.span;
  const prevTo = win.to - win.span;

  const query = useQuery({
    queryKey: ["admin-acessos", prevFrom, win.to],
    queryFn: () => fetchAccessData(prevFrom, win.to),
    placeholderData: (previous) => previous,
    staleTime: 30_000,
  });

  const loading = query.isLoading;
  const atual = useMemo(() => (query.data ? summarize(query.data, win.from, win.to) : null), [query.data, win.from, win.to]);
  const anterior = useMemo(() => (query.data ? summarize(query.data, prevFrom, prevTo) : null), [query.data, prevFrom, prevTo]);
  const points = useMemo(() => (query.data ? toSeries(query.data, win) : []), [query.data, win]);

  const taxa =
    atual && atual.visitantes > 0 ? `${((atual.contas / atual.visitantes) * 100).toFixed(1).replace(".", ",")}%` : null;
  const updated = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Belem", hour: "2-digit", minute: "2-digit" }).format(
    new Date(query.dataUpdatedAt || now),
  );
  const foraDaConta = atual ? atual.automaticos + atual.internos : 0;
  // sem dado (erro de carga) não vira zero
  const numero = (key: "visitantes" | "entraram" | "contas") => {
    if (!atual || !anterior) return { valor: "—" };
    const [agora, antes] = [atual[key], anterior[key]];
    return { valor: int(agora), comparacao: { agora, antes }, parte: antes > 0 ? agora / antes : agora > 0 ? 1 : 0 };
  };

  return (
    <>
      <RasCabeca
        titulo="Quem chega à Velo"
        apoio={`Antes: ${win.comparedTo}${win.to >= now - 60_000 ? ` · atualizado às ${updated}` : ""}`}
      >
        <AdminDateRangePicker
          presets={PRESETS}
          value={preset}
          range={win.range}
          todayKey={belemKey(new Date(now))}
          onPreset={(value) => setPreset(value as Preset)}
          onCustom={(range) => {
            setCustom(range);
            setPreset("custom");
          }}
        />
      </RasCabeca>

      <RasNumeros
        carregando={loading}
        itens={[
          {
            ...numero("visitantes"),
            rotulo: SERIES[0].label,
            cor: SERIES[0].color,
            info: `Pessoas diferentes que abriram a página inicial da Velo, com ou sem conta. Acessos automáticos e testes internos ficam fora.${
              atual?.celularPct != null ? ` ${atual.celularPct}% pelo celular.` : ""
            }`,
          },
          {
            ...numero("entraram"),
            rotulo: SERIES[1].label,
            cor: SERIES[1].color,
            info: "Pessoas com conta que usaram a plataforma logadas no período, novas ou antigas.",
          },
          {
            ...numero("contas"),
            rotulo: SERIES[2].label,
            cor: SERIES[2].color,
            info: taxa
              ? `Cadastros novos no período: ${taxa} dos visitantes (inclui quem foi direto para o cadastro).`
              : "Cadastros novos no período.",
          },
        ]}
      />

      <RasCorpo>
        {query.isError ? (
          <RasAviso erro onRetry={() => void query.refetch()}>
            Não foi possível carregar os acessos.
          </RasAviso>
        ) : null}

        <div className="ras-linha">
          <h2>{win.grouping === "hour" ? "Hora a hora" : "Dia a dia"}</h2>
          {view === "grafico" ? <RasLegenda itens={SERIES} /> : null}
          <div className="ras-linha-fim">
            {atual && foraDaConta > 0 ? (
              <RasInfo rotulo="Acessos fora da conta" texto={`${int(foraDaConta)} fora da conta`}>
                <strong>{int(atual.automaticos)}</strong> {atual.automaticos === 1 ? "acesso automático" : "acessos automáticos"} (robôs e
                varreduras) e <strong>{int(atual.internos)}</strong> {atual.internos === 1 ? "teste interno" : "testes internos"} não entram em
                Visitantes. É automático o acesso que se identifica como robô ou que chega em rajada, pelo computador, sem origem e sem tocar em
                nada.
              </RasInfo>
            ) : null}
            <RasTroca<View> rotulo="Ver como" valor={view} onChange={setView} opcoes={VER_COMO} />
          </div>
        </div>

        {view === "grafico" ? (
          <div className="ras-caixa">
            <AccessChart points={points} grouping={win.grouping} loading={loading} />
          </div>
        ) : (
          <RasTabela
            carregando={loading}
            vazio="Sem dados para este período."
            colunas={[
              { titulo: win.grouping === "hour" ? "Hora" : "Dia" },
              ...SERIES.map((s) => ({ titulo: s.label, num: true })),
            ]}
            linhas={points
              .slice()
              .reverse()
              .map((p) => ({
                key: String(p.start),
                celulas: [bucketTitle(p.start, win.grouping), int(p.visitantes), int(p.entraram), int(p.contas)],
              }))}
          />
        )}
      </RasCorpo>
    </>
  );
};

export default AcessosTab;
