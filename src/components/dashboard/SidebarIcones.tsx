import { useId, type ReactNode } from "react";

/*
  Ícones de linha da sidebar, desenhados no estilo da referência do dono
  (26/11/2026): 16px, traço fino de 1,25px, cantos e pontas arredondados.
  Todos são desenhos próprios (a lucide não tem a casa com traço nem o balão
  da referência).
*/

export type IconeDaSidebarProps = { size?: number | string; strokeWidth?: number | string; className?: string };

const TRACO = 1.25;

const Base = ({ size = 16, strokeWidth = TRACO, className, children }: IconeDaSidebarProps & { children: ReactNode }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {children}
  </svg>
);

/** Casa de cantos arredondados com um traço no meio (o "Home" da referência). */
export const IconeInicio = (props: IconeDaSidebarProps) => (
  <Base {...props}>
    <path d="M2.75 6.95c0-.47.22-.91.59-1.19l3.75-2.88a1.5 1.5 0 0 1 1.82 0l3.75 2.88c.37.28.59.72.59 1.19v4.8a1.75 1.75 0 0 1-1.75 1.75h-7a1.75 1.75 0 0 1-1.75-1.75z" />
    <path d="M6 9h4" />
  </Base>
);

/** Pasta arredondada, no mesmo traço. */
export const IconePasta = (props: IconeDaSidebarProps) => (
  <Base {...props}>
    <path d="M2.25 4.75c0-.97.78-1.75 1.75-1.75h2.13c.44 0 .87.17 1.2.47l.8.75c.33.3.76.48 1.2.48H12c.97 0 1.75.78 1.75 1.75v4.8c0 .97-.78 1.75-1.75 1.75H4c-.97 0-1.75-.78-1.75-1.75z" />
  </Base>
);

/** Sacola de compras arredondada (Catálogo), no mesmo traço. */
export const IconeSacola = (props: IconeDaSidebarProps) => (
  <Base {...props}>
    <rect x="2.75" y="5.25" width="10.5" height="8.25" rx="2.25" />
    <path d="M5.75 7.25V5a2.25 2.25 0 0 1 4.5 0v2.25" />
  </Base>
);

/** Balão redondo com a ponta embaixo à esquerda (o "Chat" da referência). */
export const IconeConversa = (props: IconeDaSidebarProps) => (
  <Base {...props}>
    <path d="M3.5 10.85A5.25 5.25 0 1 1 5.6 12.7l-2.43.62a.4.4 0 0 1-.48-.5z" />
  </Base>
);

/*
  Quadradinhos coloridos do grupo "Vender", copiados dos "Playbooks" da
  referência: quadrado de 18px com cantos de 5px, cor cheia com um brilho leve
  em cima, e um desenho branco e cheio no meio.
*/
const Quadrado = ({ size = 18, cor, className, children }: IconeDaSidebarProps & { cor: string; children: ReactNode }) => {
  const brilho = `velo-sidebar-brilho-${useId().replace(/:/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={brilho} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="18" height="18" rx="5" fill={cor} />
      <rect width="18" height="18" rx="5" fill={`url(#${brilho})`} />
      <rect x="0.5" y="0.5" width="17" height="17" rx="4.5" stroke="#000" strokeOpacity="0.06" />
      {children}
    </svg>
  );
};

/** Verde: quadrado branco com uma engrenagem verde e furo branco (o "Inbound sales"). */
export const IconeQuadradoVerde = (props: IconeDaSidebarProps) => (
  <Quadrado cor="#4cb886" {...props}>
    <rect x="4" y="4" width="10" height="10" rx="2.6" fill="#fff" />
    <path
      d="M7.75 5.9h2.5l1.85 1.85v2.5l-1.85 1.85h-2.5L5.9 10.25v-2.5z"
      fill="#4cb886"
      stroke="#4cb886"
      strokeWidth="0.9"
      strokeLinejoin="round"
    />
    <circle cx="9" cy="9" r="1.6" fill="#fff" />
  </Quadrado>
);

/** Azul: seta de cursor branca e cheia apontando para cima e à esquerda (o "Onboarding"). */
export const IconeQuadradoAzul = (props: IconeDaSidebarProps) => (
  <Quadrado cor="#3f9be9" {...props}>
    <path
      d="M5.1 5.6a.4.4 0 0 1 .5-.5l7.3 2.35a.4.4 0 0 1 .05.74l-3.1 1.5a.4.4 0 0 0-.19.19l-1.5 3.1a.4.4 0 0 1-.74-.05z"
      fill="#fff"
      stroke="#fff"
      strokeWidth="1"
      strokeLinejoin="round"
    />
  </Quadrado>
);

/** Roxo: quadrado branco com um visto roxo (o "Lead Triage"). */
export const IconeQuadradoRoxo = (props: IconeDaSidebarProps) => (
  <Quadrado cor="#4f3de0" {...props}>
    <rect x="4.25" y="4.25" width="9.5" height="9.5" rx="2.4" fill="#fff" />
    <path d="M6.7 9.1l1.55 1.5 3.05-3.2" stroke="#4f3de0" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
  </Quadrado>
);

/** Vermelho: coração branco cortado por uma linha de batimento (o "Health"). */
export const IconeQuadradoVermelho = (props: IconeDaSidebarProps) => (
  <Quadrado cor="#e0435f" {...props}>
    <path
      d="M9 13.6c-.2 0-.4-.07-.55-.2C6.2 11.5 3.9 9.6 3.9 7.3 3.9 5.75 5.05 4.6 6.5 4.6c1.05 0 1.9.55 2.5 1.4.6-.85 1.45-1.4 2.5-1.4 1.45 0 2.6 1.15 2.6 2.7 0 2.3-2.3 4.2-4.55 6.1-.15.13-.35.2-.55.2z"
      fill="#fff"
    />
    <path
      d="M3.4 9.05h3.05l.95-1.7 1.35 3.2 1.25-2.4.6.9h3.95"
      stroke="#e0435f"
      strokeWidth="0.95"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Quadrado>
);
