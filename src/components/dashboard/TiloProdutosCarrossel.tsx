import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, PackageSearch } from "lucide-react";

export type TiloProdutoDoCarrossel = {
  id: string;
  titulo: string;
  imagem?: string | null;
  preco?: string | null;
  margem?: string | null;
  rota: string;
};

/** Produtos sugeridos pelo Tilo em fileira horizontal, foto grande, nome e preço. */
const TiloProdutosCarrossel = ({
  produtos,
  onAbrir,
  onEscolher,
  varios,
  compacto = false,
}: {
  produtos: TiloProdutoDoCarrossel[];
  onAbrir: (rota: string) => void;
  /** Tocar no produto o escolhe e manda para o Tilo na conversa. */
  onEscolher?: (produto: TiloProdutoDoCarrossel) => void;
  /**
   * Marcar vários (criação de loja): cada toque marca ou desmarca, até `maximo`; o botão
   * embaixo confirma a seleção uma vez só. Tem prioridade sobre `onEscolher`.
   */
  varios?: { maximo: number; onConfirmar: (produtos: TiloProdutoDoCarrossel[]) => void };
  compacto?: boolean;
}) => {
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [confirmado, setConfirmado] = useState(false);
  const alternar = (id: string) =>
    setMarcados((atual) =>
      atual.includes(id) ? atual.filter((x) => x !== id) : varios && atual.length >= varios.maximo ? atual : [...atual, id],
    );
  const trilho = useRef<HTMLDivElement>(null);
  const [podeVoltar, setPodeVoltar] = useState(false);
  const [podeAvancar, setPodeAvancar] = useState(false);

  const atualizar = () => {
    const el = trilho.current;
    if (!el) return;
    setPodeVoltar(el.scrollLeft > 4);
    setPodeAvancar(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    atualizar();
    const el = trilho.current;
    if (!el) return;
    const observador = new ResizeObserver(atualizar);
    observador.observe(el);
    return () => observador.disconnect();
  }, [produtos.length]);

  const rolar = (direcao: 1 | -1) => {
    const el = trilho.current;
    if (el) el.scrollBy({ left: direcao * el.clientWidth * 0.8, behavior: "smooth" });
  };

  const largura = compacto ? "w-[150px]" : "w-[180px] sm:w-[200px]";

  return (
    <div className="relative w-full">
      <div
        ref={trilho}
        onScroll={atualizar}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {produtos.map((p, i) => {
          const marcado = marcados.includes(p.id);
          const cheio = !!varios && !marcado && marcados.length >= varios.maximo;
          return (
          <div key={`${p.id}-${i}`} className={`group ${largura} shrink-0 snap-start text-left`}>
            <button
              type="button"
              aria-pressed={varios ? marcado : escolhido === p.id}
              disabled={varios ? confirmado || cheio : !!escolhido && !onEscolher}
              onClick={() => {
                if (varios) return alternar(p.id);
                if (!onEscolher) return onAbrir(p.rota);
                if (escolhido) return;
                setEscolhido(p.id);
                onEscolher(p);
              }}
              className="block w-full text-left"
            >
            <div className={`relative grid aspect-square w-full place-items-center overflow-hidden rounded-2xl bg-[#F3F3F3] ring-2 transition ${
              varios
                ? marcado ? "ring-[#2563EB]" : confirmado || cheio ? "ring-transparent opacity-50" : "ring-transparent group-hover:ring-[#2563EB]/30"
                : escolhido === p.id ? "ring-[#2563EB]" : escolhido ? "ring-transparent opacity-50" : "ring-transparent group-hover:ring-[#2563EB]/30"
            }`}>
              {p.imagem ? (
                <img
                  src={p.imagem}
                  alt={p.titulo}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain p-2 mix-blend-multiply transition-transform duration-300 group-hover:scale-[1.04]"
                />
              ) : (
                <PackageSearch className="h-7 w-7 text-black/25" />
              )}
              {varios && (
                <span
                  aria-hidden
                  className={`absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full border-2 transition ${
                    marcado ? "border-[#2563EB] bg-[#2563EB] text-white" : "border-black/20 bg-white/90 text-transparent"
                  }`}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
              )}
              {!varios && escolhido === p.id && (
                <span className="absolute left-2 top-2 rounded-full bg-[#2563EB] px-2 py-0.5 text-[11px] font-semibold text-white">
                  Escolhido
                </span>
              )}
            </div>
            <p className="mt-2 line-clamp-2 px-1 text-[13px] font-medium leading-[1.35] text-[#111111]">
              {p.titulo}
            </p>
            </button>
            <div className="mt-1 flex items-center justify-between gap-2 px-1">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
              {p.preco ? <span className="text-[14px] font-semibold text-[#111111]">{p.preco}</span> : null}
              {p.margem ? <span className="text-[11px] font-medium text-emerald-700">{p.margem}</span> : null}
              </div>
              <button
                type="button"
                onClick={() => onAbrir(p.rota)}
                className="shrink-0 rounded-full bg-[#2563EB] px-3 py-1 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
              >
                Ver
              </button>
            </div>
          </div>
          );
        })}
      </div>
      {varios && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={confirmado || marcados.length === 0}
            onClick={() => {
              setConfirmado(true);
              varios.onConfirmar(marcados.map((id) => produtos.find((p) => p.id === id)).filter((p): p is TiloProdutoDoCarrossel => !!p));
            }}
            className="rounded-full bg-[#2563EB] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-default disabled:bg-[#2563EB]/35"
          >
            {confirmado
              ? "Produtos escolhidos"
              : marcados.length === 0
              ? "Marque os produtos da loja"
              : `Usar ${marcados.length === 1 ? "1 produto" : `${marcados.length} produtos`} na loja`}
          </button>
          {!confirmado && (
            <span className="text-[12px] text-[#6B6B6B]">
              {marcados.length >= varios.maximo ? `Máximo de ${varios.maximo} produtos.` : `Toque para marcar, até ${varios.maximo}.`}
            </span>
          )}
        </div>
      )}
      {podeVoltar && (
        <button
          type="button"
          aria-label="Produtos anteriores"
          onClick={() => rolar(-1)}
          className="absolute left-1 top-[calc(50%-40px)] grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-black/10 bg-white shadow-md hover:bg-[#F7F7F5]"
        >
          <ChevronLeft className="h-4 w-4 text-[#111111]" />
        </button>
      )}
      {podeAvancar && (
        <button
          type="button"
          aria-label="Mais produtos"
          onClick={() => rolar(1)}
          className="absolute right-1 top-[calc(50%-40px)] grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-black/10 bg-white shadow-md hover:bg-[#F7F7F5]"
        >
          <ChevronRight className="h-4 w-4 text-[#111111]" />
        </button>
      )}
    </div>
  );
};

export default TiloProdutosCarrossel;
