import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  Inbox,
  Landmark,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Undo2,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { veloToast } from "@/components/ui/velo-toast";
import "@/styles/admin-c7-carteira.css";
import { E2E_RE, normalizarE2e } from "../../../supabase/functions/_shared/c7E2e";

/**
 * Carteira C7 (Etapa 2, rodada 3, 18/12/2026): o dinheiro da compra pela API da C7.
 * Interruptores, conferência (carteira da C7 × soma dos Saldos Velo), saldos e
 * livro-caixa por vendedor, reembolsos por PIX (ValidaPay), devolução de saldo e
 * saques da C7. Tudo passa pela função c7-carteira-admin; dinheiro só se move
 * pelas funções do banco (trava, chave única, livro).
 *
 * Visual (19/12/2026): estilos próprios em admin-c7-carteira.css, raiz com
 * data-admin-native (fora das normalizações antigas do admin), claro e escuro.
 * O diálogo de confirmação tem fundo sólido próprio, overlay escurecido e foco
 * preso; erro do servidor aparece dentro dele, sem fechar.
 *
 * Rodada 5 (19/12/2026): aba "Reembolsos de pedidos" (venda cancelada/reembolsada
 * no ML, separada dos reembolsos do plano) e aba "Lançamento" (checklist da
 * Rodada 4, catálogo pela API, retirada dos não ligados e modo de teste).
 *
 * Colchão da Velo (24/12/2026): dinheiro da Velo na carteira da C7 que paga o reembolso de
 * venda na hora. Resumo mostra o saldo e o "Aportar no colchão"; Pendências ganhou os
 * "Adiantados da Velo" (o que a C7 ainda deve), no lugar da Lista para o Caio diária.
 *
 * Saldo a entrar (20/12/2026): aba "Créditos da C7", "C7 creditou" (a entrar → disponível), cancelar com motivo,
 * destaque para mais de 15 dias, e "Achar pedido" (ETQ ou venda) para produto errado
 * ou indisponível e devolução sem defeito guardada na C7 (60 dias).
 */

type Vendedor = { user_id: string; nome: string; email: string | null; tem_pix: boolean };
type GrupoPublico = "admin" | "base" | "pro" | "business";
type PublicoResumo = { grupos: GrupoPublico[]; usuarios: Vendedor[]; texto: string; todos: boolean };
type Colchao = { saldo: number; a_cobrir: number; c7_deve: number; abertos: number; antigos: number; perdido: number };
type Conferencia = {
  ok: boolean;
  erro: string | null;
  carteira_c7: number | null;
  limite_diario: number | null;
  gasto_hoje: number | null;
  disponivel_hoje: number | null;
  soma_saldos: number;
  diferenca: number | null;
  em_pedidos: number;
  /** Saques pedidos com PIX ainda não confirmado (fora do disponível, ainda na carteira da C7). */
  em_saque?: number;
  a_entrar?: number;
  /** Colchão da Velo (0110): dinheiro da Velo na carteira da C7, fora dos Saldos Velo. */
  colchao?: Colchao;
  adiantado: number;
  sacado: number;
  pendente_c7: number;
  menor: boolean;
  /** Livro-caixa por vendedor (0107): disponível = soma do livro; saques com o lançamento certo. */
  livro?: {
    ok: boolean | null;
    vendedores: number;
    colchao_ok?: boolean | null;
    divergentes: Array<{ user_id: string; nome: string; saldo: number; livro: number; diferenca: number }>;
    saques_inconsistentes: Array<{ id: string; user_id: string; nome: string; valor: number; problema: string }>;
  };
  /** "C7 creditou" automático: valor na carteira acima do que a Velo explica (null = sem base ainda). */
  credito_auto?: { ligado: boolean; sem_par: number | null };
  em: string;
};
type Resumo = {
  ok: boolean;
  mensagem?: string;
  interruptores: {
    compra_api: "desligada" | "admin" | "todos";
    /** Quem vê a compra pela API (0108): grupos + vendedores escolhidos. */
    publico?: PublicoResumo;
    reembolso_automatico: boolean;
    credito_automatico?: boolean;
    api_fora: boolean;
    usar_preco_vip: boolean;
    criar_produtos_api: boolean;
    scraper_so_reserva: boolean;
    retirada_nao_ligados_em?: string | null;
  };
  checklist?: ItemChecklist[];
  reembolsos_venda_abertos?: number;
  creditos?: { a_entrar: number; quantidade: number; hoje: number; antigos: number };
  conferencia: Conferencia;
  ultima_conferencia: { em: string; menor: boolean } | null;
  reembolsos_abertos: number;
  reembolsos_incertos: number;
};
type Reembolso = {
  id: string;
  tipo: "pedido" | "saldo";
  valor: number;
  motivo: string;
  pedido_pelo_vendedor: boolean;
  status: "pendente" | "enviando" | "enviado" | "falhou" | "recusado";
  pix_chave: string | null;
  pix_atual: string | null;
  erro: string | null;
  created_at: string;
  enviado_em: string | null;
  vendedor: Vendedor;
  compra: { c7_pedido_id: string | null; c7_status: string | null; valor_pago: number | null; ml_order_ids: string[] } | null;
};
type Movimento = {
  id: number;
  tipo: string;
  valor: number;
  saldo_depois: number;
  observacao: string | null;
  created_at: string;
  vendedor: Vendedor;
};
type Saque = { id: string; valor: number; sacado_em: string; observacao: string | null };

type Aba = "resumo" | "pendencias" | "vendedores" | "c7" | "lancamento";
type Tom = "bom" | "ruim" | "aviso" | "info";

const TIPOS_LIVRO: Record<string, string> = {
  recarga: "PIX recebido",
  estorno_recarga: "Estorno de PIX",
  pedido: "Pedido na C7",
  pedido_volta: "Pedido devolvido",
  devolucao_pix: "Devolução por PIX",
  devolucao_volta: "Devolução recusada",
  ajuste: "Ajuste",
  reembolso_venda: "Reembolso de venda",
};
const STATUS_REEMBOLSO: Record<Reembolso["status"], { rotulo: string; tom?: Tom }> = {
  pendente: { rotulo: "Pendente", tom: "aviso" },
  enviando: { rotulo: "Sem confirmação", tom: "ruim" },
  falhou: { rotulo: "Falhou", tom: "ruim" },
  enviado: { rotulo: "Enviado", tom: "bom" },
  recusado: { rotulo: "Recusado" },
};
const GRUPOS_PUBLICO: Array<{ id: GrupoPublico; rotulo: string; dica: string }> = [
  { id: "admin", rotulo: "Admins", dica: "Contas admin (teste real)" },
  { id: "base", rotulo: "Plano Base", dica: "Assinantes do Base" },
  { id: "pro", rotulo: "Plano Pro", dica: "Assinantes do Pro" },
  { id: "business", rotulo: "Plano Business", dica: "Assinantes do Business" },
];
const PLANOS_PUBLICO: GrupoPublico[] = ["base", "pro", "business"];
/** Mesmo texto da c7-carteira-admin (textoDoPublico). */
function textoDoPublico(grupos: GrupoPublico[], vendedores: number): string {
  if (PLANOS_PUBLICO.every((g) => grupos.includes(g))) return "Todos";
  if (grupos.length === 0 && vendedores === 0) return "Desligada";
  const nomes: Record<GrupoPublico, string> = { admin: "Admins", base: "Base", pro: "Pro", business: "Business" };
  const partes = GRUPOS_PUBLICO.filter((g) => grupos.includes(g.id)).map((g) => nomes[g.id]);
  if (vendedores) partes.push(`${vendedores} ${vendedores === 1 ? "vendedor" : "vendedores"}`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}` : partes[0];
}

const brl = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(n));
const dataHora = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const dataCurta = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR");
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
/** "1.234,56" e "47,90" (vírgula decimal) ou "47.90" (ponto decimal, sem vírgula). */
const numero = (texto: string) => {
  const t = texto.trim();
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
};

type Resposta = { ok: boolean; mensagem?: string; motivo?: string };

async function chamar<T extends Resposta>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("c7-carteira-admin", { body });
  if (data) return data as T;
  const ctx = (error as { context?: Response } | null)?.context;
  if (ctx && typeof ctx.json === "function") {
    const corpo = await ctx.json().catch(() => null);
    if (corpo) return corpo as T;
  }
  throw new Error(error?.message ?? "Não deu para falar com o servidor.");
}

// ── peças ────────────────────────────────────────────────────────────────────
const Cartao = ({ titulo, sub, children, acao }: { titulo: ReactNode; sub?: ReactNode; children: ReactNode; acao?: ReactNode }) => (
  <section className="c7w-card">
    <div className="c7w-card-head">
      <div className="min-w-0">
        <h2 className="c7w-card-title">{titulo}</h2>
        {sub ? <p className="c7w-card-sub">{sub}</p> : null}
      </div>
      {acao}
    </div>
    {children}
  </section>
);

const Numero = ({ rotulo, valor, tom, nota, icone: Icone }: { rotulo: string; valor: ReactNode; tom?: "bom" | "ruim" | "aviso"; nota?: ReactNode; icone?: LucideIcon }) => (
  <div className="c7w-stat" data-tom={tom}>
    <p className="c7w-stat-label">
      {Icone ? <Icone size={12} strokeWidth={2.2} /> : null}
      {rotulo}
    </p>
    <p className="c7w-stat-value">{valor}</p>
    {nota ? <p className="c7w-stat-note">{nota}</p> : null}
  </div>
);

const Etiqueta = ({ tom, children, ponto }: { tom?: Tom; children: ReactNode; ponto?: boolean }) => (
  <span className="c7w-tag" data-tom={tom}>
    {ponto ? <span className="c7w-dot" /> : null}
    {children}
  </span>
);

const Vazio = ({ icone: Icone, titulo, texto, tom }: { icone: LucideIcon; titulo: string; texto?: string; tom?: "bom" }) => (
  <div className="c7w-empty">
    <span className="c7w-empty-icon" data-tom={tom}>
      <Icone size={20} strokeWidth={1.8} />
    </span>
    <p className="c7w-empty-title">{titulo}</p>
    {texto ? <p className="c7w-empty-text">{texto}</p> : null}
  </div>
);

const Carregando = ({ linhas = 3 }: { linhas?: number }) => (
  <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando">
    {Array.from({ length: linhas }).map((_, i) => (
      <div key={i} className="c7w-skel" />
    ))}
  </div>
);

const ErroCarga = ({ mensagem, onTentar }: { mensagem: string; onTentar: () => void }) => (
  <div className="c7w-alert" data-tom="ruim" role="alert">
    <AlertTriangle size={16} />
    <div className="c7w-alert-body">
      <p className="font-semibold">Não deu para carregar.</p>
      <p className="mt-0.5 text-[12.5px] text-[var(--c7-text-2)]">{mensagem}</p>
    </div>
    <button type="button" onClick={onTentar} className="c7w-btn c7w-btn--sm">
      <RefreshCw size={13} /> Tentar de novo
    </button>
  </div>
);

const mensagemDe = (data: Resposta | undefined, error: unknown) =>
  data && !data.ok ? data.mensagem ?? "O servidor recusou." : error instanceof Error ? error.message : "Erro desconhecido.";

/** Prende o foco dentro do diálogo, fecha no Esc e devolve o foco ao sair. */
function useFocoPreso(aberto: boolean, ref: RefObject<HTMLDivElement>, onEsc: () => void) {
  const escRef = useRef(onEsc);
  escRef.current = onEsc;
  useEffect(() => {
    if (!aberto) return;
    const antes = document.activeElement as HTMLElement | null;
    const caixa = ref.current;
    const focaveis = () =>
      Array.from(caixa?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])') ?? []);
    // Campo primeiro (valor, motivo); senão "Cancelar": nunca o botão que move dinheiro.
    const inicial = caixa?.querySelector<HTMLElement>("input, select") ?? caixa?.querySelector<HTMLElement>("[data-cancelar]") ?? focaveis()[0];
    window.setTimeout(() => inicial?.focus(), 0);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        escRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const lista = focaveis();
      if (lista.length === 0) return;
      const primeiro = lista[0];
      const ultimo = lista[lista.length - 1];
      if (e.shiftKey && document.activeElement === primeiro) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primeiro.focus();
      } else if (!caixa?.contains(document.activeElement)) {
        e.preventDefault();
        primeiro.focus();
      }
    };
    document.addEventListener("keydown", tecla, true);
    return () => {
      document.removeEventListener("keydown", tecla, true);
      document.body.style.overflow = overflow;
      antes?.focus?.();
    };
  }, [aberto, ref]);
}

/** Confirmação antes de qualquer mudança. */
function Confirmar({
  aberto,
  titulo,
  texto,
  rotulo,
  perigo,
  pendente,
  erro,
  bloqueado,
  icone: Icone = ShieldAlert,
  onConfirmar,
  onFechar,
  children,
}: {
  aberto: boolean;
  titulo: string;
  texto: ReactNode;
  rotulo: string;
  perigo?: boolean;
  pendente?: boolean;
  erro?: string | null;
  bloqueado?: boolean;
  icone?: LucideIcon;
  onConfirmar: () => void;
  onFechar: () => void;
  children?: ReactNode;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const fechar = useCallback(() => {
    if (!pendente) onFechar();
  }, [pendente, onFechar]);
  useFocoPreso(aberto, caixa, fechar);
  if (!aberto) return null;
  return (
    <div className="c7w-overlay" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <div ref={caixa} className="c7w-dialog" role="dialog" aria-modal="true" aria-labelledby="c7w-dialog-titulo" aria-describedby="c7w-dialog-texto">
        <div className="c7w-grabber" />
        <div className="c7w-dialog-head">
          <div className="flex min-w-0 items-start gap-3">
            <span className="c7w-dialog-icon" data-tom={perigo ? "ruim" : undefined}>
              <Icone size={18} strokeWidth={2} />
            </span>
            <h3 id="c7w-dialog-titulo" className="c7w-dialog-title pt-1.5">
              {titulo}
            </h3>
          </div>
          <button type="button" onClick={fechar} disabled={pendente} aria-label="Fechar" className="c7w-btn c7w-btn--ghost c7w-btn--icon -mr-1.5 -mt-1">
            <X size={16} />
          </button>
        </div>
        <div id="c7w-dialog-texto" className="c7w-dialog-text">
          {texto}
        </div>
        {children ? <div className="mt-4">{children}</div> : null}
        {erro ? (
          <div className="c7w-alert mt-4" data-tom="ruim" role="alert">
            <AlertTriangle size={15} />
            <div className="c7w-alert-body text-[12.5px]">{erro}</div>
          </div>
        ) : null}
        <div className="c7w-dialog-foot">
          <button type="button" data-cancelar onClick={fechar} disabled={pendente} className="c7w-btn">
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirmar}
            disabled={pendente || bloqueado}
            className={`c7w-btn ${perigo ? "c7w-btn--danger" : "c7w-btn--primary"}`}
          >
            {pendente ? <Loader2 size={15} className="animate-spin" /> : null}
            {pendente ? "Aguarde..." : rotulo}
          </button>
        </div>
      </div>
    </div>
  );
}

const Paginacao = ({ pagina, total, porPagina = 50, onPagina }: { pagina: number; total: number; porPagina?: number; onPagina: (p: number) => void }) => {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (paginas <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between gap-3 text-[12px] text-[var(--c7-text-3)]">
      <span>
        Página {pagina + 1} de {paginas} · {total} linhas
      </span>
      <div className="flex gap-2">
        <button type="button" disabled={pagina === 0} onClick={() => onPagina(pagina - 1)} className="c7w-btn c7w-btn--sm">
          Anterior
        </button>
        <button type="button" disabled={pagina + 1 >= paginas} onClick={() => onPagina(pagina + 1)} className="c7w-btn c7w-btn--sm">
          Próxima
        </button>
      </div>
    </div>
  );
};

/** Mutação de diálogo: erro (do servidor ou de rede) fica no diálogo, que não fecha. */
function useAcaoDeDialogo<A>(fn: (a: A) => Promise<Resposta>, sucesso: string, aoTerminar: () => void) {
  const qc = useQueryClient();
  const [erro, setErro] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: fn,
    onMutate: () => setErro(null),
    onSuccess: (r) => {
      if (!r.ok) {
        setErro(r.mensagem ?? "O servidor recusou. Nada foi alterado.");
        void qc.invalidateQueries({ queryKey: ["c7-carteira"] });
        return;
      }
      veloToast.success(r.mensagem && r.mensagem.length < 120 ? r.mensagem : sucesso);
      aoTerminar();
      void qc.invalidateQueries({ queryKey: ["c7-carteira"] });
    },
    onError: (e: Error) => setErro(`${e.message} Confira antes de tentar de novo.`),
  });
  return { ...m, erro, limparErro: () => setErro(null) };
}

// ── resumo ──────────────────────────────────────────────────────────────────
type Mudanca = { campo: "reembolso_automatico" | "credito_automatico"; valor: boolean; titulo: string; texto: string };

// ── quem vê a compra pela API (0108) ─────────────────────────────────────────
// Grupos (admins e planos) + vendedores escolhidos por e-mail. Nenhum = desligada; os três
// planos = todos. Vale para o Pagar, o Saldo Velo, o pagamento automático e as IAs.
function CartaoPublico({ publico, modo, apiFora }: { publico: PublicoResumo | undefined; modo: Resumo["interruptores"]["compra_api"]; apiFora: boolean }) {
  const inicial = publico ?? { grupos: modo === "todos" ? ["admin", "base", "pro", "business"] : modo === "admin" ? ["admin"] : [], usuarios: [], texto: "", todos: modo === "todos" };
  const [grupos, setGrupos] = useState<GrupoPublico[]>(inicial.grupos as GrupoPublico[]);
  const [vendedores, setVendedores] = useState<Vendedor[]>(inicial.usuarios);
  const [confirmar, setConfirmar] = useState(false);
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const chaveServidor = JSON.stringify([inicial.grupos, inicial.usuarios.map((u) => u.user_id)]);
  useEffect(() => {
    setGrupos(inicial.grupos as GrupoPublico[]);
    setVendedores(inicial.usuarios);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recarrega só quando o servidor muda
  }, [chaveServidor]);
  useEffect(() => {
    const t = setTimeout(() => setTermo(busca.trim()), 300);
    return () => clearTimeout(t);
  }, [busca]);
  const achados = useQuery({
    queryKey: ["c7-carteira", "buscar-vendedor", termo],
    queryFn: () => chamar<Resposta & { linhas: Vendedor[] }>({ acao: "buscar_vendedor", busca: termo }),
    enabled: termo.length >= 3,
  });
  const salvar = useAcaoDeDialogo(
    () => chamar<Resposta>({ acao: "publico", grupos, usuarios: vendedores.map((v) => v.user_id) }),
    "Público salvo.",
    () => setConfirmar(false),
  );
  const ids = vendedores.map((v) => v.user_id).sort().join(",");
  const mudou = JSON.stringify([[...grupos].sort(), ids]) !== JSON.stringify([[...(inicial.grupos as GrupoPublico[])].sort(), inicial.usuarios.map((u) => u.user_id).sort().join(",")]);
  const textoAgora = textoDoPublico(inicial.grupos as GrupoPublico[], inicial.usuarios.length);
  const textoNovo = textoDoPublico(grupos, vendedores.length);
  const todos = PLANOS_PUBLICO.every((g) => grupos.includes(g));
  const desligada = grupos.length === 0 && vendedores.length === 0;
  const alternar = (g: GrupoPublico) => setGrupos((atual) => (atual.includes(g) ? atual.filter((x) => x !== g) : [...atual, g]));

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-semibold">Quem vê a compra pela API</p>
        <Etiqueta tom={textoAgora === "Todos" ? "bom" : textoAgora === "Desligada" ? undefined : "aviso"} ponto>
          {textoAgora === "Desligada" ? "Desligada" : textoAgora === "Todos" ? "Ligada para todos" : textoAgora}
        </Etiqueta>
      </div>
      <p className="mt-1 text-[12.5px] leading-snug text-[var(--c7-text-3)]">
        Vale para o botão Pagar, o Saldo Velo, o pagamento automático e o texto novo das IAs. Pode marcar mais de um; nenhum = desligada; os três planos = todos.
      </p>
      <div className="c7w-seg c7w-seg--grupos mt-3" role="group" aria-label="Grupos que veem a compra pela API">
        {GRUPOS_PUBLICO.map((g) => (
          <button key={g.id} type="button" aria-pressed={grupos.includes(g.id)} onClick={() => alternar(g.id)} className="c7w-seg-opt c7w-seg-opt--marcar">
            <span className="c7w-seg-name">
              <span className="c7w-caixa" aria-hidden="true">{grupos.includes(g.id) ? <Check size={12} strokeWidth={3} /> : null}</span>
              {g.rotulo}
            </span>
            <span className="c7w-seg-hint">{g.dica}</span>
          </button>
        ))}
      </div>

      <label className="c7w-field mt-3" htmlFor="c7w-busca-vendedor">
        Vendedores escolhidos
      </label>
      <div className="relative mt-1.5">
        <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--c7-text-3)]" />
        <input
          id="c7w-busca-vendedor"
          type="search"
          inputMode="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar pelo e-mail"
          className="c7w-input c7w-input--bare w-full pl-8"
        />
      </div>
      {termo.length >= 3 ? (
        <ul className="c7w-achados" aria-label="Vendedores encontrados">
          {achados.isLoading ? (
            <li className="c7w-muted px-3 py-2">Buscando...</li>
          ) : (achados.data?.linhas ?? []).length === 0 ? (
            <li className="c7w-muted px-3 py-2">Nenhum e-mail encontrado.</li>
          ) : (
            (achados.data?.linhas ?? []).map((v) => {
              const ja = vendedores.some((x) => x.user_id === v.user_id);
              return (
                <li key={v.user_id}>
                  <button
                    type="button"
                    disabled={ja}
                    onClick={() => {
                      setVendedores((a) => [...a, v]);
                      setBusca("");
                    }}
                    className="c7w-achado"
                  >
                    <span className="min-w-0 flex-1 truncate">
                      <span className="c7w-strong">{v.nome}</span> <span className="c7w-muted">{v.email}</span>
                    </span>
                    <span className="text-[12px] font-semibold text-[var(--c7-accent)]">{ja ? "Na lista" : "Adicionar"}</span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      ) : null}
      {vendedores.length ? (
        <ul className="c7w-chips mt-2" aria-label="Vendedores na lista">
          {vendedores.map((v) => (
            <li key={v.user_id} className="c7w-chip">
              <span className="truncate" title={v.email ?? undefined}>{v.email ?? v.nome}</span>
              <button type="button" aria-label={`Tirar ${v.email ?? v.nome}`} onClick={() => setVendedores((a) => a.filter((x) => x.user_id !== v.user_id))} className="c7w-chip-x">
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="c7w-muted mt-1.5">Nenhum vendedor escolhido.</p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={!mudou} onClick={() => { salvar.limparErro(); setConfirmar(true); }} className="c7w-btn c7w-btn--sm c7w-btn--primary">
          Salvar público
        </button>
        {mudou ? (
          <button type="button" onClick={() => { setGrupos(inicial.grupos as GrupoPublico[]); setVendedores(inicial.usuarios); }} className="c7w-btn c7w-btn--sm c7w-btn--ghost">
            Desfazer
          </button>
        ) : null}
        {mudou ? <span className="c7w-muted">Novo: {textoNovo}</span> : null}
      </div>
      {apiFora ? (
        <div className="c7w-alert mt-3" data-tom="ruim">
          <AlertTriangle size={15} />
          <div className="c7w-alert-body text-[12.5px]">A sync da C7 está de reserva (falhas seguidas): o botão Pagar está escondido até voltar.</div>
        </div>
      ) : null}
      <Confirmar
        aberto={confirmar}
        titulo={`Compra pela API: ${textoNovo}?`}
        texto={
          desligada
            ? "Ninguém vê o botão Pagar. Todos seguem com o Comprar no fornecedor. Compras já pagas continuam na fila."
            : todos
              ? "Todos os vendedores pagam pela Velo os envios ligados à C7 e passam a ver o Saldo Velo e o texto novo das IAs."
              : `Só ${textoNovo.toLowerCase().startsWith("admins") ? "" : "quem é de "}${textoNovo} vê o botão Pagar, o Saldo Velo e o texto novo das IAs. Os outros seguem com o Comprar no fornecedor.`
        }
        rotulo="Salvar"
        pendente={salvar.isPending}
        erro={salvar.erro}
        onConfirmar={() => salvar.mutate(undefined)}
        onFechar={() => setConfirmar(false)}
      />
    </>
  );
}

/** Colchão da Velo: saldo, o que a C7 deve e o aporte por PIX (vai só para o colchão). */
function CartaoColchao({ colchao, onVerAdiantados }: { colchao: Colchao; onVerAdiantados: () => void }) {
  const qc = useQueryClient();
  const [aportando, setAportando] = useState(false);
  const [valor, setValor] = useState("");
  const [pix, setPix] = useState<RecargaTeste | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const gerar = useMutation({
    mutationFn: () => chamar<Resposta & { recarga?: RecargaTeste }>({ acao: "aporte", valor: numero(valor) }),
    onMutate: () => setErro(null),
    onSuccess: (r) => (r.ok && r.recarga ? setPix(r.recarga) : setErro(r.mensagem ?? "Não deu para gerar o PIX.")),
    onError: (e: Error) => setErro(e.message),
  });
  useEffect(() => {
    if (!pix || pix.status !== "pendente") return;
    const t = window.setInterval(async () => {
      const r = await chamar<Resposta & { recarga?: RecargaTeste }>({ acao: "aporte_estado", id: pix.id }).catch(() => null);
      if (!r?.ok || !r.recarga) return;
      setPix(r.recarga);
      if (r.recarga.status === "pago") {
        veloToast.success(`${brl(r.recarga.valor_creditado || r.recarga.valor)} entraram no colchão.`);
        setAportando(false);
        setPix(null);
        setValor("");
        void qc.invalidateQueries({ queryKey: ["c7-carteira"] });
      }
    }, 5000);
    return () => window.clearInterval(t);
  }, [pix, qc]);

  return (
    <Cartao
      titulo="Colchão da Velo"
      sub="Dinheiro da Velo na carteira da C7. Paga na hora o reembolso aprovado; depois a C7 devolve."
      acao={
        <button type="button" onClick={() => setAportando((v) => !v)} aria-expanded={aportando} className={`c7w-btn c7w-btn--sm ${aportando ? "" : "c7w-btn--primary"}`}>
          {aportando ? <X size={13} /> : <Wallet size={13} />} {aportando ? "Fechar" : "Aportar no colchão"}
        </button>
      }
    >
      {colchao.a_cobrir > 0 ? (
        <div className="c7w-alert mb-3" data-tom="ruim" role="alert">
          <AlertTriangle size={15} />
          <div className="c7w-alert-body text-[12.5px]">Um aporte já usado foi estornado: faltam {brl(colchao.a_cobrir)}. O próximo aporte cobre isso primeiro.</div>
        </div>
      ) : null}
      {aportando ? (
        <div className="c7w-aporte">
          {pix ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-[15px] tabular-nums">{brl(pix.valor)}</strong>
                <Etiqueta tom={pix.status === "pendente" ? "aviso" : "ruim"} ponto>
                  {pix.status === "pendente" ? "Esperando o pagamento" : pix.status}
                </Etiqueta>
              </div>
              {pix.status === "pendente" && pix.qr_code_url ? (
                <img src={pix.qr_code_url} alt="QR Code do PIX do aporte" className="mt-3 h-44 w-44 rounded-lg bg-white object-contain p-2" />
              ) : null}
              <div className="c7w-actions mt-3">
                {pix.status === "pendente" && pix.copia_e_cola ? (
                  <button type="button" onClick={() => void copiarTexto(pix.copia_e_cola!)} className="c7w-btn c7w-btn--sm c7w-btn--primary">
                    <Copy size={13} /> Copiar código PIX
                  </button>
                ) : (
                  <button type="button" onClick={() => setPix(null)} className="c7w-btn c7w-btn--sm">
                    Gerar outro
                  </button>
                )}
              </div>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (numero(valor) > 0 && !gerar.isPending) gerar.mutate();
              }}
            >
              <label className="c7w-field">
                Valor do aporte
                <input value={valor} inputMode="decimal" onChange={(e) => setValor(e.target.value)} className="c7w-input" placeholder="Ex.: 500,00" aria-invalid={erro ? true : undefined} />
                {erro ? <span className="c7w-field-error" role="alert">{erro}</span> : null}
              </label>
              <button type="submit" disabled={!(numero(valor) > 0) || gerar.isPending} className="c7w-btn c7w-btn--primary mt-3">
                {gerar.isPending ? <Loader2 size={13} className="animate-spin" /> : null} Gerar PIX
              </button>
            </form>
          )}
        </div>
      ) : null}
      <div className="c7w-stats">
        <Numero rotulo="No colchão" valor={brl(colchao.saldo)} tom={colchao.saldo > 0 ? "bom" : "ruim"} nota={colchao.saldo > 0 ? "Pronto para pagar reembolsos" : "Vazio: reembolso fica a entrar"} />
        <Numero rotulo="A receber da C7" valor={brl(colchao.c7_deve)} nota={`${colchao.abertos} ${colchao.abertos === 1 ? "reembolso adiantado" : "reembolsos adiantados"}`} />
        <Numero rotulo="Perdido" valor={brl(colchao.perdido)} nota="Prejuízo da Velo até hoje" />
      </div>
      {colchao.abertos > 0 ? (
        <button type="button" onClick={onVerAdiantados} className="c7w-btn c7w-btn--sm mt-3">
          Ver adiantados
        </button>
      ) : null}
    </Cartao>
  );
}

function AbaResumo({ resumo, onAbrirReembolsos, onAbrirPedidos, onAbrirCreditos, onAbrirAdiantados }: { resumo: Resumo; onAbrirReembolsos: () => void; onAbrirPedidos: () => void; onAbrirCreditos: () => void; onAbrirAdiantados: () => void }) {
  const qc = useQueryClient();
  const [mudanca, setMudanca] = useState<Mudanca | null>(null);
  const c = resumo.conferencia;
  const i = resumo.interruptores;

  const mudar = useAcaoDeDialogo((m: Mudanca) => chamar<Resposta>({ acao: "interruptor", campo: m.campo, valor: m.valor }), "Alterado.", () => setMudanca(null));
  const abrir = (m: Mudanca) => {
    mudar.limparErro();
    setMudanca(m);
  };

  const conferir = useMutation({
    mutationFn: () => chamar<Resposta>({ acao: "conferir" }),
    onSuccess: (r) => {
      if (r.ok === false) veloToast.error(r.mensagem ?? "A conferência falhou.");
      else veloToast.success("Conferência registrada.");
      void qc.invalidateQueries({ queryKey: ["c7-carteira", "resumo"] });
    },
    onError: (e: Error) => veloToast.error(`Não deu para conferir: ${e.message}`),
  });

  const emSaque = c.em_saque ?? 0;
  const colchao = c.colchao?.saldo ?? 0;
  const reservadoTotal = Math.round((c.em_pedidos + emSaque) * 100) / 100;
  const sobra = c.diferenca === null ? null : Math.round((c.diferenca - c.pendente_c7 - reservadoTotal - colchao) * 100) / 100;
  const usoChave = c.limite_diario ? Math.min(100, Math.round(((c.gasto_hoje ?? 0) / c.limite_diario) * 100)) : null;

  return (
    <div className="c7w-split">
      <div className="flex min-w-0 flex-col gap-4">
        {(resumo.reembolsos_venda_abertos ?? 0) > 0 ? (
          <button type="button" onClick={onAbrirPedidos} className="c7w-alert">
            <Inbox size={16} />
            <span className="c7w-alert-body">
              <strong>{resumo.reembolsos_venda_abertos}</strong> {resumo.reembolsos_venda_abertos === 1 ? "reembolso de pedido esperando" : "reembolsos de pedidos esperando"} você
            </span>
            <span className="text-[12.5px] font-semibold text-[var(--c7-accent)]">Ver</span>
          </button>
        ) : null}
        {(resumo.creditos?.antigos ?? 0) > 0 ? (
          <button type="button" onClick={onAbrirCreditos} className="c7w-alert" data-tom="ruim">
            <Clock3 size={16} />
            <span className="c7w-alert-body">
              <strong>{resumo.creditos?.antigos}</strong> {resumo.creditos?.antigos === 1 ? "crédito espera" : "créditos esperam"} a C7 há mais de 15 dias: decida
            </span>
            <span className="text-[12.5px] font-semibold text-[var(--c7-accent)]">Ver</span>
          </button>
        ) : null}
        {(c.colchao?.antigos ?? 0) > 0 ? (
          <button type="button" onClick={onAbrirAdiantados} className="c7w-alert" data-tom="ruim">
            <Clock3 size={16} />
            <span className="c7w-alert-body">
              <strong>{c.colchao?.antigos}</strong> {c.colchao?.antigos === 1 ? "reembolso adiantado que a C7 deve" : "reembolsos adiantados que a C7 deve"} há mais de 30 dias
            </span>
            <span className="text-[12.5px] font-semibold text-[var(--c7-accent)]">Ver</span>
          </button>
        ) : null}
        {resumo.reembolsos_abertos + resumo.reembolsos_incertos > 0 ? (
          <button type="button" onClick={onAbrirReembolsos} className="c7w-alert" data-tom={resumo.reembolsos_incertos > 0 ? "ruim" : undefined}>
            <Inbox size={16} />
            <span className="c7w-alert-body">
              <strong>{resumo.reembolsos_abertos}</strong> {resumo.reembolsos_abertos === 1 ? "reembolso esperando" : "reembolsos esperando"} você
              {resumo.reembolsos_incertos > 0 ? (
                <span className="text-[var(--c7-bad)]">
                  {" "}
                  · {resumo.reembolsos_incertos} PIX sem confirmação
                </span>
              ) : null}
            </span>
            <span className="text-[12.5px] font-semibold text-[var(--c7-accent)]">Ver</span>
          </button>
        ) : null}

        <Cartao
          titulo={
            <span className="flex flex-wrap items-center gap-2">
              Conferência
              {c.ok && c.diferenca !== null ? (
                <Etiqueta tom={c.menor ? "ruim" : "bom"} ponto>
                  {c.menor ? "Carteira menor que os saldos" : "Carteira cobre os saldos"}
                </Etiqueta>
              ) : null}
            </span>
          }
          sub="Carteira da C7 × dinheiro que precisa estar nela: Saldos Velo, reservado, saques e colchão."
          acao={
            <button type="button" onClick={() => conferir.mutate()} disabled={conferir.isPending} className="c7w-btn c7w-btn--sm">
              {conferir.isPending ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
              {conferir.isPending ? "Conferindo..." : "Registrar agora"}
            </button>
          }
        >
          {!c.ok ? (
            <div className="c7w-alert mb-3" data-tom="ruim" role="alert">
              <AlertTriangle size={15} />
              <div className="c7w-alert-body text-[12.5px]">Não deu para ler a carteira da C7: {c.erro}</div>
            </div>
          ) : null}
          <div className="c7w-stats c7w-stats--hero">
            <Numero rotulo="Carteira da C7" icone={Wallet} valor={brl(c.carteira_c7)} nota="Saldo na C7 agora" />
            <Numero rotulo="Saldos Velo" icone={Landmark} valor={brl(c.soma_saldos)} nota="Soma do dinheiro dos vendedores" />
            <Numero
              rotulo="Diferença"
              valor={c.diferenca === null ? "—" : `${c.diferenca > 0 ? "+" : ""}${brl(c.diferenca)}`}
              tom={c.diferenca === null ? undefined : c.menor ? "ruim" : "bom"}
              nota={c.diferenca === null ? "Sem leitura da carteira" : c.menor ? "Falta para saldos, reservado, saques ou colchão" : "Carteira − Saldos Velo"}
            />
          </div>
          <div className="c7w-stats mt-2.5">
            <Numero
              rotulo="Reservado"
              valor={brl(reservadoTotal)}
              nota={emSaque > 0 ? `Lotes ${brl(c.em_pedidos)} · em saque ${brl(emSaque)}` : "Lotes pagos que a C7 ainda não cobrou e saques em andamento"}
            />
            <Numero rotulo="C7 deve à Velo" valor={brl(c.pendente_c7)} nota="Adiantado − sacado" />
            <Numero
              rotulo="Sobra sem explicação"
              valor={brl(sobra)}
              tom={sobra === null ? undefined : Math.abs(sobra) >= 0.01 ? "ruim" : "bom"}
              nota="Diferença − reservado − colchão − C7 deve à Velo (o certo é R$ 0,00)"
            />
          </div>
          {c.livro?.colchao_ok === false ? (
            <div className="c7w-alert mt-3" data-tom="ruim" role="alert">
              <AlertTriangle size={15} />
              <div className="c7w-alert-body text-[12.5px]">O saldo do colchão não bate com o livro dele. Não aprove reembolsos antes de conferir.</div>
            </div>
          ) : null}
          {c.livro ? (
            c.livro.ok === false && c.livro.divergentes.length + c.livro.saques_inconsistentes.length > 0 ? (
              <div className="c7w-alert mt-3" data-tom="ruim" role="alert">
                <AlertTriangle size={15} />
                <div className="c7w-alert-body text-[12.5px]">
                  <p className="font-semibold">Livro-caixa não bate. Não pague saques destes vendedores antes de conferir.</p>
                  <ul className="mt-1 space-y-0.5">
                    {c.livro.divergentes.map((d) => (
                      <li key={d.user_id}>
                        {d.nome}: saldo {brl(d.saldo)} × livro {brl(d.livro)} (diferença {brl(d.diferenca)})
                      </li>
                    ))}
                    {c.livro.saques_inconsistentes.map((s) => (
                      <li key={s.id}>
                        {s.nome}: saque de {brl(s.valor)} {s.problema === "sem_debito" ? "sem o débito no livro" : "com valor devolvido e ainda aberto"}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : c.livro.ok ? (
              <p className="c7w-muted mt-2.5 flex items-center gap-1.5">
                <CheckCircle2 size={13} className="text-[var(--c7-good)]" /> Livro-caixa confere: o saldo dos {c.livro.vendedores} vendedores bate com a soma dos lançamentos.
              </p>
            ) : null
          ) : null}
          {c.credito_auto?.ligado && c.credito_auto.sem_par !== null && Math.abs(c.credito_auto.sem_par) >= 0.01 ? (
            <p className="c7w-muted mt-1.5">
              "C7 creditou" automático: {brl(c.credito_auto.sem_par)} na carteira ainda sem par com adiantados ou créditos "a entrar".
            </p>
          ) : null}
          {(c.a_entrar ?? 0) > 0 ? (
            <p className="c7w-muted mt-2.5">
              A entrar: <strong className="c7w-strong">{brl(c.a_entrar)}</strong> que a C7 ainda vai creditar aos vendedores. Não conta na conferência nem na trava da fila; se a C7 já creditou e você não marcou, aparece como sobra.
            </p>
          ) : null}
          <div className="c7w-meta">
            <span>
              <Send size={12} /> Chave hoje: {brl(c.gasto_hoje)} de {brl(c.limite_diario)}
              {usoChave !== null ? ` (${usoChave}%)` : ""}
            </span>
            <span>
              <Clock3 size={12} /> Conferência automática:{" "}
              {resumo.ultima_conferencia ? (
                <span style={{ color: resumo.ultima_conferencia.menor ? "var(--c7-bad)" : undefined }}>
                  {dataHora(resumo.ultima_conferencia.em)}
                  {resumo.ultima_conferencia.menor ? " · carteira menor" : " · ok"}
                </span>
              ) : (
                "ainda não rodou"
              )}
            </span>
          </div>
        </Cartao>
        {c.colchao ? <CartaoColchao colchao={c.colchao} onVerAdiantados={onAbrirAdiantados} /> : null}
      </div>

      <Cartao titulo="Interruptores" sub="Toda mudança pede confirmação.">
        <CartaoPublico publico={i.publico} modo={i.compra_api} apiFora={i.api_fora} />

        <div className="c7w-sep" />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold">Reembolso automático</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--c7-text-3)]">
              {i.reembolso_automatico
                ? "Ligado: reembolso de venda que passa nas conferências (produto ainda não enviado, venda cancelada no ML há até 48 h) é aprovado sozinho e o colchão paga na hora."
                : "Desligado: todo reembolso de venda espera a sua aprovação."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={i.reembolso_automatico}
            aria-label="Reembolso automático"
            className="c7w-switch mt-0.5"
            onClick={() =>
              abrir({
                campo: "reembolso_automatico",
                valor: !i.reembolso_automatico,
                titulo: i.reembolso_automatico ? "Desligar o reembolso automático?" : "Ligar o reembolso automático?",
                texto: i.reembolso_automatico
                  ? "Todo reembolso volta a esperar a sua aprovação."
                  : 'Reembolsos de venda que passarem nas conferências serão aprovados sozinhos, depois de consultar o pedido na C7, e o colchão paga na hora. Sem saldo no colchão, ficam "a entrar". Parciais continuam esperando você. Resumo às 20h e alerta se fugir do normal. Saques seguem manuais.',
              })
            }
          />
        </div>

        <p className="mt-2 text-[12px] leading-snug text-[var(--c7-text-3)]">
          Sem teto diário: o limite é o saldo do colchão. O vendedor usa o valor na hora e só saca depois de 7 dias. Você recebe um resumo às 20h e um alerta na hora se fugir do normal (mesmo vendedor com 3 ou mais no dia, ou total do dia acima do dobro da média de 14 dias). Reembolso parcial no ML sempre espera você.
        </p>

        <div className="c7w-sep" />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold">"C7 creditou" automático</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--c7-text-3)]">
              {i.credito_automatico
                ? "Ligado: quando a carteira da C7 sobe o valor exato de adiantados da Velo ou de créditos \"a entrar\", o adiantado volta para o colchão e o crédito vai para o vendedor. Valor que não fecha, ou dois de mesmo valor, espera você."
                : "Desligado: você marca \"C7 creditou\" em Pendências."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={i.credito_automatico === true}
            aria-label="C7 creditou automático"
            className="c7w-switch mt-0.5"
            onClick={() =>
              abrir({
                campo: "credito_automatico",
                valor: !i.credito_automatico,
                titulo: i.credito_automatico ? 'Desligar o "C7 creditou" automático?' : 'Ligar o "C7 creditou" automático?',
                texto: i.credito_automatico
                  ? 'Os créditos voltam a esperar você marcar "C7 creditou".'
                  : "A partir da próxima leitura da carteira, o que a C7 creditar e fechar exato (mesmo valor em duas leituras seguidas) volta para o colchão, se foi adiantado pela Velo, ou vai para o vendedor, se estava \"a entrar\". Antes de ligar, marque os créditos que a C7 já fez.",
              })
            }
          />
        </div>
      </Cartao>

      <Confirmar
        aberto={mudanca !== null}
        titulo={mudanca?.titulo ?? ""}
        texto={mudanca?.texto ?? ""}
        rotulo="Confirmar"
        pendente={mudar.isPending}
        erro={mudar.erro}
        onConfirmar={() => mudanca && mudar.mutate(mudanca)}
        onFechar={() => setMudanca(null)}
      />
    </div>
  );
}

// ── reembolsos ──────────────────────────────────────────────────────────────
type AcaoReembolso =
  | { tipo: "pago"; r: Reembolso; e2e: string; alto: boolean }
  | { tipo: "recusar"; r: Reembolso; motivo: string };

// ── saques da semana (manual desde 22/12/2026) ──────────────────────────────
// A ValidaPay só paga a própria conta da Velo: o admin faz cada PIX no banco e marca como
// pago colando o ID da transação (E2E). Valor travado, E2E único, acima de R$ 500 pede
// confirmação extra. Cada semana mostra o total marcado como pago, para bater com o extrato.
type ChaveSaque = { tela: string | null; copiar: string | null; tipo: string | null };
type SaqueDaSemana = {
  id: string; valor: number; status: Reembolso["status"]; erro: string | null; pedido_em: string;
  chave: ChaveSaque; e2e_id: string | null; pago_em: string | null; pago_por: string | null; vendedor: Vendedor;
};
type GrupoSaques = {
  dia: string; dia_texto: string; vencido: boolean; hoje: boolean;
  total_a_pagar: number; a_pagar: number; total_pago: number; pagos: number;
  retirada_validapay: { valor: number; status: string; erro: string | null } | null;
  linhas: SaqueDaSemana[];
};
type AcaoSaque = { tipo: "pago"; s: SaqueDaSemana; e2e: string; alto: boolean } | { tipo: "nao_pago"; s: SaqueDaSemana; motivo: string } | { tipo: "retirar"; g: GrupoSaques };

// Normalização igual à da c7-carteira-admin: aceita espaços, hífens e minúsculas.
const limparE2e = normalizarE2e;
const valorParaColar = (v: number) => v.toFixed(2).replace(".", ",");

async function copiar(texto: string, oque: string) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(texto);
    ok = true;
  } catch {
    ok = copiarAntigo(texto);
  }
  if (ok) veloToast.success(`${oque} copiad${oque.endsWith("a") ? "a" : "o"}.`);
  else veloToast.error("Não deu para copiar. Selecione e copie.");
}

const STATUS_SAQUE: Record<string, { rotulo: string; tom?: Tom }> = {
  pendente: { rotulo: "Em saque", tom: "aviso" },
  enviando: { rotulo: "Em saque", tom: "aviso" },
  falhou: { rotulo: "Conferir", tom: "ruim" },
  enviado: { rotulo: "Pago", tom: "bom" },
  recusado: { rotulo: "Não pago", tom: undefined },
};

function LinhaSaque({ s, onAcao }: { s: SaqueDaSemana; onAcao: (a: AcaoSaque) => void }) {
  const aberto = s.status === "pendente" || s.status === "enviando" || s.status === "falhou";
  const st = STATUS_SAQUE[s.status] ?? { rotulo: s.status };
  return (
    <li className="c7w-saque">
      <div className="c7w-saque-topo">
        <span className="min-w-0 flex-1">
          <span className="c7w-strong flex flex-wrap items-center gap-1.5">
            <span className="truncate">{s.vendedor.nome}</span>
            <Etiqueta tom={st.tom} ponto>{st.rotulo}</Etiqueta>
            {s.valor > 500 && aberto ? <Etiqueta tom="aviso">Acima de R$ 500</Etiqueta> : null}
          </span>
          <span className="c7w-muted block">pedido {dataHora(s.pedido_em)}</span>
        </span>
        <span className="c7w-saque-valor">{brl(s.valor)}</span>
      </div>
      <div className="c7w-saque-dados">
        <span className="c7w-saque-campo">
          <span className="c7w-muted">Chave Pix{s.chave.tipo ? ` · ${s.chave.tipo}` : ""}</span>
          <span className="c7w-saque-chave">{s.chave.tela ?? <span className="c7w-neg-alert font-semibold">sem chave</span>}</span>
        </span>
        {aberto ? (
          <span className="c7w-actions">
            <button type="button" disabled={!s.chave.copiar} onClick={() => s.chave.copiar && void copiar(s.chave.copiar, "Chave")} className="c7w-btn c7w-btn--sm">
              <Copy size={13} /> Chave
            </button>
            <button type="button" onClick={() => void copiar(valorParaColar(s.valor), "Valor")} className="c7w-btn c7w-btn--sm">
              <Copy size={13} /> Valor
            </button>
          </span>
        ) : null}
      </div>
      {s.status === "enviado" ? (
        <p className="c7w-muted mt-1.5 break-all">
          E2E {s.e2e_id} · {s.pago_por ?? "admin"} · {s.pago_em ? dataHora(s.pago_em) : ""}
        </p>
      ) : s.status === "recusado" && s.erro ? (
        <p className="c7w-muted mt-1.5">{s.erro}</p>
      ) : null}
      {aberto ? (
        <div className="c7w-actions c7w-saque-acoes mt-2.5">
          <button type="button" onClick={() => onAcao({ tipo: "nao_pago", s, motivo: "" })} className="c7w-btn c7w-btn--sm">
            Não pago
          </button>
          <button type="button" disabled={!s.chave.copiar} onClick={() => onAcao({ tipo: "pago", s, e2e: "", alto: false })} className="c7w-btn c7w-btn--sm c7w-btn--primary">
            <CheckCircle2 size={13} /> Marcar como pago
          </button>
        </div>
      ) : null}
    </li>
  );
}

/** modo "retirada" (aba C7): só o total pago de cada semana e a retirada da ValidaPay. */
function CartaoSaquesSemana({ modo = "pagar" }: { modo?: "pagar" | "retirada" }) {
  const retirada = modo === "retirada";
  const [acao, setAcao] = useState<AcaoSaque | null>(null);
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const q = useQuery({
    queryKey: ["c7-carteira", "saques-semana"],
    queryFn: () => chamar<Resposta & { grupos: GrupoSaques[]; validapay_saque_configurado?: boolean }>({ acao: "saques_semana" }),
  });
  const executar = useAcaoDeDialogo(
    (a: AcaoSaque) =>
      a.tipo === "pago"
        ? chamar<Resposta>({ acao: "marcar_pago", id: a.s.id, e2e: limparE2e(a.e2e), confirmar_alto: a.alto })
        : a.tipo === "nao_pago"
          ? chamar<Resposta>({ acao: "marcar_nao_pago", id: a.s.id, motivo: a.motivo })
          : chamar<Resposta>({ acao: "validapay_retirar", dia: a.g.dia }),
    "Feito.",
    () => setAcao(null),
  );
  const abrir = (a: AcaoSaque) => {
    executar.limparErro();
    setAcao(a);
  };
  const todosGrupos = q.data?.ok === false ? [] : q.data?.grupos ?? [];
  const grupos = retirada ? todosGrupos.filter((g) => g.total_pago > 0) : todosGrupos;
  const e2eOk = acao?.tipo === "pago" && E2E_RE.test(limparE2e(acao.e2e));
  const precisaAlto = acao?.tipo === "pago" && acao.s.valor > 500;
  const bloqueado = acao?.tipo === "pago" ? !e2eOk || (precisaAlto && !acao.alto) : false;

  return (
    <Cartao
      titulo={retirada ? "Retirada da ValidaPay" : "Saques da semana"}
      sub={
        retirada
          ? "Depois de pagar os saques da semana no banco, traga o total marcado como pago da ValidaPay para a conta da Velo (mesma titularidade). Uma vez por semana."
          : "Pedidos até quinta são pagos na sexta. Faça cada PIX no banco, na chave do momento do pedido, e marque como pago com o ID da transação (E2E) do comprovante."
      }
    >
      {retirada && q.data?.ok !== false && !q.isLoading && !q.data?.validapay_saque_configurado ? (
        <p className="c7w-muted mb-3">A retirada está desligada: falta o secret VALIDAPAY_SAQUE_CHAVE_PIX (chave Pix da conta da Velo) nas Edge Functions.</p>
      ) : null}
      {q.isLoading ? (
        <Carregando />
      ) : q.isError || q.data?.ok === false ? (
        <ErroCarga mensagem={mensagemDe(q.data, q.error)} onTentar={() => void q.refetch()} />
      ) : grupos.length === 0 ? (
        retirada ? (
          <Vazio icone={Landmark} titulo="Nada para trazer" texto="Quando houver saques marcados como pagos na semana, o total aparece aqui." />
        ) : (
          <Vazio icone={CheckCircle2} tom="bom" titulo="Nenhum saque esperando" texto="Quando um vendedor pedir o saque do saldo liberado, ele entra no pagamento da sexta." />
        )
      ) : (
        <div className="c7w-list">
          {grupos.map((g) => {
            const mostrar = abertos[g.dia] ?? g.a_pagar > 0;
            return (
              <div key={g.dia} className="c7w-item">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                    <p className="c7w-strong flex flex-wrap items-center gap-2">
                      <span className="capitalize">{g.dia_texto}</span>
                      {g.vencido ? <Etiqueta tom="ruim" ponto>Atrasado</Etiqueta> : g.hoje ? <Etiqueta tom="info" ponto>Hoje</Etiqueta> : null}
                    </p>
                    <p className="c7w-muted mt-0.5">
                      {g.a_pagar > 0 ? `${g.a_pagar} a pagar (${brl(g.total_a_pagar)}) · ` : ""}
                      {g.pagos} {g.pagos === 1 ? "pago" : "pagos"}
                    </p>
                  </div>
                  <div className="mr-auto sm:mr-0 sm:text-right">
                    <p className="c7w-muted">Marcado como pago</p>
                    <p className="text-[18px] font-semibold tabular-nums">{brl(g.total_pago)}</p>
                  </div>
                  {retirada ? null : (
                    <div className="c7w-actions">
                      <button type="button" onClick={() => setAbertos((a) => ({ ...a, [g.dia]: !mostrar }))} className="c7w-btn c7w-btn--sm">
                        {mostrar ? "Esconder" : "Ver"}
                      </button>
                    </div>
                  )}
                </div>
                {mostrar && !retirada ? (
                  <ul className="c7w-saques">
                    {g.linhas.map((l) => <LinhaSaque key={l.id} s={l} onAcao={abrir} />)}
                  </ul>
                ) : null}
                {retirada && g.total_pago > 0 && q.data?.validapay_saque_configurado ? (
                  <div className="c7w-meta">
                    {g.retirada_validapay && g.retirada_validapay.status !== "falhou" ? (
                      <span>
                        <Landmark size={12} /> ValidaPay → conta da Velo: {brl(g.retirada_validapay.valor)} ·{" "}
                        {g.retirada_validapay.status === "enviado" ? "feito" : g.retirada_validapay.status === "processando" ? "processando" : "sem confirmação: confira na ValidaPay"}
                      </span>
                    ) : (
                      <button type="button" onClick={() => abrir({ tipo: "retirar", g })} className="c7w-btn c7w-btn--sm">
                        <Landmark size={13} /> Trazer {brl(g.total_pago)} da ValidaPay
                      </button>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      <Confirmar
        aberto={acao !== null}
        icone={acao?.tipo === "pago" ? CheckCircle2 : acao?.tipo === "retirar" ? Landmark : Undo2}
        titulo={
          acao?.tipo === "pago"
            ? `Marcar como pago: ${brl(acao.s.valor)} para ${acao.s.vendedor.nome}?`
            : acao?.tipo === "nao_pago"
              ? "Marcar este saque como não pago?"
              : acao?.tipo === "retirar"
                ? `Trazer ${brl(acao.g.total_pago)} da ValidaPay?`
                : ""
        }
        texto={
          acao?.tipo === "pago" ? (
            <>
              Só marque depois de fazer o PIX de <strong>{brl(acao.s.valor)}</strong> para <strong>{acao.s.chave.tela}</strong>. O valor não muda e não dá para desfazer.
            </>
          ) : acao?.tipo === "nao_pago" ? (
            "O valor volta para o saldo disponível do vendedor, que recebe um aviso. Use quando o PIX não foi feito (chave errada, vendedor pediu para cancelar)."
          ) : acao?.tipo === "retirar" ? (
            `Saca da ValidaPay para a conta bancária da Velo (mesma titularidade) o total marcado como pago em ${acao.g.dia_texto}. Uma vez por semana; tem taxa de R$ 0,47 da ValidaPay.`
          ) : (
            ""
          )
        }
        rotulo={acao?.tipo === "pago" ? "Marcar como pago" : acao?.tipo === "nao_pago" ? "Não pago" : "Trazer"}
        perigo={acao?.tipo === "nao_pago"}
        pendente={executar.isPending}
        erro={executar.erro}
        bloqueado={bloqueado}
        onConfirmar={() => acao && !bloqueado && executar.mutate(acao)}
        onFechar={() => setAcao(null)}
      >
        {acao?.tipo === "pago" ? (
          <>
            <label className="c7w-field">
              ID da transação (E2E) do comprovante
              <input
                value={acao.e2e}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                placeholder="E12345678202612221500ABCDEFGHIJK"
                aria-invalid={acao.e2e.trim() !== "" && !e2eOk}
                onChange={(e) => setAcao({ ...acao, e2e: e.target.value })}
                className="c7w-input font-mono"
              />
              {acao.e2e.trim() !== "" && !e2eOk ? (
                <span className="c7w-field-error">
                  {limparE2e(acao.e2e).length !== 32 ? `Tem ${limparE2e(acao.e2e).length} de 32 caracteres. ` : ""}O E2E começa com E e tem 32 letras e números. Copie do comprovante do PIX.
                </span>
              ) : e2eOk && limparE2e(acao.e2e) !== acao.e2e ? (
                <span className="c7w-muted mt-1.5 block break-all">Vai ser salvo como {limparE2e(acao.e2e)}</span>
              ) : null}
            </label>
            <details className="c7w-ajuda mt-2">
              <summary>Onde acho o E2E no comprovante?</summary>
              <p>
                No comprovante do PIX que você fez no banco, procure <strong>ID da transação</strong>, <strong>Identificador</strong>, <strong>ID/Código E2E</strong> ou <strong>End to End</strong>. É um código que começa com <strong>E</strong> e tem 32 letras e números (ex.: E12345678202612221500ABCDEFGHIJK). Pode colar com espaços, hífens ou em minúsculas: a Velo arruma.
              </p>
            </details>
            {precisaAlto ? (
              <label className="c7w-check mt-3">
                <input type="checkbox" checked={acao.alto} onChange={(e) => setAcao({ ...acao, alto: e.target.checked })} />
                <span>Confirmo que conferi a chave e o valor de {brl(acao.s.valor)} no comprovante (saque acima de R$ 500).</span>
              </label>
            ) : null}
          </>
        ) : acao?.tipo === "nao_pago" ? (
          <label className="c7w-field">
            Motivo (o vendedor vai ler)
            <input value={acao.motivo} onChange={(e) => setAcao({ ...acao, motivo: e.target.value })} className="c7w-input" placeholder="Ex.: chave Pix não encontrada no banco" />
          </label>
        ) : null}
      </Confirmar>
    </Cartao>
  );
}

function AbaReembolsos() {
  const [filtro, setFiltro] = useState<"abertos" | "todos">("abertos");
  const [pagina, setPagina] = useState(0);
  const [acao, setAcao] = useState<AcaoReembolso | null>(null);
  const q = useQuery({
    queryKey: ["c7-carteira", "reembolsos", filtro, pagina],
    queryFn: () => chamar<Resposta & { linhas: Reembolso[]; total: number }>({ acao: "reembolsos", filtro, pagina }),
    placeholderData: keepPreviousData,
  });

  const executar = useAcaoDeDialogo(
    (a: AcaoReembolso) =>
      a.tipo === "pago"
        ? chamar<Resposta>({ acao: "marcar_pago", id: a.r.id, e2e: limparE2e(a.e2e), confirmar_alto: a.alto })
        : a.r.tipo === "saldo"
          ? chamar<Resposta>({ acao: "marcar_nao_pago", id: a.r.id, motivo: a.motivo })
          : chamar<Resposta>({ acao: "recusar_reembolso", id: a.r.id, motivo: a.motivo }),
    "Feito.",
    () => setAcao(null),
  );
  const abrir = (a: AcaoReembolso) => {
    executar.limparErro();
    setAcao(a);
  };

  const linhas = q.data?.ok === false ? [] : q.data?.linhas ?? [];
  const botoes = (r: Reembolso) => {
    // Manual desde 22/12/2026: o PIX é feito no banco e marcado com o E2E do comprovante.
    if (r.status === "pendente" || r.status === "falhou" || r.status === "enviando") {
      return (
        <>
          <button type="button" onClick={() => abrir({ tipo: "recusar", r, motivo: "" })} className="c7w-btn c7w-btn--sm">
            {r.tipo === "saldo" ? "Não pago" : "Recusar"}
          </button>
          <button type="button" disabled={!r.pix_atual} onClick={() => abrir({ tipo: "pago", r, e2e: "", alto: false })} className="c7w-btn c7w-btn--sm c7w-btn--primary">
            <CheckCircle2 size={13} /> Marcar como pago
          </button>
        </>
      );
    }
    return null;
  };

  const detalhe = (r: Reembolso) => (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <Etiqueta tom={STATUS_REEMBOLSO[r.status].tom} ponto>
          {STATUS_REEMBOLSO[r.status].rotulo}
        </Etiqueta>
        <Etiqueta>{r.tipo === "pedido" ? "Pedido não saiu" : "Saque do saldo"}</Etiqueta>
        {r.pedido_pelo_vendedor ? <Etiqueta tom="info">Pedido pelo vendedor</Etiqueta> : null}
      </div>
      <p className="mt-2 text-[13px] text-[var(--c7-text-2)]">{r.motivo}</p>
      {r.compra ? (
        <p className="c7w-muted mt-1 break-words">
          C7 nº {r.compra.c7_pedido_id ?? "—"} · {r.compra.c7_status ?? "—"} · pago {brl(r.compra.valor_pago)} · ML {r.compra.ml_order_ids?.join(", ")}
        </p>
      ) : null}
      <p className="c7w-muted mt-0.5 break-words">
        Pix: {r.pix_atual ?? <span className="c7w-neg-alert font-semibold">sem chave</span>} · aberto {dataHora(r.created_at)}
        {r.enviado_em ? ` · enviado ${dataHora(r.enviado_em)}` : ""}
      </p>
      {r.erro ? (
        <p className="mt-1 text-[12px]" style={{ color: r.status === "enviando" || r.status === "falhou" ? "var(--c7-bad)" : "var(--c7-text-3)" }}>
          {r.erro}
        </p>
      ) : null}
    </>
  );

  const e2eOk = acao?.tipo === "pago" && E2E_RE.test(limparE2e(acao.e2e));
  const precisaAlto = acao?.tipo === "pago" && acao.r.valor > 500;
  const valorInvalido = acao?.tipo === "pago" ? !e2eOk || (precisaAlto && !acao.alto) : false;

  return (
    <Cartao
      titulo="Reembolsos"
      sub="Um por compra, até o que o vendedor pagou. O PIX é feito à mão no banco e marcado como pago com o ID da transação (E2E)."
      acao={
        <div className="c7w-filter" role="group" aria-label="Filtro">
          {(["abertos", "todos"] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filtro === f}
              onClick={() => {
                setFiltro(f);
                setPagina(0);
              }}
            >
              {f === "abertos" ? "Abertos" : "Todos"}
            </button>
          ))}
        </div>
      }
    >
      {q.isLoading ? (
        <Carregando />
      ) : q.isError || q.data?.ok === false ? (
        <ErroCarga mensagem={mensagemDe(q.data, q.error)} onTentar={() => void q.refetch()} />
      ) : linhas.length === 0 ? (
        filtro === "abertos" ? (
          <Vazio icone={CheckCircle2} tom="bom" titulo="Nenhum reembolso esperando" texto="Tudo em dia. Quando um pedido não sair na C7 ou um vendedor pedir o Saldo Velo de volta, aparece aqui." />
        ) : (
          <Vazio icone={Inbox} titulo="Nenhum reembolso ainda" texto="Os reembolsos de pedido e as devoluções de saldo vão ficar registrados aqui." />
        )
      ) : (
        <>
          <div className="c7w-list c7w-desk">
            {linhas.map((r) => (
              <div key={r.id} className="c7w-item flex items-start gap-4">
                <div className="w-44 shrink-0">
                  <p className="c7w-strong truncate">{r.vendedor.nome}</p>
                  <p className="c7w-muted truncate">{r.vendedor.email}</p>
                </div>
                <div className="min-w-0 flex-1">{detalhe(r)}</div>
                <div className="w-24 shrink-0 text-right text-[16px] font-semibold tabular-nums">{brl(r.valor)}</div>
                <div className="c7w-actions w-52 shrink-0 justify-end">{botoes(r)}</div>
              </div>
            ))}
          </div>
          <div className="c7w-mcards c7w-mob">
            {linhas.map((r) => (
              <div key={r.id} className="c7w-mcard">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="c7w-strong truncate">{r.vendedor.nome}</p>
                    <p className="c7w-muted truncate">{r.vendedor.email}</p>
                  </div>
                  <p className="shrink-0 text-[16px] font-semibold tabular-nums">{brl(r.valor)}</p>
                </div>
                <div className="mt-2.5">{detalhe(r)}</div>
                {botoes(r) ? <div className="c7w-actions c7w-actions--fill mt-3">{botoes(r)}</div> : null}
              </div>
            ))}
          </div>
          <Paginacao pagina={pagina} total={q.data?.total ?? 0} onPagina={setPagina} />
        </>
      )}

      <Confirmar
        aberto={acao !== null}
        icone={acao?.tipo === "recusar" ? X : CheckCircle2}
        titulo={
          acao?.tipo === "pago"
            ? `Marcar como pago: ${brl(acao.r.valor)} para ${acao.r.vendedor.nome}?`
            : acao?.tipo === "recusar"
              ? acao.r.tipo === "saldo"
                ? "Marcar este saque como não pago?"
                : "Recusar este reembolso?"
              : ""
        }
        texto={
          acao?.tipo === "pago" ? (
            <>
              Só marque depois de fazer o PIX de <strong>{brl(acao.r.valor)}</strong> para a chave <strong>{acao.r.pix_atual}</strong>. O valor não muda e não dá para desfazer.
            </>
          ) : acao?.tipo === "recusar" ? (
            acao.r.tipo === "saldo" ? "O valor volta para o saldo disponível do vendedor, que recebe um aviso." : "Nenhum dinheiro se move; o reembolso fica recusado."
          ) : (
            ""
          )
        }
        rotulo={acao?.tipo === "pago" ? "Marcar como pago" : acao?.tipo === "recusar" && acao.r.tipo === "saldo" ? "Não pago" : "Recusar"}
        perigo={acao?.tipo === "recusar"}
        pendente={executar.isPending}
        erro={executar.erro}
        bloqueado={valorInvalido}
        onConfirmar={() => acao && !valorInvalido && executar.mutate(acao)}
        onFechar={() => setAcao(null)}
      >
        {acao?.tipo === "pago" ? (
          <>
            <label className="c7w-field">
              ID da transação (E2E) do comprovante
              <input
                value={acao.e2e}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                placeholder="E12345678202612221500ABCDEFGHIJK"
                aria-invalid={acao.e2e.trim() !== "" && !e2eOk}
                onChange={(e) => setAcao({ ...acao, e2e: e.target.value })}
                className="c7w-input font-mono"
              />
              {acao.e2e.trim() !== "" && !e2eOk ? <span className="c7w-field-error">O E2E tem 32 caracteres e começa com E. Copie do comprovante do PIX.</span> : null}
            </label>
            {precisaAlto ? (
              <label className="c7w-check mt-3">
                <input type="checkbox" checked={acao.alto} onChange={(e) => setAcao({ ...acao, alto: e.target.checked })} />
                <span>Confirmo que conferi a chave e o valor de {brl(acao.r.valor)} no comprovante (acima de R$ 500).</span>
              </label>
            ) : null}
          </>
        ) : null}
        {acao?.tipo === "recusar" ? (
          <label className="c7w-field">
            Motivo (opcional)
            <input value={acao.motivo} onChange={(e) => setAcao({ ...acao, motivo: e.target.value })} className="c7w-input" placeholder="Ex.: pedido saiu depois" />
          </label>
        ) : null}
      </Confirmar>
    </Cartao>
  );
}

// ── saldos ──────────────────────────────────────────────────────────────────
type LinhaSaldo = Vendedor & { saldo: number; atualizado_em: string };

function useBusca(inicial = "") {
  const [texto, setTexto] = useState(inicial);
  const [busca, setBusca] = useState(inicial);
  useEffect(() => {
    const t = window.setTimeout(() => setBusca(texto.trim()), 350);
    return () => window.clearTimeout(t);
  }, [texto]);
  return { texto, setTexto, busca };
}

const CampoBusca = ({ valor, onMudar }: { valor: string; onMudar: (v: string) => void }) => (
  <label className="relative block min-w-0 flex-1">
    <span className="sr-only">Buscar vendedor</span>
    <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--c7-text-3)]" />
    <input
      type="search"
      value={valor}
      onChange={(e) => onMudar(e.target.value)}
      placeholder="Buscar por nome ou e-mail"
      className="c7w-input c7w-input--bare"
      style={{ paddingLeft: 34 }}
    />
  </label>
);

function AbaSaldos({ onVerLivro }: { onVerLivro: (v: Vendedor) => void }) {
  const { texto, setTexto, busca } = useBusca();
  const [pagina, setPagina] = useState(0);
  const [devolver, setDevolver] = useState<{ v: LinhaSaldo; valor: string } | null>(null);
  useEffect(() => setPagina(0), [busca]);
  const q = useQuery({
    queryKey: ["c7-carteira", "saldos", busca, pagina],
    queryFn: () => chamar<Resposta & { linhas: LinhaSaldo[]; total: number }>({ acao: "saldos", busca, pagina }),
    placeholderData: keepPreviousData,
  });
  const enviar = useAcaoDeDialogo(
    (d: { v: LinhaSaldo; valor: string }) => chamar<Resposta>({ acao: "devolver_saldo", user_id: d.v.user_id, valor: numero(d.valor) }),
    "Devolução enviada.",
    () => setDevolver(null),
  );
  const linhas = q.data?.ok === false ? [] : q.data?.linhas ?? [];
  const valorDev = devolver ? numero(devolver.valor) : 0;
  const devInvalido = devolver !== null && (!(valorDev > 0) || valorDev > devolver.v.saldo);

  const acoes = (l: LinhaSaldo) => (
    <>
      <button type="button" onClick={() => onVerLivro(l)} className="c7w-btn c7w-btn--sm">
        <BookOpen size={13} /> Livro
      </button>
      <button
        type="button"
        disabled={!(l.saldo > 0) || !l.tem_pix}
        title={!l.tem_pix ? "Sem chave Pix" : !(l.saldo > 0) ? "Sem saldo" : undefined}
        onClick={() => {
          enviar.limparErro();
          setDevolver({ v: l, valor: l.saldo.toFixed(2).replace(".", ",") });
        }}
        className="c7w-btn c7w-btn--sm"
      >
        <Undo2 size={13} /> Devolver
      </button>
    </>
  );

  return (
    <Cartao titulo="Saldos Velo" sub="Dinheiro de cada vendedor guardado na carteira da C7.">
      <div className="mb-4 flex gap-2">
        <CampoBusca valor={texto} onMudar={setTexto} />
      </div>
      {q.isLoading ? (
        <Carregando />
      ) : q.isError || q.data?.ok === false ? (
        <ErroCarga mensagem={mensagemDe(q.data, q.error)} onTentar={() => void q.refetch()} />
      ) : linhas.length === 0 ? (
        busca ? (
          <Vazio icone={Search} titulo="Ninguém com esse nome ou e-mail" texto="Confira a busca. Só aparecem vendedores que já tiveram Saldo Velo." />
        ) : (
          <Vazio icone={Wallet} titulo="Nenhum Saldo Velo ainda" texto="O saldo aparece quando um vendedor paga um PIX com troco ou quando um pedido não sai na C7." />
        )
      ) : (
        <>
          <div className="c7w-desk overflow-x-auto">
            <table className="c7w-table">
              <thead>
                <tr>
                  <th>Vendedor</th>
                  <th>Chave Pix</th>
                  <th className="c7w-num">Saldo Velo</th>
                  <th className="c7w-num">Atualizado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.user_id}>
                    <td>
                      <p className="c7w-strong">{l.nome}</p>
                      <p className="c7w-muted">{l.email}</p>
                    </td>
                    <td>{l.tem_pix ? <Etiqueta tom="bom">Cadastrada</Etiqueta> : <Etiqueta tom="ruim">Sem chave</Etiqueta>}</td>
                    <td className="c7w-num font-semibold" style={{ color: l.saldo < 0 ? "var(--c7-bad)" : undefined }}>
                      {brl(l.saldo)}
                    </td>
                    <td className="c7w-num c7w-muted">{dataHora(l.atualizado_em)}</td>
                    <td>
                      <div className="c7w-actions justify-end">{acoes(l)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="c7w-mcards c7w-mob">
            {linhas.map((l) => (
              <div key={l.user_id} className="c7w-mcard">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="c7w-strong truncate">{l.nome}</p>
                    <p className="c7w-muted truncate">{l.email}</p>
                  </div>
                  <p className="shrink-0 text-[16px] font-semibold tabular-nums" style={{ color: l.saldo < 0 ? "var(--c7-bad)" : undefined }}>
                    {brl(l.saldo)}
                  </p>
                </div>
                <div className="mt-2">{l.tem_pix ? <Etiqueta tom="bom">Chave Pix cadastrada</Etiqueta> : <Etiqueta tom="ruim">Sem chave Pix</Etiqueta>}</div>
                <div className="c7w-actions c7w-actions--fill mt-3">{acoes(l)}</div>
              </div>
            ))}
          </div>
          <Paginacao pagina={pagina} total={q.data?.total ?? 0} onPagina={setPagina} />
        </>
      )}
      <Confirmar
        aberto={devolver !== null}
        icone={Undo2}
        titulo={`Devolver o Saldo Velo de ${devolver?.v.nome ?? ""}?`}
        texto={
          <>
            Sai do Saldo Velo do vendedor e vai por PIX (ValidaPay) para a chave cadastrada. Não dá para desfazer. Saldo atual: <strong>{brl(devolver?.v.saldo)}</strong>.
          </>
        }
        rotulo={`Devolver ${brl(valorDev)}`}
        pendente={enviar.isPending}
        erro={enviar.erro}
        bloqueado={devInvalido}
        onConfirmar={() => devolver && !devInvalido && enviar.mutate(devolver)}
        onFechar={() => setDevolver(null)}
      >
        {devolver ? (
          <label className="c7w-field">
            Valor (R$)
            <input
              inputMode="decimal"
              value={devolver.valor}
              aria-invalid={devInvalido}
              onChange={(e) => setDevolver({ ...devolver, valor: e.target.value.replace(/[^\d.,]/g, "") })}
              className="c7w-input"
            />
            {devInvalido ? <span className="c7w-field-error">Entre R$ 0,01 e {brl(devolver.v.saldo)}.</span> : null}
          </label>
        ) : null}
      </Confirmar>
    </Cartao>
  );
}

// ── livro ───────────────────────────────────────────────────────────────────
function AbaLivro({ vendedor, onLimparVendedor }: { vendedor: Vendedor | null; onLimparVendedor: () => void }) {
  const { texto, setTexto, busca } = useBusca();
  const [tipo, setTipo] = useState("");
  const [pagina, setPagina] = useState(0);
  useEffect(() => setPagina(0), [busca, tipo, vendedor?.user_id]);
  const q = useQuery({
    queryKey: ["c7-carteira", "livro", vendedor?.user_id ?? "", busca, tipo, pagina],
    queryFn: () =>
      chamar<Resposta & { linhas: Movimento[]; total: number }>({ acao: "livro", user_id: vendedor?.user_id ?? null, busca: vendedor ? "" : busca, tipo: tipo || null, pagina }),
    placeholderData: keepPreviousData,
  });
  const linhas = q.data?.ok === false ? [] : q.data?.linhas ?? [];
  const filtrando = !!(vendedor || busca || tipo);
  const valor = (v: number) => (
    <span className={v > 0 ? "c7w-pos" : undefined}>
      {v > 0 ? "+" : ""}
      {brl(v)}
    </span>
  );
  return (
    <Cartao titulo="Livro-caixa" sub="Cada movimento do Saldo Velo, com o saldo depois dele.">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        {vendedor ? (
          <div className="c7w-chip-person">
            <span className="min-w-0 truncate text-[13px]">
              <strong>{vendedor.nome}</strong> <span className="text-[var(--c7-text-3)]">{vendedor.email}</span>
            </span>
            <button type="button" onClick={onLimparVendedor} aria-label="Ver todos os vendedores" className="c7w-btn c7w-btn--ghost c7w-btn--icon">
              <X size={14} />
            </button>
          </div>
        ) : (
          <CampoBusca valor={texto} onMudar={setTexto} />
        )}
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="c7w-select sm:w-52" aria-label="Tipo de lançamento">
          <option value="">Todos os tipos</option>
          {Object.entries(TIPOS_LIVRO).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      {q.isLoading ? (
        <Carregando />
      ) : q.isError || q.data?.ok === false ? (
        <ErroCarga mensagem={mensagemDe(q.data, q.error)} onTentar={() => void q.refetch()} />
      ) : linhas.length === 0 ? (
        filtrando ? (
          <Vazio icone={Search} titulo="Nada com esses filtros" texto="Tente outro tipo de lançamento ou limpe a busca." />
        ) : (
          <Vazio icone={BookOpen} titulo="Nenhum lançamento ainda" texto="Cada PIX recebido, pedido pago na C7 e devolução entra aqui, com o saldo depois." />
        )
      ) : (
        <>
          <div className="c7w-desk overflow-x-auto">
            <table className="c7w-table">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Vendedor</th>
                  <th>Lançamento</th>
                  <th className="c7w-num">Valor</th>
                  <th className="c7w-num">Saldo depois</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((m) => (
                  <tr key={m.id}>
                    <td className="c7w-muted whitespace-nowrap">{dataHora(m.created_at)}</td>
                    <td>{m.vendedor.nome}</td>
                    <td>
                      <p>{TIPOS_LIVRO[m.tipo] ?? m.tipo}</p>
                      {m.observacao ? <p className="c7w-muted">{m.observacao}</p> : null}
                    </td>
                    <td className="c7w-num font-semibold">{valor(m.valor)}</td>
                    <td className="c7w-num text-[var(--c7-text-2)]">{brl(m.saldo_depois)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="c7w-list c7w-mob">
            {linhas.map((m) => (
              <div key={m.id} className="c7w-item flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px]">{TIPOS_LIVRO[m.tipo] ?? m.tipo}</p>
                  <p className="c7w-muted truncate">
                    {m.vendedor.nome} · {dataHora(m.created_at)}
                  </p>
                  {m.observacao ? <p className="c7w-muted">{m.observacao}</p> : null}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[13.5px] font-semibold tabular-nums">{valor(m.valor)}</p>
                  <p className="c7w-muted tabular-nums">saldo {brl(m.saldo_depois)}</p>
                </div>
              </div>
            ))}
          </div>
          <Paginacao pagina={pagina} total={q.data?.total ?? 0} onPagina={setPagina} />
        </>
      )}
    </Cartao>
  );
}

// ── saques ──────────────────────────────────────────────────────────────────
function AbaSaques() {
  const [data, setData] = useState(hojeSP());
  const [valor, setValor] = useState("");
  const [obs, setObs] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const q = useQuery({
    queryKey: ["c7-carteira", "saques"],
    queryFn: () => chamar<Resposta & { linhas: Saque[]; adiantado: number; sacado: number; pendente: number }>({ acao: "saques" }),
  });
  const registrar = useAcaoDeDialogo(
    () => chamar<Resposta>({ acao: "registrar_saque", valor: numero(valor), data, observacao: obs }),
    "Saque registrado.",
    () => {
      setConfirmando(false);
      setValor("");
      setObs("");
    },
  );
  const v = numero(valor);
  const linhas = q.data?.ok === false ? [] : q.data?.linhas ?? [];
  const pendente = q.data?.pendente ?? 0;
  return (
    <div className="c7w-split c7w-split--par">
      <div className="flex min-w-0 flex-col gap-4">
        <Cartao titulo="Adiantado × sacado" sub="Reembolsos de pedido que a Velo pagou antes da C7 devolver.">
          {q.isError || q.data?.ok === false ? (
            <ErroCarga mensagem={mensagemDe(q.data, q.error)} onTentar={() => void q.refetch()} />
          ) : (
            <div className="c7w-stats" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))" }}>
              <Numero rotulo="Adiantado" valor={q.isLoading ? "…" : brl(q.data?.adiantado)} nota="Reembolsos de pedido e saques pagos" />
              <Numero rotulo="Sacado" valor={q.isLoading ? "…" : brl(q.data?.sacado)} nota="Saques da C7" />
              <Numero
                rotulo="Pendente"
                valor={q.isLoading ? "…" : brl(pendente)}
                tom={q.isLoading ? undefined : pendente > 0.009 ? "aviso" : "bom"}
                nota={pendente > 0.009 ? "A C7 deve à Velo" : "Nada a sacar"}
              />
            </div>
          )}
        </Cartao>
        <Cartao titulo="Registrar saque da C7" sub="Só registra aqui; o saque em si é feito no painel da C7.">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="c7w-field">
              Data
              <input type="date" value={data} max={hojeSP()} onChange={(e) => setData(e.target.value)} className="c7w-input" />
            </label>
            <label className="c7w-field">
              Valor (R$)
              <input inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, ""))} className="c7w-input" />
            </label>
          </div>
          <label className="c7w-field mt-3">
            Observação
            <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: saque pelo painel da C7" className="c7w-input" />
          </label>
          <button
            type="button"
            disabled={!(v > 0) || !data}
            onClick={() => {
              registrar.limparErro();
              setConfirmando(true);
            }}
            className="c7w-btn c7w-btn--primary c7w-btn--lg mt-4 w-full"
          >
            <Landmark size={15} /> Registrar saque
          </button>
        </Cartao>
      </div>
      <Cartao titulo="Saques registrados">
        {q.isLoading ? (
          <Carregando linhas={2} />
        ) : linhas.length === 0 ? (
          <Vazio icone={Landmark} titulo="Nenhum saque registrado" texto="Quando você sacar o adiantado no painel da C7, registre aqui para o pendente fechar." />
        ) : (
          <div className="c7w-list">
            {linhas.map((s) => (
              <div key={s.id} className="c7w-item flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium">{dataCurta(s.sacado_em)}</p>
                  {s.observacao ? <p className="c7w-muted break-words">{s.observacao}</p> : null}
                </div>
                <p className="shrink-0 text-[14px] font-semibold tabular-nums">{brl(s.valor)}</p>
              </div>
            ))}
          </div>
        )}
      </Cartao>
      <Confirmar
        aberto={confirmando}
        icone={Landmark}
        titulo="Registrar este saque?"
        texto={
          <>
            <strong>{brl(v)}</strong> sacados da carteira da C7 em {data ? dataCurta(data) : "—"}. Depois de registrado, não dá para apagar pela página.
          </>
        }
        rotulo="Registrar"
        pendente={registrar.isPending}
        erro={registrar.erro}
        onConfirmar={() => registrar.mutate(undefined)}
        onFechar={() => setConfirmando(false)}
      />
    </div>
  );
}

// ── reembolsos de pedidos (venda cancelada/reembolsada no ML) ──────────────
// Separado dos reembolsos do plano (página Reembolsos das assinaturas) e dos PIX.
type ReembolsoVenda = {
  id: string;
  ml_order_id: string;
  ml_order_ids: string[];
  valor: number;
  ml_situacao: "cancelada" | "reembolsada";
  ml_mudou_em: string | null;
  status: "pendente" | "aprovado" | "recusado";
  motivo_recusa: string | null;
  decidido_em: string | null;
  created_at: string;
  parcial?: boolean;
  aberto_pela_velo?: boolean;
  automatico?: boolean;
  verificacao: { em?: string; horas_desde?: number; conferencias?: string[]; ml?: Array<{ ml_order_id: string; situacao: string; status: string | null; mudou_em: string | null }> } | null;
  vendedor: Vendedor;
  compra: { c7_pedido_id: string | null; etq?: string | null; c7_status: string | null; estado: string; flex: boolean; valor_pago: number | null; taxa_flex: number; itens: string[]; feita_em: string | null; devolvida: boolean } | null;
};
const STATUS_VENDA: Record<ReembolsoVenda["status"], { rotulo: string; tom?: Tom }> = {
  pendente: { rotulo: "Esperando você", tom: "aviso" },
  aprovado: { rotulo: "Aprovado", tom: "bom" },
  recusado: { rotulo: "Recusado" },
};
type AcaoVenda = { tipo: "aprovar"; r: ReembolsoVenda } | { tipo: "recusar"; r: ReembolsoVenda; motivo: string };

function AbaReembolsosPedidos() {
  const [filtro, setFiltro] = useState<"abertos" | "todos">("abertos");
  const [pagina, setPagina] = useState(0);
  const [acao, setAcao] = useState<AcaoVenda | null>(null);
  const q = useQuery({
    queryKey: ["c7-carteira", "reembolsos-venda", filtro, pagina],
    queryFn: () => chamar<Resposta & { linhas: ReembolsoVenda[]; total: number }>({ acao: "reembolsos_venda", filtro, pagina }),
    placeholderData: keepPreviousData,
  });
  const executar = useAcaoDeDialogo(
    (a: AcaoVenda) =>
      a.tipo === "aprovar"
        ? chamar<Resposta>({ acao: "aprovar_reembolso_venda", id: a.r.id })
        : chamar<Resposta>({ acao: "recusar_reembolso_venda", id: a.r.id, motivo: a.motivo }),
    "Feito.",
    () => setAcao(null),
  );
  const abrir = (a: AcaoVenda) => {
    executar.limparErro();
    setAcao(a);
  };
  const linhas = q.data?.ok === false ? [] : q.data?.linhas ?? [];
  const motivoCurto = acao?.tipo === "recusar" && acao.motivo.trim().length < 5;

  const botoes = (r: ReembolsoVenda) =>
    r.status === "pendente" ? (
      <>
        <button type="button" onClick={() => abrir({ tipo: "aprovar", r })} className="c7w-btn c7w-btn--sm c7w-btn--primary">
          <CheckCircle2 size={13} /> Aprovar
        </button>
        <button type="button" onClick={() => abrir({ tipo: "recusar", r, motivo: "" })} className="c7w-btn c7w-btn--sm">
          Recusar
        </button>
      </>
    ) : null;

  const detalhe = (r: ReembolsoVenda) => {
    const c = r.compra;
    const produto = c?.valor_pago !== null && c?.valor_pago !== undefined ? Math.max(0, c.valor_pago - (c.flex ? c.taxa_flex : 0)) : null;
    return (
      <>
        <div className="flex flex-wrap items-center gap-1.5">
          <Etiqueta tom={STATUS_VENDA[r.status].tom} ponto>
            {STATUS_VENDA[r.status].rotulo}
          </Etiqueta>
          <Etiqueta tom="ruim">{r.ml_situacao === "cancelada" ? "Cancelada no ML" : "Reembolsada no ML"}</Etiqueta>
          {r.verificacao?.horas_desde !== undefined ? <Etiqueta>{Math.round(r.verificacao.horas_desde)} h após o ML</Etiqueta> : null}
          {r.parcial ? <Etiqueta tom="aviso">Reembolso parcial no ML</Etiqueta> : null}
          {r.aberto_pela_velo ? <Etiqueta tom="info">Aberto pela Velo</Etiqueta> : null}
          {r.automatico ? <Etiqueta tom="info">Aprovado sozinho</Etiqueta> : null}
        </div>
        {r.parcial && r.status === "pendente" ? (
          <p className="c7w-neg-alert mt-2 text-[12.5px]">
            O comprador recebeu de volta só parte do valor no ML. Nunca é aprovado sozinho: confira no ML antes de aprovar o valor inteiro.
          </p>
        ) : null}
        <p className="c7w-muted mt-2 break-words">
          Venda ML {r.ml_order_ids.join(", ")} · no ML desde {dataHora(r.ml_mudou_em)} · pedido {dataHora(r.created_at)}
        </p>
        {c ? (
          <p className="mt-1 break-words text-[13px] text-[var(--c7-text-2)]">
            Pedido C7 {c.etq ?? c.c7_pedido_id ?? "—"} · {c.c7_status ?? c.estado} · pago {brl(c.valor_pago)}
            {c.flex ? ` (produto ${brl(produto)} + FLEX ${brl(c.taxa_flex)})` : ""}
            {c.itens.length ? ` · ${c.itens.join(", ")}` : ""}
          </p>
        ) : null}
        {r.verificacao?.conferencias?.length ? (
          <p className="c7w-muted mt-1 break-words">Verificação: {r.verificacao.conferencias.map((t) => `✓ ${t}`).join(" · ")}</p>
        ) : null}
        {c?.devolvida && r.status === "pendente" ? (
          <p className="mt-1 text-[12px]" style={{ color: "var(--c7-bad)" }}>Esta compra já tem crédito aberto por outro caminho (C7 cancelou ou produto errado).</p>
        ) : null}
        {r.status === "recusado" && r.motivo_recusa ? <p className="c7w-muted mt-1">Motivo: {r.motivo_recusa}</p> : null}
      </>
    );
  };

  return (
    <Cartao
      titulo="Reembolsos de pedidos"
      sub="Vendas canceladas ou reembolsadas no Mercado Livre que passaram na verificação (até 48 h, um por venda, até o que foi pago). Ao aprovar, a Velo consulta o pedido na C7: se não foi despachado, o colchão paga na hora."
      acao={
        <div className="c7w-filter" role="group" aria-label="Filtro">
          {(["abertos", "todos"] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filtro === f}
              onClick={() => {
                setFiltro(f);
                setPagina(0);
              }}
            >
              {f === "abertos" ? "Abertos" : "Todos"}
            </button>
          ))}
        </div>
      }
    >
      {q.isLoading ? (
        <Carregando />
      ) : q.isError || q.data?.ok === false ? (
        <ErroCarga mensagem={mensagemDe(q.data, q.error)} onTentar={() => void q.refetch()} />
      ) : linhas.length === 0 ? (
        filtro === "abertos" ? (
          <Vazio icone={CheckCircle2} tom="bom" titulo="Nenhum reembolso de pedido esperando" texto="Quando um vendedor pedir reembolso de uma venda cancelada no Mercado Livre e passar na verificação, aparece aqui." />
        ) : (
          <Vazio icone={Inbox} titulo="Nenhum reembolso de pedido ainda" />
        )
      ) : (
        <>
          <div className="c7w-list c7w-desk">
            {linhas.map((r) => (
              <div key={r.id} className="c7w-item flex items-start gap-4">
                <div className="w-44 shrink-0">
                  <p className="c7w-strong truncate">{r.vendedor.nome}</p>
                  <p className="c7w-muted truncate">{r.vendedor.email}</p>
                </div>
                <div className="min-w-0 flex-1">{detalhe(r)}</div>
                <div className="w-24 shrink-0 text-right text-[16px] font-semibold tabular-nums">{brl(r.valor)}</div>
                <div className="c7w-actions w-44 shrink-0 justify-end">{botoes(r)}</div>
              </div>
            ))}
          </div>
          <div className="c7w-mcards c7w-mob">
            {linhas.map((r) => (
              <div key={r.id} className="c7w-mcard">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="c7w-strong truncate">{r.vendedor.nome}</p>
                    <p className="c7w-muted truncate">{r.vendedor.email}</p>
                  </div>
                  <p className="shrink-0 text-[16px] font-semibold tabular-nums">{brl(r.valor)}</p>
                </div>
                <div className="mt-2.5">{detalhe(r)}</div>
                {botoes(r) ? <div className="c7w-actions c7w-actions--fill mt-3">{botoes(r)}</div> : null}
              </div>
            ))}
          </div>
          <Paginacao pagina={pagina} total={q.data?.total ?? 0} onPagina={setPagina} />
        </>
      )}

      <Confirmar
        aberto={acao !== null}
        icone={acao?.tipo === "aprovar" ? CheckCircle2 : X}
        titulo={acao?.tipo === "aprovar" ? `Aprovar ${brl(acao.r.valor)} para ${acao.r.vendedor.nome}?` : "Recusar este reembolso?"}
        texto={
          acao?.tipo === "aprovar"
            ? "A Velo consulta o pedido na C7 agora e só segue se ele não foi despachado. O colchão paga e o vendedor já pode usar o valor (saque em 7 dias). Se o colchão não cobrir, fica “a entrar”."
            : "Nenhum dinheiro se move. O vendedor recebe o motivo."
        }
        rotulo={acao?.tipo === "aprovar" ? "Aprovar" : "Recusar"}
        perigo={acao?.tipo === "recusar"}
        pendente={executar.isPending}
        erro={executar.erro}
        bloqueado={motivoCurto}
        onConfirmar={() => acao && !motivoCurto && executar.mutate(acao)}
        onFechar={() => setAcao(null)}
      >
        {acao?.tipo === "recusar" ? (
          <label className="c7w-field">
            Motivo (o vendedor vai ler)
            <input
              value={acao.motivo}
              onChange={(e) => setAcao({ ...acao, motivo: e.target.value.slice(0, 300) })}
              className="c7w-input"
              placeholder="Ex.: o comprador devolveu o produto e a C7 não reembolsou"
            />
            {motivoCurto ? <span className="c7w-field-error">Escreva o motivo.</span> : null}
          </label>
        ) : null}
      </Confirmar>
    </Cartao>
  );
}

// ── créditos da C7 (saldo "a entrar") ──────────────────────────────────────
type Credito = {
  id: string;
  origem: string;
  origem_texto: string;
  pago_pelo_colchao?: boolean;
  valor: number;
  status: "a_entrar" | "creditado" | "cancelado";
  observacao: string | null;
  prova_texto: string;
  dias: number;
  destaque: boolean;
  created_at: string;
  creditado_em: string | null;
  cancelado_motivo: string | null;
  vendedor: Vendedor;
  compra: { etq: string | null; c7_pedido_id: string | null; ml_order_ids: string[]; valor_pago: number | null; c7_status: string | null } | null;
};
type CompraAchada = {
  id: string;
  estado: string;
  etq: string | null;
  c7_pedido_id: string | null;
  c7_status: string | null;
  ml_order_ids: string[];
  valor_pago: number | null;
  feita_em: string | null;
  guardado_ate: string | null;
  vendedor: Vendedor;
  credito: { status: string; valor: number; origem: string } | null;
};
const STATUS_CREDITO: Record<Credito["status"], { rotulo: string; tom?: Tom }> = {
  a_entrar: { rotulo: "A entrar", tom: "aviso" },
  creditado: { rotulo: "C7 creditou", tom: "bom" },
  cancelado: { rotulo: "Cancelado" },
};
type AcaoCredito =
  | { tipo: "colchao"; k: Credito }
  | { tipo: "creditou"; k: Credito }
  | { tipo: "cancelar"; k: Credito; motivo: string }
  | { tipo: "abrir"; c: CompraAchada; origem: "produto_errado" | "indisponivel"; valor: string; observacao: string }
  | { tipo: "guardado"; c: CompraAchada; observacao: string };

/** Copia pela área de transferência; sem permissão (alguns navegadores), cai no jeito antigo. */
function copiarAntigo(texto: string): boolean {
  const area = document.createElement("textarea");
  area.value = texto;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

async function copiarTexto(texto: string) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(texto);
    ok = true;
  } catch {
    ok = copiarAntigo(texto);
  }
  if (ok) veloToast.success("Texto copiado.");
  else veloToast.error("Não deu para copiar. Selecione o texto e copie.");
}

// ── adiantados da Velo (colchão, 24/12/2026) ────────────────────────────────
type FiltroAdiantados = "este_mes" | "mes_passado" | "abertos" | "encerrados";
type Adiantado = {
  id: string; valor: number; status: "aberto" | "recuperado" | "perdido"; created_at: string; dias: number; destaque: boolean;
  encerrado_em: string | null; recuperado_automatico: boolean; perdido_motivo: string | null;
  etq: string | null; ml_order_ids: string[]; c7_status: string | null; despachado: boolean; vendedor: Vendedor;
};
type AcaoAdiantado = { tipo: "creditou"; a: Adiantado } | { tipo: "perdido"; a: Adiantado; motivo: string };
const FILTROS_ADIANTADOS: Array<{ id: FiltroAdiantados; rotulo: string }> = [
  { id: "este_mes", rotulo: "Este mês" },
  { id: "mes_passado", rotulo: "Mês passado" },
  { id: "abertos", rotulo: "Todos abertos" },
  { id: "encerrados", rotulo: "Encerrados" },
];

function AbaAdiantados() {
  const [filtro, setFiltro] = useState<FiltroAdiantados>("abertos");
  const [acao, setAcao] = useState<AcaoAdiantado | null>(null);
  const q = useQuery({
    queryKey: ["c7-carteira", "adiantados", filtro],
    queryFn: () => chamar<Resposta & { linhas?: Adiantado[]; texto?: string; total?: number }>({ acao: "adiantados", filtro }),
    placeholderData: keepPreviousData,
  });
  const executar = useAcaoDeDialogo(
    (a: AcaoAdiantado) =>
      a.tipo === "creditou"
        ? chamar<Resposta>({ acao: "adiantado_creditado", id: a.a.id })
        : chamar<Resposta>({ acao: "adiantado_perdido", id: a.a.id, motivo: a.motivo }),
    "Feito.",
    () => setAcao(null),
  );
  const abrir = (a: AcaoAdiantado) => {
    executar.limparErro();
    setAcao(a);
  };
  const linhas = q.data?.linhas ?? [];
  const motivoCurto = acao?.tipo === "perdido" && acao.motivo.trim().length < 5;

  const botoes = (a: Adiantado) =>
    a.status === "recuperado" ? null : (
      <>
        <button type="button" onClick={() => abrir({ tipo: "creditou", a })} className={`c7w-btn c7w-btn--sm ${a.status === "aberto" ? "c7w-btn--primary" : ""}`}>
          <CheckCircle2 size={13} /> C7 creditou
        </button>
        {a.status === "aberto" ? (
          <button type="button" onClick={() => abrir({ tipo: "perdido", a, motivo: "" })} className="c7w-btn c7w-btn--sm">
            Perdido
          </button>
        ) : null}
      </>
    );
  const detalhe = (a: Adiantado) => (
    <>
      <p className="c7w-strong break-words">{a.etq ?? "Sem ETQ"}</p>
      <p className="c7w-muted mt-0.5 break-words">
        Venda ML {a.ml_order_ids.join(", ") || "—"} · pago ao vendedor em {dataHora(a.created_at)}
      </p>
      <p className="c7w-muted truncate">{a.vendedor.nome}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {a.status === "aberto" ? (
          <Etiqueta tom={a.destaque ? "ruim" : "aviso"} ponto>
            {a.dias === 0 ? "Hoje" : `Há ${a.dias} ${a.dias === 1 ? "dia" : "dias"}`}
          </Etiqueta>
        ) : (
          <Etiqueta tom={a.status === "recuperado" ? "bom" : "ruim"} ponto>
            {a.status === "recuperado" ? (a.recuperado_automatico ? "Voltou sozinho" : "C7 creditou") : "Perdido"} · {dataHora(a.encerrado_em)}
          </Etiqueta>
        )}
        {a.despachado ? <Etiqueta tom="ruim">C7 despachou</Etiqueta> : a.c7_status ? <Etiqueta>C7: {a.c7_status}</Etiqueta> : null}
      </div>
      {a.perdido_motivo && a.status === "perdido" ? <p className="c7w-muted mt-1 break-words">Motivo: {a.perdido_motivo}</p> : null}
    </>
  );

  return (
    <Cartao
      titulo="Adiantados da Velo"
      sub="Reembolsos que o colchão já pagou ao vendedor e a C7 ainda deve. O que ela creditar sozinha some daqui. O resto, copie e mande para a C7 uma vez por mês."
    >
      <div className="c7w-filter c7w-filter--rola mb-3" role="group" aria-label="Quais adiantados">
        {FILTROS_ADIANTADOS.map((f) => (
          <button key={f.id} type="button" aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>
            {f.rotulo}
          </button>
        ))}
      </div>
      {q.isLoading ? (
        <Carregando linhas={2} />
      ) : q.isError || q.data?.ok === false ? (
        <ErroCarga mensagem={mensagemDe(q.data, q.error)} onTentar={() => void q.refetch()} />
      ) : linhas.length === 0 ? (
        <Vazio icone={CheckCircle2} tom="bom" titulo={filtro === "encerrados" ? "Nenhum encerrado ainda" : "A C7 não deve nada aqui"} />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="c7w-muted">
              {linhas.length} {linhas.length === 1 ? "pedido" : "pedidos"} · <strong className="c7w-strong">{brl(q.data?.total)}</strong>
            </span>
            {q.data?.texto ? (
              <button type="button" onClick={() => void copiarTexto(q.data?.texto ?? "")} className="c7w-btn c7w-btn--sm c7w-btn--primary">
                <Copy size={13} /> Copiar para a C7
              </button>
            ) : null}
          </div>
          <div className="c7w-list c7w-desk">
            {linhas.map((a) => (
              <div key={a.id} className="c7w-item flex items-start gap-4" data-destaque={a.destaque || undefined}>
                <div className="min-w-0 flex-1">{detalhe(a)}</div>
                <div className="w-24 shrink-0 text-right text-[16px] font-semibold tabular-nums">{brl(a.valor)}</div>
                <div className="c7w-actions w-52 shrink-0 justify-end">{botoes(a)}</div>
              </div>
            ))}
          </div>
          <div className="c7w-mcards c7w-mob">
            {linhas.map((a) => (
              <div key={a.id} className="c7w-mcard" data-destaque={a.destaque || undefined}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">{detalhe(a)}</div>
                  <p className="shrink-0 text-[16px] font-semibold tabular-nums">{brl(a.valor)}</p>
                </div>
                {botoes(a) ? <div className="c7w-actions c7w-actions--fill mt-3">{botoes(a)}</div> : null}
              </div>
            ))}
          </div>
        </>
      )}
      <Confirmar
        aberto={acao !== null}
        icone={acao?.tipo === "perdido" ? X : CheckCircle2}
        titulo={acao?.tipo === "perdido" ? `Baixar ${brl(acao.a.valor)} como perdido?` : `A C7 creditou ${brl(acao?.a.valor)}?`}
        texto={
          acao?.tipo === "perdido"
            ? "O valor vira prejuízo da Velo e não volta ao colchão. O vendedor não muda: ele já recebeu."
            : "Confira na carteira da C7 que o valor entrou. Ele volta para o colchão da Velo; o vendedor já recebeu."
        }
        rotulo={acao?.tipo === "perdido" ? "Baixar como perdido" : "C7 creditou"}
        perigo={acao?.tipo === "perdido"}
        pendente={executar.isPending}
        erro={executar.erro}
        bloqueado={motivoCurto}
        onConfirmar={() => acao && !motivoCurto && executar.mutate(acao)}
        onFechar={() => setAcao(null)}
      >
        {acao?.tipo === "perdido" ? (
          <label className="c7w-field">
            Motivo
            <input value={acao.motivo} onChange={(e) => setAcao({ ...acao, motivo: e.target.value.slice(0, 300) })} className="c7w-input" placeholder="Ex.: a C7 já tinha despachado o pedido" />
            {motivoCurto ? <span className="c7w-field-error">Escreva o motivo.</span> : null}
          </label>
        ) : null}
      </Confirmar>
    </Cartao>
  );
}

function AbaCreditos() {
  const [filtro, setFiltro] = useState<"a_entrar" | "todos">("a_entrar");
  const [pagina, setPagina] = useState(0);
  const [acao, setAcao] = useState<AcaoCredito | null>(null);
  const [busca, setBusca] = useState("");
  const [buscado, setBuscado] = useState("");
  const q = useQuery({
    queryKey: ["c7-carteira", "creditos", filtro, pagina],
    queryFn: () => chamar<Resposta & { linhas: Credito[]; total: number; texto?: string }>({ acao: "creditos", filtro, pagina }),
    placeholderData: keepPreviousData,
  });
  const achadas = useQuery({
    queryKey: ["c7-carteira", "buscar-compra", buscado],
    enabled: buscado.length >= 4,
    queryFn: () => chamar<Resposta & { compras?: CompraAchada[] }>({ acao: "buscar_compra", busca: buscado }),
  });
  const executar = useAcaoDeDialogo(
    (a: AcaoCredito) =>
      a.tipo === "colchao"
        ? chamar<Resposta>({ acao: "pagar_com_colchao", id: a.k.id })
        : a.tipo === "creditou"
        ? chamar<Resposta>({ acao: "credito_creditado", id: a.k.id })
        : a.tipo === "cancelar"
          ? chamar<Resposta>({ acao: "credito_cancelar", id: a.k.id, motivo: a.motivo })
          : a.tipo === "abrir"
            ? chamar<Resposta>({ acao: "abrir_credito", compra_id: a.c.id, origem: a.origem, valor: numero(a.valor), observacao: a.observacao })
            : chamar<Resposta>({ acao: "registrar_guardado", compra_id: a.c.id, observacao: a.observacao }),
    "Feito.",
    () => setAcao(null),
  );
  const abrir = (a: AcaoCredito) => {
    executar.limparErro();
    setAcao(a);
  };
  const linhas = q.data?.ok === false ? [] : q.data?.linhas ?? [];
  const motivoCurto = acao?.tipo === "cancelar" && acao.motivo.trim().length < 5;
  const valorRuim =
    acao?.tipo === "abrir" && (!(numero(acao.valor) > 0) || (acao.c.valor_pago !== null && numero(acao.valor) > acao.c.valor_pago));

  const botoes = (k: Credito) =>
    k.status === "a_entrar" ? (
      <>
        {k.origem === "reembolso_venda" ? (
          <button type="button" onClick={() => abrir({ tipo: "colchao", k })} className="c7w-btn c7w-btn--sm c7w-btn--primary">
            <Wallet size={13} /> Pagar com o colchão
          </button>
        ) : null}
        <button type="button" onClick={() => abrir({ tipo: "creditou", k })} className={`c7w-btn c7w-btn--sm ${k.origem === "reembolso_venda" ? "" : "c7w-btn--primary"}`}>
          <CheckCircle2 size={13} /> C7 creditou
        </button>
        <button type="button" onClick={() => abrir({ tipo: "cancelar", k, motivo: "" })} className="c7w-btn c7w-btn--sm">
          Cancelar
        </button>
      </>
    ) : null;

  const detalhe = (k: Credito) => (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <Etiqueta tom={STATUS_CREDITO[k.status].tom} ponto>
          {k.pago_pelo_colchao ? "Pago pelo colchão" : STATUS_CREDITO[k.status].rotulo}
        </Etiqueta>
        <Etiqueta>{k.origem_texto}</Etiqueta>
        {k.destaque ? <Etiqueta tom="ruim">Há {k.dias} dias · decida</Etiqueta> : k.status === "a_entrar" ? <Etiqueta>{k.dias === 0 ? "Hoje" : `Há ${k.dias} ${k.dias === 1 ? "dia" : "dias"}`}</Etiqueta> : null}
      </div>
      <p className="mt-2 break-words text-[13px] text-[var(--c7-text-2)]">
        Pedido <strong className="c7w-strong">{k.compra?.etq ?? k.compra?.c7_pedido_id ?? "sem ETQ"}</strong> · venda ML {k.compra?.ml_order_ids.join(", ") ?? "—"} · pago {brl(k.compra?.valor_pago)}
      </p>
      <p className="c7w-muted mt-1 break-words">Prova: {k.prova_texto}</p>
      {k.status === "creditado" ? <p className="c7w-muted mt-1">Creditado em {dataHora(k.creditado_em)}</p> : null}
      {k.status === "cancelado" && k.cancelado_motivo ? <p className="c7w-muted mt-1">Motivo: {k.cancelado_motivo}</p> : null}
    </>
  );

  const compras = achadas.data?.compras ?? [];
  const tituloDialogo =
    acao?.tipo === "colchao"
      ? `Pagar ${brl(acao.k.valor)} com o colchão?`
      : acao?.tipo === "creditou"
      ? `A C7 creditou ${brl(acao.k.valor)}?`
      : acao?.tipo === "cancelar"
        ? "Cancelar este crédito?"
        : acao?.tipo === "abrir"
          ? "Abrir crédito a entrar"
          : acao?.tipo === "guardado"
            ? "Registrar produto guardado na C7"
            : "";
  const textoDialogo =
    acao?.tipo === "colchao"
      ? `A Velo consulta o pedido na C7 e só paga se ele não foi despachado. ${acao.k.vendedor.nome} já pode usar o valor; o saque libera em 7 dias. A C7 passa a dever à Velo.`
      : acao?.tipo === "creditou"
      ? `Confira na carteira da C7 que o valor entrou. O valor passa de "a entrar" para o disponível de ${acao.k.vendedor.nome}, que recebe o aviso de que pode usar ou sacar por PIX.`
      : acao?.tipo === "cancelar"
        ? "A C7 não vai creditar. O valor sai do \"a entrar\" do vendedor, que recebe o motivo. Nenhum dinheiro se move."
        : acao?.tipo === "abrir"
          ? `Pedido ${acao.c.etq ?? acao.c.c7_pedido_id ?? "—"} de ${acao.c.vendedor.nome}. O valor fica "a entrar" (até ${brl(acao.c.valor_pago)}) até a C7 creditar.`
          : acao?.tipo === "guardado"
            ? "Devolução sem defeito: não gera dinheiro. O pedido do vendedor passa a mostrar \"produto guardado na C7 até dd/mm\" (60 dias)."
            : "";

  return (
    <div className="flex flex-col gap-4">
      <Cartao
        titulo="Créditos da C7"
        sub="Saldo &quot;a entrar&quot; dos vendedores: pedido cancelado na C7, produto errado ou indisponível, e reembolso que o colchão não cobriu. Mais de 15 dias parado aparece em destaque."
        acao={
          <div className="c7w-filter" role="group" aria-label="Filtro">
            {(["a_entrar", "todos"] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filtro === f}
                onClick={() => {
                  setFiltro(f);
                  setPagina(0);
                }}
              >
                {f === "a_entrar" ? "A entrar" : "Todos"}
              </button>
            ))}
          </div>
        }
      >
        {q.isLoading ? (
          <Carregando />
        ) : q.isError || q.data?.ok === false ? (
          <ErroCarga mensagem={mensagemDe(q.data, q.error)} onTentar={() => void q.refetch()} />
        ) : linhas.length === 0 ? (
          <Vazio icone={CheckCircle2} tom="bom" titulo={filtro === "a_entrar" ? "Nenhum crédito esperando a C7" : "Nenhum crédito ainda"} />
        ) : (
          <>
            {q.data?.texto ? (
              <button type="button" onClick={() => void copiarTexto(q.data?.texto ?? "")} className="c7w-btn c7w-btn--sm mb-3">
                <Copy size={13} /> Copiar lista
              </button>
            ) : null}
            <div className="c7w-list c7w-desk">
              {linhas.map((k) => (
                <div key={k.id} className="c7w-item flex items-start gap-4" data-destaque={k.destaque || undefined}>
                  <div className="w-44 shrink-0">
                    <p className="c7w-strong truncate">{k.vendedor.nome}</p>
                    <p className="c7w-muted truncate">{k.vendedor.email}</p>
                  </div>
                  <div className="min-w-0 flex-1">{detalhe(k)}</div>
                  <div className="w-24 shrink-0 text-right text-[16px] font-semibold tabular-nums">{brl(k.valor)}</div>
                  <div className="c7w-actions w-52 shrink-0 justify-end">{botoes(k)}</div>
                </div>
              ))}
            </div>
            <div className="c7w-mcards c7w-mob">
              {linhas.map((k) => (
                <div key={k.id} className="c7w-mcard" data-destaque={k.destaque || undefined}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="c7w-strong truncate">{k.vendedor.nome}</p>
                      <p className="c7w-muted truncate">{k.vendedor.email}</p>
                    </div>
                    <p className="shrink-0 text-[16px] font-semibold tabular-nums">{brl(k.valor)}</p>
                  </div>
                  <div className="mt-2.5">{detalhe(k)}</div>
                  {botoes(k) ? <div className="c7w-actions c7w-actions--fill mt-3">{botoes(k)}</div> : null}
                </div>
              ))}
            </div>
            <Paginacao pagina={pagina} total={q.data?.total ?? 0} onPagina={setPagina} />
          </>
        )}
      </Cartao>

      <Cartao titulo="Achar pedido" sub="Pelo número ETQ da C7 ou pelo número da venda do Mercado Livre. Para produto errado ou indisponível, ou para registrar a devolução sem defeito.">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setBuscado(busca.trim());
          }}
        >
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">ETQ ou venda do ML</span>
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--c7-text-3)]" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} className="c7w-input c7w-input--bare pl-9" placeholder="ETQ-004812 ou 2000012345678901" />
          </label>
          <button type="submit" disabled={busca.trim().length < 4} className="c7w-btn">
            Buscar
          </button>
        </form>
        {buscado.length >= 4 ? (
          achadas.isLoading ? (
            <div className="mt-3"><Carregando linhas={1} /></div>
          ) : achadas.data?.ok === false ? (
            <p className="c7w-muted mt-3">{achadas.data.mensagem}</p>
          ) : compras.length === 0 ? (
            <p className="c7w-muted mt-3">Nenhum pedido pago pela Velo com esse número.</p>
          ) : (
            <div className="c7w-list mt-3">
              {compras.map((c) => (
                <div key={c.id} className="c7w-item">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="c7w-strong">
                        {c.etq ?? c.c7_pedido_id ?? "Sem ETQ"} · {c.vendedor.nome}
                      </p>
                      <p className="c7w-muted break-words">
                        Venda ML {c.ml_order_ids.join(", ")} · {c.c7_status ?? c.estado} · pago {brl(c.valor_pago)}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {c.credito ? <Etiqueta tom={c.credito.status === "creditado" ? "bom" : "aviso"}>{c.credito.status === "creditado" ? "C7 creditou" : "A entrar"} {brl(c.credito.valor)}</Etiqueta> : null}
                        {c.guardado_ate ? <Etiqueta>Guardado até {dataCurta(c.guardado_ate)}</Etiqueta> : null}
                      </div>
                    </div>
                    {c.estado === "feita" ? (
                      <div className="c7w-actions">
                        {!c.credito ? (
                          <button type="button" onClick={() => abrir({ tipo: "abrir", c, origem: "produto_errado", valor: c.valor_pago !== null ? c.valor_pago.toFixed(2).replace(".", ",") : "", observacao: "" })} className="c7w-btn c7w-btn--sm">
                            Produto errado ou indisponível
                          </button>
                        ) : null}
                        <button type="button" onClick={() => abrir({ tipo: "guardado", c, observacao: "" })} className="c7w-btn c7w-btn--sm">
                          <Archive size={13} /> Devolução guardada
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : null}
      </Cartao>

      <Confirmar
        aberto={acao !== null}
        icone={acao?.tipo === "cancelar" ? X : acao?.tipo === "guardado" ? Archive : CheckCircle2}
        titulo={tituloDialogo}
        texto={textoDialogo}
        rotulo={acao?.tipo === "colchao" ? "Pagar com o colchão" : acao?.tipo === "creditou" ? "C7 creditou" : acao?.tipo === "cancelar" ? "Cancelar crédito" : acao?.tipo === "abrir" ? "Abrir crédito" : "Registrar"}
        perigo={acao?.tipo === "cancelar"}
        pendente={executar.isPending}
        erro={executar.erro}
        bloqueado={motivoCurto || valorRuim}
        onConfirmar={() => acao && !motivoCurto && !valorRuim && executar.mutate(acao)}
        onFechar={() => setAcao(null)}
      >
        {acao?.tipo === "cancelar" ? (
          <label className="c7w-field">
            Motivo (o vendedor vai ler)
            <input value={acao.motivo} onChange={(e) => setAcao({ ...acao, motivo: e.target.value.slice(0, 300) })} className="c7w-input" placeholder="Ex.: a C7 recebeu o produto de volta com defeito de uso" />
            {motivoCurto ? <span className="c7w-field-error">Escreva o motivo.</span> : null}
          </label>
        ) : null}
        {acao?.tipo === "abrir" ? (
          <div className="flex flex-col gap-3">
            <label className="c7w-field">
              Motivo
              <select value={acao.origem} onChange={(e) => setAcao({ ...acao, origem: e.target.value as "produto_errado" | "indisponivel" })} className="c7w-select mt-1.5 w-full">
                <option value="produto_errado">Produto errado</option>
                <option value="indisponivel">Produto indisponível</option>
              </select>
            </label>
            <label className="c7w-field">
              Valor (até {brl(acao.c.valor_pago)})
              <input value={acao.valor} inputMode="decimal" onChange={(e) => setAcao({ ...acao, valor: e.target.value })} className="c7w-input" aria-invalid={valorRuim || undefined} />
              {valorRuim ? <span className="c7w-field-error">Valor entre R$ 0,01 e o que foi pago na C7.</span> : null}
            </label>
            <label className="c7w-field">
              Observação (vai na lista copiada para a C7)
              <input value={acao.observacao} onChange={(e) => setAcao({ ...acao, observacao: e.target.value.slice(0, 300) })} className="c7w-input" placeholder="Ex.: chegou a cor azul no lugar da preta" />
            </label>
          </div>
        ) : null}
        {acao?.tipo === "guardado" ? (
          <label className="c7w-field">
            Observação (opcional)
            <input value={acao.observacao} onChange={(e) => setAcao({ ...acao, observacao: e.target.value.slice(0, 300) })} className="c7w-input" placeholder="Ex.: chegou lacrado em 20/12" />
          </label>
        ) : null}
      </Confirmar>
    </div>
  );
}

// ── lançamento: checklist da Rodada 4 e modo de teste (só admin) ───────────
type ItemChecklist = { id: string; titulo: string; ok: boolean | null; detalhe: string };
type RecargaTeste = { id: string; valor: number; status: string; copia_e_cola: string | null; qr_code_url: string | null; expira_em: string | null; valor_creditado: number };
type CotacaoTeste = Resposta & { produto?: string; cotacao?: { total?: number; subtotal?: number; taxa_flex?: number; itens?: Array<{ nome?: string; quantidade?: number; preco_unitario?: number }> } };
type SimulacaoCriar = Resposta & { simulado?: boolean; erro?: string; para_criar?: number; bloqueados?: number; criados?: number; restam?: number; fora?: Record<string, number>; campos_da_api?: string[]; exemplos?: Array<{ external_id: string; title: string; custo: number; estoque: number; fotos: number; bloqueado: boolean; tem_descricao: boolean }> };
type SimulacaoRetirar = Resposta & { simulado?: boolean; produtos?: number; anuncios?: number; a_pausar?: number; ja_pausados?: number; vendedores?: number; exemplos?: string[]; aviso?: string | null };
type SimulacaoDesfazer = Resposta & { simulado?: boolean; produtos?: number; anuncios?: number; vendedores?: number; retirada_em?: string };
type AcaoLancamento =
  | { tipo: "flag"; campo: "usar_preco_vip" | "criar_produtos_api" | "scraper_so_reserva"; valor: boolean; titulo: string; texto: string }
  | { tipo: "criar" }
  | { tipo: "retirar"; sim: SimulacaoRetirar }
  | { tipo: "desfazer"; sim: SimulacaoDesfazer };

const FORA_CRIAR: Record<string, string> = {
  ja_usado: "já no catálogo",
  ja_criado: "já criados",
  inativo: "inativos",
  sem_estoque: "sem estoque",
  sem_preco: "sem preço",
  variacoes: "com variações (ficam para revisão)",
  sem_nome: "sem nome",
  anuncio_falso: "anúncio falso",
};

async function chamarSync<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("c7-sync-catalogo", { body });
  // A sync de 10 em 10 min segura uma trava: nessa hora a função responde "pulado" sem
  // contar nada. Não pode virar "0 para criar".
  if (data && (data as { pulado?: string }).pulado) throw new Error("A sincronização da C7 está rodando agora. Tente de novo em 1 ou 2 minutos.");
  if (data) return data as T;
  throw new Error(error?.message ?? "Não deu para falar com a sync.");
}

function IconeItem({ ok }: { ok: boolean | null }) {
  if (ok === true) return <CheckCircle2 size={16} style={{ color: "var(--c7-good)" }} />;
  if (ok === false) return <AlertTriangle size={16} style={{ color: "var(--c7-warn, #B45309)" }} />;
  return <Clock3 size={16} style={{ color: "var(--c7-text-3)" }} />;
}

function AbaLancamento({ resumo, onIrParaPublico }: { resumo: Resumo; onIrParaPublico: () => void }) {
  const i = resumo.interruptores;
  const [acao, setAcao] = useState<AcaoLancamento | null>(null);
  const [simCriar, setSimCriar] = useState<SimulacaoCriar | null>(null);
  const [simRetirar, setSimRetirar] = useState<SimulacaoRetirar | null>(null);
  const [simDesfazer, setSimDesfazer] = useState<SimulacaoDesfazer | null>(null);
  const [cotacao, setCotacao] = useState<CotacaoTeste | null>(null);
  const [recarga, setRecarga] = useState<RecargaTeste | null>(null);

  const executar = useAcaoDeDialogo(
    async (a: AcaoLancamento): Promise<Resposta> => {
      if (a.tipo === "flag") return chamar<Resposta>({ acao: "interruptor", campo: a.campo, valor: a.valor });
      if (a.tipo === "retirar") return chamar<Resposta>({ acao: "retirar_nao_ligados", simular: false });
      if (a.tipo === "desfazer") {
        const r = await chamar<Resposta>({ acao: "desfazer_retirada", simular: false });
        setSimDesfazer(null);
        return r;
      }
      const r = await chamarSync<SimulacaoCriar>({ modo: "criar", simular: false });
      setSimCriar(r);
      return { ok: r.ok !== false, mensagem: r.ok === false ? r.erro ?? r.mensagem : `${r.criados ?? 0} produtos criados${r.restam ? `; faltam ${r.restam} (rode de novo)` : ""}.` };
    },
    "Feito.",
    () => setAcao(null),
  );
  const abrir = (a: AcaoLancamento) => {
    executar.limparErro();
    setAcao(a);
  };

  const simularCriar = useMutation({
    mutationFn: () => chamarSync<SimulacaoCriar>({ modo: "criar", simular: true }),
    onSuccess: (r) => (r.ok === false ? veloToast.error(r.erro ?? r.mensagem ?? "A simulação falhou.") : setSimCriar(r)),
    onError: (e: Error) => veloToast.error(e.message),
  });
  const simularRetirar = useMutation({
    mutationFn: () => chamar<SimulacaoRetirar>({ acao: "retirar_nao_ligados", simular: true }),
    onSuccess: (r) => (r.ok === false ? veloToast.error(r.mensagem ?? "A simulação falhou.") : setSimRetirar(r)),
    onError: (e: Error) => veloToast.error(e.message),
  });
  const simularDesfazer = useMutation({
    mutationFn: () => chamar<SimulacaoDesfazer>({ acao: "desfazer_retirada", simular: true }),
    onSuccess: (r) => (r.ok === false ? veloToast.error(r.mensagem ?? "Não deu para conferir.") : abrir({ tipo: "desfazer", sim: r })),
    onError: (e: Error) => veloToast.error(e.message),
  });
  const testarCotacao = useMutation({
    mutationFn: () => chamar<CotacaoTeste>({ acao: "teste_cotacao" }),
    onSuccess: (r) => setCotacao(r),
    onError: (e: Error) => setCotacao({ ok: false, mensagem: e.message }),
  });
  const testarRecarga = useMutation({
    mutationFn: () => chamar<Resposta & { recarga?: RecargaTeste }>({ acao: "teste_recarga" }),
    onSuccess: (r) => (r.ok && r.recarga ? setRecarga(r.recarga) : veloToast.error(r.mensagem ?? "Não deu para gerar o PIX.")),
    onError: (e: Error) => veloToast.error(e.message),
  });

  const qc = useQueryClient();
  useEffect(() => {
    if (!recarga || recarga.status !== "pendente") return;
    const t = window.setInterval(async () => {
      const r = await chamar<Resposta & { recarga?: RecargaTeste }>({ acao: "teste_recarga_estado", id: recarga.id }).catch(() => null);
      if (r?.ok && r.recarga) {
        setRecarga(r.recarga);
        if (r.recarga.status === "pago") {
          veloToast.success("PIX de teste caiu no seu Saldo Velo. Devolva pela aba Saldos.");
          void qc.invalidateQueries({ queryKey: ["c7-carteira"] });
        }
      }
    }, 5000);
    return () => window.clearInterval(t);
  }, [recarga, qc]);

  const flag = (campo: "usar_preco_vip" | "criar_produtos_api" | "scraper_so_reserva", ligado: boolean, nome: string, ligar: string, desligar: string) => (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold">{nome}</p>
        <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--c7-text-3)]">{ligado ? ligar : desligar}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={ligado}
        aria-label={nome}
        className="c7w-switch mt-0.5"
        onClick={() => abrir({ tipo: "flag", campo, valor: !ligado, titulo: `${ligado ? "Desligar" : "Ligar"}: ${nome}?`, texto: ligado ? desligar : ligar })}
      />
    </div>
  );

  const checklist = resumo.checklist ?? [];
  const feitos = checklist.filter((c) => c.ok === true).length;

  return (
    <div className="c7w-split">
      <div className="flex min-w-0 flex-col gap-4">
        <Cartao titulo="Checklist da Rodada 4" sub={`Ligar em etapas, nesta ordem. ${feitos} de ${checklist.length} prontos.`}>
          <ol className="c7w-list">
            {checklist.map((c, n) => (
              <li key={c.id} className="c7w-item flex items-start gap-3">
                <span className="mt-0.5 shrink-0"><IconeItem ok={c.ok} /></span>
                <div className="min-w-0 flex-1">
                  <p className="c7w-strong">{n + 1}. {c.titulo}</p>
                  <p className="c7w-muted mt-0.5">{c.detalhe}</p>
                </div>
                {c.id === "todos" && c.ok === false ? (
                  <button type="button" onClick={onIrParaPublico} className="c7w-btn c7w-btn--sm">Escolher</button>
                ) : null}
              </li>
            ))}
          </ol>
        </Cartao>

        <Cartao titulo="Catálogo pela API" sub="Produtos novos da API (c7-<id>) e o scraper só de reserva. Simule antes de ligar.">
          {flag("usar_preco_vip", i.usar_preco_vip, "Preço VIP da API", "Ligado: o custo dos ligados é o preço da API (VIP).", "Desligado: o custo ainda é o DROPSHIPPING do scraper.")}
          <div className="c7w-sep" />
          {flag("criar_produtos_api", i.criar_produtos_api, "Criar produtos pela API", "Ligado: “Criar agora” grava no catálogo os produtos da API que a Velo não tem.", "Desligado: só a simulação funciona.")}
          <div className="c7w-actions mt-3">
            <button type="button" onClick={() => simularCriar.mutate()} disabled={simularCriar.isPending} className="c7w-btn c7w-btn--sm">
              {simularCriar.isPending ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />} Simular criação
            </button>
            <button type="button" disabled={!i.criar_produtos_api || !simCriar?.para_criar} onClick={() => abrir({ tipo: "criar" })} className="c7w-btn c7w-btn--sm c7w-btn--primary">
              Criar agora
            </button>
          </div>
          {simCriar ? (
            <div className="c7w-alert mt-3">
              <BookOpen size={15} />
              <div className="c7w-alert-body text-[12.5px]">
                {simCriar.criados !== undefined ? <p><strong>{simCriar.criados}</strong> criados agora.</p> : null}
                <p>
                  <strong>{simCriar.para_criar ?? 0}</strong> para criar ({simCriar.bloqueados ?? 0} entram bloqueados por foto/palavra/celular).
                  {simCriar.fora && Object.keys(simCriar.fora).length
                    ? ` De fora: ${Object.entries(simCriar.fora).map(([k, v]) => `${v} ${FORA_CRIAR[k] ?? k}`).join(", ")}.`
                    : ""}
                </p>
                {simCriar.exemplos?.length ? (
                  <ul className="mt-1.5 list-disc pl-4">
                    {simCriar.exemplos.map((e) => (
                      <li key={e.external_id}>
                        {e.title} · {brl(e.custo)} · estoque {e.estoque} · {e.fotos} fotos{e.tem_descricao ? "" : " · sem descrição"}{e.bloqueado ? " · bloqueado" : ""}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          ) : null}
          <div className="c7w-sep" />
          {flag("scraper_so_reserva", i.scraper_so_reserva, "Scraper só de reserva", "Ligado: o scraper só roda com a API fora (reserva).", "Desligado: o scraper ainda atualiza os produtos não ligados.")}
          <div className="c7w-sep" />
          <p className="text-[13px] font-semibold">Tirar do catálogo os não ligados</p>
          <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--c7-text-3)]">
            Marca como inativos (nunca bloqueia) os produtos C7 que não estão ligados à API, pausa os anúncios deles no Mercado Livre (não voltam sozinhos com o estoque) e avisa cada vendedor, anúncio por anúncio.
          </p>
          <div className="c7w-actions mt-3">
            <button type="button" onClick={() => simularRetirar.mutate()} disabled={simularRetirar.isPending} className="c7w-btn c7w-btn--sm">
              {simularRetirar.isPending ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />} Simular
            </button>
            <button type="button" disabled={!simRetirar?.produtos} onClick={() => simRetirar && abrir({ tipo: "retirar", sim: simRetirar })} className="c7w-btn c7w-btn--sm c7w-btn--danger">
              Retirar
            </button>
          </div>
          {simRetirar ? (
            <p className="c7w-muted mt-2">
              {simRetirar.produtos ?? 0} produtos · {simRetirar.anuncios ?? 0} anúncios de {simRetirar.vendedores ?? 0} vendedores · {simRetirar.a_pausar ?? 0} a pausar
              {simRetirar.exemplos?.length ? ` · ex.: ${simRetirar.exemplos.slice(0, 3).join("; ")}` : ""}
            </p>
          ) : null}
          {simRetirar?.aviso ? (
            <div className="c7w-alert mt-2" data-tom="ruim">
              <AlertTriangle size={15} />
              <div className="c7w-alert-body text-[12.5px]">{simRetirar.aviso}</div>
            </div>
          ) : null}
          {i.retirada_nao_ligados_em ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="c7w-muted">Última retirada: {dataHora(i.retirada_nao_ligados_em)}</span>
              <button type="button" onClick={() => simularDesfazer.mutate()} disabled={simularDesfazer.isPending} className="c7w-btn c7w-btn--sm">
                {simularDesfazer.isPending ? <Loader2 size={13} className="animate-spin" /> : <Undo2 size={13} />} Desfazer retirada
              </button>
            </div>
          ) : null}
        </Cartao>
      </div>

      <Cartao titulo="Modo de teste" sub="Só para você. Nunca faz pedido na C7 (sem POST /pedidos).">
        <p className="text-[13px] font-semibold">Testar cotação</p>
        <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--c7-text-3)]">Cota 1 unidade de um produto ligado com estoque. Não cobra nada.</p>
        <button type="button" onClick={() => testarCotacao.mutate()} disabled={testarCotacao.isPending} className="c7w-btn c7w-btn--sm mt-2.5">
          {testarCotacao.isPending ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />} Testar cotação
        </button>
        {cotacao ? (
          <div className="c7w-alert mt-3" data-tom={cotacao.ok ? undefined : "ruim"}>
            {cotacao.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
            <div className="c7w-alert-body text-[12.5px]">
              {cotacao.ok ? (
                <>
                  <p><strong>{cotacao.produto}</strong></p>
                  <p>Total {brl(cotacao.cotacao?.total)}{cotacao.cotacao?.subtotal !== undefined ? ` · produtos ${brl(cotacao.cotacao.subtotal)}` : ""}. {cotacao.mensagem}</p>
                </>
              ) : (
                <p>{cotacao.mensagem}</p>
              )}
            </div>
          </div>
        ) : null}

        <div className="c7w-sep" />
        <p className="text-[13px] font-semibold">Testar recarga</p>
        <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--c7-text-3)]">
          PIX de R$ 10,00 no seu próprio Saldo Velo. Depois de cair, devolva pela aba Saldos (“Devolver saldo”).
        </p>
        <button type="button" onClick={() => testarRecarga.mutate()} disabled={testarRecarga.isPending || recarga?.status === "pendente"} className="c7w-btn c7w-btn--sm mt-2.5">
          {testarRecarga.isPending ? <Loader2 size={13} className="animate-spin" /> : <Wallet size={13} />} Gerar PIX de R$ 10
        </button>
        {recarga ? (
          <div className="mt-3">
            <Etiqueta tom={recarga.status === "pago" ? "bom" : recarga.status === "pendente" ? "aviso" : undefined} ponto>
              {recarga.status === "pago" ? `Pago · ${brl(recarga.valor_creditado || recarga.valor)} no seu saldo` : recarga.status === "pendente" ? "Esperando o pagamento" : recarga.status}
            </Etiqueta>
            {recarga.status === "pendente" && recarga.qr_code_url ? (
              <img src={recarga.qr_code_url} alt="QR Code do PIX de teste" className="mt-3 h-44 w-44 rounded-lg bg-white object-contain p-2" />
            ) : null}
            {recarga.status === "pendente" && recarga.copia_e_cola ? (
              <button
                type="button"
                className="c7w-btn c7w-btn--sm mt-2"
                onClick={() => void navigator.clipboard.writeText(recarga.copia_e_cola!).then(() => veloToast.success("Código copiado."))}
              >
                Copiar código PIX
              </button>
            ) : null}
          </div>
        ) : null}
      </Cartao>

      <Confirmar
        aberto={acao !== null}
        titulo={
          acao?.tipo === "flag"
            ? acao.titulo
            : acao?.tipo === "criar"
                ? `Criar ${Math.min(200, simCriar?.restam ?? simCriar?.para_criar ?? 0)} produtos no catálogo?`
                : acao?.tipo === "retirar"
                  ? `Tirar ${acao.sim.produtos ?? 0} produtos do catálogo?`
                  : acao?.tipo === "desfazer"
                    ? `Voltar ${acao.sim.produtos ?? 0} produtos ao catálogo?`
                    : ""
        }
        texto={
          acao?.tipo === "flag"
            ? acao.texto
            : acao?.tipo === "criar"
                ? "Entram já ligados à API (c7-<id>), com as mesmas travas do scraper. Até 200 por vez; produtos que já existem não mudam."
                : acao?.tipo === "retirar"
                  ? `Ficam inativos (não bloqueados). Dá para desfazer depois. ${acao.sim.a_pausar ?? 0} anúncios ativos de ${acao.sim.vendedores ?? 0} vendedores são pausados no Mercado Livre (motivo próprio: não voltam sozinhos) e cada vendedor recebe o aviso "Produto saiu do catálogo". O que não der para pausar agora a sincronização de estoque pausa nos próximos minutos.`
                  : acao?.tipo === "desfazer"
                    ? `Desfaz a retirada de ${acao.sim.retirada_em ? dataHora(acao.sim.retirada_em) : ""}: os produtos voltam ao catálogo e ${acao.sim.anuncios ?? 0} anúncios de ${acao.sim.vendedores ?? 0} vendedores voltam ao ar sozinhos no Mercado Livre quando houver estoque (os com estoque, nos próximos minutos). Cada vendedor recebe o aviso "Produto voltou ao catálogo". Anúncios pausados pelo próprio vendedor não mudam.`
                    : ""
        }
        rotulo={acao?.tipo === "retirar" ? "Retirar e pausar" : acao?.tipo === "criar" ? "Criar" : acao?.tipo === "desfazer" ? "Desfazer retirada" : "Confirmar"}
        perigo={acao?.tipo === "retirar"}
        pendente={executar.isPending}
        erro={executar.erro}
        onConfirmar={() => acao && executar.mutate(acao)}
        onFechar={() => setAcao(null)}
      />
    </div>
  );
}

// ── página ──────────────────────────────────────────────────────────────────
// 5 abas (22/12/2026): Resumo; Pendências (reembolsos de pedidos, adiantados da Velo, créditos
// da C7 e saques da semana); Vendedores (saldos + livro-caixa); C7 (saques da C7 e
// retirada da ValidaPay); Lançamento (some quando o checklist inteiro está pronto).
const ABAS: Array<{ id: Aba; rotulo: string }> = [
  { id: "resumo", rotulo: "Resumo" },
  { id: "pendencias", rotulo: "Pendências" },
  { id: "vendedores", rotulo: "Vendedores" },
  { id: "c7", rotulo: "C7" },
  { id: "lancamento", rotulo: "Lançamento" },
];

type GrupoPendencia = "pedidos" | "adiantados" | "creditos" | "saques";

function AbaPendencias({ contagem, foco }: { contagem: Record<GrupoPendencia, number>; foco: GrupoPendencia | null }) {
  const refs = { pedidos: useRef<HTMLElement>(null), adiantados: useRef<HTMLElement>(null), creditos: useRef<HTMLElement>(null), saques: useRef<HTMLElement>(null) };
  useEffect(() => {
    if (foco) refs[foco].current?.scrollIntoView({ behavior: "smooth", block: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando muda o foco
  }, [foco]);
  const grupos: Array<{ id: GrupoPendencia; rotulo: string }> = [
    { id: "pedidos", rotulo: "Reembolsos de pedidos" },
    { id: "adiantados", rotulo: "Adiantados da Velo" },
    { id: "creditos", rotulo: "Créditos da C7" },
    { id: "saques", rotulo: "Saques da semana" },
  ];
  return (
    <div className="grid gap-4">
      <nav className="c7w-grupos" aria-label="Grupos de pendências">
        {grupos.map((g) => (
          <button key={g.id} type="button" onClick={() => refs[g.id].current?.scrollIntoView({ behavior: "smooth", block: "start" })} className="c7w-grupo-chip">
            {g.rotulo}
            <span className="c7w-count" data-zero={contagem[g.id] === 0 || undefined}>{contagem[g.id]}</span>
          </button>
        ))}
      </nav>
      <section ref={refs.pedidos} className="c7w-grupo" aria-label="Reembolsos de pedidos">
        <AbaReembolsosPedidos />
      </section>
      <section ref={refs.adiantados} className="c7w-grupo" aria-label="Adiantados da Velo">
        <AbaAdiantados />
      </section>
      <section ref={refs.creditos} className="c7w-grupo" aria-label="Créditos da C7">
        <AbaCreditos />
      </section>
      <section ref={refs.saques} className="c7w-grupo grid gap-4" aria-label="Saques da semana">
        <CartaoSaquesSemana />
        <AbaReembolsos />
      </section>
    </div>
  );
}

function AbaVendedores() {
  const [vendedor, setVendedor] = useState<Vendedor | null>(null);
  const livroRef = useRef<HTMLDivElement>(null);
  return (
    <div className="grid gap-4">
      <AbaSaldos
        onVerLivro={(v) => {
          setVendedor(v);
          setTimeout(() => livroRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
        }}
      />
      <div ref={livroRef} className="c7w-grupo">
        <AbaLivro vendedor={vendedor} onLimparVendedor={() => setVendedor(null)} />
      </div>
    </div>
  );
}

function AbaC7() {
  return (
    <div className="grid gap-4">
      <CartaoSaquesSemana modo="retirada" />
      <AbaSaques />
    </div>
  );
}

export default function AdminC7WalletPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [aba, setAba] = useState<Aba>("resumo");
  const [foco, setFoco] = useState<GrupoPendencia | null>(null);
  const resumo = useQuery({
    queryKey: ["c7-carteira", "resumo"],
    queryFn: () => chamar<Resumo>({ acao: "resumo" }),
    refetchOnWindowFocus: false,
  });
  const contagem: Record<GrupoPendencia, number> = {
    pedidos: resumo.data?.reembolsos_venda_abertos ?? 0,
    adiantados: resumo.data?.conferencia?.colchao?.abertos ?? 0,
    creditos: resumo.data?.creditos?.quantidade ?? 0,
    saques: (resumo.data?.reembolsos_abertos ?? 0) + (resumo.data?.reembolsos_incertos ?? 0),
  };
  // Adiantado é cobrado uma vez por mês: só o de mais de 30 dias conta no número da aba.
  const pendencias = contagem.pedidos + contagem.creditos + contagem.saques + (resumo.data?.conferencia?.colchao?.antigos ?? 0);
  const checklist = resumo.data?.checklist ?? [];
  // Lançamento some quando tudo do checklist está pronto (item sem verificação não conta).
  const lancamentoPronto = checklist.length > 0 && checklist.every((c) => c.ok !== false);
  const abas = ABAS.filter((a) => a.id !== "lancamento" || !lancamentoPronto || aba === "lancamento");
  const atualizando = qc.isFetching({ queryKey: ["c7-carteira"] }) > 0;
  const irPara = (g: GrupoPendencia) => {
    setAba("pendencias");
    setFoco(null);
    setTimeout(() => setFoco(g), 0);
  };

  return (
    <AdminShell
      active="refunds"
      userId={user?.id ?? ""}
      title="Carteira C7"
      subtitle="Dinheiro da compra pela API da C7: conferência, pendências, Saldos Velo e saques."
      actions={
        <button
          type="button"
          onClick={() => void qc.invalidateQueries({ queryKey: ["c7-carteira"] })}
          disabled={atualizando}
          className="admin-pill inline-flex h-9 items-center gap-1.5 px-3 text-[13px]"
        >
          <RefreshCw size={14} className={atualizando ? "animate-spin" : ""} /> {atualizando ? "Atualizando" : "Atualizar"}
        </button>
      }
    >
      <div className="c7w" data-admin-native>
        <div className="c7w-tabs" role="tablist" aria-label="Seções da carteira">
          {abas.map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)} className="c7w-tab">
              {a.rotulo}
              {a.id === "pendencias" && pendencias > 0 ? <span className="c7w-count">{pendencias}</span> : null}
            </button>
          ))}
        </div>

        <div role="tabpanel" aria-label={ABAS.find((a) => a.id === aba)?.rotulo}>
          {aba === "resumo" ? (
            resumo.isLoading ? (
              <div className="c7w-split">
                <div className="c7w-card">
                  <Carregando linhas={3} />
                </div>
                <div className="c7w-card">
                  <Carregando linhas={2} />
                </div>
              </div>
            ) : resumo.data?.ok ? (
              <AbaResumo resumo={resumo.data} onAbrirReembolsos={() => irPara("saques")} onAbrirPedidos={() => irPara("pedidos")} onAbrirCreditos={() => irPara("creditos")} onAbrirAdiantados={() => irPara("adiantados")} />
            ) : (
              <ErroCarga mensagem={mensagemDe(resumo.data, resumo.error)} onTentar={() => void resumo.refetch()} />
            )
          ) : null}
          {aba === "pendencias" ? <AbaPendencias contagem={contagem} foco={foco} /> : null}
          {aba === "vendedores" ? <AbaVendedores /> : null}
          {aba === "c7" ? <AbaC7 /> : null}
          {aba === "lancamento" ? (
            resumo.data?.ok ? <AbaLancamento resumo={resumo.data} onIrParaPublico={() => setAba("resumo")} /> : resumo.isLoading ? <div className="c7w-card"><Carregando /></div> : <ErroCarga mensagem={mensagemDe(resumo.data, resumo.error)} onTentar={() => void resumo.refetch()} />
          ) : null}
        </div>
      </div>
    </AdminShell>
  );
}
