import { useId } from "react";

/**
 * Tela de carregamento da Velo (refeita em 15/12/2026, pedido do dono: "algo
 * relacionado à cesta, fluido e profissional, como o ChatGPT").
 *
 * Só a cesta no centro, sem barra: o "C" de dentro da cesta, que na logo é uma
 * seta circular, se desenha e se apaga em ciclo, como um indicador de progresso
 * que nasce da própria marca. A cesta flutua de leve, um brilho atravessa o
 * corpo dela a cada volta e a mensagem tem o reflexo que corre pelo texto.
 * Não há porcentagem: o carregamento não expõe progresso real.
 *
 * A cesta é redesenhada em SVG (mesmas proporções de `public/logo.png`) para
 * cada parte poder se mexer sozinha. Tudo é CSS (`.velo-carregando*` no
 * index.css), sem biblioteca, e para quem pede menos movimento fica parada.
 *
 * `fill` controla o enquadramento: por padrão ocupa a tela inteira (uso em
 * rota); com `fill={false}` ocupa só o espaço do pai, para quem já tem o
 * próprio fundo — é o caso do overlay de tela cheia do velo-toast.
 */
export const VeloLoadingScreen = ({ message, fill = true }: { message?: string; fill?: boolean }) => {
  const id = useId().replace(/:/g, "");
  const corpo = `velo-cesta-corpo-${id}`;
  const recorte = `velo-cesta-recorte-${id}`;
  const brilho = `velo-cesta-brilho-${id}`;
  const texto = message?.replace(/(\.\.\.|…)$/, "");

  return (
    <div
      className={`velo-carregando flex w-full flex-col items-center justify-center px-6 ${
        fill ? "min-h-[100dvh] bg-white" : ""
      }`}
      role="status"
      aria-live="polite"
      aria-label={message ?? "Carregando"}
    >
      <div aria-hidden="true" className="velo-carregando-palco">
        <svg className="velo-carregando-cesta" viewBox="0 0 512 512" width="76" height="76">
          <defs>
            <linearGradient id={corpo} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2D66F8" />
              <stop offset="1" stopColor="#1A4FE6" />
            </linearGradient>
            <linearGradient id={brilho} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.32" />
              <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <clipPath id={recorte}>
              <path d="M38 196 H474 L424 436 Q418 466 388 466 H124 Q94 466 88 436 Z" />
            </clipPath>
          </defs>

          {/* Alças */}
          <g className="velo-carregando-alcas" stroke="#1F5AF2" strokeWidth="34" strokeLinecap="round" fill="none">
            <path d="M171 63 L132 158" />
            <path d="M341 63 L380 158" />
          </g>

          {/* Corpo, com o brilho que atravessa a cada volta */}
          <path d="M38 196 H474 L424 436 Q418 466 388 466 H124 Q94 466 88 436 Z" fill={`url(#${corpo})`} />
          <g clipPath={`url(#${recorte})`}>
            <rect className="velo-carregando-brilho" x="-200" y="150" width="170" height="360" fill={`url(#${brilho})`} />
          </g>

          {/* Borda */}
          <rect x="6" y="154" width="500" height="42" rx="21" fill="#1F5AF2" />

          {/* "C" em seta circular: trilha apagada + traço que se desenha */}
          <g stroke="#FFFFFF" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M323 272 A82 82 0 1 0 322 362" opacity="0.16" />
            <path d="M292 330 L320 360 L352 330" opacity="0.16" />
            <path className="velo-carregando-arco" d="M323 272 A82 82 0 1 0 322 362" pathLength={100} />
            <path className="velo-carregando-ponta" d="M292 330 L320 360 L352 330" pathLength={100} />
          </g>
        </svg>
        <span className="velo-carregando-sombra" />
      </div>

      {texto ? (
        <p className="velo-carregando-mensagem mt-7 text-[14px] font-medium tracking-[-0.01em]">{texto}</p>
      ) : null}
    </div>
  );
};

export default VeloLoadingScreen;
