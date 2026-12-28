import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Lock,
  Search,
  X,
} from "lucide-react";
import { getActiveStore } from "@/components/dashboard/FirstStoreOnboarding";
import { useAuth } from "@/contexts/AuthContext";
import { usePlan } from "@/hooks/usePlan";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import { supabase } from "@/integrations/supabase/client";
import { veloToast } from "@/components/ui/velo-toast";
import type { ExampleProduct } from "@/types/onboarding";
import { isAdminEmail } from "@/lib/adminAccess";
import MascoteVelo from "@/components/MascoteVelo";
import {
  BabyBottleIcon,
  Camera01Icon,
  Car01Icon,
  Dumbbell01Icon,
  FirstAidKitIcon,
  GameController01Icon,
  GridViewIcon,
  HeadphonesIcon,
  Home01Icon,
  Idea01Icon,
  KitchenUtensilsIcon,
  LaptopIcon,
  PartyIcon,
  Bone01Icon,
  PencilIcon,
  PerfumeIcon,
  Plug01Icon,
  PuzzleIcon,
  Shield01Icon,
  SmartPhone01Icon,
  SmartWatch01Icon,
  Tv01Icon,
  TShirtIcon,
  Wrench01Icon,
} from "hugeicons-react";
import { CATEGORIAS_VELO, type CategoriaVelo } from "../../../supabase/functions/_shared/categoriasVelo";

type Period = "today" | "week" | "month";
type SortBy = "score" | "demand" | "margin" | "rating" | "recent" | "price_asc" | "price_desc";

type TrendingProductsRpcArgs = {
  niche: string | null;
  period: Period;
  sort_by: SortBy;
  page: number;
  page_size: number;
};

type TrendingProduct = {
  id: string;
  title: string;
  image: string | null;
  images: unknown;
  category: string | null;
  brand: string | null;
  suggested_price: number | null;
  cost_price: number | null;
  original_price: number | null;
  margin_percent: number | null;
  rating: number | null;
  orders_count: number | null;
  stock_quantity: number | null;
  scraped_at: string | null;
  demand_score: number | null;
  margin_score: number | null;
  ease_score: number | null;
  viral_score: number | null;
  score: number | null;
  velo_orders_count?: number | null;
  velo_units_sold?: number | null;
  velo_revenue?: number | null;
  velo_publications_count?: number | null;
  velo_recent_orders?: number | null;
  external_sales?: number | null;
  total_count: number | null;
};

type TrendingProductsRpcClient = {
  rpc: (
    fn: "get_trending_products",
    args: TrendingProductsRpcArgs,
  ) => Promise<{ data: TrendingProduct[] | null; error: { message?: string } | null }>;
};

const PAGE_SIZE = 20;
const FALLBACK_IMG = "/placeholder.svg";

const sortOptions: Array<{ label: string; value: SortBy }> = [
  { label: "Mais vendidos", value: "demand" },
  { label: "Ranking Velo", value: "score" },
  { label: "Maior margem", value: "margin" },
  { label: "Melhor avaliação", value: "rating" },
  { label: "Mais recente", value: "recent" },
  { label: "Menor preço", value: "price_asc" },
  { label: "Maior preço", value: "price_desc" },
];

// Ícone de cada aba de categoria (Hugeicons, o mesmo pacote da sidebar). "Todos" usa a grade.
const ICONE_DA_CATEGORIA: Record<CategoriaVelo, typeof GridViewIcon> = {
  "Casa e Organização": Home01Icon,
  "Cozinha": KitchenUtensilsIcon,
  "Iluminação": Idea01Icon,
  "Elétrica": Plug01Icon,
  "Ferramentas": Wrench01Icon,
  "Áudio": HeadphonesIcon,
  "Celulares e Tablets": SmartPhone01Icon,
  "Informática": LaptopIcon,
  "Games": GameController01Icon,
  "TV e Vídeo": Tv01Icon,
  "Foto e Criação de Conteúdo": Camera01Icon,
  "Segurança": Shield01Icon,
  "Relógios e Smartwatches": SmartWatch01Icon,
  "Beleza e Cuidados Pessoais": PerfumeIcon,
  "Saúde e Bem-estar": FirstAidKitIcon,
  "Bebês": BabyBottleIcon,
  "Brinquedos e Jogos": PuzzleIcon,
  "Automotivo e Motos": Car01Icon,
  "Esporte e Lazer": Dumbbell01Icon,
  "Papelaria e Escritório": PencilIcon,
  "Festas e Decoração": PartyIcon,
  "Moda e Acessórios": TShirtIcon,
  "Pet": Bone01Icon,
};

/*
  "Mais vendidos" em ordem de venda real (29/11/2026, pedido do dono): quem mais
  faturou na Velo primeiro, decrescendo, depois unidades vendidas e, só para
  desempatar quem ainda não vendeu, a estimativa do ranking do ML. A ordem da RPC
  para 'demand' ainda põe a estimativa na frente, então a página busca a lista
  inteira do nicho (lotes de 100, o limite da RPC), ordena aqui e pagina em memória.
*/
const LOTE_DA_RPC = 100;

const chamarRpcDeTendencias = (args: TrendingProductsRpcArgs) =>
  (supabase as unknown as TrendingProductsRpcClient).rpc("get_trending_products", args);

const ordenarPorVendaReal = (lista: TrendingProduct[]) =>
  [...lista].sort(
    (a, b) =>
      Number(b.velo_revenue ?? 0) - Number(a.velo_revenue ?? 0) ||
      Number(b.velo_units_sold ?? 0) - Number(a.velo_units_sold ?? 0) ||
      Number(b.external_sales ?? 0) - Number(a.external_sales ?? 0),
  );

const buscarMaisVendidosReais = async (niche: string | null) => {
  const argumentos = (pagina: number): TrendingProductsRpcArgs => ({
    niche,
    period: "week",
    sort_by: "demand",
    page: pagina,
    page_size: LOTE_DA_RPC,
  });
  const primeira = await chamarRpcDeTendencias(argumentos(1));
  if (primeira.error) throw primeira.error;
  const lista = [...(primeira.data ?? [])];
  const total = Number(lista[0]?.total_count ?? lista.length);
  const paginas = Math.ceil(total / LOTE_DA_RPC);
  const resto = await Promise.all(
    Array.from({ length: Math.max(0, paginas - 1) }, (_, i) => chamarRpcDeTendencias(argumentos(i + 2))),
  );
  for (const resposta of resto) {
    if (resposta.error) throw resposta.error;
    lista.push(...(resposta.data ?? []));
  }
  return ordenarPorVendaReal(lista);
};

const formatBRL = (value: number | null | undefined) =>
  Number(value ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatNumber = (value: number | null | undefined) =>
  Number(value ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 0 });

const getImageFromPayload = (images: unknown): string | null => {
  if (Array.isArray(images)) {
    const first = images.find((item): item is string => typeof item === "string" && item.trim().length > 0);
    return first ?? null;
  }

  if (typeof images === "string") {
    const trimmed = images.trim();
    if (!trimmed) return null;

    try {
      const parsed = JSON.parse(trimmed);
      return getImageFromPayload(parsed);
    } catch {
      return trimmed;
    }
  }

  return null;
};

const getProductImage = (product: TrendingProduct) =>
  product.image || getImageFromPayload(product.images) || FALLBACK_IMG;

const toOnboardingProduct = (product: TrendingProduct): ExampleProduct => ({
  id: product.id,
  title: product.title,
  price: Number(product.cost_price ?? product.suggested_price ?? product.original_price ?? 0),
  imageUrl: getProductImage(product),
});

const primeFirstStoreOnboarding = (product: TrendingProduct) => {
  const flowProduct = toOnboardingProduct(product);

  try {
    sessionStorage.setItem("velo-example-product", JSON.stringify(flowProduct));
    sessionStorage.setItem("velo-example-products", JSON.stringify([flowProduct]));
    sessionStorage.setItem("velo-store-language", "Português (Brasil)");
    sessionStorage.setItem("velo-customer-persona", "Comprador Prático");
    sessionStorage.setItem("velo-sales-angle", "Uma Escolha Inteligente");
  } catch {
    // O fluxo também recebe o produto por state; storage é continuidade entre reloads.
  }

  return flowProduct;
};

const TrendingProductsPage = () => {
  const navigate = useNavigate();
  const upgradeModal = useUpgradeModal();
  const { user, role } = useAuth();
  const [products, setProducts] = useState<TrendingProduct[]>([]);
  const [niche, setNiche] = useState<string | null>(null);
  const period: Period = "week";
  const [searchQuery, setSearchQuery] = useState("");
  const [appliedSearchQuery, setAppliedSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("demand");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const metadataRole =
    (user?.app_metadata?.role as string | undefined) ??
    (user?.user_metadata?.role as string | undefined);
  const isAdmin = role === "admin" || metadataRole === "admin" || isAdminEmail(user?.email);
  const { plan: currentPlan } = usePlan();
  // Mesma regra de "plano gratuito" usada em StoreProjectsPage: gratis/go ficam
  // bloqueados, admin nunca é bloqueado.
  const isFreePlan = !isAdmin && (currentPlan === "gratis" || currentPlan === "go");

  const normalizedSearchQuery = appliedSearchQuery.trim().toLocaleLowerCase("pt-BR");
  const visibleProducts = useMemo(() => {
    if (!normalizedSearchQuery) return products;

    return products.filter((product) =>
      [product.title, product.category, product.brand]
        .filter((value): value is string => typeof value === "string")
        .some((value) => value.toLocaleLowerCase("pt-BR").includes(normalizedSearchQuery)),
    );
  }, [normalizedSearchQuery, products]);
  const totalCount = products[0]?.total_count ?? products.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  // Lista inteira de "Mais vendidos" por nicho, para trocar de página sem buscar de novo.
  const cacheMaisVendidos = useRef(new Map<string, TrendingProduct[]>());

  const carregarPagina = useCallback(
    async (forcar = false): Promise<TrendingProduct[]> => {
      if (sortBy === "demand") {
        const chave = niche ?? "";
        let lista = forcar ? undefined : cacheMaisVendidos.current.get(chave);
        if (!lista) {
          lista = await buscarMaisVendidosReais(niche);
          cacheMaisVendidos.current.set(chave, lista);
        }
        return lista.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
      }
      const { data, error: rpcError } = await chamarRpcDeTendencias({
        niche,
        period,
        sort_by: sortBy,
        page,
        page_size: PAGE_SIZE,
      });
      if (rpcError) throw rpcError;
      return data ?? [];
    },
    [niche, page, sortBy],
  );

  useEffect(() => {
    let mounted = true;
    setError(null);
    setLoading(true);
    carregarPagina()
      .then((lista) => {
        if (!mounted) return;
        setProducts(lista);
        setLoading(false);
      })
      .catch((falha: { message?: string }) => {
        if (!mounted) return;
        setProducts([]);
        setError(falha?.message || "Não foi possível carregar os produtos em alta.");
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [carregarPagina]);

  const resetPage = () => setPage(1);

  const applySearch = () => {
    setAppliedSearchQuery(searchQuery.trim());
    setPage(1);
  };

  const refresh = async () => {
    setError(null);
    try {
      setProducts(await carregarPagina(true));
      veloToast.success("Ranking atualizado.");
    } catch (falha) {
      setError((falha as { message?: string })?.message || "Não foi possível atualizar o ranking.");
      veloToast.error("Não foi possível atualizar Produtos em Alta.");
    }
  };

  const goToOnboardingWithProduct = (product: TrendingProduct) => {
    const flowProduct = primeFirstStoreOnboarding(product);
    navigate("/onboarding/preparando-produto", { state: { product: flowProduct, products: [flowProduct] } });
  };

  const handleCreateStore = (product: TrendingProduct) => {
    const activeStore = getActiveStore();
    if (activeStore) {
      navigate("/minha-loja/editor");
      return;
    }

    goToOnboardingWithProduct(product);
  };

  // Posição real do produto no ranking (página atual + ordem que a RPC devolveu).
  const posicaoNoRanking = (product: TrendingProduct) => (page - 1) * PAGE_SIZE + products.indexOf(product) + 1;

  /*
    Selo pequeno acima da foto (como o "BEST SELLER" da referência). Só no 1º lugar
    da página 1 (29/11/2026: o dono achou repetitivo em 3 cards; "Vendendo na Velo"
    também saiu, a linha verde de vendas já diz isso). "Mais vendido" exige venda real.
  */
  const seloDoProduto = (product: TrendingProduct) => {
    if (page !== 1 || posicaoNoRanking(product) !== 1) return null;
    if (sortBy === "demand" && Number(product.velo_units_sold ?? 0) > 0) return "Mais vendido";
    if (sortBy === "margin") return "Maior margem";
    return null;
  };

  const ordenacaoAtual = sortOptions.find((item) => item.value === sortBy)?.label ?? "Mais vendidos";

  const trocarCategoria = (valor: string | null) => {
    if (valor === niche) return;
    setNiche(valor);
    setPage(1);
  };

  // Clicar no produto abre a mesma ficha do Catálogo (29/11/2026, pedido do dono); a seta de
  // lá volta para cá. No plano gratis/go o produto fica oculto, então abre o modal de planos.
  const abrirProduto = (product: TrendingProduct) =>
    isFreePlan ? acaoBloqueada() : navigate(`/dashboard/catalogo/${product.id}`);

  const acaoBloqueada = () => upgradeModal.open({ origin: "produtos_em_alta" });

  return (
    <div className="-m-5 min-h-[calc(100%+2.5rem)] bg-white text-[#111111] sm:-m-6 sm:min-h-[calc(100%+3rem)] lg:-m-7 lg:min-h-[calc(100%+3.5rem)]">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col px-5 pb-14 pt-4 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <header className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/dashboard"))}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#101114] transition hover:bg-black/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/35"
              aria-label="Voltar"
            >
              <ArrowLeft size={20} strokeWidth={2.1} aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-[22px] font-semibold tracking-[-0.04em] text-[#101114]">Produtos em alta</h1>
              <p className="mt-0.5 hidden truncate text-[13px] text-[#8A8A8F] sm:block">
                Ordenados por demanda, margem e atividade recente.
              </p>
            </div>
          </header>
          <form
            className="relative flex w-full items-center sm:w-auto sm:shrink-0"
            onSubmit={(event) => {
              event.preventDefault();
              applySearch();
            }}
          >
            <Search size={14} strokeWidth={1.7} className="pointer-events-none absolute left-3.5 text-[#9A9AA0]" />
            <input
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                if (!event.target.value.trim()) setAppliedSearchQuery("");
              }}
              aria-label="Buscar produtos"
              placeholder="Buscar produtos"
              className="h-9 w-full rounded-full bg-[#F4F4F4] pl-9 pr-8 text-[13px] text-[#111111] outline-none transition placeholder:text-[#9A9AA0] focus:bg-[#EFEFEF] sm:w-[220px] lg:w-[260px]"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setAppliedSearchQuery("");
                }}
                className="absolute right-3 text-[#9A9AA0] hover:text-[#111111]"
                aria-label="Limpar busca"
              >
                <X size={13} strokeWidth={1.8} />
              </button>
            ) : null}
          </form>
        </div>

        {isFreePlan ? (
          <div className="mt-5 flex items-center gap-3 rounded-[12px] bg-[#FFF7ED] px-4 py-3 text-[12.5px] font-medium text-[#9A5B13]">
            <Lock size={15} strokeWidth={1.8} className="shrink-0 text-[#C77923]" />
            <p>
              Nome, imagens e link de origem ficam ocultos no seu plano.{" "}
              <button
                type="button"
                onClick={acaoBloqueada}
                className="font-semibold underline underline-offset-2 hover:text-[#7A4610]"
              >
                Escolha um plano para ver tudo
              </button>
            </p>
          </div>
        ) : null}

        {/* Abas de categoria (rolam de lado) + ordenação, no estilo da vitrine de referência */}
        <div className="mt-7 flex items-end justify-between gap-6 border-b border-black/[0.07]">
          <nav
            aria-label="Categorias"
            className="-mb-px flex min-w-0 flex-1 gap-6 overflow-x-auto pr-10 [mask-image:linear-gradient(to_right,#000_calc(100%-48px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {[{ label: "Todos", value: null as string | null }, ...CATEGORIAS_VELO.map((nome) => ({ label: nome as string, value: nome as string | null }))].map(
              (aba) => {
                const ativa = niche === aba.value;
                const Icone = ICONE_DA_CATEGORIA[aba.value as CategoriaVelo] ?? GridViewIcon;
                return (
                  <button
                    key={aba.label}
                    type="button"
                    onClick={() => trocarCategoria(aba.value)}
                    aria-pressed={ativa}
                    className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b pb-3 text-[13.5px] tracking-[-0.01em] transition ${
                      ativa ? "border-[#111111] font-medium text-[#111111]" : "border-transparent text-[#8A8A8F] hover:text-[#111111]"
                    }`}
                  >
                    <Icone size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
                    {aba.label}
                    {ativa && !loading && !error ? (
                      <span className="-ml-0.5 text-[12px] font-normal tabular-nums text-[#A1A1A6]">{formatNumber(totalCount)}</span>
                    ) : null}
                  </button>
                );
              },
            )}
          </nav>

          <div className="flex shrink-0 items-center gap-5 pb-2.5">
            <label className="relative flex h-7 cursor-pointer items-center gap-1.5 text-[13.5px] font-medium tracking-[-0.01em] text-[#111111]">
              <span className="hidden font-normal text-[#8A8A8F] sm:inline">Ordenar por</span>
              <span>{ordenacaoAtual}</span>
              <ArrowUpDown size={14} strokeWidth={1.7} aria-hidden="true" />
              <select
                value={sortBy}
                onChange={(event) => {
                  setSortBy(event.target.value as SortBy);
                  resetPage();
                }}
                aria-label="Ordenar produtos"
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                {sortOptions.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <section className="pt-8">
          {loading ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-5 lg:grid-cols-3" aria-busy="true" aria-label="Carregando produtos">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index}>
                  <div className="mb-2 h-4" />
                  <div className="aspect-square animate-pulse bg-[#F4F4F4]" />
                  <div className="mt-3 h-3 w-3/4 animate-pulse rounded-full bg-[#F1F1F1]" />
                  <div className="mt-2 h-3 w-1/3 animate-pulse rounded-full bg-[#F4F4F4]" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center px-6 text-center">
              <h3 className="text-[16px] font-semibold tracking-[-0.02em]">Não foi possível carregar</h3>
              <p className="mt-2 max-w-[420px] text-[13px] leading-6 text-[#8A8A8F]">{error}</p>
              <button
                type="button"
                onClick={refresh}
                className="mt-5 text-[13px] font-medium underline underline-offset-4"
              >
                Tentar novamente
              </button>
            </div>
          ) : visibleProducts.length === 0 ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center px-6 text-center">
              <MascoteVelo pose="apontando" altura={80} />
              <h3 className="mt-4 text-[16px] font-semibold tracking-[-0.02em]">
                {appliedSearchQuery ? "Nenhum produto encontrado para a busca" : "Nenhum produto nesta categoria"}
              </h3>
              <p className="mt-2 max-w-[420px] text-[13px] leading-6 text-[#8A8A8F]">
                Tente outro termo, outra categoria ou outra ordenação.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-5 lg:grid-cols-3">
              {visibleProducts.map((product) => {
                const veloSales = Number(product.velo_units_sold ?? 0);
                const veloRevenue = Number(product.velo_revenue ?? 0);
                const price = Number(product.suggested_price ?? product.original_price ?? product.cost_price ?? 0);
                const selo = seloDoProduto(product);
                const posicao = posicaoNoRanking(product);

                return (
                  <article key={product.id} className="group min-w-0">
                    <div className="mb-2 flex h-4 items-center justify-between gap-2 text-[12px] tracking-[-0.01em]">
                      <span className="truncate font-medium text-[#111111]">{selo}</span>
                      <span className="shrink-0 tabular-nums text-[#A1A1A6]">{posicao}º</span>
                    </div>

                    {/*
                      Hover (29/11/2026, pedido do dono: nada de botão, só uma animação limpa).
                      O fundo escurece um tom e a foto aproxima e sobe um pouco, devagar.
                      (A troca pela segunda foto foi testada e descartada: no catálogo ela
                      quase sempre repete a capa.) As ações ficam no detalhe, que abre ao
                      clicar. Com "reduzir movimento", nada se mexe.
                    */}
                    <button
                      type="button"
                      onClick={() => abrirProduto(product)}
                      className="relative block aspect-square w-full overflow-hidden bg-[#F4F4F4] transition-colors duration-700 ease-out group-hover:bg-[#EDEDED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#111111]/30"
                      aria-label={isFreePlan ? "Ver detalhes do produto" : `Ver detalhes de ${product.title}`}
                    >
                      <img
                        src={getProductImage(product)}
                        alt=""
                        loading="lazy"
                        className={`absolute inset-0 h-full w-full object-contain p-[13%] mix-blend-multiply transition-transform will-change-transform motion-reduce:transition-none ${
                          isFreePlan
                            ? "scale-110 blur-[12px]"
                            : "group-hover:-translate-y-[2%] group-hover:scale-[1.07] motion-reduce:group-hover:translate-y-0 motion-reduce:group-hover:scale-100"
                        }`}
                        style={{ transitionDuration: "900ms", transitionTimingFunction: "cubic-bezier(.2,.7,.2,1)" }}
                      />
                      {isFreePlan ? (
                        <span className="absolute inset-0 flex items-center justify-center">
                          <Lock size={18} strokeWidth={1.8} className="text-[#111111]" />
                        </span>
                      ) : null}
                    </button>

                    {/*
                      Nome, preço e o que o produto já vendeu de verdade na Velo (pedidos
                      não cancelados nem reembolsados, da tabela orders, via RPC). A
                      estimativa "~N vendas no Mercado Livre" e a nota com estrela saíram
                      do card em 29/11/2026: eram calculadas, não vinham de venda real.
                    */}
                    <button
                      type="button"
                      onClick={() => abrirProduto(product)}
                      className={`mt-3 line-clamp-2 block w-full text-left text-[12.5px] font-medium uppercase leading-[1.4] tracking-[0.03em] text-[#111111] ${
                        isFreePlan ? "select-none blur-[5px]" : "hover:underline hover:underline-offset-4"
                      }`}
                    >
                      {product.title}
                    </button>
                    <p className="mt-1.5 text-[13px] font-medium tabular-nums text-[#111111]">{formatBRL(price)}</p>
                    {veloSales > 0 ? (
                      <p className="mt-1 truncate text-[12px] tabular-nums text-[#6F6F75]">
                        <span className="font-medium text-[#16A34A]">{formatBRL(veloRevenue)}</span> vendidos na Velo
                        <span className="text-[#A1A1A6]"> · {formatNumber(veloSales)} {veloSales === 1 ? "unidade" : "unidades"}</span>
                      </p>
                    ) : (
                      <p className="mt-1 truncate text-[12px] text-[#A1A1A6]">Ainda sem vendas na Velo</p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {!loading && !error && totalPages > 1 ? (
          <Paginacao pagina={page} total={totalPages} onTrocar={(proxima) => setPage(proxima)} />
        ) : null}
      </div>

    </div>
  );
};

/** Paginação simples da vitrine: 1 2 3 … 31, com a página atual sublinhada. */
const Paginacao = ({ pagina, total, onTrocar }: { pagina: number; total: number; onTrocar: (pagina: number) => void }) => {
  const paginas = new Set<number>([1, total, pagina - 1, pagina, pagina + 1]);
  if (pagina <= 3) [2, 3, 4].forEach((n) => paginas.add(n));
  if (pagina >= total - 2) [total - 3, total - 2, total - 1].forEach((n) => paginas.add(n));
  const lista = [...paginas].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);

  const trocar = (proxima: number) => {
    onTrocar(proxima);
    window.scrollTo({ top: 0 });
    document.querySelector("main")?.scrollTo({ top: 0 });
  };

  return (
    <nav aria-label="Páginas" className="mt-14 flex items-center justify-center gap-1 text-[13px] font-medium tabular-nums">
      <button
        type="button"
        onClick={() => trocar(pagina - 1)}
        disabled={pagina <= 1}
        className="flex h-8 w-8 items-center justify-center text-[#111111] transition hover:opacity-60 disabled:opacity-25"
        aria-label="Página anterior"
      >
        <ArrowLeft size={14} strokeWidth={1.7} />
      </button>
      {lista.map((numero, index) => (
        <Fragment key={numero}>
          {index > 0 && numero - lista[index - 1] > 1 ? <span className="px-1 text-[#B0B0B5]">…</span> : null}
          <button
            type="button"
            onClick={() => trocar(numero)}
            aria-current={numero === pagina ? "page" : undefined}
            className={`min-w-8 px-1.5 py-1 underline-offset-[5px] transition ${
              numero === pagina ? "text-[#111111] underline decoration-1" : "text-[#9A9AA0] hover:text-[#111111]"
            }`}
          >
            {numero}
          </button>
        </Fragment>
      ))}
      <button
        type="button"
        onClick={() => trocar(pagina + 1)}
        disabled={pagina >= total}
        className="flex h-8 w-8 items-center justify-center text-[#111111] transition hover:opacity-60 disabled:opacity-25"
        aria-label="Próxima página"
      >
        <ArrowRight size={14} strokeWidth={1.7} />
      </button>
    </nav>
  );
};

export default TrendingProductsPage;
