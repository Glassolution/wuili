import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { animate, useReducedMotion } from "framer-motion";
import { ArrowDown, ArrowUp, Info, type LucideIcon } from "lucide-react";

/*
 * Peças do admin novo no desenho "atelier": fundo cinza claro, cartões
 * brancos dentro de bandejas cinza, ladrilhos de ícone coloridos e números
 * grandes. Tudo aqui é apresentação: os números chegam prontos da página.
 * Estilos em src/styles/admin-atelier.css (classes .at-*).
 */

const EASE = [0.22, 1, 0.36, 1] as const;

export type AtFormat = "currency" | "integer" | "percent";
export type AtTone = "blue" | "orange" | "green" | "purple" | "neutral";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const atFormat = (value: number, format: AtFormat) => {
  if (format === "currency") return brl.format(value);
  if (format === "percent") return new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 }).format(value);
  return Math.round(value).toLocaleString("pt-BR");
};

const pctText = (value: number) =>
  `${value >= 0 ? "+" : "−"}${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(Math.abs(value) * 100)}%`;

const compactBRL = (value: number) =>
  value === 0 ? "R$ 0" : `R$ ${new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(value)}`;

const niceCeil = (value: number) => {
  if (value <= 0) return 1;
  const exponent = 10 ** Math.floor(Math.log10(value));
  const fraction = value / exponent;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * exponent;
};

/* ------------------------------------------------------------------------ */

const useCountUp = (value: number, duration = 0.8) => {
  const reduceMotion = useReducedMotion();
  const previous = useRef(0);
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (reduceMotion) {
      previous.current = value;
      setDisplay(value);
      return;
    }
    const controls = animate(previous.current, value, { duration, ease: EASE, onUpdate: setDisplay });
    previous.current = value;
    return () => controls.stop();
  }, [duration, reduceMotion, value]);
  return display;
};

export const AtCount = ({ value, format }: { value: number; format: AtFormat }) => {
  const display = useCountUp(value);
  return <>{atFormat(display, format)}</>;
};

export const AtShimmer = ({ className }: { className: string }) => <span className={`at-shimmer ${className}`} />;

/** Ladrilho quadrado com ícone: colorido (destaque) ou neutro (métrica). */
export const AtTile = ({ icon: Icon, tone = "neutral", size = "md" }: { icon: LucideIcon; tone?: AtTone; size?: "sm" | "md" }) => (
  <span className="at-tile" data-tone={tone} data-size={size} aria-hidden="true">
    <Icon strokeWidth={tone === "neutral" ? 1.7 : 2} />
  </span>
);

/** Cabeçalho de página: ícone + título, com a linha que encontra a da sidebar. */
export const AtPageHead = ({ icon: Icon, title, aside }: { icon?: LucideIcon; title: ReactNode; aside?: ReactNode }) => (
  <header className="at-page-head">
    <div className="flex min-w-0 items-center gap-3">
      {Icon ? <Icon aria-hidden="true" strokeWidth={1.6} className="at-page-head-icon" /> : null}
      <h1 className="truncate">{title}</h1>
    </div>
    {aside ? <div className="flex shrink-0 items-center gap-2">{aside}</div> : null}
  </header>
);

export const AtSectionTitle = ({ children, aside }: { children: ReactNode; aside?: ReactNode }) => (
  <div className="at-section-title">
    <h2>{children}</h2>
    {aside}
  </div>
);

/** Controle segmentado (pílula cinza com a opção ativa em branco). */
export const AtSegmented = <T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; label: string; dot?: boolean }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) => (
  <div role="radiogroup" aria-label={label} className="at-segmented">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        role="radio"
        aria-checked={value === option.value}
        className="at-segment"
        onClick={() => onChange(option.value)}
      >
        {option.label}
        {option.dot ? <span className="at-segment-dot" aria-hidden="true" /> : null}
      </button>
    ))}
  </div>
);

/** Variação com bolinha colorida: ↑ +24,1% (verde) ou ↓ −0,4 (vermelho). */
export const AtDelta = ({ current, previous, invert }: { current: number; previous: number; invert?: boolean }) => {
  const diff = current - previous;
  if (diff === 0) return <span className="at-delta" data-tone="flat">0%</span>;
  const up = diff > 0;
  const good = invert ? !up : up;
  const text = previous > 0 ? pctText(diff / previous) : up ? "novo" : pctText(-1);
  return (
    <span className="at-delta" data-tone={good ? "good" : "bad"}>
      <span className="at-delta-dot" aria-hidden="true">
        {up ? <ArrowUp strokeWidth={3} /> : <ArrowDown strokeWidth={3} />}
      </span>
      {text}
    </span>
  );
};

/* ------------------------------------------------------------------------ */
/* Medida da largura (para os gráficos desenharem em pixels reais)          */
/* ------------------------------------------------------------------------ */

export const useWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
};

/** Curva suave que não passa do valor real (monotônica, Fritsch–Carlson). */
export const smoothPath = (points: Array<{ x: number; y: number }>) => {
  if (points.length === 0) return "";
  if (points.length === 1) return `M${points[0].x},${points[0].y}`;
  const n = points.length;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    dx.push(points[i + 1].x - points[i].x);
    slope.push((points[i + 1].y - points[i].y) / (dx[i] || 1));
  }
  const tangent = [slope[0]];
  for (let i = 1; i < n - 1; i += 1) {
    tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
  }
  tangent.push(slope[n - 2]);
  for (let i = 0; i < n - 1; i += 1) {
    if (slope[i] === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const h = Math.hypot(a, b);
    if (h > 3) {
      tangent[i] = (3 / h) * a * slope[i];
      tangent[i + 1] = (3 / h) * b * slope[i];
    }
  }
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 0; i < n - 1; i += 1) {
    const c = dx[i] / 3;
    d += ` C${points[i].x + c},${points[i].y + tangent[i] * c} ${points[i + 1].x - c},${points[i + 1].y - tangent[i + 1] * c} ${points[i + 1].x},${points[i + 1].y}`;
  }
  return d;
};

/** Escolhe até `max` rótulos do eixo X, espalhados por igual. */
const pickAxis = (labels: string[], max: number) => {
  const step = Math.max(1, Math.ceil(labels.length / max));
  return labels.map((text, index) => ({ text, index })).filter(({ index }) => index % step === 0);
};

const InfoHint = ({ text }: { text: string }) => (
  <span className="at-info" title={text} aria-label={text} role="img">
    <Info strokeWidth={1.7} />
  </span>
);

/* ------------------------------------------------------------------------ */
/* Card de receita: valor, variação e linha laranja suave                    */
/* ------------------------------------------------------------------------ */

export const AtEarningCard = ({
  title,
  hint,
  value,
  previous,
  values,
  tooltipLabels,
  axisLabels,
  loading,
  aside,
}: {
  title: string;
  hint: string;
  value: number | null;
  previous: number | null;
  values: number[];
  tooltipLabels: string[];
  axisLabels: string[];
  loading: boolean;
  aside?: ReactNode;
}) => {
  const gradientId = useId();
  const reduceMotion = useReducedMotion();
  const [plotRef, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const height = 150;
  const padTop = 46; // espaço para a etiqueta acima do ponto
  const padX = 8;

  const series = values.length ? values : [0];
  const top = Math.max(...series, 0) || 1;
  const points = series.map((v, index) => ({
    x: padX + (series.length > 1 ? (index / (series.length - 1)) * (width - padX * 2) : (width - padX * 2) / 2),
    y: padTop + (1 - Math.max(v, 0) / top) * (height - padTop - 6),
  }));
  const line = width > 0 ? smoothPath(points) : "";
  const area = line ? `${line} L${points[points.length - 1].x},${height} L${points[0].x},${height} Z` : "";
  const peak = series.reduce((best, v, index) => (v > (series[best] ?? 0) ? index : best), 0);
  const active = Math.min(hover ?? peak, series.length - 1);
  const point = points[active];
  // um rótulo a cada ~90px, para não se atropelarem
  const axis = pickAxis(axisLabels, Math.max(2, Math.floor(width / 90)));

  const pct = value !== null && previous !== null && previous > 0 ? (value - previous) / previous : null;

  return (
    <article className="at-panel">
      <header className="flex items-start justify-between gap-4">
        <h3 className="at-panel-title">
          {title}
          <InfoHint text={hint} />
        </h3>
        {aside}
      </header>
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <p className="at-big">{loading ? <AtShimmer className="h-9 w-48" /> : value === null ? "—" : <AtCount value={value} format="currency" />}</p>
        {!loading && pct !== null ? (
          <span className="at-change" data-tone={pct >= 0 ? "good" : "bad"}>
            {pct >= 0 ? "+" : "−"}
            {new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(Math.abs(pct) * 100)}%
            {pct >= 0 ? <ArrowUp strokeWidth={2.2} /> : <ArrowDown strokeWidth={2.2} />}
          </span>
        ) : null}
      </div>

      <div
        ref={plotRef}
        className="relative mt-3 cursor-crosshair"
        style={{ height }}
        onPointerMove={(event) => {
          const rect = plotRef.current?.getBoundingClientRect();
          if (!rect || series.length < 2) return;
          const ratio = Math.min(Math.max((event.clientX - rect.left - padX) / (rect.width - padX * 2), 0), 1);
          setHover(Math.round(ratio * (series.length - 1)));
        }}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`${title}. ${tooltipLabels[active] ?? ""}: ${brl.format(series[active] ?? 0)}`}
      >
        {loading || width === 0 ? (
          <AtShimmer className="h-full w-full" />
        ) : (
          <>
            <svg width={width} height={height} className="absolute inset-0 overflow-visible" aria-hidden="true">
              <defs>
                <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" style={{ stopColor: "var(--at-line-accent)", stopOpacity: "var(--at-area-top)" }} />
                  <stop offset="100%" style={{ stopColor: "var(--at-line-accent)", stopOpacity: 0 }} />
                </linearGradient>
              </defs>
              {axis.map(({ index }) => (
                <line
                  key={index}
                  x1={points[index]?.x}
                  x2={points[index]?.x}
                  y1={padTop - 20}
                  y2={height}
                  className="at-grid-line"
                />
              ))}
              <path d={area} fill={`url(#${gradientId})`} />
              <path
                d={line}
                fill="none"
                className="at-earning-line"
                style={reduceMotion ? undefined : { animation: "at-draw 1.1s cubic-bezier(0.22,1,0.36,1) both" }}
                pathLength={1}
              />
              {point ? (
                <>
                  <line x1={point.x} x2={point.x} y1={point.y} y2={height} className="at-focus-line" />
                  <circle cx={point.x} cy={point.y} r={5} className="at-focus-dot" />
                </>
              ) : null}
            </svg>
            {point ? (
              <span
                className="at-pill-tip"
                style={{
                  left: point.x,
                  top: point.y - 14,
                  transform: `translate(${point.x > width - 140 ? "-100%" : point.x < 140 ? "0%" : "-50%"}, -100%)`,
                }}
              >
                <span className="text-[color:var(--at-text-3)]">{tooltipLabels[active]} :</span>
                <span className="font-semibold tabular-nums text-[color:var(--at-text)]">{brl.format(series[active] ?? 0)}</span>
              </span>
            ) : null}
          </>
        )}
      </div>
      <div className="relative mt-2.5 h-5 text-[12.5px] text-[color:var(--at-text-2)]" aria-hidden="true">
        {width > 0
          ? axis.map(({ text, index }) => (
              <span
                key={index}
                className="absolute whitespace-nowrap"
                style={{
                  left: points[index]?.x,
                  transform: index === 0 ? "none" : index === series.length - 1 ? "translateX(-100%)" : "translateX(-50%)",
                }}
              >
                {text}
              </span>
            ))
          : null}
      </div>
    </article>
  );
};

/* ------------------------------------------------------------------------ */
/* Fluxo de caixa: abas Entradas/Saídas/Líquido e barras arredondadas        */
/* ------------------------------------------------------------------------ */

export type AtCashTab = { value: string; label: string; total: number | null; series: number[] };

export const AtCashFlowCard = ({
  title,
  hint,
  tabs,
  tooltipLabels,
  axisLabels,
  loading,
  aside,
}: {
  title: string;
  hint: string;
  tabs: AtCashTab[];
  tooltipLabels: string[];
  axisLabels: string[];
  loading: boolean;
  aside?: ReactNode;
}) => {
  const reduceMotion = useReducedMotion();
  const [tab, setTab] = useState(tabs[0]?.value ?? "");
  const [plotRef, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const current = tabs.find((item) => item.value === tab) ?? tabs[0];
  const series = current?.series.length ? current.series : [0];
  const height = 120;
  // três degraus redondos (ex.: 0, 10 mil, 20 mil, 30 mil)
  const tickStep = niceCeil((Math.max(...series, 0) * 1.08) / 3);
  const top = tickStep * 3;
  const ticks = [3, 2, 1, 0].map((multiple) => tickStep * multiple);
  const slot = width / series.length;
  const barWidth = Math.max(3, Math.min(44, slot * 0.72));
  const axis = pickAxis(axisLabels, Math.max(2, Math.floor(width / 90)));

  return (
    <article className="at-panel">
      <header className="flex items-start justify-between gap-4">
        <h3 className="at-panel-title">
          {title}
          <InfoHint text={hint} />
        </h3>
        {aside}
      </header>
      <p className="at-big mt-3">
        {loading ? <AtShimmer className="h-9 w-48" /> : current?.total === null || current === undefined ? "—" : <AtCount value={current.total} format="currency" />}
      </p>
      <div role="tablist" aria-label={title} className="at-tabs mt-3">
        {tabs.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={item.value === current?.value}
            className="at-tab"
            onClick={() => setTab(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-5 flex gap-3">
        <div className="relative w-[36px] shrink-0 text-[12.5px] text-[color:var(--at-text-3)] tabular-nums" style={{ height }} aria-hidden="true">
          {ticks.map((tick, index) => (
            <span
              key={index}
              className="absolute left-0 whitespace-nowrap leading-none"
              style={{ top: `${(index / (ticks.length - 1)) * 100}%`, transform: "translateY(-50%)" }}
            >
              {compactBRL(tick).replace("R$ ", "")}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            ref={plotRef}
            className="relative"
            style={{ height }}
            onPointerMove={(event) => {
              const rect = plotRef.current?.getBoundingClientRect();
              if (!rect || slot <= 0) return;
              setHover(Math.min(series.length - 1, Math.max(0, Math.floor((event.clientX - rect.left) / slot))));
            }}
            onPointerLeave={() => setHover(null)}
            role="img"
            aria-label={`${title}: ${current?.label ?? ""}`}
          >
            {loading || width === 0 ? (
              <AtShimmer className="h-full w-full" />
            ) : (
              <svg width={width} height={height} className="absolute inset-0" aria-hidden="true">
                {series.map((value, index) => {
                  const h = value > 0 ? Math.max(6, (value / top) * height) : 0;
                  const x = index * slot + (slot - barWidth) / 2;
                  return (
                    <rect
                      key={`${current?.value}-${index}`}
                      x={x}
                      y={height - h}
                      width={barWidth}
                      height={h}
                      rx={Math.min(8, barWidth / 3)}
                      className="at-bar"
                      data-active={hover === index || undefined}
                      style={
                        reduceMotion
                          ? undefined
                          : { animation: `at-bar-in 600ms cubic-bezier(0.22,1,0.36,1) ${Math.min(index * 18, 400)}ms both` }
                      }
                    />
                  );
                })}
              </svg>
            )}
            {hover !== null && !loading ? (
              <span
                className="at-pill-tip"
                style={{
                  left: (hover + 0.5) * slot,
                  top: 0,
                  transform: `translate(${hover / series.length > 0.75 ? "-100%" : hover / series.length < 0.25 ? "0%" : "-50%"}, 0)`,
                }}
              >
                <span className="text-[color:var(--at-text-3)]">{tooltipLabels[hover]} :</span>
                <span className="font-semibold tabular-nums text-[color:var(--at-text)]">{brl.format(series[hover] ?? 0)}</span>
              </span>
            ) : null}
          </div>
          <div className="relative mt-2.5 h-5 text-[12.5px] text-[color:var(--at-text-2)]" aria-hidden="true">
            {axis.map(({ text, index }) => (
              <span key={index} className="absolute whitespace-nowrap" style={{ left: (index + 0.5) * slot, transform: "translateX(-50%)" }}>
                {text}
              </span>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
};

/* ------------------------------------------------------------------------ */

const AVATAR_TONES = ["green", "rose", "blue", "orange", "purple", "slate"] as const;

/** Avatar quadrado colorido com a inicial, cor fixa por nome. */
export const AtAvatar = ({ name }: { name: string }) => {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (
    <span className="at-avatar" data-tone={AVATAR_TONES[hash % AVATAR_TONES.length]} aria-hidden="true">
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
};

/* ------------------------------------------------------------------------ */
/* Métrica com linha fina (seção "Sua visão geral"): valor, valor anterior  */
/* e a linha do período atual sobre a tracejada do período anterior.        */
/* ------------------------------------------------------------------------ */

export const AtLineMetric = ({
  title,
  hint,
  value,
  previous,
  values,
  previousValues,
  axisLabels,
  format = "currency",
  loading,
}: {
  title: string;
  hint: string;
  value: number | null;
  previous: number | null;
  values: number[];
  previousValues?: number[];
  axisLabels: string[];
  format?: AtFormat;
  loading: boolean;
}) => {
  const [plotRef, width] = useWidth();
  const reduceMotion = useReducedMotion();
  const height = 96;
  const series = values.length ? values : [0];
  const before = previousValues && previousValues.length === series.length ? previousValues : null;
  const top = Math.max(...series, ...(before ?? []), 0) || 1;
  const toPoints = (list: number[]) =>
    list.map((v, index) => ({
      x: list.length > 1 ? (index / (list.length - 1)) * width : width / 2,
      y: 4 + (1 - Math.max(v, 0) / top) * (height - 8),
    }));
  const line = width > 0 ? smoothPath(toPoints(series)) : "";
  const lineBefore = width > 0 && before ? smoothPath(toPoints(before)) : "";
  const pct = value !== null && previous !== null && previous > 0 ? (value - previous) / previous : null;

  return (
    <article className="at-metric">
      <header className="flex items-center justify-between gap-3">
        <h3 className="at-metric-title">
          {title}
          <InfoHint text={hint} />
        </h3>
        {!loading && pct !== null ? (
          <span className="at-metric-pct" data-tone={pct >= 0 ? "good" : "bad"}>
            {pctText(pct)}
          </span>
        ) : null}
      </header>
      <p className="at-metric-value">
        {loading ? <AtShimmer className="h-6 w-28" /> : value === null ? "—" : <AtCount value={value} format={format} />}
      </p>
      <p className="at-metric-prev">
        {loading || previous === null ? " " : `${atFormat(previous, format)} no período anterior`}
      </p>
      <div ref={plotRef} className="relative mt-4" style={{ height }} role="img" aria-label={`${title}: linha do período`}>
        {loading || width === 0 ? (
          <AtShimmer className="h-full w-full" />
        ) : (
          <svg width={width} height={height} className="absolute inset-0 overflow-visible" aria-hidden="true">
            <line x1={0} x2={width} y1={height} y2={height} className="at-metric-base" />
            {lineBefore ? <path d={lineBefore} fill="none" className="at-metric-line-prev" /> : null}
            <path
              d={line}
              fill="none"
              className="at-metric-line"
              pathLength={1}
              style={reduceMotion ? undefined : { animation: "at-draw 1s cubic-bezier(0.22,1,0.36,1) both" }}
            />
          </svg>
        )}
      </div>
      <div className="at-metric-axis" aria-hidden="true">
        <span>{axisLabels[0] ?? ""}</span>
        <span>{axisLabels[axisLabels.length - 1] ?? ""}</span>
      </div>
    </article>
  );
};

/* ------------------------------------------------------------------------ */
/* Cartão de volume (bloco "Hoje"): métrica escolhida à esquerda, período    */
/* de comparação à direita, linha roxa reta e, no dia corrente, o resto do   */
/* dia tracejado. A linha cinza é o período de comparação.                   */
/* ------------------------------------------------------------------------ */

export type AtVolumeMetric = {
  value: string;
  label: string;
  total: number | null;
  series: number[];
  previousTotal: number | null;
  previousSeries: number[];
};

export const AtVolumeCard = ({
  metrics,
  rangeLabel,
  compareLabel,
  compareRangeLabel,
  slots,
  tooltipLabels,
  axisStart,
  axisEnd,
  loading,
}: {
  metrics: AtVolumeMetric[];
  rangeLabel: string;
  compareLabel: string;
  compareRangeLabel: string;
  /** Quantas posições o eixo tem (ex.: 24 horas), mesmo que a série ainda não chegue ao fim. */
  slots: number;
  tooltipLabels: string[];
  axisStart: string;
  axisEnd: string;
  loading: boolean;
}) => {
  const [metricValue, setMetricValue] = useState(metrics[0]?.value ?? "");
  const [compare, setCompare] = useState(true);
  const [plotRef, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const reduceMotion = useReducedMotion();
  const gradientId = useId();
  const metric = metrics.find((item) => item.value === metricValue) ?? metrics[0];
  const height = 156;
  const padTop = 14;
  const series = metric?.series.length ? metric.series : [0];
  const before = compare ? (metric?.previousSeries ?? []) : [];
  const total = Math.max(slots, series.length, before.length, 2);
  // teto um pouco acima do maior valor, para o pico não encostar no topo
  const top = (Math.max(...series, ...before, 0) || 1) * 1.08;
  const x = (index: number) => (index / (total - 1)) * width;
  const y = (v: number) => padTop + (1 - Math.max(v, 0) / top) * (height - padTop - 2);
  const toPoints = (list: number[]) => list.map((v, index) => ({ x: x(index), y: y(v) }));
  const linePath = width > 0 ? smoothPath(toPoints(series)) : "";
  const prevPath = width > 0 && before.length > 1 ? smoothPath(toPoints(before)) : "";
  const last = series.length - 1;
  const areaPath = linePath ? `${linePath} L${x(last)},${height} L${x(0)},${height} Z` : "";
  const active = hover !== null ? Math.min(hover, last) : null;
  // a posição fica guardada para o cursor sumir com suavidade no mesmo lugar
  const lastActive = useRef(0);
  if (active !== null) lastActive.current = active;
  const shown = lastActive.current;
  const drawKey = `${metric?.value}-${compare}-${series.length}-${loading}`;

  return (
    <article className="at-vol">
      <div className="flex flex-wrap gap-x-[86px] gap-y-3">
        <div>
          <label className="at-vol-pick">
            <span className="sr-only">Métrica do gráfico</span>
            <select value={metric?.value} onChange={(event) => setMetricValue(event.target.value)}>
              {metrics.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            <ChevronDownSmall />
          </label>
          <p className="at-vol-value">{loading ? <AtShimmer className="h-6 w-24" /> : metric?.total === null || !metric ? "—" : brl.format(metric.total)}</p>
          <p className="at-vol-range">{rangeLabel}</p>
        </div>
        <div>
          <label className="at-vol-pick">
            <span className="sr-only">Comparar com</span>
            <select value={compare ? "on" : "off"} onChange={(event) => setCompare(event.target.value === "on")}>
              <option value="on">{compareLabel}</option>
              <option value="off">Sem comparação</option>
            </select>
            <ChevronDownSmall />
          </label>
          {compare ? (
            <>
              <p className="at-vol-value">
                {loading ? <AtShimmer className="h-6 w-24" /> : metric?.previousTotal === null || !metric ? "—" : brl.format(metric.previousTotal)}
              </p>
              <p className="at-vol-range">{compareRangeLabel}</p>
            </>
          ) : null}
        </div>
      </div>

      <div
        ref={plotRef}
        className="relative mt-auto"
        style={{ height }}
        onPointerMove={(event) => {
          const rect = plotRef.current?.getBoundingClientRect();
          if (!rect) return;
          const ratio = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
          setHover(Math.round(ratio * (total - 1)));
        }}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`${metric?.label ?? ""}: ${metric?.total === null || !metric ? "sem dados" : brl.format(metric.total)}`}
      >
        {loading || width === 0 ? (
          <AtShimmer className="h-full w-full" />
        ) : (
          <svg key={drawKey} width={width} height={height} className="absolute inset-0 overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" className="at-vol-area-top" />
                <stop offset="100%" className="at-vol-area-bottom" />
              </linearGradient>
            </defs>
            <line x1={0} x2={width} y1={height - 0.5} y2={height - 0.5} className="at-vol-base" />
            {prevPath ? <path d={prevPath} className="at-vol-prev" fill="none" data-anim={!reduceMotion || undefined} /> : null}
            <path d={areaPath} fill={`url(#${gradientId})`} className="at-vol-area" data-anim={!reduceMotion || undefined} />
            {last < total - 1 ? (
              <line
                x1={x(last)}
                x2={width}
                y1={y(series[last] ?? 0)}
                y2={y(series[last] ?? 0)}
                className="at-vol-rest"
                data-anim={!reduceMotion || undefined}
              />
            ) : null}
            <path d={linePath} className="at-vol-line" fill="none" pathLength={1} data-anim={!reduceMotion || undefined} />
            {last < total - 1 ? <circle cx={x(last)} cy={y(series[last] ?? 0)} r={3} className="at-vol-now" data-anim={!reduceMotion || undefined} /> : null}
            <g className="at-vol-hover" data-on={active !== null || undefined}>
              <line
                x1={0}
                x2={0}
                y1={0}
                y2={height}
                className="at-vol-cursor"
                style={{ transform: `translateX(${x(shown)}px)` }}
              />
              <circle
                cx={0}
                cy={0}
                r={4.5}
                className="at-vol-dot"
                style={{ transform: `translate(${x(shown)}px, ${y(series[shown] ?? 0)}px)` }}
              />
            </g>
          </svg>
        )}
        {!loading && width > 0 ? (
          <span
            className="at-vol-tip"
            data-on={active !== null || undefined}
            style={{
              left: x(shown),
              transform: `translate(${shown / (total - 1) > 0.62 ? "calc(-100% - 14px)" : "14px"}, 0)`,
            }}
          >
            <span className="at-vol-tip-label">{tooltipLabels[shown] ?? ""}</span>
            <span className="at-vol-tip-row">
              <span className="at-vol-tip-key" data-tone="now" aria-hidden="true" />
              <span className="at-vol-tip-value">{brl.format(series[shown] ?? 0)}</span>
            </span>
            {compare && before[shown] !== undefined ? (
              <span className="at-vol-tip-row">
                <span className="at-vol-tip-key" data-tone="prev" aria-hidden="true" />
                <span className="at-vol-tip-prev">{brl.format(before[shown] ?? 0)}</span>
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
      <div className="at-vol-axis" aria-hidden="true">
        <span>{axisStart}</span>
        <span>{axisEnd}</span>
      </div>
    </article>
  );
};

const ChevronDownSmall = () => (
  <svg aria-hidden="true" viewBox="0 0 12 12" width="10" height="10" className="pointer-events-none shrink-0">
    <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
