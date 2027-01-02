import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ListFilter,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Search,
  Store,
  Trash2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import DashboardPageShell from "@/components/dashboard/DashboardPageShell";
import { veloToast } from "@/components/ui/velo-toast";
import { RostoDoTilo } from "@/components/tilo/RostoDoTilo";
import { produtoPelaApi, useAcessoC7 } from "@/components/dashboard/compraC7/compraC7";
import { avisoDoAnuncio } from "@/lib/avisoDoAnuncio";
import AtivarMercadoEnviosModal from "@/components/dashboard/AtivarMercadoEnviosModal";

/*
  Publicações (29/11/2026, pedido do dono: "como a imagem 2, mais clean"): modelo
  "All Product List". Cabeçalho com busca, Ordenar, filtro de status com o total e
  "Nova publicação"; faixa "Resumo das publicações" que recolhe; lista em linhas
  (foto, nome + Mercado Livre/MLB, margem com medidor, preço, status e ações) e
  paginação Anterior / Página X de Y / Próxima. Tudo vem de `user_publications`
  (preço e custo reais): o medidor é a margem do próprio anúncio, nada inventado.
*/

// ─── Tipos ────────────────────────────────────────────────────────────────────
type Publication = {
  id: string;
  ml_item_id: string | null;
  permalink: string | null;
  title: string;
  price: number | null;
  cost_price: number | null;
  thumbnail: string | null;
  status: string;
  user_id: string;
  published_at: string | null;
  created_at: string;
  catalog_product_id: string | null;
  cj_product_url: string | null;
  supplier_url: string | null;
  /** catalog_products.c7_link_status do produto: "ligado" = comprado pela API da C7. */
  c7_link_status: string | null;
  c7_preco_revisao: unknown;
  paused_reason?: string | null;
  preco_recusado_custo?: number | null;
  preco_sugerido?: number | null;
  sem_mercado_envios_em?: string | null;
};

type TabFilter = "all" | "active" | "draft" | "archived";
type Ordem = "recentes" | "margem" | "preco" | "nome";

const POR_PAGINA = 10;
const ARQUIVADOS = ["paused", "closed", "inactive", "under_review", "archived_duplicate"];

const FILTROS: { key: TabFilter; label: string }[] = [
  { key: "all", label: "Todas" },
  { key: "active", label: "Ativas" },
  { key: "draft", label: "Rascunhos" },
  { key: "archived", label: "Arquivadas" },
];

const ORDENS: { key: Ordem; label: string }[] = [
  { key: "recentes", label: "Mais recentes" },
  { key: "margem", label: "Maior margem" },
  { key: "preco", label: "Maior preço" },
  { key: "nome", label: "Nome (A–Z)" },
];

const STATUS: Record<string, { label: string; cor: string; ponto: string }> = {
  active: { label: "Ativo", cor: "text-[#15803D]", ponto: "bg-[#22C55E]" },
  pending: { label: "Rascunho", cor: "text-[#52525B]", ponto: "bg-[#A1A1AA]" },
  paused: { label: "Pausado", cor: "text-[#B45309]", ponto: "bg-[#F59E0B]" },
  under_review: { label: "Em revisão", cor: "text-[#1D4ED8]", ponto: "bg-[#3B82F6]" },
  inactive: { label: "Inativo", cor: "text-[#71717A]", ponto: "bg-[#A1A1AA]" },
  closed: { label: "Encerrado", cor: "text-[#B91C1C]", ponto: "bg-[#EF4444]" },
  archived_duplicate: { label: "Duplicado", cor: "text-[#71717A]", ponto: "bg-[#A1A1AA]" },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
const formatBRL = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

const normalizeExternalUrl = (value: string | null | undefined) => {
  const url = value?.trim();
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return null;
  return `https://${url}`;
};

const openExternal = (url: string | null, missingMessage: string) => {
  if (!url) {
    veloToast.info(missingMessage);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
};

const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

// Margem real do anúncio: (preço − custo) / preço. Sem preço ou custo, não há margem.
const margemDe = (pub: Publication) => {
  const preco = Number(pub.price ?? 0);
  const custo = Number(pub.cost_price ?? 0);
  if (preco <= 0 || custo <= 0) return null;
  return { lucro: preco - custo, percentual: ((preco - custo) / preco) * 100 };
};

const nivelDaMargem = (percentual: number | null) => {
  if (percentual === null) return { rotulo: "Sem custo", cor: "#D4D4D8" };
  if (percentual >= 40) return { rotulo: "Ótima", cor: "#16A34A" };
  if (percentual >= 20) return { rotulo: "Boa", cor: "#22C55E" };
  if (percentual > 0) return { rotulo: "Baixa", cor: "#F59E0B" };
  return { rotulo: "Negativa", cor: "#EF4444" };
};

// Medidor em meia-lua com tracinhos, como o "Performance" da referência. Cheio em 60%.
const Medidor = ({ percentual, tamanho = 64 }: { percentual: number | null; tamanho?: number }) => {
  const TRACOS = 22;
  const nivel = nivelDaMargem(percentual);
  const acesos = percentual === null ? 0 : Math.round(Math.min(Math.max(percentual, 0) / 60, 1) * TRACOS);
  const raio = 26;
  const centro = { x: 32, y: 31 };
  return (
    <svg aria-hidden="true" viewBox="0 0 64 34" width={tamanho} height={(tamanho * 34) / 64} className="shrink-0">
      {Array.from({ length: TRACOS }).map((_, i) => {
        const angulo = Math.PI - (i / (TRACOS - 1)) * Math.PI;
        const cos = Math.cos(angulo);
        const sen = Math.sin(angulo);
        return (
          <line
            key={i}
            x1={centro.x + cos * (raio - 7)}
            y1={centro.y - sen * (raio - 7)}
            x2={centro.x + cos * raio}
            y2={centro.y - sen * raio}
            stroke={i < acesos ? nivel.cor : "#E4E4E7"}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
};

// Fecha um menu ao clicar fora dele.
const useFecharAoClicarFora = <T extends HTMLElement = HTMLDivElement>(aberto: boolean, fechar: () => void) => {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!aberto) return;
    const aoClicar = (evento: PointerEvent) => {
      if (ref.current && !ref.current.contains(evento.target as Node)) fechar();
    };
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") fechar();
    };
    document.addEventListener("pointerdown", aoClicar);
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("pointerdown", aoClicar);
      document.removeEventListener("keydown", aoTeclar);
    };
  }, [aberto, fechar]);
  return ref;
};

// Foto do anúncio; se o link não carregar, mostra o ícone no lugar da imagem quebrada.
const FotoDoAnuncio = ({ src, tamanhoIcone, className }: { src: string | null; tamanhoIcone: number; className: string }) => {
  const [falhou, setFalhou] = useState(false);
  if (!src || falhou) return <Package size={tamanhoIcone} strokeWidth={1.6} className="text-[#A1A1AA]" />;
  return <img src={src} alt="" className={className} loading="lazy" referrerPolicy="no-referrer" onError={() => setFalhou(true)} />;
};

const Divisor = () => <span aria-hidden="true" className="hidden h-8 w-px shrink-0 bg-[#E4E4E7] lg:block" />;

// ─── Página ───────────────────────────────────────────────────────────────────
const PublicationsPage = () => {
  const { user } = useAuth();
  // Compra pela API liberada: produto ligado à C7 não mostra mais "Ver no fornecedor".
  const apiLiberada = useAcessoC7(user?.id).data?.liberado === true;
  const navigate = useNavigate();
  // Vem da notificação e do e-mail: ?ativar-envio=MLB… abre o passo a passo do Mercado Envios.
  const [params, setParams] = useSearchParams();
  const [ativarEnvio, setAtivarEnvio] = useState(() => params.has("ativar-envio"));
  useEffect(() => { if (params.has("ativar-envio")) setAtivarEnvio(true); }, [params]);
  const fecharAtivarEnvio = useCallback(() => {
    setAtivarEnvio(false);
    setParams((p) => { const q = new URLSearchParams(p); q.delete("ativar-envio"); return q; }, { replace: true });
  }, [setParams]);
  const [tab, setTab] = useState<TabFilter>("all");
  const [ordem, setOrdem] = useState<Ordem>("recentes");
  const [searchQuery, setSearchQuery] = useState("");
  const [pagina, setPagina] = useState(1);
  const [resumoAberto, setResumoAberto] = useState(true);
  const [menuFiltro, setMenuFiltro] = useState(false);
  const [menuOrdem, setMenuOrdem] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openActionId, setOpenActionId] = useState<string | null>(null);

  const filtroRef = useFecharAoClicarFora(menuFiltro, () => setMenuFiltro(false));
  const ordemRef = useFecharAoClicarFora(menuOrdem, () => setMenuOrdem(false));
  const acoesRef = useFecharAoClicarFora<HTMLUListElement>(openActionId !== null, () => setOpenActionId(null));

  // ── Consulta ───────────────────────────────────────────────────────────────
  const { data: publications, isLoading, refetch } = useQuery({
    queryKey: ["user-publications", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_publications")
        .select("*")
        .eq("user_id", user!.id)
        .order("published_at", { ascending: false });
      if (error) throw error;

      const rows = (data ?? []) as Omit<Publication, "supplier_url" | "c7_link_status" | "c7_preco_revisao">[];
      const catalogIds = Array.from(new Set(rows.map((row) => row.catalog_product_id).filter((value): value is string => Boolean(value))));
      const supplierMap = new Map<string, string | null>();
      const ligacaoMap = new Map<string, { c7_link_status: string | null; c7_preco_revisao: unknown }>();

      const uuidIds = catalogIds.filter(isUuid);
      if (uuidIds.length > 0) {
        const { data: products } = await supabase
          .from("catalog_products")
          .select("id,external_id,product_url,c7_link_status,c7_preco_revisao")
          .in("id", uuidIds);
        (products ?? []).forEach((product) => {
          supplierMap.set(product.id, product.product_url ?? null);
          supplierMap.set(product.external_id, product.product_url ?? null);
          ligacaoMap.set(product.id, { c7_link_status: product.c7_link_status ?? null, c7_preco_revisao: product.c7_preco_revisao });
          ligacaoMap.set(product.external_id, { c7_link_status: product.c7_link_status ?? null, c7_preco_revisao: product.c7_preco_revisao });
        });
      }

      if (catalogIds.length > 0) {
        const { data: productsByExternalId } = await supabase
          .from("catalog_products")
          .select("id,external_id,product_url,c7_link_status,c7_preco_revisao")
          .in("external_id", catalogIds);
        (productsByExternalId ?? []).forEach((product) => {
          supplierMap.set(product.id, product.product_url ?? null);
          supplierMap.set(product.external_id, product.product_url ?? null);
          ligacaoMap.set(product.id, { c7_link_status: product.c7_link_status ?? null, c7_preco_revisao: product.c7_preco_revisao });
          ligacaoMap.set(product.external_id, { c7_link_status: product.c7_link_status ?? null, c7_preco_revisao: product.c7_preco_revisao });
        });
      }

      return rows.map((row) => ({
        ...row,
        supplier_url: row.catalog_product_id ? supplierMap.get(row.catalog_product_id) ?? row.cj_product_url ?? null : row.cj_product_url ?? null,
        c7_link_status: (row.catalog_product_id && ligacaoMap.get(row.catalog_product_id)?.c7_link_status) || null,
        c7_preco_revisao: (row.catalog_product_id && ligacaoMap.get(row.catalog_product_id)?.c7_preco_revisao) || null,
      })) as Publication[];
    },
  });

  const handleDeletePublication = async (pub: Publication) => {
    if (!user?.id || deletingId) return;
    const confirmed = window.confirm(`Excluir "${pub.title}" da sua lista de publicações?`);
    if (!confirmed) return;

    setDeletingId(pub.id);
    const { error } = await supabase.from("user_publications").delete().eq("id", pub.id).eq("user_id", user.id);
    setDeletingId(null);

    if (error) {
      veloToast.error("Não foi possível excluir a publicação.");
      return;
    }

    veloToast.success("Publicação excluída.");
    void refetch();
  };

  const all = useMemo(() => publications ?? [], [publications]);
  const contagem: Record<TabFilter, number> = {
    all: all.length,
    active: all.filter((p) => p.status === "active").length,
    draft: all.filter((p) => p.status === "pending").length,
    archived: all.filter((p) => ARQUIVADOS.includes(p.status)).length,
  };

  // ── Resumo (dados reais) ───────────────────────────────────────────────────
  const resumo = useMemo(() => {
    const comMargem = all
      .map((pub) => ({ pub, margem: margemDe(pub) }))
      .filter((item): item is { pub: Publication; margem: { lucro: number; percentual: number } } => item.margem !== null);
    const media = comMargem.length
      ? comMargem.reduce((soma, item) => soma + item.margem.percentual, 0) / comMargem.length
      : null;
    const melhor = comMargem.reduce<(typeof comMargem)[number] | null>(
      (atual, item) => (!atual || item.margem.lucro > atual.margem.lucro ? item : atual),
      null,
    );
    return {
      media,
      melhor,
      emRevisao: all.filter((p) => p.status === "under_review").length,
    };
  }, [all]);

  // ── Filtro, ordem e página ─────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const busca = searchQuery.trim().toLowerCase();
    const lista = all.filter((p) => {
      if (tab === "active" && p.status !== "active") return false;
      if (tab === "draft" && p.status !== "pending") return false;
      if (tab === "archived" && !ARQUIVADOS.includes(p.status)) return false;
      if (busca && !p.title.toLowerCase().includes(busca)) return false;
      return true;
    });
    if (ordem === "margem") return [...lista].sort((a, b) => (margemDe(b)?.percentual ?? -Infinity) - (margemDe(a)?.percentual ?? -Infinity));
    if (ordem === "preco") return [...lista].sort((a, b) => Number(b.price ?? 0) - Number(a.price ?? 0));
    if (ordem === "nome") return [...lista].sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
    return lista;
  }, [all, tab, ordem, searchQuery]);

  const totalPaginas = Math.max(1, Math.ceil(filtered.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtered.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);

  useEffect(() => {
    setPagina(1);
  }, [tab, ordem, searchQuery]);

  const trocarPagina = (nova: number) => {
    setPagina(nova);
    document.querySelector("main")?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  };

  const filtroAtual = FILTROS.find((f) => f.key === tab) ?? FILTROS[0];
  const ordemAtual = ORDENS.find((o) => o.key === ordem) ?? ORDENS[0];

  const botaoCinza =
    "inline-flex h-10 shrink-0 items-center gap-2 rounded-[10px] bg-[#F4F4F5] px-3.5 text-[14px] text-[#18181B] transition-colors hover:bg-[#EDEDEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/35";
  const menuCaixa =
    "absolute right-0 top-[calc(100%+6px)] z-30 w-[200px] rounded-[12px] border border-[#E4E4E7] bg-white p-1 shadow-[0_12px_32px_rgba(17,17,20,0.10)]";
  const menuItem =
    "flex h-9 w-full items-center justify-between rounded-[8px] px-2.5 text-left text-[14px] text-[#18181B] transition-colors hover:bg-[#F4F4F5]";

  return (
    <DashboardPageShell title="Publicações" bare>
      <section className="overflow-visible rounded-[16px] border border-[#EDEDEF] bg-white">
        {/* Barra do topo: busca, Ordenar, filtro com total e Nova publicação. */}
        <div className="flex flex-wrap items-center gap-2 p-3 sm:p-4" data-dashboard-tour="publicacoes-filtros">
          <label className="relative min-w-[160px] flex-1">
            <span className="sr-only">Buscar publicação</span>
            <Search size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A1A1AA]" />
            <input
              type="text"
              placeholder="Buscar publicação"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 w-full rounded-[10px] border border-[#E4E4E7] bg-white pl-10 pr-3 text-[14px] text-[#18181B] outline-none transition-colors placeholder:text-[#A1A1AA] hover:border-[#D4D4D8] focus:border-[#2563EB]/50 focus:ring-2 focus:ring-[#2563EB]/15"
            />
          </label>

          <div ref={ordemRef} className="relative">
            <button type="button" aria-haspopup="menu" aria-expanded={menuOrdem} onClick={() => setMenuOrdem((v) => !v)} className={botaoCinza}>
              <ListFilter size={16} strokeWidth={1.8} aria-hidden="true" />
              <span className="hidden sm:inline">Ordenar:</span>
              <span className="font-medium">{ordemAtual.label}</span>
            </button>
            {menuOrdem ? (
              <div role="menu" className={menuCaixa}>
                {ORDENS.map((o) => (
                  <button
                    key={o.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={ordem === o.key}
                    onClick={() => {
                      setOrdem(o.key);
                      setMenuOrdem(false);
                    }}
                    className={menuItem}
                  >
                    {o.label}
                    {ordem === o.key ? <Check size={15} strokeWidth={2} className="text-[#2563EB]" /> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div ref={filtroRef} className="relative">
            <button type="button" aria-haspopup="menu" aria-expanded={menuFiltro} onClick={() => setMenuFiltro((v) => !v)} className={botaoCinza}>
              <Store size={16} strokeWidth={1.8} aria-hidden="true" />
              <span>{filtroAtual.label}</span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[12px] font-medium tabular-nums text-[#52525B]">{contagem[tab]}</span>
              <ChevronDown size={15} strokeWidth={1.8} aria-hidden="true" className="text-[#71717A]" />
            </button>
            {menuFiltro ? (
              <div role="menu" className={menuCaixa}>
                {FILTROS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={tab === f.key}
                    onClick={() => {
                      setTab(f.key);
                      setMenuFiltro(false);
                    }}
                    className={menuItem}
                  >
                    <span className="flex items-center gap-2">
                      {f.label}
                      <span className="text-[12.5px] tabular-nums text-[#A1A1AA]">{contagem[f.key]}</span>
                    </span>
                    {tab === f.key ? <Check size={15} strokeWidth={2} className="text-[#2563EB]" /> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => navigate("/dashboard/catalogo")}
            // Azul da marca em classes nomeadas (blue-600/700 = #2563EB/#1D4ED8): com
            // "bg-[#0…]"/"bg-[#1…]" a regra global de botão escuro do index.css pegaria
            // e poria relevo e sombra no texto.
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[10px] bg-blue-600 pl-3 pr-4 text-[14px] font-medium tracking-[-0.01em] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(30,58,138,0.25)] transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/35 focus-visible:ring-offset-2 active:scale-[0.985]"
          >
            <Plus size={17} strokeWidth={2} aria-hidden="true" />
            Nova publicação
          </button>
        </div>

        {/* Resumo das publicações (o "Product Statistic" da referência), com números reais. */}
        <div className="border-y border-[#EDEDEF] bg-[#FAFAFA] px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setResumoAberto((v) => !v)}
            aria-expanded={resumoAberto}
            className="flex h-14 w-full items-center justify-between text-left text-[16px] text-[#18181B]"
          >
            Resumo das publicações
            {resumoAberto ? (
              <ChevronUp size={18} strokeWidth={1.8} className="text-[#52525B]" aria-hidden="true" />
            ) : (
              <ChevronDown size={18} strokeWidth={1.8} className="text-[#52525B]" aria-hidden="true" />
            )}
          </button>
          {resumoAberto ? (
            <div className="grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[#EDEDEF] py-5 lg:flex lg:items-center lg:justify-between lg:gap-6">
              <div className="min-w-0">
                <p className="text-[13.5px] text-[#71717A]">Publicações ativas</p>
                <p className="mt-1.5 text-[22px] font-medium tabular-nums tracking-[-0.02em] text-[#18181B]">
                  {contagem.active} <span className="text-[13px] font-normal text-[#52525B]">de {contagem.all}</span>
                </p>
              </div>
              <Divisor />
              <div className="min-w-0">
                <p className="text-[13.5px] text-[#71717A]">Maior lucro por venda</p>
                {resumo.melhor ? (
                  <p className="mt-1.5 flex min-w-0 items-center gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-[6px] bg-white">
                      <FotoDoAnuncio src={resumo.melhor.pub.thumbnail} tamanhoIcone={14} className="h-full w-full object-contain mix-blend-multiply" />
                    </span>
                    <span className="truncate text-[18px] font-medium tracking-[-0.02em] text-[#18181B]" title={resumo.melhor.pub.title}>
                      {formatBRL(resumo.melhor.margem.lucro)}
                    </span>
                  </p>
                ) : (
                  <p className="mt-1.5 text-[18px] text-[#A1A1AA]">—</p>
                )}
              </div>
              <Divisor />
              <div className="min-w-0">
                <p className="text-[13.5px] text-[#71717A]">Margem média</p>
                <p className="mt-1 flex items-center gap-2.5">
                  <Medidor percentual={resumo.media} tamanho={44} />
                  <span className="text-[22px] font-medium tabular-nums tracking-[-0.02em] text-[#18181B]">
                    {resumo.media === null ? "—" : `${Math.round(resumo.media)}%`}
                  </span>
                </p>
              </div>
              <Divisor />
              <div className="min-w-0">
                <p className="text-[13.5px] text-[#71717A]">Em revisão</p>
                <p className="mt-1.5 text-[22px] font-medium tabular-nums tracking-[-0.02em] text-[#18181B]">
                  {resumo.emRevisao} <span className="text-[13px] font-normal text-[#52525B]">anúncios</span>
                </p>
              </div>
              <Divisor />
              <div className="min-w-0">
                <p className="text-[13.5px] text-[#71717A]">Arquivadas</p>
                <p className="mt-1.5 text-[22px] font-medium tabular-nums tracking-[-0.02em] text-[#18181B]">
                  {contagem.archived} <span className="text-[13px] font-normal text-[#52525B]">anúncios</span>
                </p>
              </div>
            </div>
          ) : null}
        </div>

        {/* Lista */}
        {isLoading ? (
          <ul className="divide-y divide-[#F1F1F3] px-4 sm:px-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <li key={i} className="flex animate-pulse items-center gap-4 py-4">
                <span className="h-16 w-16 rounded-[12px] bg-[#F4F4F5]" />
                <span className="flex-1">
                  <span className="block h-4 w-1/3 rounded-full bg-[#F4F4F5]" />
                  <span className="mt-2 block h-3 w-1/5 rounded-full bg-[#F4F4F5]" />
                </span>
              </li>
            ))}
          </ul>
        ) : filtered.length === 0 ? (
          <div className="flex min-h-56 flex-col items-center justify-center p-6 text-center">
            <RostoDoTilo expressao="ouvindo" largura={72} className="text-[#2563EB]" />
            <p className="mt-3 text-[15px] font-medium text-[#18181B]">Nenhuma publicação encontrada</p>
            <p className="mt-1 text-[13.5px] text-[#71717A]">Ajuste os filtros ou publique um produto pelo Catálogo Velo.</p>
          </div>
        ) : (
          <ul ref={acoesRef} className="divide-y divide-[#F1F1F3] px-4 sm:px-6">
            {visiveis.map((pub, index) => {
              const status = STATUS[pub.status || "pending"] ?? STATUS.pending;
              const margem = margemDe(pub);
              const nivel = nivelDaMargem(margem?.percentual ?? null);
              const preco = Number(pub.price ?? 0);
              const custo = Number(pub.cost_price ?? 0);
              const mlHref = normalizeExternalUrl(pub.permalink);
              const supplierUrl = normalizeExternalUrl(pub.supplier_url ?? pub.cj_product_url);
              const semLinkDoFornecedor = produtoPelaApi(apiLiberada, pub.c7_link_status, pub.c7_preco_revisao);
              const deleting = deletingId === pub.id;
              const abrir = () => navigate(`/dashboard/publicacoes/${pub.id}`);
              const aviso = avisoDoAnuncio(pub);

              return (
                <li
                  key={pub.id}
                  data-dashboard-tour={index === 0 ? "publicacoes-card" : undefined}
                  className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-x-4 py-4 md:grid-cols-[64px_minmax(0,1fr)_auto_auto] min-[1180px]:grid-cols-[64px_minmax(0,1.5fr)_minmax(0,1.35fr)_minmax(0,0.9fr)_minmax(0,0.75fr)_auto]"
                >
                  {/* Foto */}
                  <button
                    type="button"
                    onClick={abrir}
                    aria-label={`Abrir publicação ${pub.title}`}
                    className="grid h-16 w-16 place-items-center overflow-hidden rounded-[12px] bg-[#F4F4F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/35"
                  >
                    <FotoDoAnuncio key={pub.thumbnail ?? pub.id} src={pub.thumbnail} tamanhoIcone={20} className="h-full w-full object-contain p-1.5 mix-blend-multiply" />
                  </button>

                  {/* Nome */}
                  <div className="min-w-0">
                    <button type="button" onClick={abrir} className="block max-w-full truncate text-left text-[15px] text-[#18181B] hover:text-[#2563EB]" title={pub.title}>
                      {pub.title}
                    </button>
                    <p className="mt-1 truncate text-[13.5px] text-[#A1A1AA]">
                      Mercado Livre{pub.ml_item_id ? <span className="text-[#71717A]"> · {pub.ml_item_id}</span> : null}
                    </p>
                    {aviso && (
                      <button type="button" onClick={aviso.ativarEnvio ? () => setAtivarEnvio(true) : abrir} className="mt-1 block max-w-full text-left text-[13px] font-medium leading-[17px] text-[#B45309] hover:underline">
                        {aviso.curto}
                      </button>
                    )}
                    {/* Em telas menores, preço e status vão embaixo do nome. */}
                    <p className="mt-1 flex items-center gap-2 text-[13px] min-[1180px]:hidden">
                      <span className="font-medium text-[#18181B]">{formatBRL(preco)}</span>
                      <span className={`inline-flex items-center gap-1.5 ${status.cor}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${status.ponto}`} />
                        {status.label}
                      </span>
                    </p>
                  </div>

                  {/* Margem resumida (telas médias): medidor e percentual. */}
                  <div className="hidden items-center gap-2 md:flex min-[1180px]:hidden" title={`Margem ${nivel.rotulo}`}>
                    <Medidor percentual={margem?.percentual ?? null} tamanho={48} />
                    <span className="w-10 text-[14px] tabular-nums text-[#3F3F46]">{margem ? `${Math.round(margem.percentual)}%` : "—"}</span>
                  </div>

                  {/* Margem com medidor */}
                  <div className="hidden min-w-0 items-center justify-between gap-3 border-l border-[#EDEDEF] pl-5 min-[1180px]:flex">
                    <div className="min-w-0">
                      <p className="whitespace-nowrap text-[14px] text-[#18181B]">
                        Margem <span className="text-[#A1A1AA]">{nivel.rotulo}</span>
                      </p>
                      <p className="mt-1 flex items-center gap-1.5 whitespace-nowrap text-[14px] tabular-nums text-[#3F3F46]">
                        {margem ? (
                          <>
                            <span>{Math.round(margem.percentual)}%</span>
                            <span aria-hidden="true" className="text-[#D4D4D8]">·</span>
                            <span>{formatBRL(margem.lucro)}</span>
                          </>
                        ) : (
                          <span className="text-[#A1A1AA]">—</span>
                        )}
                      </p>
                    </div>
                    <Medidor percentual={margem?.percentual ?? null} />
                  </div>

                  {/* Preço */}
                  <div className="hidden min-w-0 border-l border-[#EDEDEF] pl-5 text-center min-[1180px]:block">
                    <p className="whitespace-nowrap text-[14px] text-[#18181B]">
                      Preço {custo > 0 ? <span className="text-[#A1A1AA]">custo {formatBRL(custo)}</span> : null}
                    </p>
                    <p className="mt-1 whitespace-nowrap text-[14px] tabular-nums text-[#3F3F46]">{formatBRL(preco)}</p>
                  </div>

                  {/* Status */}
                  <div className="hidden min-w-0 border-l border-[#EDEDEF] pl-5 text-center min-[1180px]:block">
                    <p className="text-[14px] text-[#18181B]">Status</p>
                    <p className={`mt-1 inline-flex items-center gap-1.5 whitespace-nowrap text-[14px] ${status.cor}`}>
                      <span className={`h-2 w-2 rounded-full ${status.ponto}`} />
                      {status.label}
                    </p>
                  </div>

                  {/* Ações */}
                  <div className="relative flex items-center gap-1 min-[1180px]:border-l min-[1180px]:border-[#EDEDEF] min-[1180px]:pl-4">
                    <button
                      type="button"
                      onClick={abrir}
                      aria-label="Editar publicação"
                      title="Editar"
                      className="hidden h-9 w-9 place-items-center rounded-[8px] text-[#3F3F46] transition-colors hover:bg-[#F4F4F5] hover:text-[#18181B] sm:grid"
                    >
                      <Pencil size={17} strokeWidth={1.6} />
                    </button>
                    <button
                      type="button"
                      onClick={() => openExternal(mlHref, "O anúncio do Mercado Livre ainda não possui link disponível.")}
                      aria-label="Abrir anúncio no Mercado Livre"
                      title="Ver no Mercado Livre"
                      className="hidden h-9 w-9 place-items-center rounded-[8px] text-[#3F3F46] transition-colors hover:bg-[#F4F4F5] hover:text-[#18181B] sm:grid"
                    >
                      <ExternalLink size={17} strokeWidth={1.6} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpenActionId((atual) => (atual === pub.id ? null : pub.id))}
                      aria-label="Mais ações"
                      aria-haspopup="menu"
                      aria-expanded={openActionId === pub.id}
                      className="grid h-9 w-9 place-items-center rounded-[8px] text-[#3F3F46] transition-colors hover:bg-[#F4F4F5] hover:text-[#18181B]"
                    >
                      <MoreHorizontal size={18} strokeWidth={1.8} />
                    </button>
                    {openActionId === pub.id ? (
                      <div role="menu" className="absolute right-0 top-11 z-30 w-[210px] rounded-[12px] border border-[#E4E4E7] bg-white p-1 shadow-[0_12px_32px_rgba(17,17,20,0.10)]">
                        <button type="button" role="menuitem" onClick={() => { setOpenActionId(null); abrir(); }} className={menuItem}>
                          <span className="flex items-center gap-2"><Pencil size={15} strokeWidth={1.7} />Editar</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => { setOpenActionId(null); openExternal(mlHref, "O anúncio do Mercado Livre ainda não possui link disponível."); }}
                          className={menuItem}
                        >
                          <span className="flex items-center gap-2"><ExternalLink size={15} strokeWidth={1.7} />Ver no Mercado Livre</span>
                        </button>
                        {semLinkDoFornecedor ? null : (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => { setOpenActionId(null); openExternal(supplierUrl, "Este produto ainda não possui link de fornecedor."); }}
                            className={menuItem}
                          >
                            <span className="flex items-center gap-2"><ArrowUpRight size={15} strokeWidth={1.7} />Ver no fornecedor</span>
                          </button>
                        )}
                        <div className="my-1 h-px bg-[#F1F1F3]" />
                        <button
                          type="button"
                          role="menuitem"
                          disabled={deleting}
                          onClick={() => { setOpenActionId(null); void handleDeletePublication(pub); }}
                          className="flex h-9 w-full items-center gap-2 rounded-[8px] px-2.5 text-left text-[14px] text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] disabled:cursor-wait disabled:opacity-60"
                        >
                          <Trash2 size={15} strokeWidth={1.7} />
                          {deleting ? "Excluindo…" : "Excluir"}
                        </button>
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Paginação */}
        {!isLoading && filtered.length > 0 ? (
          <div className="flex items-center justify-between border-t border-[#EDEDEF] px-4 py-3 sm:px-6">
            <button
              type="button"
              disabled={paginaAtual <= 1}
              onClick={() => trocarPagina(paginaAtual - 1)}
              className="h-9 rounded-[10px] border border-[#E4E4E7] bg-white px-4 text-[14px] text-[#18181B] transition-colors hover:bg-[#F4F4F5] disabled:cursor-default disabled:opacity-40 disabled:hover:bg-white"
            >
              Anterior
            </button>
            <p className="text-[14px] tabular-nums text-[#3F3F46]">
              Página {paginaAtual} de {totalPaginas}
            </p>
            <button
              type="button"
              disabled={paginaAtual >= totalPaginas}
              onClick={() => trocarPagina(paginaAtual + 1)}
              className="h-9 rounded-[10px] border border-[#E4E4E7] bg-white px-4 text-[14px] text-[#18181B] transition-colors hover:bg-[#F4F4F5] disabled:cursor-default disabled:opacity-40 disabled:hover:bg-white"
            >
              Próxima
            </button>
          </div>
        ) : null}
      </section>
      <AtivarMercadoEnviosModal open={ativarEnvio} onClose={fecharAtivarEnvio} />
    </DashboardPageShell>
  );
};

export default PublicationsPage;
