import { useMemo, useState } from "react";
import { useAdminAba } from "@/lib/adminAbas";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ImageOff, Layers, Link2, Loader2, RefreshCw, Search, Unlink } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { veloToast } from "@/components/ui/velo-toast";

/**
 * Ligação C7 (rodada C, 18/12/2026): produtos da Velo que GTIN e SKU não
 * ligaram à API da C7. A tela mostra o produto da Velo e os candidatos da API
 * lado a lado (foto, nome, preço, SKU) e grava a ligação com o método "manual"
 * pela função c7-ligacao-admin.
 *
 * Ligação por variação (18/12/2026): produto com variações reais pode ligar
 * cada variação a um produto (ou opção) diferente da C7; variação sem par fica
 * com estoque 0. Ligados podem ser desligados (voltam para revisão).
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
  livre: boolean;
  opcoes: Array<{ id: string; nome: string }>;
};
type ItemVariacao = {
  indice: number;
  nome: string;
  valor: string;
  estoque: number | null;
  ligado_a: string | null;
  opcao_ligada: string | null;
  sugerido: string | null;
  opcao_sugerida: string | null;
  candidatos: string[];
};
type Variacoes = { status: string; motivo: string | null; familia: string[]; itens: ItemVariacao[] };
type Candidato = { id: string; foto_bate: "arquivo" | "hash" | null; nome: number; preco_proximo: boolean };
type ProdutoRevisao = {
  external_id: string;
  titulo: string | null;
  imagens: string[];
  custo: number | null;
  estoque: number | null;
  sku: string | null;
  gtin: string | null;
  metodo?: string | null;
  candidatos?: Candidato[];
  variacoes?: Variacoes | null;
  ligado_a?: string[];
};
type Lista = {
  ok: boolean;
  api_completa: boolean;
  api_total: number;
  resumo: { em_revisao: number; com_foto_igual: number; api_sem_ligacao: number; por_variacao_para_escolher: number };
  produtos: ProdutoRevisao[];
  por_variacao: ProdutoRevisao[];
  api: ApiItem[];
};
type ListaLigados = { ok: boolean; produtos: ProdutoRevisao[]; api: ApiItem[] };
type Comparacao = {
  variacao: string | null;
  custo_velo: number | null;
  c7_product_id: string | null;
  opcao: string | null;
  preco_c7: number | null;
  estoque_c7: number | null;
  diferenca_pct: number | null;
};
type Sugestao = {
  indice: number;
  valor: string;
  tipo: "manter" | "trocar" | "sortida" | "sem_par" | "escolher";
  certeza: "alta" | "media" | "baixa" | null;
  c7_product_id: string | null;
  c7_variation_id: string | null;
  motivo: string;
};
type ProdutoParaConferir = ProdutoRevisao & {
  /** Uma por variação, na mesma ordem de `comparacao`. null/ausente = sem sugestão. */
  sugestoes?: { itens: Sugestao[]; vistas: string; da_para_aplicar: boolean } | null;
  /** Aumento acima de 60%; null = está aqui só pelas variações no mesmo item. */
  revisao: { custo_atual: number | null; custo_api: number | null; diferenca_pct: number | null; variacao?: string | null; detectado_em: string | null } | null;
  /** Retrato da ligação que o admin está vendo; volta igual ao confirmar. */
  variacoes_vistas: string | null;
  comparacao: Comparacao[];
  leitura: "variacoes_batem" | "um_para_varias" | "preco_longe" | null;
  anuncios: { total: number; sem_variacao: number };
};
type ListaConferir = { ok: boolean; api_completa: boolean; produtos: ProdutoParaConferir[]; api: ApiItem[] };
type RespostaLigar = {
  ok?: boolean;
  error?: string;
  variacoes_ligadas?: number;
  custo_em_revisao?: { custo_atual: number; custo_api: number } | null;
  sem_par?: string[];
  preco_em_revisao?: boolean;
};

const CERTEZAS = { alta: "certeza alta", media: "certeza média", baixa: "certeza baixa" } as const;

const METODOS: Record<string, string> = {
  gtin: "GTIN", gtin_sku: "GTIN + SKU", sku: "SKU", manual: "ligação à mão", foto: "foto", variacao: "variação", id: "id",
};
const MOTIVOS: Record<string, string> = {
  produto_api_em_duas_variacoes: "Um produto da C7 serve a duas variações",
  variacao_com_varios_candidatos: "Variação com mais de um candidato",
  variacao_sem_candidato: "Variação sem produto na C7",
  sem_familia: "Nenhum produto parecido na C7",
};

const LEITURAS: Record<string, string> = {
  variacoes_batem: "Cada variação está perto do preço do seu par na C7. Este aviso sai sozinho na próxima sincronização completa.",
  um_para_varias: "Mais de uma variação da Velo está no mesmo item da C7: qualquer uma vendida compra a mesma coisa.",
  preco_longe: "O preço da C7 está bem acima do custo da Velo. Confira foto e nome.",
};

const CHAVE = ["admin-c7-ligacao"];
const CHAVE_CONFERIR = ["admin-c7-conferir"];
const pct = (v: number | null) => (v === null ? "" : `${v > 0 ? "+" : ""}${Math.round(v)}%`);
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

  const [porVariacao, setPorVariacao] = useState(false);
  const candidatos = (produto.candidatos ?? [])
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

          {produto.variacoes && (
            porVariacao ? (
              <div className="mt-4 border-t pt-4">
                <PainelVariacoes
                  produto={produto}
                  variacoes={produto.variacoes}
                  apiPorId={apiPorId}
                  apiLivres={apiLivres}
                  onFeito={() => onLigado(produto.external_id, "")}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setPorVariacao(true)}
                className="mt-3 ml-0 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#827a75] hover:text-[#1c1918] sm:ml-4"
              >
                <Layers size={13} /> Ligar por variação ({produto.variacoes.itens.length} variações)
                {produto.variacoes.status === "ligaria" ? " · sugestão pronta" : ""}
              </button>
            )
          )}
        </div>
      </div>
    </article>
  );
}

/** Valor do seletor: "produto|opção" (opção vazia = produto inteiro); "" = sem par. */
const chaveEscolha = (id: string | null, opcao: string | null) => (id ? `${id}|${opcao ?? ""}` : "");

function PainelVariacoes({
  produto,
  variacoes,
  apiPorId,
  apiLivres,
  onFeito,
}: {
  produto: ProdutoRevisao;
  variacoes: Variacoes;
  apiPorId: Map<string, ApiItem>;
  apiLivres: ApiItem[];
  onFeito: () => void;
}) {
  const inicial = () => Object.fromEntries(variacoes.itens.map((i) => [
    i.indice,
    i.ligado_a ? chaveEscolha(i.ligado_a, i.opcao_ligada) : chaveEscolha(i.sugerido, i.opcao_sugerida),
  ]));
  const [escolha, setEscolha] = useState<Record<number, string>>(inicial);
  const [extras, setExtras] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [confirmando, setConfirmando] = useState(false);

  // Produtos que entram nos seletores: candidatos, família, os já ligados e os achados na busca.
  const ids = useMemo(() => {
    const s = new Set<string>();
    for (const i of variacoes.itens) {
      i.candidatos.forEach((c) => s.add(c));
      if (i.ligado_a) s.add(i.ligado_a);
      if (i.sugerido) s.add(i.sugerido);
    }
    variacoes.familia.forEach((f) => s.add(f));
    (produto.ligado_a ?? []).forEach((f) => s.add(f));
    extras.forEach((e) => s.add(e));
    return [...s].filter((id) => apiPorId.has(id));
  }, [variacoes, produto.ligado_a, extras, apiPorId]);

  const opcoes = useMemo(() => ids.flatMap((id) => {
    const a = apiPorId.get(id)!;
    const base = [{ valor: chaveEscolha(id, null), rotulo: `${a.nome} · ${brl(a.preco)} · est. ${a.estoque}` }];
    return [...base, ...a.opcoes.map((o) => ({ valor: chaveEscolha(id, o.id), rotulo: `${a.nome} → ${o.nome}` }))];
  }), [ids, apiPorId]);

  const resultados = useMemo(() => {
    const termo = normalizar(busca.trim());
    if (termo.length < 2) return [];
    return apiLivres.filter((a) => !ids.includes(a.id) && (normalizar(a.nome).includes(termo) || normalizar(a.sku).includes(termo))).slice(0, 5);
  }, [busca, apiLivres, ids]);

  const escolhas = variacoes.itens
    .map((i) => ({ i, v: escolha[i.indice] ?? "" }))
    .filter(({ v }) => v)
    .map(({ i, v }) => {
      const [pid, opcao] = v.split("|");
      return { indice: i.indice, c7_product_id: pid, c7_variation_id: opcao || null };
    });
  const semPar = variacoes.itens.length - escolhas.length;
  const repetido = new Set(escolhas.map((e) => `${e.c7_product_id}|${e.c7_variation_id ?? ""}`)).size !== escolhas.length;

  const ligar = useMutation({
    mutationFn: () => chamar<RespostaLigar>({ acao: "ligar_variacoes", external_id: produto.external_id, escolhas }),
    onSuccess: (r) => {
      const extra = r.sem_par && r.sem_par.length > 0 ? ` Sem par na C7 (estoque 0): ${r.sem_par.join(", ")}.` : "";
      veloToast.success(`Ligado por variação.${extra}`);
      onFeito();
    },
    onError: (e: Error) => {
      veloToast.error(e.message);
      setConfirmando(false);
    },
  });

  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#aaa19b]">Ligação por variação</p>
      {variacoes.motivo && (
        <p className="mt-1 text-[12px] text-[#827a75]">{MOTIVOS[variacoes.motivo] ?? variacoes.motivo}. Escolha o produto da C7 de cada variação.</p>
      )}
      <div className="mt-2 space-y-2">
        {variacoes.itens.map((i) => {
          const v = escolha[i.indice] ?? "";
          return (
            <div key={i.indice} className="grid gap-1.5 sm:grid-cols-[150px_minmax(0,1fr)] sm:items-center">
              <p className="text-[13px] font-medium text-[#1c1918]">
                <span className="text-[#aaa19b]">{i.nome}:</span> {i.valor}
              </p>
              <select
                value={v}
                onChange={(e) => { setEscolha((a) => ({ ...a, [i.indice]: e.target.value })); setConfirmando(false); }}
                className="admin-control h-9 w-full min-w-0 text-[13px]"
              >
                <option value="">Sem par na C7 (estoque 0)</option>
                {opcoes.map((o) => (
                  <option key={o.valor} value={o.valor}>{o.rotulo}</option>
                ))}
              </select>
            </div>
          );
        })}
      </div>

      <div className="mt-3">
        <CampoBusca valor={busca} onChange={setBusca} placeholder="Adicionar outro produto da C7 às opções" />
        {resultados.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {resultados.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => { setExtras((x) => [...x, a.id]); setBusca(""); }}
                className="admin-pill max-w-full truncate px-3 text-[12px]"
              >
                + {a.nome}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {confirmando ? (
          <>
            <button
              type="button"
              onClick={() => ligar.mutate()}
              disabled={ligar.isPending}
              className="admin-btn-primary inline-flex items-center justify-center disabled:opacity-60"
            >
              {ligar.isPending ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}
              {ligar.isPending ? "Ligando..." : "Confirmar"}
            </button>
            <button type="button" onClick={() => setConfirmando(false)} disabled={ligar.isPending} className="admin-pill px-3">
              Cancelar
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmando(true)}
            disabled={escolhas.length === 0 || repetido}
            className="admin-pill inline-flex items-center justify-center disabled:opacity-50"
          >
            <Layers size={14} /> Ligar por variação
          </button>
        )}
        <p className="text-[12px] text-[#827a75]">
          {repetido
            ? "O mesmo produto da C7 está em duas variações."
            : semPar > 0
            ? `${semPar} sem par na C7: fica${semPar > 1 ? "m" : ""} com estoque 0.`
            : "Todas as variações com par."}
        </p>
      </div>
    </div>
  );
}

function BotaoDesligar({ externalId, onFeito }: { externalId: string; onFeito: () => void }) {
  const [confirmando, setConfirmando] = useState(false);
  const desligar = useMutation({
    mutationFn: () => chamar<{ ok?: boolean }>({ acao: "desligar", external_id: externalId }),
    onSuccess: () => {
      veloToast.success("Produto desligado. A sincronização não liga de novo sozinha.");
      onFeito();
    },
    onError: (e: Error) => {
      veloToast.error(e.message);
      setConfirmando(false);
    },
  });
  if (!confirmando) {
    return (
      <button type="button" onClick={() => setConfirmando(true)} className="admin-pill inline-flex items-center gap-1.5 px-3 text-[12px]">
        <Unlink size={13} /> Desligar
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => desligar.mutate()}
        disabled={desligar.isPending}
        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#c85c6d] px-3 text-[12px] font-semibold text-white disabled:opacity-60"
      >
        {desligar.isPending ? <Loader2 size={13} className="animate-spin" /> : <Unlink size={13} />}
        {desligar.isPending ? "Desligando..." : "Confirmar desligar"}
      </button>
      <button type="button" onClick={() => setConfirmando(false)} disabled={desligar.isPending} className="admin-pill px-3 text-[12px]">
        Cancelar
      </button>
    </div>
  );
}

/** Produto já ligado: mostra a ligação de cada variação, deixa desligar e refazer por variação. */
function CartaoLigado({
  produto,
  apiPorId,
  apiLivres,
  abrirVariacoes = false,
  onMudou,
}: {
  produto: ProdutoRevisao;
  apiPorId: Map<string, ApiItem>;
  apiLivres: ApiItem[];
  abrirVariacoes?: boolean;
  onMudou: () => void;
}) {
  const [porVariacao, setPorVariacao] = useState(abrirVariacoes);
  const itens = produto.variacoes?.itens ?? [];
  const porVar = itens.some((i) => i.ligado_a);
  return (
    <article className="admin-card p-4">
      <div className="flex gap-3">
        <Foto src={produto.imagens[0]} alt={produto.titulo ?? produto.external_id} tamanho="h-16 w-16" />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[14px] font-semibold text-[#1c1918]">{produto.titulo ?? produto.external_id}</p>
          <p className="mt-1 text-[12px] text-[#827a75]">
            Custo {brl(produto.custo)} · estoque {produto.estoque ?? "—"}
            {produto.metodo ? ` · método: ${METODOS[produto.metodo] ?? produto.metodo}` : ""}
          </p>
          {!porVar && (produto.ligado_a ?? []).map((id) => (
            <p key={id} className="mt-0.5 truncate text-[12px] text-[#1c1918]">C7: {apiPorId.get(id)?.nome ?? id}</p>
          ))}
        </div>
      </div>

      {porVar && (
        <div className="mt-3 space-y-1">
          {itens.map((i) => (
            <div key={i.indice} className="flex flex-wrap items-center gap-x-2 text-[12px]">
              <span className="font-medium text-[#1c1918]">{i.valor}</span>
              <span className="text-[#aaa19b]">→</span>
              {i.ligado_a ? (
                <span className="min-w-0 truncate text-[#827a75]">{apiPorId.get(i.ligado_a)?.nome ?? i.ligado_a} · est. {i.estoque ?? 0}</span>
              ) : (
                <Selo>Sem par na C7 · estoque 0</Selo>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <BotaoDesligar externalId={produto.external_id} onFeito={onMudou} />
        {produto.variacoes && !porVariacao && (
          <button type="button" onClick={() => setPorVariacao(true)} className="admin-pill inline-flex items-center gap-1.5 px-3 text-[12px]">
            <Layers size={13} /> {porVar ? "Refazer por variação" : "Ligar por variação"}
          </button>
        )}
      </div>

      {produto.variacoes && porVariacao && (
        <div className="mt-4 border-t pt-4">
          <PainelVariacoes produto={produto} variacoes={produto.variacoes} apiPorId={apiPorId} apiLivres={apiLivres} onFeito={onMudou} />
        </div>
      )}
    </article>
  );
}

/** "Ligação certa": mostra o que vai mudar antes de confirmar (e, com revisão, aplicar o preço da C7). */
function BotaoAprovar({ produto, secundario = false, onFeito }: { produto: ProdutoParaConferir; secundario?: boolean; onFeito: () => void }) {
  const [confirmando, setConfirmando] = useState(false);
  const { revisao, variacoes_vistas } = produto;
  const custo_atual = revisao?.custo_atual ?? null, custo_api = revisao?.custo_api ?? null;
  const aprovar = useMutation({
    mutationFn: () => chamar<{ ok?: boolean; custo?: number }>(
      revisao
        ? { acao: "aprovar_preco", external_id: produto.external_id, custo_api, variacoes_vistas }
        : { acao: "confirmar_variacoes", external_id: produto.external_id, variacoes_vistas },
    ),
    onSuccess: (r) => {
      veloToast.success(revisao ? `Preço aprovado: custo ${brl(r.custo ?? custo_api)}. A compra pela API voltou.` : "Ligação confirmada. A compra pela API voltou.");
      onFeito();
    },
    onError: (e: Error) => {
      veloToast.error(e.message);
      setConfirmando(false);
    },
  });
  if (!confirmando) {
    return (
      <button
        type="button"
        onClick={() => setConfirmando(true)}
        className={secundario ? "admin-pill inline-flex items-center gap-1.5 px-3 text-[12px]" : "admin-btn-primary inline-flex items-center justify-center gap-1.5"}
      >
        <CheckCircle2 size={14} /> {revisao ? "Ligação certa (aprovar preço)" : "Ligação certa"}
      </button>
    );
  }
  const porVariacao = produto.comparacao.length > 1;
  return (
    <div className="w-full rounded-[10px] bg-[#f3eee8] p-3">
      {variacoes_vistas && (
        <p className="text-[13px] text-[#1c1918]">
          Confirme só se for o mesmo item: as variações que apontam para o mesmo produto da C7 vão comprar <b>a mesma coisa</b>, sem cor, tamanho ou quantidade diferente.
        </p>
      )}
      {revisao && (
        <p className={`text-[13px] text-[#1c1918] ${variacoes_vistas ? "mt-2" : ""}`}>
          O custo {revisao.variacao ? `da variação ${revisao.variacao}` : "do produto"} vai de <b>{brl(custo_atual)}</b> para <b>{brl(custo_api)}</b>
          {porVariacao ? ". Cada variação ligada fica com o preço do seu par na C7." : "."}
        </p>
      )}
      {revisao && produto.anuncios.total > 0 && (
        <p className="mt-1 text-[12px] text-[#827a75]">
          {produto.anuncios.total} {produto.anuncios.total === 1 ? "anúncio pode" : "anúncios podem"} mudar de preço no Mercado Livre
          {porVariacao && produto.anuncios.sem_variacao > 0
            ? `; ${produto.anuncios.sem_variacao} sem variação ${produto.anuncios.sem_variacao === 1 ? "usa" : "usam"} o custo da variação ligada mais barata.`
            : "."}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => aprovar.mutate()} disabled={aprovar.isPending} className="admin-btn-primary inline-flex items-center justify-center disabled:opacity-60">
          {aprovar.isPending ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
          {aprovar.isPending ? "Salvando..." : "Confirmar"}
        </button>
        <button type="button" onClick={() => setConfirmando(false)} disabled={aprovar.isPending} className="admin-pill px-3">Cancelar</button>
      </div>
    </div>
  );
}

/** Produto sem variações: troca o produto inteiro da C7. */
function TrocarProduto({ produto, apiLivres, onFeito }: { produto: ProdutoRevisao; apiLivres: ApiItem[]; onFeito: () => void }) {
  const [busca, setBusca] = useState("");
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const trocar = useMutation({
    mutationFn: (apiId: string) => chamar<RespostaLigar>({ acao: "ligar", trocar: true, external_id: produto.external_id, c7_product_id: apiId }),
    onSuccess: () => {
      veloToast.success("Ligação trocada.");
      onFeito();
    },
    onError: (e: Error) => {
      veloToast.error(e.message);
      setConfirmar(null);
    },
  });
  const termo = normalizar(busca.trim());
  const achados = termo.length < 2 ? [] : apiLivres
    .filter((a) => normalizar(a.nome).includes(termo) || normalizar(a.sku).includes(termo) || (a.gtin ?? "").includes(termo)).slice(0, 6);
  return (
    <div>
      <CampoBusca autoFocus valor={busca} onChange={setBusca} placeholder="Nome, SKU ou GTIN do produto certo na C7" />
      {termo.length >= 2 && achados.length === 0 && (
        <p className="mt-2 text-[12px] text-[#827a75]">Nada encontrado entre os produtos da C7 sem ligação.</p>
      )}
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {achados.map((api) => (
          <CartaoCandidato
            key={api.id}
            api={api}
            ligando={trocar.isPending && trocar.variables === api.id}
            confirmando={confirmar === api.id}
            onLigar={() => (confirmar === api.id ? trocar.mutate(api.id) : setConfirmar(api.id))}
            onCancelar={() => setConfirmar(null)}
          />
        ))}
      </div>
    </div>
  );
}

/** O que a Velo sugere para uma variação. Nada é aplicado até o botão do produto. */
function LinhaSugestao({ s, apiPorId }: { s: Sugestao; apiPorId: Map<string, ApiItem> }) {
  const api = s.c7_product_id ? apiPorId.get(s.c7_product_id) : undefined;
  const opcao = s.c7_variation_id ? api?.opcoes.find((o) => o.id === s.c7_variation_id)?.nome : null;
  const titulo = {
    manter: "Fica no item atual",
    trocar: `Trocar para: ${api?.nome ?? s.c7_product_id}${opcao ? ` → ${opcao}` : ""}`,
    sortida: "Cor sortida (mesmo item)",
    sem_par: "Sem par na C7: estoque zero",
    escolher: "Escolha à mão",
  }[s.tipo];
  return (
    <div className="flex min-w-0 gap-2.5 rounded-[10px] bg-[#f3eee8] p-2.5">
      {s.tipo === "trocar" && api && <Foto src={api.imagem} alt={api.nome} tamanho="h-11 w-11" />}
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-[#1c1918]">
          {titulo}
          {s.certeza && <span className={`font-normal ${s.certeza === "baixa" ? "text-[#c85c6d]" : "text-[#827a75]"}`}> · {CERTEZAS[s.certeza]}</span>}
        </p>
        <p className="text-[12px] text-[#827a75]">{s.motivo}{s.tipo === "trocar" && api ? ` ${brl(api.preco)}, estoque ${api.estoque}.` : ""}</p>
      </div>
    </div>
  );
}

/** "Aplicar sugestões" de um produto: mostra o que muda e só grava depois de confirmar. */
function BotaoAplicarSugestoes({ produto, onFeito }: { produto: ProdutoParaConferir; onFeito: () => void }) {
  const [confirmando, setConfirmando] = useState(false);
  const sugestoes = produto.sugestoes!;
  const aplicar = useMutation({
    mutationFn: () => chamar<RespostaLigar>({ acao: "aplicar_sugestoes", external_id: produto.external_id, vistas: sugestoes.vistas }),
    onSuccess: (r) => {
      veloToast.success(r.preco_em_revisao ? "Sugestões aplicadas. Falta conferir o preço deste produto." : "Sugestões aplicadas. A compra pela API voltou para este produto.");
      onFeito();
    },
    onError: (e: Error) => {
      veloToast.error(e.message);
      setConfirmando(false);
    },
  });
  if (!sugestoes.da_para_aplicar) {
    return <p className="w-full text-[12px] text-[#827a75]">Há variação sem sugestão segura: use Trocar variação para escolher à mão.</p>;
  }
  if (!confirmando) {
    return (
      <button type="button" onClick={() => setConfirmando(true)} className="admin-btn-primary inline-flex items-center justify-center gap-1.5">
        <CheckCircle2 size={14} /> Aplicar sugestões
      </button>
    );
  }
  const nomes = (tipo: Sugestao["tipo"]) => sugestoes.itens.filter((s) => s.tipo === tipo).map((s) => s.valor).join(", ");
  const trocar = nomes("trocar"), sortida = nomes("sortida"), semPar = nomes("sem_par"), manter = nomes("manter");
  const baixa = sugestoes.itens.filter((s) => s.certeza === "baixa").map((s) => s.valor).join(", ");
  const { total } = produto.anuncios;
  return (
    <div className="w-full space-y-1.5 rounded-[10px] bg-[#f3eee8] p-3 text-[13px] text-[#1c1918]">
      {trocar && <p>Trocam de item: <b>{trocar}</b>.</p>}
      {manter && <p>Ficam no item atual: <b>{manter}</b>.</p>}
      {semPar && <p>Ficam com estoque zero no Mercado Livre: <b>{semPar}</b>. As outras seguem normais.</p>}
      {sortida && (
        <p>
          Cor sortida: <b>{sortida}</b>. A C7 manda a cor que tiver.
          {total > 0 ? ` ${total === 1 ? "O anúncio precisa" : `Os ${total} anúncios precisam`} dizer "cor sortida"; a Velo não muda o texto sozinha.` : ' O anúncio precisa dizer "cor sortida".'}
        </p>
      )}
      {baixa && <p className="text-[#c85c6d]">Certeza baixa: {baixa}. Confira antes de confirmar.</p>}
      <div className="flex flex-wrap gap-2 pt-1.5">
        <button type="button" onClick={() => aplicar.mutate()} disabled={aplicar.isPending} className="admin-btn-primary inline-flex items-center justify-center disabled:opacity-60">
          {aplicar.isPending ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
          {aplicar.isPending ? "Aplicando..." : "Confirmar"}
        </button>
        <button type="button" onClick={() => setConfirmando(false)} disabled={aplicar.isPending} className="admin-pill px-3">Cancelar</button>
      </div>
    </div>
  );
}

function CartaoConferir({ produto, apiPorId, apiLivres, onMudou }: {
  produto: ProdutoParaConferir;
  apiPorId: Map<string, ApiItem>;
  apiLivres: ApiItem[];
  onMudou: () => void;
}) {
  const [trocando, setTrocando] = useState(false);
  const [todas, setTodas] = useState(false);
  const linhas = todas ? produto.comparacao : produto.comparacao.slice(0, 5);
  // Só o preço em conferência e nenhuma ligação a mudar: não há sugestão para aplicar.
  const comSugestao = !!produto.sugestoes && (produto.variacoes_vistas !== null || produto.sugestoes.itens.some((s) => s.tipo !== "manter"));
  return (
    <article className="admin-card p-4">
      <div className="flex gap-3">
        <Foto src={produto.imagens[0]} alt={produto.titulo ?? produto.external_id} tamanho="h-16 w-16" />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[14px] font-semibold text-[#1c1918]">{produto.titulo ?? produto.external_id}</p>
          <p className="mt-1 text-[12px] text-[#827a75]">
            {produto.revisao ? (
              <>
                Custo{produto.revisao.variacao ? ` (${produto.revisao.variacao})` : ""} {brl(produto.revisao.custo_atual)} → C7 {brl(produto.revisao.custo_api)}{" "}
                <span className="font-semibold text-[#c85c6d]">{pct(produto.revisao.diferenca_pct)}</span>
              </>
            ) : <span className="font-semibold text-[#c85c6d]">Variações no mesmo item da C7</span>}
          </p>
          <p className="mt-0.5 text-[12px] text-[#827a75]">
            Estoque {produto.estoque ?? "—"} · {produto.anuncios.total} {produto.anuncios.total === 1 ? "anúncio" : "anúncios"}
            {produto.metodo ? ` · método: ${METODOS[produto.metodo] ?? produto.metodo}` : ""}
          </p>
        </div>
      </div>

      <div className="mt-3 divide-y rounded-[10px] border">
        {linhas.map((c, i) => {
          const api = c.c7_product_id ? apiPorId.get(c.c7_product_id) : undefined;
          const longe = c.diferenca_pct !== null && c.diferenca_pct > 60;
          return (
            <div key={i} className="grid gap-2 p-3 sm:grid-cols-[180px_minmax(0,1fr)] sm:items-center">
              <p className="text-[13px] text-[#1c1918]">
                <span className="text-[#aaa19b]">Velo </span>
                <span className="font-medium">{c.variacao ?? "Produto inteiro"}</span> · {brl(c.custo_velo)}
              </p>
              {api ? (
                <div className="flex min-w-0 items-center gap-2.5">
                  <Foto src={api.imagem} alt={api.nome} tamanho="h-11 w-11" />
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-[13px] text-[#1c1918]"><span className="text-[#aaa19b]">C7 </span>{api.nome}{c.opcao ? ` → ${c.opcao}` : ""}</p>
                    <p className="text-[12px] text-[#827a75]">
                      {brl(c.preco_c7)} <span className={longe ? "font-semibold text-[#c85c6d]" : ""}>{pct(c.diferenca_pct)}</span> · estoque {c.estoque_c7 ?? "—"}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-[12px] text-[#827a75]">{c.c7_product_id ? "O produto ligado não veio na lista da C7." : "Sem par na C7 (estoque 0)."}</p>
              )}
              {comSugestao && produto.sugestoes!.itens[i] && (
                <div className="sm:col-start-2"><LinhaSugestao s={produto.sugestoes!.itens[i]} apiPorId={apiPorId} /></div>
              )}
            </div>
          );
        })}
      </div>
      {produto.comparacao.length > 5 && (
        <button type="button" onClick={() => setTodas((x) => !x)} className="admin-pill mt-2 px-3 text-[12px]">
          {todas ? "Mostrar menos" : `Mostrar mais ${produto.comparacao.length - 5}`}
        </button>
      )}
      {produto.leitura && <p className="mt-2 text-[12px] text-[#827a75]">{LEITURAS[produto.leitura]}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {comSugestao && <BotaoAplicarSugestoes produto={produto} onFeito={onMudou} />}
        <BotaoAprovar produto={produto} secundario={comSugestao && produto.sugestoes!.da_para_aplicar} onFeito={onMudou} />
        <button type="button" onClick={() => setTrocando((x) => !x)} className="admin-pill inline-flex items-center gap-1.5 px-3 text-[12px]">
          <Layers size={13} /> {trocando ? "Fechar troca" : "Trocar variação"}
        </button>
        <BotaoDesligar externalId={produto.external_id} onFeito={onMudou} />
      </div>
      {trocando && (
        <div className="mt-4 border-t pt-4">
          {produto.variacoes
            ? <PainelVariacoes produto={produto} variacoes={produto.variacoes} apiPorId={apiPorId} apiLivres={apiLivres} onFeito={onMudou} />
            : <TrocarProduto produto={produto} apiLivres={apiLivres} onFeito={onMudou} />}
        </div>
      )}
    </article>
  );
}

/** "Ligações para conferir": aumento acima de 60% ou variações no mesmo item. Enquanto está aqui, a API não compra. */
function AbaConferir() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: CHAVE_CONFERIR,
    queryFn: () => chamar<ListaConferir>({ acao: "listar_suspeitas" }),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const apiPorId = useMemo(() => new Map((data?.api ?? []).map((a) => [a.id, a])), [data?.api]);
  const apiLivres = useMemo(() => (data?.api ?? []).filter((a) => a.livre), [data?.api]);
  const mudou = () => {
    void queryClient.invalidateQueries({ queryKey: CHAVE_CONFERIR });
    void queryClient.invalidateQueries({ queryKey: CHAVE });
  };
  if (isLoading) {
    return (
      <div className="admin-card flex items-center justify-center gap-2 p-10 text-[13px] text-[#827a75]">
        <Loader2 size={16} className="animate-spin" /> Lendo o catálogo da C7 (pode levar uns segundos)...
      </div>
    );
  }
  if (error) return <div className="admin-card p-6 text-[13px] text-[#c85c6d]">Não deu para carregar: {error instanceof Error ? error.message : String(error)}</div>;
  if (!data || data.produtos.length === 0) {
    return <div className="admin-card p-10 text-center text-[13px] text-[#827a75]">Nenhuma ligação para conferir.</div>;
  }
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-[#827a75]">
        {data.produtos.length} {data.produtos.length === 1 ? "produto" : "produtos"} para conferir, os com estoque primeiro: preço da C7 mais de 60% acima do custo ou variações diferentes no mesmo item da C7. Enquanto estão aqui, a Velo não compra pela API: o pedido mostra "Comprar no fornecedor". O estoque segue sincronizando.
      </p>
      {!data.api_completa && (
        <p className="rounded-[10px] bg-[#fcecee] px-3 py-2 text-[12px] text-[#c85c6d]">A API da C7 não devolveu a lista inteira agora; alguns pares podem faltar.</p>
      )}
      {data.produtos.map((p) => <CartaoConferir key={p.external_id} produto={p} apiPorId={apiPorId} apiLivres={apiLivres} onMudou={mudou} />)}
    </div>
  );
}

function AbaLigados() {
  const [texto, setTexto] = useState("");
  const [termo, setTermo] = useState("");
  const { data, isFetching, error, refetch } = useQuery({
    queryKey: ["admin-c7-ligados", termo],
    queryFn: () => chamar<ListaLigados>({ acao: "buscar_ligados", texto: termo }),
    enabled: termo.length >= 2,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const apiPorId = useMemo(() => new Map((data?.api ?? []).map((a) => [a.id, a])), [data?.api]);
  const apiLivres = useMemo(() => (data?.api ?? []).filter((a) => a.livre), [data?.api]);
  const buscar = () => setTermo(texto.trim());
  return (
    <div className="space-y-3">
      <form
        onSubmit={(e) => { e.preventDefault(); buscar(); }}
        className="flex gap-2"
      >
        <div className="min-w-0 flex-1">
          <CampoBusca valor={texto} onChange={setTexto} placeholder="Nome do produto ligado" />
        </div>
        <button type="submit" disabled={texto.trim().length < 2} className="admin-btn-primary inline-flex shrink-0 items-center disabled:opacity-60">
          Buscar
        </button>
      </form>
      {termo.length < 2 ? (
        <div className="admin-card p-8 text-center text-[13px] text-[#827a75]">Busque um produto ligado para conferir, desligar ou ligar por variação.</div>
      ) : isFetching && !data ? (
        <div className="admin-card flex items-center justify-center gap-2 p-8 text-[13px] text-[#827a75]">
          <Loader2 size={16} className="animate-spin" /> Buscando...
        </div>
      ) : error ? (
        <div className="admin-card p-6 text-[13px] text-[#c85c6d]">Não deu para buscar: {error instanceof Error ? error.message : String(error)}</div>
      ) : (data?.produtos.length ?? 0) === 0 ? (
        <div className="admin-card p-8 text-center text-[13px] text-[#827a75]">Nenhum produto ligado com esse nome.</div>
      ) : (
        data!.produtos.map((p) => (
          <CartaoLigado key={p.external_id} produto={p} apiPorId={apiPorId} apiLivres={apiLivres} onMudou={() => refetch()} />
        ))
      )}
    </div>
  );
}

type Aba = "conferir" | "revisao" | "variacao" | "ligados";
type Filtro = "todos" | "foto" | "sem";

export default function AdminC7LinkPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [aba, setAba] = useAdminAba<Aba>(["conferir", "revisao", "variacao", "ligados"]);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [texto, setTexto] = useState("");

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: CHAVE,
    enabled: aba === "revisao" || aba === "variacao",
    queryFn: () => chamar<Lista>({ acao: "listar" }),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  const apiPorId = useMemo(() => new Map((data?.api ?? []).map((a) => [a.id, a])), [data?.api]);

  const visiveis = useMemo(() => {
    const termo = normalizar(texto.trim());
    return (data?.produtos ?? []).filter((p) => {
      const cands = p.candidatos ?? [];
      if (filtro === "foto" && !cands.some((c) => c.foto_bate)) return false;
      if (filtro === "sem" && cands.length > 0) return false;
      if (termo && !normalizar(p.titulo).includes(termo) && !normalizar(p.sku).includes(termo)) return false;
      return true;
    });
  }, [data?.produtos, filtro, texto]);

  // Tira da tela o produto ligado e o produto da C7 que ele usou.
  const aoLigar = (externalId: string, apiId: string) => {
    // Ligação por variação: vários produtos da C7 mudam de dono; relê a lista.
    if (!apiId) {
      queryClient.setQueryData<Lista>(CHAVE, (antes) => antes && {
        ...antes,
        produtos: antes.produtos.filter((p) => p.external_id !== externalId),
        por_variacao: antes.por_variacao.filter((p) => p.external_id !== externalId),
      });
      queryClient.invalidateQueries({ queryKey: CHAVE });
      return;
    }
    queryClient.setQueryData<Lista>(CHAVE, (antes) => {
      if (!antes) return antes;
      const produtos = antes.produtos
        .filter((p) => p.external_id !== externalId)
        .map((p) => ({ ...p, candidatos: (p.candidatos ?? []).filter((c) => c.id !== apiId) }));
      return {
        ...antes,
        produtos,
        api: antes.api.filter((a) => a.id !== apiId),
        resumo: {
          em_revisao: produtos.length,
          com_foto_igual: produtos.filter((p) => (p.candidatos ?? []).some((c) => c.foto_bate)).length,
          api_sem_ligacao: antes.resumo.api_sem_ligacao - 1,
          por_variacao_para_escolher: antes.resumo.por_variacao_para_escolher,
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
      subtitle="Produtos que o GTIN e o SKU não ligaram à API da C7. Confira foto, nome, preço e SKU e ligue à mão, inteiro ou por variação."
      actions={
        <button
          type="button"
          onClick={() => {
            if (aba === "conferir") void queryClient.invalidateQueries({ queryKey: CHAVE_CONFERIR });
            else void refetch();
          }}
          disabled={isFetching}
          className="admin-control inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-semibold disabled:opacity-60"
        >
          {isFetching ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
          {isFetching ? "Atualizando..." : "Atualizar"}
        </button>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-1.5 overflow-x-auto">
          {([
            { id: "conferir", label: "Ligações para conferir", n: undefined },
            { id: "revisao", label: "Em revisão", n: resumo?.em_revisao },
            { id: "variacao", label: "Escolher por variação", n: resumo?.por_variacao_para_escolher },
            { id: "ligados", label: "Ligados", n: undefined },
          ] as Array<{ id: Aba; label: string; n: number | undefined }>).map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAba(a.id)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${
                aba === a.id ? "bg-[#1c1918] text-white" : "bg-[#f3eee8] text-[#827a75] hover:text-[#1c1918]"
              }`}
            >
              {a.label}{a.n !== undefined ? <span> · {a.n}</span> : null}
            </button>
          ))}
        </div>

        {aba === "conferir" ? <AbaConferir /> : aba === "ligados" ? <AbaLigados /> : aba === "variacao" ? (
          isLoading ? (
            <div className="admin-card flex items-center justify-center gap-2 p-10 text-[13px] text-[#827a75]">
              <Loader2 size={16} className="animate-spin" /> Lendo o catálogo da C7 (pode levar uns segundos)...
            </div>
          ) : (data?.por_variacao.length ?? 0) === 0 ? (
            <div className="admin-card p-10 text-center text-[13px] text-[#827a75]">
              Nenhum produto ligado esperando escolha por variação.
            </div>
          ) : (
            <div className="space-y-3">
              {data!.por_variacao.map((p) => (
                <CartaoLigado
                  key={p.external_id}
                  produto={p}
                  apiPorId={apiPorId}
                  apiLivres={(data?.api ?? []).filter((a) => a.livre)}
                  abrirVariacoes
                  onMudou={() => aoLigar(p.external_id, "")}
                />
              ))}
            </div>
          )
        ) : (<>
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
              <CartaoProduto key={p.external_id} produto={p} apiPorId={apiPorId} apiLivres={(data?.api ?? []).filter((a) => a.livre)} onLigado={aoLigar} />
            ))}
          </div>
        )}
        </>)}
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
