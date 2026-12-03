import type { ReactNode } from "react";
import { AlertTriangle, Info, type LucideIcon, RotateCw } from "lucide-react";
import { AtShimmer } from "@/components/admin/AdminAtelier";
import { int } from "@/lib/adminRastreioAcessos";

/* Peças comuns das abas do Rastreio (admin novo). */


/** Barra de resumo: número principal à esquerda, controles à direita. */
export const TrkToolbar = ({
  icon: Icon,
  value,
  label,
  loading,
  children,
}: {
  icon: LucideIcon;
  value: ReactNode;
  label: ReactNode;
  loading?: boolean;
  children?: ReactNode;
}) => (
  <div className="trk-toolbar">
    <div className="trk-summary">
      <span className="trk-summary-icon" aria-hidden="true">
        <Icon strokeWidth={1.7} />
      </span>
      {loading ? <AtShimmer className="h-6 w-14" /> : <strong>{value}</strong>}
      <span className="trk-summary-label">{label}</span>
    </div>
    {children ? <div className="trk-actions">{children}</div> : null}
  </div>
);

/** Explicação que aparece ao passar o mouse (ou focar com o teclado). */
export const TrkInfo = ({ text }: { text: string }) => (
  <span className="trk-info" title={text} aria-label={text} role="img" tabIndex={0}>
    <Info aria-hidden="true" strokeWidth={1.8} />
  </span>
);

export const TrkCard = ({
  title,
  hint,
  info,
  aside,
  children,
}: {
  title: ReactNode;
  hint?: ReactNode;
  info?: string;
  aside?: ReactNode;
  children: ReactNode;
}) => (
  <section className="at-panel">
    <header className="trk-card-head">
      <div className="min-w-0">
        <h3 className="at-panel-title">
          {title}
          {info ? <TrkInfo text={info} /> : null}
        </h3>
        {hint ? <p className="trk-hint">{hint}</p> : null}
      </div>
      {aside}
    </header>
    {children}
  </section>
);

export type TrkStatItem = {
  label: string;
  value: ReactNode;
  color?: string;
  foot?: ReactNode;
  info?: string;
};

/** Faixa de números: um cartão só, dividido em colunas. */
export const TrkStats = ({ items, loading }: { items: TrkStatItem[]; loading?: boolean }) => (
  <div className="trk-stats" style={{ ["--trk-cols" as string]: items.length }}>
    {items.map((item) => (
      <article key={item.label} className="trk-stat">
        <p className="trk-stat-label">
          {item.color ? <span className="trk-dot" style={{ background: item.color }} aria-hidden="true" /> : null}
          <span>{item.label}</span>
          {item.info ? <TrkInfo text={item.info} /> : null}
        </p>
        <div className="trk-stat-value">{loading ? <AtShimmer className="h-8 w-20" /> : item.value}</div>
        <div className="trk-stat-foot">{loading ? <AtShimmer className="h-3.5 w-32" /> : item.foot}</div>
      </article>
    ))}
  </div>
);

/** Variação contra o período anterior: "↑ 12% vs ontem até esta hora". */
export const TrkDelta = ({ now, before, comparedTo }: { now: number; before: number; comparedTo: string }) => {
  const diff = now - before;
  if (diff === 0) return <span>o mesmo que {comparedTo}</span>;
  const up = diff > 0;
  const pct = before > 0 ? `${Math.round((Math.abs(diff) / before) * 100)}%` : int(Math.abs(diff));
  return (
    <span title={`Agora: ${int(now)} · Antes: ${int(before)}`}>
      <span className={up ? "trk-up" : "trk-down"}>
        {up ? "↑" : "↓"} {pct}
      </span>{" "}
      · {int(before)} {comparedTo}
    </span>
  );
};

export const TrkMessage = ({
  tone = "info",
  children,
  onRetry,
}: {
  tone?: "info" | "warn" | "error";
  children: ReactNode;
  onRetry?: () => void;
}) => (
  <div className="trk-message" data-tone={tone} role={tone === "error" ? "alert" : undefined}>
    {tone === "info" ? <Info aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}
    <span className="min-w-0 flex-1">{children}</span>
    {onRetry ? (
      <button type="button" className="trk-button" onClick={onRetry}>
        <RotateCw aria-hidden="true" />
        Tentar de novo
      </button>
    ) : null}
  </div>
);

/** Lista com barra proporcional (páginas, saídas, motivos). */
export const TrkBarList = ({
  rows,
  empty,
  color,
}: {
  rows: Array<{ key: string; name: ReactNode; sub?: ReactNode; value: number; extra?: ReactNode }>;
  empty: string;
  color?: string;
}) => {
  if (!rows.length) return <p className="trk-empty">{empty}</p>;
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ol className="trk-rows">
      {rows.map((row) => (
        <li key={row.key} className="trk-row">
          <div className="min-w-0">
            <p className="trk-row-name">{row.name}</p>
            {row.sub ? <p className="trk-row-sub">{row.sub}</p> : null}
          </div>
          <p className="trk-row-value">
            {int(row.value)}
            {row.extra ? <small>{row.extra}</small> : null}
          </p>
          <div className="trk-row-bar" aria-hidden="true">
            <span style={{ width: `${Math.max((row.value / max) * 100, 2)}%`, background: color }} />
          </div>
        </li>
      ))}
    </ol>
  );
};
