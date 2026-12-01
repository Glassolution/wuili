import { useId, type ReactNode } from "react";

/*
  Ícones da sidebar que a Hugeicons gratuita não tem (29/11/2026, referência
  "Acme AI" do dono). Desenhados no mesmo padrão da Hugeicons Stroke Rounded
  (caixa 24, traço 1,5, pontas e cantos arredondados) para ficarem iguais aos
  outros ícones da sidebar, que vêm do pacote `hugeicons-react`.
*/

export type IconeReferenciaProps = { size?: number; strokeWidth?: number; className?: string };

const Base = ({ size = 18, strokeWidth = 1.5, className, children }: IconeReferenciaProps & { children: ReactNode }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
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

/** Brilho de 4 pontas da Hugeicons (o mesmo do AiImage), centrado em 18,5 × 5,5. */
const BRILHO =
  "M18.5 2L18.7579 2.69703C19.0961 3.61102 19.2652 4.06802 19.5986 4.40139C19.932 4.73477 20.389 4.90387 21.303 5.24208L22 5.5L21.303 5.75792C20.389 6.09613 19.932 6.26524 19.5986 6.59861C19.2652 6.93198 19.0961 7.38898 18.7579 8.30297L18.5 9L18.2421 8.30297C17.9039 7.38898 17.7348 6.93198 17.4014 6.59861C17.068 6.26524 16.611 6.09613 15.697 5.75792L15 5.5L15.697 5.24208C16.611 4.90387 17.068 4.73477 17.4014 4.40139C17.7348 4.06802 17.9039 3.61102 18.2421 2.69703L18.5 2Z";

const Brilho = ({ x, y, escala }: { x: number; y: number; escala: number }) => (
  <path
    d={BRILHO}
    transform={`translate(${x} ${y}) scale(${escala}) translate(-18.5 -5.5)`}
    vectorEffect="non-scaling-stroke"
  />
);

/** Círculo com a metade da direita cheia e a da esquerda pontilhada. */
const CirculoTracejado = () => (
  <>
    <path d="M12 2.75A9.25 9.25 0 0 1 12 21.25" />
    <path d="M12 21.25A9.25 9.25 0 0 1 12 2.75" strokeDasharray="1.1 2.5" />
  </>
);

/** "Templates": três quadrados e um "+" no canto de baixo. */
export const IconeModelos = (props: IconeReferenciaProps) => (
  <Base {...props}>
    <g transform="matrix(1 0 0 -1 0 24)">
      <path d="M17.25 3V10.5M21 6.75L13.5 6.75" />
      <path d="M13.6903 19.4567C13.5 18.9973 13.5 18.4149 13.5 17.25C13.5 16.0851 13.5 15.5027 13.6903 15.0433C13.944 14.4307 14.4307 13.944 15.0433 13.6903C15.5027 13.5 16.0851 13.5 17.25 13.5C18.4149 13.5 18.9973 13.5 19.4567 13.6903C20.0693 13.944 20.556 14.4307 20.8097 15.0433C21 15.5027 21 16.0851 21 17.25C21 18.4149 21 18.9973 20.8097 19.4567C20.556 20.0693 20.0693 20.556 19.4567 20.8097C18.9973 21 18.4149 21 17.25 21C16.0851 21 15.5027 21 15.0433 20.8097C14.4307 20.556 13.944 20.0693 13.6903 19.4567Z" />
      <path d="M3.1903 19.4567C3 18.9973 3 18.4149 3 17.25C3 16.0851 3 15.5027 3.1903 15.0433C3.44404 14.4307 3.93072 13.944 4.54329 13.6903C5.00272 13.5 5.58515 13.5 6.75 13.5C7.91485 13.5 8.49728 13.5 8.95671 13.6903C9.56928 13.944 10.056 14.4307 10.3097 15.0433C10.5 15.5027 10.5 16.0851 10.5 17.25C10.5 18.4149 10.5 18.9973 10.3097 19.4567C10.056 20.0693 9.56928 20.556 8.95671 20.8097C8.49728 21 7.91485 21 6.75 21C5.58515 21 5.00272 21 4.54329 20.8097C3.93072 20.556 3.44404 20.0693 3.1903 19.4567Z" />
      <path d="M3.1903 8.95671C3 8.49728 3 7.91485 3 6.75C3 5.58515 3 5.00272 3.1903 4.54329C3.44404 3.93072 3.93072 3.44404 4.54329 3.1903C5.00272 3 5.58515 3 6.75 3C7.91485 3 8.49728 3 8.95671 3.1903C9.56928 3.44404 10.056 3.93072 10.3097 4.54329C10.5 5.00272 10.5 5.58515 10.5 6.75C10.5 7.91485 10.5 8.49728 10.3097 8.95671C10.056 9.56928 9.56928 10.056 8.95671 10.3097C8.49728 10.5 7.91485 10.5 6.75 10.5C5.58515 10.5 5.00272 10.5 4.54329 10.3097C3.93072 10.056 3.44404 9.56928 3.1903 8.95671Z" />
    </g>
  </Base>
);

/** "My Brands": círculo tracejado com um brilho no meio. */
export const IconeBrilhoNoCirculo = (props: IconeReferenciaProps) => (
  <Base {...props}>
    <CirculoTracejado />
    <Brilho x={12} y={12} escala={1.2} />
  </Base>
);

/** "Audience": círculo tracejado com uma pessoa dentro. */
export const IconePessoaNoCirculo = (props: IconeReferenciaProps) => (
  <Base {...props}>
    <CirculoTracejado />
    <circle cx="12" cy="10" r="2.6" />
    <path d="M7.75 17.25C8.7 15.6 10.25 14.75 12 14.75C13.75 14.75 15.3 15.6 16.25 17.25" />
  </Base>
);

/** "Campaigns": estrela com cabo (varinha) e dois brilhos pequenos. */
export const IconeVarinha = (props: IconeReferenciaProps) => (
  <Base {...props}>
    <path
      d="M5.97185 3.79282L9.31786 4.92059C9.78049 5.08073 10.4825 4.97602 10.88 4.69283L13.2273 3.01883C14.729 1.949 15.972 2.58706 15.9733 4.44162L15.9862 7.58112C15.9884 8.11281 16.3582 8.7726 16.8087 9.05928L19.207 10.5629C21.104 11.7544 20.8884 13.1649 18.7263 13.713L15.7172 14.4729C15.1735 14.6099 14.6126 15.1709 14.4693 15.721L13.7096 18.7307C13.1679 20.8868 11.7449 21.1025 10.5601 19.2114L9.0567 16.8127C8.77007 16.3621 8.1104 15.9923 7.57881 15.9901L4.43989 15.9772C2.59198 15.9696 1.94773 14.7327 3.01737 13.2306L4.69105 10.8829C4.96789 10.4917 5.07258 9.78951 4.91247 9.3268L3.78491 5.98017C3.17623 4.16109 4.15941 3.17773 5.97185 3.79282Z"
      transform="translate(5.6 5.6) scale(0.66)"
      vectorEffect="non-scaling-stroke"
    />
    <path d="M17.2 17.2L21 21" />
    <Brilho x={5} y={6.25} escala={0.75} />
    <Brilho x={9.75} y={2.75} escala={0.42} />
  </Base>
);

/** "Sending Domains": globo com um cursor no canto de baixo. */
export const IconeGloboCursor = (props: IconeReferenciaProps) => {
  const mascara = `velo-globo-${useId().replace(/:/g, "")}`;
  const cursor = "M13.9 13.9L21.4 16.5L18.2 17.95L16.75 21.2L13.9 13.9Z";
  return (
    <Base {...props}>
      <mask id={mascara}>
        <rect width="24" height="24" fill="#fff" stroke="none" />
        <path d={cursor} fill="#000" stroke="#000" strokeWidth={4} />
      </mask>
      <g mask={`url(#${mascara})`}>
        <circle cx="11.5" cy="11.5" r="8.75" />
        <ellipse cx="11.5" cy="11.5" rx="3.6" ry="8.75" />
        <path d="M2.75 11.5H20.25" />
      </g>
      <path d={cursor} />
    </Base>
  );
};

/** Setas ⌃⌄ separadas do seletor da conta. */
export const IconeSetasSeletor = (props: IconeReferenciaProps) => (
  <Base {...props}>
    <path d="M8.5 9.25L12 5.75L15.5 9.25" />
    <path d="M8.5 14.75L12 18.25L15.5 14.75" />
  </Base>
);
