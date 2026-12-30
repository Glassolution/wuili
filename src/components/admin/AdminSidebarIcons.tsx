import type { ReactNode, SVGProps } from "react";

/**
 * Ícones da sidebar do admin, desenhados à mão no formato dos da imagem de
 * referência do dono (30/12/2026): cheios, cantos macios, grade de 16px. O que
 * é vazado deixa ver o fundo, então servem no claro e no noturno.
 */
const icone = (desenho: ReactNode) => {
  const Icone = (props: SVGProps<SVGSVGElement>) => (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="currentColor" fillRule="evenodd" clipRule="evenodd" {...props}>
      {desenho}
    </svg>
  );
  return Icone;
};

export type SidebarIcon = ReturnType<typeof icone>;

/** Casa com o tracinho da porta. */
export const IconeCasa = icone(
  <path d="M7 1.85a1.7 1.7 0 0 1 2 0l4.3 3.25c.44.33.7.85.7 1.4v5.8a1.7 1.7 0 0 1-1.7 1.7H3.7A1.7 1.7 0 0 1 2 12.3V6.5c0-.55.26-1.07.7-1.4L7 1.85ZM5.5 9.9a.65.65 0 0 0 0 1.3h5a.65.65 0 0 0 0-1.3h-5Z" />,
);

const FOLHA =
  "M4.2 1.5h4.95c.4 0 .78.16 1.06.44l2.85 2.85c.28.28.44.66.44 1.06v6.95a1.7 1.7 0 0 1-1.7 1.7H4.2a1.7 1.7 0 0 1-1.7-1.7V3.2a1.7 1.7 0 0 1 1.7-1.7Zm5 1.6v2.3c0 .39.31.7.7.7h2.3l-3-3Z";

/** Folha com a ponta dobrada. */
export const IconeDocumento = icone(<path d={FOLHA} />);

/** Folha com duas linhas de texto. */
export const IconePagina = icone(
  <path
    d={`${FOLHA}M5.4 8.1a.55.55 0 0 0 0 1.1h2.7a.55.55 0 0 0 0-1.1H5.4Zm0 2.8a.55.55 0 0 0 0 1.1h5.2a.55.55 0 0 0 0-1.1H5.4Z`}
  />,
);

/** Pessoa: cabeça e ombros. */
export const IconePessoa = icone(
  <>
    <circle cx="8" cy="4.6" r="3.1" />
    <path d="M8 8.8c3.35 0 5.6 1.75 6.05 4 .16.78-.47 1.4-1.27 1.4H3.22c-.8 0-1.43-.62-1.27-1.4.45-2.25 2.7-4 6.05-4Z" />
  </>,
);

/** Lápis com a linha embaixo. */
export const IconeLapis = icone(
  <>
    <path d="m8.75 4.2 3.05 3.05-5.95 5.95c-.28.28-.66.44-1.06.44H2.6a.6.6 0 0 1-.6-.6v-2.19c0-.4.16-.78.44-1.06L8.75 4.2Z" />
    <path d="m9.55 3.4.95-.95a1.3 1.3 0 0 1 1.84 0l1.21 1.21a1.3 1.3 0 0 1 0 1.84l-.95.95L9.55 3.4Z" />
    <rect x="8.8" y="12.45" width="5.4" height="1.2" rx="0.6" />
  </>,
);

/** Pasta. */
export const IconePasta = icone(
  <path d="M3.2 2.5h2.55c.45 0 .88.18 1.2.5l.8.8c.2.2.46.3.74.3h4.31a1.7 1.7 0 0 1 1.7 1.7v6a1.7 1.7 0 0 1-1.7 1.7H3.2a1.7 1.7 0 0 1-1.7-1.7V4.2a1.7 1.7 0 0 1 1.7-1.7Z" />,
);

/** Cone com a base cheia. */
export const IconeCone = icone(
  <>
    <path
      d="M7 2.55c.45-.78 1.55-.78 2 0l4.65 8.1c.8 1.45-1.95 3.05-5.65 3.05s-6.45-1.6-5.65-3.05L7 2.55Z"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.3}
      strokeLinejoin="round"
    />
    <path d="M3.55 9c1.1.35 2.5-.75 4.45-.75S11.35 9.35 12.45 9l1.2 1.65c.8 1.45-1.95 3.05-5.65 3.05s-6.45-1.6-5.65-3.05L3.55 9Z" />
  </>,
);

/** Pizza de gráfico: metade e dois quartos. */
export const IconePizza = icone(
  <path d="M7.4 1.53v12.94a6.5 6.5 0 0 1 0-12.94Zm1.2 0a6.5 6.5 0 0 1 5.87 5.87H8.6V1.53Zm0 7.07h5.87a6.5 6.5 0 0 1-5.87 5.87V8.6Z" />,
);

const DISCO = "M8 1.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Z";

/** Disco com o certo vazado. */
export const IconeCerto = icone(
  <path d={`${DISCO}M11.36 5.74a.7.7 0 0 0-1 0L7 9.11 5.64 7.74a.7.7 0 0 0-1 1L6.5 10.6a.7.7 0 0 0 1 0l3.86-3.86a.7.7 0 0 0 0-1Z`} />,
);

/** Disco com o xis vazado (par do certo). */
export const IconeXis = icone(
  <path d={`${DISCO}M6.1 5.1a.7.7 0 0 0-1 1L7 8 5.1 9.9a.7.7 0 1 0 1 1L8 9l1.9 1.9a.7.7 0 1 0 1-1L9 8l1.9-1.9a.7.7 0 1 0-1-1L8 7 6.1 5.1Z`} />,
);

/** Ciclo: anel tracejado. */
export const IconeCiclo = icone(
  <circle cx="8" cy="8" r="5.75" fill="none" stroke="currentColor" strokeWidth={1.8} pathLength={80} strokeDasharray="6.8 3.2" strokeDashoffset={3.4} />,
);

const HEXAGONINHO = "m0-2 1.73 1v2L0 2l-1.73-1v-2Z";

/** Três peças ligadas. */
export const IconeModulos = icone(
  <>
    <path d="M8 3.4v5M8 8.4l-4.9 3.5M8 8.4l4.9 3.5" fill="none" stroke="currentColor" strokeWidth={1.2} />
    {[
      [8, 3.2],
      [3, 12],
      [13, 12],
    ].map(([x, y]) => (
      <path key={x} d={HEXAGONINHO} transform={`translate(${x} ${y})`} stroke="currentColor" strokeWidth={0.9} strokeLinejoin="round" />
    ))}
  </>,
);

/** Megafone: corneta, corpo e cabo separados por um respiro. */
export const IconeMegafone = icone(
  <path d="M13.3 1.95c.55-.25 1.2.15 1.2.75v9.6c0 .6-.65 1-1.2.75L8.1 10.7V4.3l5.2-2.35ZM6.9 4.4v6.2H4.6a3.1 3.1 0 0 1 0-6.2h2.3ZM4.15 11.8h2.6l.55 1.85a.85.85 0 0 1-.82 1.1H5.5a.85.85 0 0 1-.82-.62L4.15 11.8Z" />,
);

/** Olho. */
export const IconeOlho = icone(
  <path d="M8 3.1c3.2 0 5.5 2.05 6.75 4.3.21.37.21.83 0 1.2C13.5 10.85 11.2 12.9 8 12.9S2.5 10.85 1.25 8.6a1.23 1.23 0 0 1 0-1.2C2.5 5.15 4.8 3.1 8 3.1Zm0 2.5a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8Z" />,
);

/** Chama com a gota vazada. */
export const IconeFogo = icone(
  <path d="M7.65 1.2a.75.75 0 0 1 .98 0c2.6 2.2 4.97 4.95 4.97 7.85a5.6 5.6 0 0 1-11.2 0c0-1.75.35-3.3 1.05-4.5a.72.72 0 0 1 1.13-.13l.87.88C6 3.75 6.75 2.1 7.65 1.2ZM8 7.3c-1.15 1.15-2.2 2.4-2.2 3.65a2.2 2.2 0 0 0 4.4 0C10.2 9.7 9.15 8.45 8 7.3Z" />,
);

/** Brilho grande com um pequeno no canto. */
export const IconeBrilho = icone(
  <>
    <path d="M6.9 3.2c.6 0 1.03.4 1.17 1 .48 2.05 1.38 2.95 3.43 3.43.6.14 1 .57 1 1.17s-.4 1.03-1 1.17c-2.05.48-2.95 1.38-3.43 3.43-.14.6-.57 1-1.17 1s-1.03-.4-1.17-1C5.25 11.35 4.35 10.45 2.3 9.97c-.6-.14-1-.57-1-1.17s.4-1.03 1-1.17c2.05-.48 2.95-1.38 3.43-3.43.14-.6.57-1 1.17-1Z" />
    <path d="M13 .9c.3 0 .5.2.57.5.2.75.48 1.03 1.23 1.23.3.07.5.27.5.57s-.2.5-.5.57c-.75.2-1.03.48-1.23 1.23-.07.3-.27.5-.57.5s-.5-.2-.57-.5c-.2-.75-.48-1.03-1.23-1.23-.3-.07-.5-.27-.5-.57s.2-.5.5-.57c.75-.2 1.03-.48 1.23-1.23.07-.3.27-.5.57-.5Z" />
  </>,
);

/** Cartões empilhados. */
export const IconePilha = icone(
  <>
    <rect x="3.7" y="1.6" width="8.6" height="1.4" rx="0.7" />
    <rect x="1.5" y="4.2" width="13" height="10.2" rx="2.4" />
  </>,
);

/** Livro aberto. */
export const IconeLivro = icone(
  <>
    <path d="m2.75 2.55 3.9 1.1c.43.12.73.51.73.96v9.05l-5-1.4a1.2 1.2 0 0 1-.88-1.16V3.5c0-.65.62-1.12 1.25-.95Z" />
    <path d="m13.25 2.55-3.9 1.1a1 1 0 0 0-.73.96v9.05l5-1.4a1.2 1.2 0 0 0 .88-1.16V3.5c0-.65-.62-1.12-1.25-.95Z" />
  </>,
);

/** Envelope: aba cheia e corpo vazado. */
export const IconeEnvelope = icone(
  <path d="M4.2 2.2h7.6a2.7 2.7 0 0 1 2.7 2.7v6.2a2.7 2.7 0 0 1-2.7 2.7H4.2a2.7 2.7 0 0 1-2.7-2.7V4.9a2.7 2.7 0 0 1 2.7-2.7ZM2.8 5.9v5.2c0 .77.63 1.4 1.4 1.4h7.6c.77 0 1.4-.63 1.4-1.4V5.9L8.7 8.55a1.4 1.4 0 0 1-1.4 0L2.8 5.9Z" />,
);

/** Porca sextavada. */
export const IconePorca = icone(
  <path d="M5.3 2h5.4c.57 0 1.1.3 1.38.8l2.5 4.4c.28.5.28 1.1 0 1.6l-2.5 4.4c-.28.5-.8.8-1.38.8H5.3c-.57 0-1.1-.3-1.38-.8L1.42 8.8a1.6 1.6 0 0 1 0-1.6l2.5-4.4C4.2 2.3 4.73 2 5.3 2ZM8 5.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8Z" />,
);

/** Abrir e recolher a coluna da direita. */
export const IconePainel = icone(
  <>
    <rect x="2.1" y="2.1" width="11.8" height="11.8" rx="1.7" fill="none" stroke="currentColor" strokeWidth={1.25} />
    <path d="M5.3 5.2v5.4" fill="none" stroke="currentColor" strokeWidth={1.25} strokeLinecap="round" />
  </>,
);
