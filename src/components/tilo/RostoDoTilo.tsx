import { useEffect, type CSSProperties, type ReactNode, type RefObject } from "react";

/*
  O rosto do Tilo (02/01/2027, pedido do dono: "algo mais minimalista e simples", no
  lugar do urso de boina): dois olhos e duas sobrancelhas de traço grosso. Tudo em SVG,
  na cor do texto (`currentColor`). Quem dá a expressão são as sobrancelhas e o formato
  dos olhos. Sem framer-motion, para também servir à landing.

  Medidas em unidades do desenho: olhos de raio 9,6 com centro em ±15 × 0, traço 5,8.
  Cada sobrancelha é uma curva só (começo, controle, fim), e os olhos usam sempre os
  mesmos quatro trechos, para o navegador conseguir animar de uma expressão à outra
  (`transition: d`, em src/index.css; onde não existe, a troca é direta).
*/

export type ExpressaoDoTilo =
  | "ouvindo"
  | "atento"
  | "pensando"
  | "contente"
  | "feliz"
  | "animado"
  | "comemorando"
  | "ideia"
  | "desculpa"
  | "dormindo";

type Olho = "aberto" | "sorrindo" | "fechado";
type Curva = [number, number, number, number, number, number];

const K = 5.3;
const R = 9.6;
const meia = (y: number) => `C${-R} ${y * K} ${-K} ${y * R} 0 ${y * R}C${K} ${y * R} ${R} ${y * K} ${R} 0`;
const volta = (y: number) => `C${R} ${y * K} ${K} ${y * R} 0 ${y * R}C${-K} ${y * R} ${-R} ${y * K} ${-R} 0`;
const OLHOS: Record<Olho, string> = {
  aberto: `M${-R} 0${meia(-1)}${volta(1)}`,
  sorrindo: `M${-R} 0${meia(-1)}${volta(-1)}`,
  fechado: `M${-R} 0${meia(1)}${volta(1)}`,
};

const espelho = ([a, b, c, d, e, f]: Curva): Curva => [-e, f, -c, d, -a, b];
const iguais = (esquerda: Curva): [Curva, Curva] => [esquerda, espelho(esquerda)];

const EXPRESSOES: Record<ExpressaoDoTilo, { olho: Olho; sobrancelhas: [Curva, Curva] }> = {
  ouvindo: { olho: "aberto", sobrancelhas: [[-20.4, -21.5, -14, -23, -8.1, -21.5], [7.6, -23, 14, -26.5, 20.6, -23]] },
  atento: { olho: "aberto", sobrancelhas: iguais([-27, -21.5, -21, -26, -12, -24.8]) },
  pensando: { olho: "aberto", sobrancelhas: [[-21.6, -25.5, -14, -30, -5.6, -26], [5.9, -21.7, 13, -18.6, 21.4, -20.3]] },
  contente: { olho: "sorrindo", sobrancelhas: iguais([-23.6, -19.5, -16, -23.6, -8.6, -21.8]) },
  feliz: { olho: "sorrindo", sobrancelhas: iguais([-28.6, -15.2, -23, -21.5, -15.4, -22.8]) },
  animado: { olho: "sorrindo", sobrancelhas: iguais([-31, -14.5, -27, -21.5, -19.1, -24.7]) },
  comemorando: { olho: "sorrindo", sobrancelhas: iguais([-31, -14.5, -27, -21.5, -19.1, -24.7]) },
  ideia: { olho: "sorrindo", sobrancelhas: iguais([-31, -14.5, -27, -21.5, -19.1, -24.7]) },
  desculpa: { olho: "aberto", sobrancelhas: iguais([-23.1, -19.2, -14.5, -19.6, -8.9, -26.8]) },
  dormindo: { olho: "fechado", sobrancelhas: [[-16.6, -15.5, -11.5, -15.5, -6.4, -15.5], [4.4, -19.6, 11.9, -16.8, 19.4, -19.6]] },
};

// Saem para cima do desenho (`overflow: visible`): quem usa deixa ~45% da largura livre em cima.
const EXTRAS: Partial<Record<ExpressaoDoTilo, ReactNode>> = {
  ideia: <path className="velo-rosto-extra" d="M-23 -48.5L-19 -40M0 -54V-43.5M23 -48.5L19 -40" />,
  comemorando: (
    <g className="velo-rosto-extra velo-rosto-confete">
      <path d="M-35 -66h.01M9 -66h.01M-1 -42h.01" />
      <path d="M-15 -79q3.5 2 2.5 6.5M29 -77q3.5 2 2.5 6.5M-38 -49q-.5 4.5 2.5 7M-14 -52q5 .5 8.5 -3M22 -41q3 -3.5 7.5 -2.5" />
    </g>
  ),
};

const d = ([a, b, c, e, f, g]: Curva) => `M${a} ${b}Q${c} ${e} ${f} ${g}`;

type Props = {
  expressao?: ExpressaoDoTilo;
  /** Largura em px; a altura é dois terços dela. Sem ela, quem usa define pelo CSS. */
  largura?: number;
  /** Pisca de vez em quando. */
  pisca?: boolean;
  className?: string;
  style?: CSSProperties;
};

/** Só os olhos, na cor do texto. Decorativo: quem usa dá o nome acessível. */
export const RostoDoTilo = ({ expressao = "ouvindo", largura, pisca = true, className = "", style }: Props) => {
  const { olho, sobrancelhas } = EXPRESSOES[expressao];
  return (
    <svg
      aria-hidden="true"
      viewBox="-36 -33 72 48"
      width={largura}
      height={largura && (largura * 2) / 3}
      fill="none"
      stroke="currentColor"
      strokeWidth={5.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`velo-rosto ${expressao === "pensando" ? "velo-rosto-pensa" : ""} ${pisca && olho === "aberto" ? "velo-rosto-pisca" : ""} ${className}`}
      style={style}
    >
      {EXTRAS[expressao]}
      <g className="velo-rosto-olhar">
        <path d={d(sobrancelhas[0])} />
        <path d={d(sobrancelhas[1])} />
      </g>
      <g className="velo-rosto-olhar velo-rosto-olhos">
        {[-15, 15].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path className="velo-rosto-olho" d={OLHOS[olho]} />
          </g>
        ))}
      </g>
    </svg>
  );
};

/** O rosto branco dentro do círculo azul: a "foto" do Tilo nas conversas. */
export const AvatarDoTilo = ({
  expressao,
  tamanho,
  pisca,
  className = "",
  style,
}: { expressao?: ExpressaoDoTilo; tamanho?: number | string; pisca?: boolean; className?: string; style?: CSSProperties }) => (
  <span aria-hidden="true" className={`velo-rosto-avatar ${className}`} style={{ width: tamanho, height: tamanho, ...style }}>
    <RostoDoTilo expressao={expressao} pisca={pisca} />
  </span>
);

const DESVIO = 3;

/** Os olhos acompanham o cursor; `paraOTexto` fixa o olhar para baixo, na caixa. */
export const useOlharDoTilo = (ref: RefObject<HTMLElement>, paraOTexto: boolean) => {
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const olhar = (x: number, y: number) => {
      el.style.setProperty("--olhar-x", `${x.toFixed(2)}px`);
      el.style.setProperty("--olhar-y", `${y.toFixed(2)}px`);
    };
    if (paraOTexto) {
      olhar(0, DESVIO);
      return;
    }
    let quadro = 0;
    const aoMover = (evento: PointerEvent) => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => {
        const caixa = el.getBoundingClientRect();
        const dx = evento.clientX - (caixa.left + caixa.width / 2);
        const dy = evento.clientY - (caixa.top + caixa.height / 2);
        const distancia = Math.hypot(dx, dy) || 1;
        const forca = Math.min(distancia / 220, 1) * DESVIO;
        olhar((dx / distancia) * forca, (dy / distancia) * forca);
      });
    };
    window.addEventListener("pointermove", aoMover, { passive: true });
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("pointermove", aoMover);
    };
  }, [ref, paraOTexto]);
};
