/* Bloco de skeleton com o brilho suave da Velo (`.velo-esqueleto` em index.css).
   Por padrão é uma barra arredondada; o tamanho e o formato vêm por `className`. */
export const Esqueleto = ({ className = "", claro = false }: { className?: string; claro?: boolean }) => (
  <span aria-hidden="true" className={`velo-esqueleto block rounded-full ${claro ? "velo-esqueleto-claro" : ""} ${className}`} />
);

/* Tempo mínimo do skeleton na abertura dos modais: curto, só para a entrada
   ficar macia em vez de os dados "pularem" na tela. */
export const TEMPO_DO_ESQUELETO_MS = 520;
