import type { SVGProps } from "react";

/**
 * Ícones próprios da sidebar do admin, desenhados no mesmo traço dos do
 * Lucide com absoluteStrokeWidth 1.5: grade de 16px, traço de 1,5px, cantos
 * e pontas arredondados. Existem só onde o Lucide não tem o formato pedido
 * (casa arredondada com tracinho de porta e pessoa de tronco fechado). Aceitam as mesmas
 * props que o Lucide recebe na sidebar, mas o traço é sempre 1,5px.
 */
type IconProps = Omit<SVGProps<SVGSVGElement>, "strokeWidth"> & {
  size?: number | string;
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
};

const base = (size: number | string) => ({
  width: size,
  height: size,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
});

export const NavHomeIcon = ({ size = 16, strokeWidth: _stroke, absoluteStrokeWidth: _absolute, ...props }: IconProps) => (
  <svg {...base(size)} {...props}>
    <path d="M1.75 7.2c0-.7.32-1.37.87-1.8l4.3-3.4a1.75 1.75 0 0 1 2.16 0l4.3 3.4c.55.43.87 1.1.87 1.8v5.05a2 2 0 0 1-2 2h-8.5a2 2 0 0 1-2-2V7.2Z" />
    <path d="M6.6 11.45c.85.55 1.95.55 2.8 0" />
  </svg>
);

export const NavPersonIcon = ({ size = 16, strokeWidth: _stroke, absoluteStrokeWidth: _absolute, ...props }: IconProps) => (
  <svg {...base(size)} {...props}>
    <circle cx="8" cy="4.5" r="2.85" />
    <path d="M2.25 12.5a3.6 3.6 0 0 1 3.6-3.6h4.3a3.6 3.6 0 0 1 3.6 3.6v.75c0 .55-.45 1-1 1H3.25c-.55 0-1-.45-1-1v-.75Z" />
  </svg>
);

/** Casa cheia com a porta vazada, para a "página inicial" dentro de um quadradinho colorido. */
export const NavHomeFilledIcon = ({ size = 16, strokeWidth: _stroke, absoluteStrokeWidth: _absolute, ...props }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" {...props}>
    <path
      stroke="currentColor"
      strokeWidth={1}
      strokeLinejoin="round"
      d="M7.35 1.95a1 1 0 0 1 1.3 0l5.5 4.65c.22.19.35.47.35.76V14a.75.75 0 0 1-.75.75H10.1V10.6H5.9v4.15H2.25A.75.75 0 0 1 1.5 14V7.36c0-.29.13-.57.35-.76l5.5-4.65Z"
    />
  </svg>
);

/** Reunião: janelinha com barra de título e duas linhas de texto. */
export const NavMeetingIcon = ({ size = 16, strokeWidth: _stroke, absoluteStrokeWidth: _absolute, ...props }: IconProps) => (
  <svg {...base(size)} {...props}>
    <rect x="2" y="2.25" width="12" height="11.5" rx="2" />
    <path d="M2 5.5h12" />
    <path d="M4.75 8.5h6.5" />
    <path d="M4.75 11h4" />
  </svg>
);
