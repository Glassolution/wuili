import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, LayoutGrid, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatPrice, type Product } from "@/components/dashboard/ProductCard";
import { useAvaliacoesMl } from "@/hooks/useAvaliacoesMl";
import { MobileCatalogProductCard } from "@/components/dashboard/MobileCatalogView";
import { useCatalogFavorites } from "@/hooks/useCatalogFavorites";

/*
  Início do celular (19/12/2026, pedido do dono): a vitrine no modelo da referência de app de
  compras (só a estrutura, sem nome, marca ou foto da referência) mostrando os melhores produtos,
  e um botão para o catálogo completo (`/dashboard/catalogo`, que continua como era).

  "Melhores" = os mais vendidos de verdade na Velo, a mesma regra de Produtos em alta: a RPC
  `get_trending_products` com `sort_by: demand`, reordenada por faturamento real, depois unidades
  vendidas e, só para desempatar quem ainda não vendeu, a estimativa do ranking. Nada de nota
  inventada: os cartões daqui não mostram avaliação.

  As duas fotos dos cartões grandes foram geradas pela `generate-store-banner` e ficam em
  `public/catalogo-mobile/`.
*/

type LinhaEmAlta = {
  id: string;
  title: string;
  image: string | null;
  images: unknown;
  category: string | null;
  suggested_price: number | null;
  cost_price: number | null;
  stock_quantity: number | null;
  velo_units_sold?: number | null;
  velo_revenue?: number | null;
  external_sales?: number | null;
};

type ClienteDaRpc = {
  rpc: (
    fn: "get_trending_products",
    args: { niche: string | null; period: "week"; sort_by: "demand"; page: number; page_size: number },
  ) => Promise<{ data: LinhaEmAlta[] | null; error: { message?: string } | null }>;
};

const QUANTOS_MELHORES = 20;

const primeiraImagem = (linha: LinhaEmAlta): string | null => {
  if (linha.image) return linha.image;
  if (Array.isArray(linha.images)) {
    const url = linha.images.find((item): item is string => typeof item === "string" && item.trim().length > 0);
    if (url) return url;
  }
  return null;
};

const paraProduto = (linha: LinhaEmAlta, imagem: string): Product => ({
  id: linha.id,
  nome: linha.title || "Produto sem nome",
  categoria: linha.category || "Produto",
  preco: Number(linha.cost_price ?? 0),
  suggestedPrice: linha.suggested_price,
  image_url: imagem,
  images: [imagem],
  stockQuantity: linha.stock_quantity,
  ordersCount: linha.velo_units_sold ?? null,
});

const buscarMelhores = async (): Promise<Product[]> => {
  const { data, error } = await (supabase as unknown as ClienteDaRpc).rpc("get_trending_products", {
    niche: null,
    period: "week",
    sort_by: "demand",
    page: 1,
    page_size: 100,
  });
  if (error) throw error;
  return [...(data ?? [])]
    .filter((linha) => Number(linha.stock_quantity ?? 0) > 0)
    .sort(
      (a, b) =>
        Number(b.velo_revenue ?? 0) - Number(a.velo_revenue ?? 0) ||
        Number(b.velo_units_sold ?? 0) - Number(a.velo_units_sold ?? 0) ||
        Number(b.external_sales ?? 0) - Number(a.external_sales ?? 0),
    )
    .flatMap((linha) => {
      const imagem = primeiraImagem(linha);
      return imagem ? [paraProduto(linha, imagem)] : [];
    })
    .slice(0, QUANTOS_MELHORES);
};

const FotoDoCartao = ({ src, className = "" }: { src: string; className?: string }) => {
  const [falhou, setFalhou] = useState(false);
  if (falhou) return null;
  return <img src={src} alt="" aria-hidden="true" loading="eager" onError={() => setFalhou(true)} className={className} />;
};

// Cartão pequeno no desenho da referência: borda cinza fina sem sombra, título forte colado no
// topo, legenda cinza menor e a foto grande logo abaixo, ocupando a largura do cartão.
const CartaoPequeno = ({ titulo, legenda, product }: { titulo: string; legenda: string; product: Product }) => (
  <Link
    to={`/dashboard/catalogo/${product.id}`}
    className="flex w-[152px] shrink-0 flex-col overflow-hidden rounded-[16px] border border-[#D5D9D9] bg-white active:scale-[0.98]"
  >
    <div className="px-3.5 pt-3">
      <p className="line-clamp-2 text-[19.5px] font-extrabold leading-[22px] tracking-[-0.05em] text-[#0F1111]">{titulo}</p>
      <p className="mt-1 truncate text-[13.5px] leading-[17px] text-[#565959]">{legenda}</p>
    </div>
    <div className="mt-2 aspect-square w-full px-2.5 pb-2.5">
      <img
        src={product.image_url}
        alt={product.nome}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="h-full w-full scale-[1.06] object-contain mix-blend-multiply"
      />
    </div>
  </Link>
);

const EsqueletoDoInicio = () => (
  <div className="animate-pulse">
    <div className="mobile-hide-scrollbar flex gap-2.5 overflow-hidden px-3 pb-2">
      <div className="h-[414px] w-[258px] shrink-0 rounded-[16px] bg-white/35" />
      <div className="h-[414px] w-[258px] shrink-0 rounded-[16px] bg-white/25" />
    </div>
  </div>
);

/*
  Escala dos cartões grandes e pequenos (19/12/2026). O Início foi montado numa tela de 375×812:
  ali o primeiro banner começa em 115px, a barra de baixo tem 57px e sobram 640px para banners +
  cartões pequenos. Num iPhone com o Safari aberto a altura útil cai para ~670px e os banners de
  414px tomavam a tela inteira ("está gigante"). Agora essa faixa é reduzida por `zoom` na mesma
  proporção da altura que falta: (altura − 172) / 640, entre 0,72 e 1. A busca, as pílulas e a
  grade não mudam (o campo de busca fica em 16px, senão o iPhone dá zoom ao tocar nele).
  A altura vem de `100svh` (com as barras do navegador à mostra), que não muda ao rolar.
*/
const ALTURA_DE_REFERENCIA = 640;
const ACIMA_E_ABAIXO = 172;

function useEscalaDaVitrine() {
  const [escala, setEscala] = useState(1);
  useEffect(() => {
    const sonda = document.createElement("div");
    sonda.style.cssText = "position:fixed;top:0;left:0;width:0;visibility:hidden;pointer-events:none;height:100vh;height:100svh;";
    document.body.appendChild(sonda);
    const medir = () => {
      const altura = sonda.getBoundingClientRect().height || window.innerHeight;
      const proporcao = (altura - ACIMA_E_ABAIXO) / ALTURA_DE_REFERENCIA;
      setEscala(Math.round(Math.min(1, Math.max(0.72, proporcao)) * 1000) / 1000);
    };
    medir();
    window.addEventListener("resize", medir);
    window.addEventListener("orientationchange", medir);
    return () => {
      window.removeEventListener("resize", medir);
      window.removeEventListener("orientationchange", medir);
      sonda.remove();
    };
  }, []);
  return escala;
}

const MobileInicioVitrine = () => {
  const navigate = useNavigate();
  const { favoritedIds, toggleFavorite } = useCatalogFavorites();
  const avaliacoesMl = useAvaliacoesMl();
  const [melhores, setMelhores] = useState<Product[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [busca, setBusca] = useState("");
  const escala = useEscalaDaVitrine();

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    setErro(false);
    buscarMelhores()
      .then((lista) => {
        if (ativo) setMelhores(lista);
      })
      .catch(() => {
        if (ativo) setErro(true);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [tentativa]);

  // Categorias dos próprios mais vendidos, na ordem em que aparecem; cada uma abre o catálogo filtrado.
  const categorias = useMemo(
    () => Array.from(new Set(melhores.map((product) => product.categoria).filter((categoria) => categoria && categoria !== "Produto"))).slice(0, 8),
    [melhores],
  );

  const vitrine = useMemo(() => {
    if (melhores.length < 3) return null;
    const menorPreco = melhores.reduce((menor, atual) => (atual.preco < menor.preco ? atual : menor), melhores[0]);
    const favorito = melhores.find((product) => favoritedIds.includes(product.id));
    const maisEstoque = melhores.reduce(
      (maior, atual) => ((atual.stockQuantity ?? 0) > (maior.stockQuantity ?? 0) ? atual : maior),
      melhores[0],
    );
    return {
      destaques: melhores.slice(0, 2),
      pequenos: [
        { titulo: "Mais vendido", legenda: formatPrice(melhores[0].preco), product: melhores[0] },
        { titulo: "Menor preço", legenda: formatPrice(menorPreco.preco), product: menorPreco },
        favorito
          ? { titulo: "Seus favoritos", legenda: formatPrice(favorito.preco), product: favorito }
          : {
              titulo: "Mais estoque",
              legenda: maisEstoque.stockQuantity ? `${maisEstoque.stockQuantity} em estoque` : formatPrice(maisEstoque.preco),
              product: maisEstoque,
            },
      ],
    };
  }, [melhores, favoritedIds]);

  const abrirCatalogo = (parametros?: Record<string, string>) => {
    const query = parametros ? `?${new URLSearchParams(parametros).toString()}` : "";
    navigate(`/dashboard/catalogo${query}`);
  };

  const pilula = "shrink-0 rounded-[10px] px-3.5 py-[7px] text-[15.5px] font-extrabold tracking-[-0.04em] active:scale-95";

  return (
    // data-velo-flat-buttons: fica fora do relevo global dos botões escuros (index.css), como o catálogo.
    <div data-velo-flat-buttons className="velo-fonte-inter min-h-full bg-white pb-6 text-[#0F1111]">
      {/* Topo azul que se desfaz em branco atrás dos cartões grandes; os pequenos ficam no branco, como na referência. */}
      <div
        style={{
          background:
            "linear-gradient(180deg, #3B76F4 0px, #4C86F6 190px, #86AEF9 350px, #D6E4FD 460px, #FFFFFF 530px)",
        }}
      >
        <header className="sticky top-0 z-30 bg-[#3B76F4]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 px-3 pb-2.5 pt-3">
            <form
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                const termo = busca.trim();
                abrirCatalogo(termo ? { busca: termo } : undefined);
              }}
              className="flex h-[42px] min-w-0 flex-1 items-center rounded-full border-2 border-black/[0.14] bg-white pl-3 pr-3"
            >
              <Search size={21} strokeWidth={2.2} className="pointer-events-none shrink-0 text-[#0F1111]" aria-hidden="true" />
              <input
                type="search"
                enterKeyHint="search"
                value={busca}
                onChange={(event) => setBusca(event.target.value)}
                placeholder="Buscar no catálogo"
                aria-label="Buscar no catálogo"
                className="h-full min-w-0 flex-1 bg-transparent pl-2.5 text-[16px] text-[#0F1111] outline-none placeholder:text-[#565959]"
              />
            </form>
            <button
              type="button"
              onClick={() => abrirCatalogo()}
              aria-label="Ver todos os produtos do catálogo"
              className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-[#EAF1FF] text-[#0F1111] active:scale-95"
            >
              <LayoutGrid size={19} strokeWidth={2} />
            </button>
          </div>
        </header>

        <div className="mobile-hide-scrollbar flex gap-2 overflow-x-auto px-3 pb-3 pt-0.5">
          <button type="button" onClick={() => abrirCatalogo()} className={`${pilula} bg-white text-[#1D4ED8] shadow-[0_1px_2px_rgba(0,0,0,0.12)]`}>
            Todos os produtos
          </button>
          <button type="button" onClick={() => abrirCatalogo({ categoria: "favoritos" })} className={`${pilula} bg-[#166534] text-white`}>
            Favoritos
          </button>
          {categorias.map((categoria) => (
            <button
              key={categoria}
              type="button"
              onClick={() => abrirCatalogo({ categoria })}
              className={`${pilula} bg-[#2563EB] text-white`}
            >
              {categoria}
            </button>
          ))}
        </div>

        <div style={{ zoom: escala }}>
        {carregando ? (
          <EsqueletoDoInicio />
        ) : (
          <>
            <div className="mobile-hide-scrollbar flex snap-x snap-mandatory scroll-px-3 gap-2.5 overflow-x-auto px-3 pb-2">
              {/*
                1. Cartão azul, no desenho da referência: texto em cima e a foto ocupando toda a parte de
                   baixo, com a caixa saindo pela borda. O fundo da foto foi trocado por um azul liso
                   (o mesmo #2563EB do cartão, scratchpad `fundo-liso.cjs`) e completado para cima com
                   ele, então a foto não tem borda: o cartão inteiro é uma cor só. O aviso do plano fica
                   ao lado do botão porque a caixa ocupa o canto de baixo.
              */}
              <section className="relative h-[414px] w-[258px] shrink-0 snap-start overflow-hidden rounded-[16px] bg-[#2563EB] text-white">
                <div className="pointer-events-none absolute inset-x-0 bottom-0">
                  <FotoDoCartao src="/catalogo-mobile/cartao-venda.webp" className="block h-auto w-full" />
                </div>
                <div className="relative z-10 px-3.5 pt-3">
                  <p className="text-[15px] leading-5 text-white">Pronto para anunciar</p>
                  <p className="mt-0.5 text-[26px] font-extrabold leading-[28px] tracking-[-0.055em]">
                    Venda no Mercado Livre sem estoque
                  </p>
                  <div className="mt-2.5 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => abrirCatalogo()}
                      className="inline-flex h-[32px] shrink-0 items-center rounded-full bg-[#FACC15] px-4 text-[15px] font-medium tracking-[-0.01em] text-[#0F1111] active:scale-95"
                    >
                      Ver produtos
                    </button>
                    <p className="text-[11px] leading-[13px] text-white/90">Publicar exige um plano ativo.</p>
                  </div>
                </div>
              </section>

              {/* 2. Cartão verde: os dois mais vendidos em cartões brancos. */}
              {vitrine && (
                <section className="flex h-[414px] w-[258px] shrink-0 snap-start flex-col overflow-hidden rounded-[16px] bg-[#2F4D1C] px-3 pt-3 text-white">
                  <p className="text-[28px] font-extrabold leading-[30px] tracking-[-0.055em]">Destaques</p>
                  <p className="mt-0.5 text-[15px] text-white">Os que mais vendem na Velo</p>
                  <div className="mt-3 flex flex-1 flex-col gap-2.5 pb-3">
                    {vitrine.destaques.map((product) => (
                      <Link
                        key={product.id}
                        to={`/dashboard/catalogo/${product.id}`}
                        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[12px] bg-white p-2 active:scale-[0.98]"
                      >
                        <img src={product.image_url} alt={product.nome} loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-contain" />
                        <span className="velo-catalogo-preco absolute bottom-2 left-2 rounded-full bg-[#0F1111]/80 px-2 py-0.5 text-[12px] font-semibold text-white">
                          {formatPrice(product.preco)}
                        </span>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {/* 3. Cartão areia: leva aos Produtos em alta; foto gerada no mesmo tom do cartão. */}
              <section className="relative flex h-[414px] w-[258px] shrink-0 snap-start flex-col overflow-hidden rounded-[16px] bg-[#E2BC8E] text-[#0F1111]">
                <div className="relative z-10 px-3.5 pt-3">
                  <p className="text-[15px] leading-5 text-[#4A3A22]">O que está saindo mais</p>
                  <p className="mt-0.5 text-[26px] font-extrabold leading-[28px] tracking-[-0.055em]">Produtos em alta</p>
                  <Link
                    to="/dashboard/produtos-em-alta"
                    className="mt-2.5 inline-flex h-[32px] items-center rounded-full bg-[#0F1111] px-4 text-[15px] font-medium tracking-[-0.01em] text-white active:scale-95"
                  >
                    Ver ranking
                  </Link>
                </div>
                <div className="relative -mt-1 min-h-0 flex-1">
                  <FotoDoCartao src="/catalogo-mobile/cartao-em-alta.webp" className="absolute inset-0 h-full w-full object-cover object-[50%_100%]" />
                </div>
              </section>
            </div>

            {vitrine && (
              <div className="mobile-hide-scrollbar flex gap-2 overflow-x-auto px-3 pb-1 pt-3">
                {vitrine.pequenos.map((cartao) => (
                  <CartaoPequeno key={cartao.titulo} {...cartao} />
                ))}
              </div>
            )}
          </>
        )}
        </div>
      </div>

      <section className="px-3 pt-6">
        <div className="mb-3 flex items-end justify-between gap-3">
          <p className="text-[21px] font-extrabold tracking-[-0.045em]" role="heading" aria-level={2}>
            Mais vendidos
          </p>
          <Link to="/dashboard/produtos-em-alta" className="shrink-0 pb-0.5 text-[14px] font-medium text-[#2563EB]">
            Ver ranking
          </Link>
        </div>

        {carregando ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="animate-pulse">
                <div className="aspect-square bg-[#F2F2F7]/60" />
                <div className="mt-2 h-4 w-4/5 rounded-full bg-[#EFEFF4]" />
                <div className="mt-2 h-4 w-1/2 rounded-full bg-[#EFEFF4]" />
              </div>
            ))}
          </div>
        ) : erro ? (
          <div className="flex flex-col items-center py-12 text-center">
            <p className="text-[15px] font-medium">Não consegui carregar os mais vendidos.</p>
            <button type="button" onClick={() => setTentativa((valor) => valor + 1)} className="mt-3 text-[15px] font-semibold text-[#2563EB]">
              Tentar novamente
            </button>
          </div>
        ) : melhores.length === 0 ? (
          <p className="py-10 text-center text-[15px] text-[#565959]">Ainda não há produtos em destaque.</p>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            {melhores.map((product) => (
              <MobileCatalogProductCard
                key={product.id}
                product={{ ...product, avaliacao: avaliacoesMl.get(product.id) ?? null }}
                isFavorited={favoritedIds.includes(product.id)}
                onToggleFavorite={() => toggleFavorite(product.id)}
              />
            ))}
          </div>
        )}

        {/* Botão chapado e discreto, no padrão dos botões do desktop: preto, sem sombra nem brilho. */}
        <button
          type="button"
          onClick={() => abrirCatalogo()}
          className="mt-7 flex h-[48px] w-full items-center justify-center gap-1.5 rounded-full bg-[#18181B] text-[15px] font-medium tracking-[-0.01em] text-white transition-colors active:bg-black"
        >
          Ver todos os produtos
          <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
        </button>
      </section>
    </div>
  );
};

export default MobileInicioVitrine;
