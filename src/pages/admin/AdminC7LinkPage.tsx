import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ImageOff, Link2, Loader2, RefreshCw, Search } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { veloToast } from "@/components/ui/velo-toast";

/**
 * Ligação C7 (rodada C, 18/12/2026): produtos da Velo que GTIN e SKU não
 * ligaram à API da C7. A tela mostra o produto da Velo e os candidatos da API
 * lado a lado (foto, nome, preço, SKU) e grava a ligação com o método "manual"
 * pela função c7-ligacao-admin.
 */

type ApiItem = {
  id: string;
  nome: string;
  sku: string | null;
  gtin: string | null;
  preco: number | null;
  imagem: string | null;
  estoque: number;
  status: string | null;
};
type Candidato = { id: string; foto_bate: "arquivo" | "hash" | null; nome: number; preco_proximo: boolean };
type ProdutoRevisao = {
  external_id: string;
  titulo: string | null;
  imagens: string[];
  custo: number | null;
  estoque: number | null;
  sku: string | null;
  gtin: string | null;
  candidatos: Candidato[];
};
type Lista = {
  ok: boolean;
  api_completa: boolean;
  api_total: number;
  resumo: { em_revisao: number; com_foto_igual: number; api_sem_ligacao: number };
  produtos: ProdutoRevisao[];
  api: ApiItem[];
};
type RespostaLigar = {
  ok?: boolean;
  error?: string;
  variacoes_ligadas?: number;
  custo_em_revisao?: { custo_atual: number; custo_api: number } | null;
};

const CHAVE = ["admin-c7-ligacao"];
const brl = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

async function chamar<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("c7-ligacao-admin", { body });
  if (error) {
    // A função devolve { error } com status 4xx/5xx: mostra a mensagem dela.
    const ctx = (error as { context?: Response }).context;
    const corpo = ctx ? await ctx.json().catch(() => null) as { error?: string } | null : null;
    throw new Error(corpo?.error ?? error.message);
  }
  return data as T;
}

function normalizar(s: string | null | undefined) {
  return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function Foto({ src, alt, tamanho = "h-20 w-20" }: { src: string | null | undefined; alt: string; tamanho?: string }) {
  const [erro, setErro] = useState(false);
  if (!src || erro) {
    return (
      <div className={`${tamanho} flex shrink-0 items-center justify-center rounded-[10px] bg-[#f3eee8] text-[#aaa19b]`}>
        <ImageOff size={18} />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setErro(true)}
      className={`${tamanho} shrink-0 rounded-[10px] border object-cover`}
    />
  );
}

function Selo({ children, tom = "neutro" }: { children: React.ReactNode; tom?: "ok" | "neutro" }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        tom === "ok" ? "bg-[#eaf8f0] text-[#1c9a61]" : "bg-[#f3eee8] text-[#827a75]"
      }`}
    >
      {children}
    </span>
  );
}

function CartaoCandidato({
  api,
  candidato,
  ligando,
  confirmando,
  onLigar,
  onCancelar,
}: {
  api: ApiItem;
  candidato?: Candidato;
  ligando: boolean;
  confirmando: boolean;
  onLigar: () => void;
  onCancelar: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[10px] border p-3">
      <div className="flex gap-3">
        <Foto src={api.imagem} alt={api.nome} tamanho="h-16 w-16" />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[13px] font-medium text-[#1c1918]">{api.nome}</p>
          <p className="mt-1 text-[12px] text-[#827a75]">
            {brl(api.preco)} · estoque {api.estoque}
            {api.status && api.status !== "ATIVO" ? ` · ${api.status.toLowerCase()}` : ""}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-[#aaa19b]">
            SKU {api.sku || "—"}{api.gtin ? ` · GTIN ${api.gtin}` : ""}
          </p>
        </div>
      </div>
      {candidato && (
        <div className="flex flex-wrap gap-1.5">
          {candidato.foto_bate && (
            <Selo tom="ok">
              {/* texto em <span>: a regra do admin tira o fundo de span com só um ícone */}
              <CheckCircle2 size={11} />
              <span>Foto igual</span>
            </Selo>
          )}
          <Selo>Nome {Math.round(candidato.nome * 100)}%</Selo>
          {candidato.preco_proximo && <Selo>Preço perto</Selo>}
        </div>
      )}
      {confirmando ? (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onLigar}
            disabled={ligando}
            className="admin-btn-primary inline-flex flex-1 items-center justify-center disabled:opacity-60"
          >
            {ligando ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}
            {ligando ? "Ligando..." : "Confirmar"}
          </button>
          <button type="button" onClick={onCancelar} disabled={ligando} className="admin-pill px-3">
            Cancelar
          </button>
        </div>
      ) : (
        <button type="button" onClick={onLigar} className="admin-pill inline-flex items-center justify-center">
          <Link2 size={14} /> Ligar
        </button>
      )}
    </div>
  );
}

function CartaoProduto({
  produto,
  apiPorId,
  apiLivres,
  onLigado,
}: {
  produto: ProdutoRevisao;
  apiPorId: Map<string, ApiItem>;
  apiLivres: ApiItem[];
  onLigado: (externalId: string, apiId: string) => void;
}) {
  const [busca, setBusca] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [confirmar, setConfirmar] = useState<string | null>(null);

  const ligar = useMutation({
    mutationFn: (apiId: string) =>
      chamar<RespostaLigar>({ acao: "ligar", external_id: produto.external_id, c7_product_id: apiId }),
    onSuccess: (r, apiId) => {
      const extra = r.custo_em_revisao
        ? ` O custo da C7 (${brl(r.custo_em_revisao.custo_api)}) ficou em revisão por diferença acima de 30%.`
        : "";
      veloToast.success(`Produto ligado.${extra}`);
      onLigado(produto.external_id, apiId);
    },
    onError: (e: Error) => {
      veloToast.error(e.message);
      setConfirmar(null);
    },
  });

  const clicarLigar = (apiId: string) => {
    if (confirmar === apiId) ligar.mutate(apiId);
    else setConfirmar(apiId);
  };

  const candidatos = produto.candidatos
    .map((c) => ({ c, api: apiPorId.get(c.id) }))
    .filter((x): x is { c: Candidato; api: ApiItem } => !!x.api);
  const resultadosBusca = useMemo(() => {
    const termo = normalizar(busca.trim());
    if (termo.length < 2) return [];
    return apiLivres
      .filter((a) => normalizar(a.nome).includes(termo) || normalizar(a.sku).includes(termo) || (a.gtin ?? "").includes(termo))
      .slice(0, 6);
  }, [busca, apiLivres]);

  return (
    <article className="admin-card p-4">
      <div className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
        {/* Produto da Velo */}
        <div className="flex gap-3 xl:flex-col">
          <Foto src={produto.imagens[0]} alt={produto.titulo ?? produto.external_id} tamanho="h-24 w-24 xl:h-[260px] xl:w-[260px]" />
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#aaa19b]">Velo</p>
            <p className="mt-0.5 line-clamp-3 text-[14px] font-semibold text-[#1c1918]">{produto.titulo ?? produto.external_id}</p>
            <p className="mt-1 text-[12px] text-[#827a75]">
              Custo {brl(produto.custo)} · estoque {produto.estoque ?? "—"}
            </p>
            <p className="mt-0.5 break-all font-mono text-[11px] text-[#aaa19b]">
              SKU {produto.sku || "—"}{produto.gtin ? ` · GTIN ${produto.gtin}` : ""}
            </p>
          </div>
        </div>

        {/* Candidatos da API */}
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#aaa19b]">Candidatos na C7</p>
          {candidatos.length === 0 ? (
            <p className="mt-2 text-[13px] text-[#827a75]">Nenhum candidato com foto igual ou nome parecido. Procure abaixo.</p>
          ) : (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {candidatos.map(({ c, api }) => (
                <CartaoCandidato
                  key={c.id}
                  api={api}
                  candidato={c}
                  ligando={ligar.isPending && ligar.variables === c.id}
                  confirmando={confirmar === c.id}
                  onLigar={() => clicarLigar(c.id)}
                  onCancelar={() => setConfirmar(null)}
                />
              ))}
            </div>
          )}

          {buscando ? (
            <div className="mt-3">
              <CampoBusca autoFocus valor={busca} onChange={setBusca} placeholder="Nome, SKU ou GTIN do produto na C7" />
              {busca.trim().length >= 2 && resultadosBusca.length === 0 && (
                <p className="mt-2 text-[12px] text-[#827a75]">Nada encontrado entre os produtos da C7 sem ligação.</p>
              )}
              {resultadosBusca.length > 0 && (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {resultadosBusca.map((api) => (
                    <CartaoCandidato
                      key={api.id}
                      api={api}
                      ligando={ligar.isPending && ligar.variables === api.id}
                      confirmando={confirmar === api.id}
                      onLigar={() => clicarLigar(api.id)}
                      onCancelar={() => setConfirmar(null)}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setBuscando(true)}
              className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#827a75] hover:text-[#1c1918]"
            >
              <Search size={13} /> Procurar outro produto na C7
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

type Filtro = "todos" | "foto" | "sem";

export default function AdminC7LinkPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [texto, setTexto] = useState("");

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: CHAVE,
    queryFn: () => chamar<Lista>({ acao: "listar" }),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  const apiPorId = useMemo(() => new Map((data?.api ?? []).map((a) => [a.id, a])), [data?.api]);

  const visiveis = useMemo(() => {
    const termo = normalizar(texto.trim());
    return (data?.produtos ?? []).filter((p) => {
      if (filtro === "foto" && !p.candidatos.some((c) => c.foto_bate)) return false;
      if (filtro === "sem" && p.candidatos.length > 0) return false;
      if (termo && !normalizar(p.titulo).includes(termo) && !normalizar(p.sku).includes(termo)) return false;
      return true;
    });
  }, [data?.produtos, filtro, texto]);

  // Tira da tela o produto ligado e o produto da C7 que ele usou.
  const aoLigar = (externalId: string, apiId: string) => {
    queryClient.setQueryData<Lista>(CHAVE, (antes) => {
      if (!antes) return antes;
      const produtos = antes.produtos
        .filter((p) => p.external_id !== externalId)
        .map((p) => ({ ...p, candidatos: p.candidatos.filter((c) => c.id !== apiId) }));
      return {
        ...antes,
        produtos,
        api: antes.api.filter((a) => a.id !== apiId),
        resumo: {
          em_revisao: produtos.length,
          com_foto_igual: produtos.filter((p) => p.candidatos.some((c) => c.foto_bate)).length,
          api_sem_ligacao: antes.resumo.api_sem_ligacao - 1,
        },
      };
    });
  };

  const resumo = data?.resumo;
  const filtros: Array<{ id: Filtro; label: string }> = [
    { id: "todos", label: "Todos" },
    { id: "foto", label: "Com foto igual" },
    { id: "sem", label: "Sem candidato" },
  ];

  return (
    <AdminShell
      active="settings"
      userId={user?.id ?? ""}
      title="Ligação C7"
      subtitle="Produtos que o GTIN e o SKU não ligaram à API da C7. Confira foto, nome, preço e SKU e ligue à mão."
      actions={
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="admin-control inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-semibold disabled:opacity-60"
        >
          {isFetching ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
          {isFetching ? "Atualizando..." : "Atualizar"}
        </button>
      }
    >
      <div className="space-y-4">
        <section className="grid grid-cols-3 gap-2 sm:gap-3">
          <Numero label="Em revisão" valor={resumo?.em_revisao} />
          <Numero label="Com foto igual" valor={resumo?.com_foto_igual} />
          <Numero label="Produtos da C7 sem ligação" valor={resumo?.api_sem_ligacao} />
        </section>

        {data && !data.api_completa && (
          <p className="rounded-[10px] bg-[#fcecee] px-3 py-2 text-[12px] text-[#c85c6d]">
            A API da C7 não devolveu a lista inteira agora; alguns candidatos podem faltar. Tente Atualizar em alguns minutos.
          </p>
        )}

        <section className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex gap-1.5 overflow-x-auto">
            {filtros.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltro(f.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                  filtro === f.id ? "bg-[#1c1918] text-white" : "bg-[#f3eee8] text-[#827a75] hover:text-[#1c1918]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="sm:ml-auto sm:w-72">
            <CampoBusca valor={texto} onChange={setTexto} placeholder="Buscar produto da Velo" />
          </div>
        </section>

        {isLoading ? (
          <div className="admin-card flex items-center justify-center gap-2 p-10 text-[13px] text-[#827a75]">
            <Loader2 size={16} className="animate-spin" /> Lendo o catálogo da C7 (pode levar uns segundos)...
          </div>
        ) : error ? (
          <div className="admin-card p-6 text-[13px] text-[#c85c6d]">
            Não deu para carregar: {error instanceof Error ? error.message : String(error)}
          </div>
        ) : visiveis.length === 0 ? (
          <div className="admin-card p-10 text-center text-[13px] text-[#827a75]">
            {(data?.produtos.length ?? 0) === 0 ? "Nenhum produto em revisão. Tudo ligado." : "Nenhum produto neste filtro."}
          </div>
        ) : (
          <div className="space-y-3">
            {visiveis.map((p) => (
              <CartaoProduto key={p.external_id} produto={p} apiPorId={apiPorId} apiLivres={data?.api ?? []} onLigado={aoLigar} />
            ))}
          </div>
        )}
      </div>
    </AdminShell>
  );
}

/** Campo com lupa. O admin-control força o padding com !important, então ele é a moldura e o input fica dentro. */
function CampoBusca({ valor, onChange, placeholder, autoFocus }: { valor: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean }) {
  return (
    <label className="admin-control flex h-9 w-full items-center gap-2">
      <Search size={14} className="shrink-0 text-[#aaa19b]" />
      <input
        autoFocus={autoFocus}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#aaa19b]"
      />
    </label>
  );
}

function Numero({ label, valor }: { label: string; valor: number | undefined }) {
  return (
    <div className="admin-card p-3 sm:p-4">
      <p className="text-[11px] leading-tight text-[#827a75] sm:text-[12px]">{label}</p>
      <p className="mt-1 text-xl font-semibold text-[#1c1918] sm:text-2xl">{valor ?? "—"}</p>
    </div>
  );
}
