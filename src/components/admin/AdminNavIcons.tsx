import type { ReactNode, SVGProps } from "react";

/**
 * Ícones próprios da sidebar do admin, desenhados no mesmo traço dos do
 * Lucide com absoluteStrokeWidth 1.5: grade de 16px, traço de 1,5px, cantos
 * e pontas arredondados. Existem só onde o Lucide não tem o formato pedido
 * (casa arredondada com tracinho de porta). Aceitam as mesmas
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

/*
 * Ícones cheios da sidebar do painel (24/12/2026), desenhados à mão no formato
 * da imagem de referência. Grade de 20px: o desenho solto ocupa 14px e o
 * quadradinho de aplicativo, 17px. O vazado deixa ver o fundo do item, então
 * servem no claro e no noturno. O tamanho e o traço vindos da sidebar são
 * ignorados.
 */
const cheio = (desenho: ReactNode) => {
  const Icone = ({ size: _size, strokeWidth: _stroke, absoluteStrokeWidth: _absolute, ...props }: IconProps) => (
    <svg width={20} height={20} viewBox="0 0 20 20" fill="currentColor" {...props}>
      {desenho}
    </svg>
  );
  return Icone;
};

const QUADRADINHO = "M6 1.5h8A4.5 4.5 0 0 1 18.5 6v8a4.5 4.5 0 0 1-4.5 4.5H6A4.5 4.5 0 0 1 1.5 14V6A4.5 4.5 0 0 1 6 1.5Z";

/** Casa com a porta vazada. */
export const CheioCasa = cheio(
  <path d="M8.9 3.4a1.75 1.75 0 0 1 2.2 0L16 7.4c.63.52 1 1.3 1 2.1v5.25A2.25 2.25 0 0 1 14.75 17H12.5a.75.75 0 0 1-.75-.75V12.5a1.75 1.75 0 0 0-3.5 0v3.75a.75.75 0 0 1-.75.75H5.25A2.25 2.25 0 0 1 3 14.75V9.5c0-.8.37-1.58 1-2.1l4.9-4Z" />,
);

/** Três barras de gráfico. */
export const CheioBarras = cheio(
  <>
    <rect x="3" y="9.25" width="4.1" height="7.75" rx="1.4" />
    <rect x="7.95" y="3" width="4.1" height="14" rx="1.4" />
    <rect x="12.9" y="5.75" width="4.1" height="11.25" rx="1.4" />
  </>,
);

/** Pessoa: cabeça e ombros. */
export const CheioPessoa = cheio(
  <>
    <circle cx="10" cy="6" r="3" />
    <path d="M10 10.75c3.2 0 5.6 1.75 6.3 4.3.27 1-.5 1.95-1.53 1.95H5.23c-1.03 0-1.8-.95-1.53-1.95.7-2.55 3.1-4.3 6.3-4.3Z" />
  </>,
);

/** Bandeja de pedidos: vazia em cima, cheia embaixo. */
export const CheioBandeja = cheio(
  <path
    fillRule="evenodd"
    clipRule="evenodd"
    d="M6.25 3h7.5A3.25 3.25 0 0 1 17 6.25v7.5A3.25 3.25 0 0 1 13.75 17h-7.5A3.25 3.25 0 0 1 3 13.75v-7.5A3.25 3.25 0 0 1 6.25 3Zm0 1.5A1.75 1.75 0 0 0 4.5 6.25V10h2.3c.4 0 .75.27.9.64a2.5 2.5 0 0 0 4.6 0c.15-.37.5-.64.9-.64h2.3V6.25a1.75 1.75 0 0 0-1.75-1.75h-7.5Z"
  />,
);

/** Etiqueta de produto com o furinho. */
export const CheioEtiqueta = cheio(
  <path
    fillRule="evenodd"
    clipRule="evenodd"
    d="M11.3 3h3.2A2.5 2.5 0 0 1 17 5.5v3.2c0 .66-.26 1.3-.73 1.77l-5.8 5.8a2.5 2.5 0 0 1-3.54 0l-3.2-3.2a2.5 2.5 0 0 1 0-3.54l5.8-5.8A2.5 2.5 0 0 1 11.3 3Zm2.45 4.35a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2Z"
  />,
);

/** Banco: telhado, colunas e base. */
export const CheioBanco = cheio(
  <>
    <path d="M9.2 3.2a1.75 1.75 0 0 1 1.6 0l5.1 2.65c.68.35 1.1 1.05 1.1 1.8 0 .6-.48 1.1-1.1 1.1H4.1c-.62 0-1.1-.5-1.1-1.1 0-.75.42-1.45 1.1-1.8l5.1-2.65Z" />
    <path d="M4.25 9.5h1.6v3.25h-1.6zM7.55 9.5h1.6v3.25h-1.6zM10.85 9.5h1.6v3.25h-1.6zM14.15 9.5h1.6v3.25h-1.6z" />
    <rect x="3" y="13.5" width="14" height="3.5" rx="1.25" />
  </>,
);

/** Alvo com a seta do mouse. */
export const CheioAlvo = cheio(
  <>
    <path
      d="M16.7 9.2a6.75 6.75 0 1 0-7.5 7.5M13.1 8.9a3.3 3.3 0 1 0-4.2 4.2"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
    />
    <path d="M10.05 10.95c-.22-.56.34-1.12.9-.9l6.1 2.35c.6.23.56 1.1-.06 1.27l-2.15.58a.85.85 0 0 0-.6.6l-.57 2.14c-.17.62-1.04.66-1.27.06l-2.35-6.1Z" />
  </>,
);

/** Imagem com paisagem e duas linhas de texto embaixo. */
export const CheioConteudo = cheio(
  <>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M5.75 3h8.5A2.75 2.75 0 0 1 17 5.75v5.5A2.75 2.75 0 0 1 14.25 14h-8.5A2.75 2.75 0 0 1 3 11.25v-5.5A2.75 2.75 0 0 1 5.75 3Zm0 1.5c-.69 0-1.25.56-1.25 1.25v3.1l1.9-1.55a1.5 1.5 0 0 1 1.9 0l2.1 1.7a1 1 0 0 0 1.27-.02l.6-.5a1.5 1.5 0 0 1 1.9 0l1.33 1.1V5.75c0-.69-.56-1.25-1.25-1.25h-8.5Z"
    />
    <circle cx="11.6" cy="6.4" r="0.95" />
    <rect x="3" y="15.5" width="8" height="1.5" rx="0.75" />
    <rect x="12.5" y="15.5" width="4.5" height="1.5" rx="0.75" />
  </>,
);

/** Quadradinho com envelope. */
export const CheioEnvelope = cheio(
  <>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d={`${QUADRADINHO}M6.25 5.75A1.75 1.75 0 0 0 4.5 7.5v5c0 .97.78 1.75 1.75 1.75h7.5c.97 0 1.75-.78 1.75-1.75v-5c0-.97-.78-1.75-1.75-1.75h-7.5Z`}
    />
    <path
      d="m5.2 7.4 3.75 2.75c.62.46 1.48.46 2.1 0L14.8 7.4"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.3}
      strokeLinecap="round"
    />
  </>,
);

/** Quadradinho com losango. */
export const CheioLosango = cheio(
  <path
    fillRule="evenodd"
    clipRule="evenodd"
    d={`${QUADRADINHO}M9.1 5.2 5.2 9.1a1.27 1.27 0 0 0 0 1.8l3.9 3.9c.5.5 1.3.5 1.8 0l3.9-3.9c.5-.5.5-1.3 0-1.8l-3.9-3.9a1.27 1.27 0 0 0-1.8 0Z`}
  />,
);
