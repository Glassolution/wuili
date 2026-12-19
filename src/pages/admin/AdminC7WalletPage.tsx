import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock3,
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
 */

type Vendedor = { user_id: string; nome: string; email: string | null; tem_pix: boolean };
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
  adiantado: number;
  sacado: number;
  pendente_c7: number;
  menor: boolean;
  em: string;
};
type Resumo = {
  ok: boolean;
  mensagem?: string;
  interruptores: { compra_api: "desligada" | "admin" | "todos"; reembolso_automatico: boolean; reembolso_teto_diario: number; api_fora: boolean };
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

type Aba = "resumo" | "reembolsos" | "saldos" | "livro" | "saques";
type Tom = "bom" | "ruim" | "aviso" | "info";

const TIPOS_LIVRO: Record<string, string> = {
  recarga: "PIX recebido",
  estorno_recarga: "Estorno de PIX",
  pedido: "Pedido na C7",
  pedido_volta: "Pedido devolvido",
  devolucao_pix: "Devolução por PIX",
  devolucao_volta: "Devolução recusada",
  ajuste: "Ajuste",
};
const STATUS_REEMBOLSO: Record<Reembolso["status"], { rotulo: string; tom?: Tom }> = {
  pendente: { rotulo: "Pendente", tom: "aviso" },
  enviando: { rotulo: "Sem confirmação", tom: "ruim" },
  falhou: { rotulo: "Falhou", tom: "ruim" },
  enviado: { rotulo: "Enviado", tom: "bom" },
  recusado: { rotulo: "Recusado" },
};
const MODOS: Array<{ valor: Resumo["interruptores"]["compra_api"]; rotulo: string; dica: string; texto: string }> = [
  { valor: "desligada", rotulo: "Desligada", dica: "Ninguém vê o Pagar", texto: "Ninguém vê o botão Pagar. Todos seguem com o Comprar no fornecedor." },
  { valor: "admin", rotulo: "Só admin", dica: "Teste real", texto: "Só contas admin veem o botão Pagar (teste real)." },
  { valor: "todos", rotulo: "Todos", dica: "Todos os vendedores", texto: "Todos os vendedores pagam pela Velo os envios ligados à C7." },
];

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
type Mudanca = { campo: "compra_api" | "reembolso_automatico" | "reembolso_teto_diario"; valor: string | boolean | number; titulo: string; texto: string };

function AbaResumo({ resumo, onAbrirReembolsos }: { resumo: Resumo; onAbrirReembolsos: () => void }) {
  const qc = useQueryClient();
  const [mudanca, setMudanca] = useState<Mudanca | null>(null);
  const [teto, setTeto] = useState(String(resumo.interruptores.reembolso_teto_diario).replace(".", ","));
  useEffect(() => setTeto(String(resumo.interruptores.reembolso_teto_diario).replace(".", ",")), [resumo.interruptores.reembolso_teto_diario]);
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

  const sobra = c.diferenca === null ? null : Math.round((c.diferenca - c.pendente_c7 - c.em_pedidos) * 100) / 100;
  const tetoNum = numero(teto);
  const tetoInvalido = teto.trim() === "" || !(tetoNum >= 0);
  const tetoIgual = !tetoInvalido && tetoNum === i.reembolso_teto_diario;
  const modoAtual = MODOS.find((m) => m.valor === i.compra_api);
  const usoChave = c.limite_diario ? Math.min(100, Math.round(((c.gasto_hoje ?? 0) / c.limite_diario) * 100)) : null;

  return (
    <div className="c7w-split">
      <div className="flex min-w-0 flex-col gap-4">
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
          sub="Carteira da C7 × dinheiro dos vendedores guardado nela."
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
              nota={c.diferenca === null ? "Sem leitura da carteira" : c.menor ? "Falta dinheiro na carteira" : "A carteira cobre todos os saldos"}
            />
          </div>
          <div className="c7w-stats mt-2.5">
            <Numero rotulo="Em pedidos agora" valor={brl(c.em_pedidos)} nota="Reservado, a C7 ainda não cobrou" />
            <Numero rotulo="C7 deve à Velo" valor={brl(c.pendente_c7)} nota="Adiantado − sacado" />
            <Numero
              rotulo="Sobra sem explicação"
              valor={brl(sobra)}
              tom={sobra === null ? undefined : Math.abs(sobra) >= 0.01 ? "ruim" : "bom"}
              nota="Diferença − em pedidos − C7 deve (o certo é R$ 0,00)"
            />
          </div>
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
      </div>

      <Cartao titulo="Interruptores" sub="Toda mudança pede confirmação.">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] font-semibold">Compra pela API</p>
          <Etiqueta tom={i.compra_api === "todos" ? "bom" : i.compra_api === "admin" ? "aviso" : undefined} ponto>
            {i.compra_api === "desligada" ? "Desligada" : i.compra_api === "admin" ? "Ligada só para admin" : "Ligada para todos"}
          </Etiqueta>
        </div>
        <div className="c7w-seg mt-3" role="radiogroup" aria-label="Compra pela API">
          {MODOS.map((m) => (
            <button
              key={m.valor}
              type="button"
              role="radio"
              aria-checked={m.valor === i.compra_api}
              data-tom={m.valor}
              className="c7w-seg-opt"
              onClick={() =>
                m.valor !== i.compra_api && abrir({ campo: "compra_api", valor: m.valor, titulo: `Compra pela API: ${m.rotulo}?`, texto: m.texto })
              }
            >
              <span className="c7w-seg-name">
                <span className="c7w-dot" />
                {m.rotulo}
              </span>
              <span className="c7w-seg-hint">{m.dica}</span>
            </button>
          ))}
        </div>
        <p className="mt-2.5 text-[12.5px] leading-snug text-[var(--c7-text-3)]">{modoAtual?.texto}</p>
        {i.api_fora ? (
          <div className="c7w-alert mt-3" data-tom="ruim">
            <AlertTriangle size={15} />
            <div className="c7w-alert-body text-[12.5px]">A sync da C7 está de reserva (falhas seguidas): o botão Pagar está escondido até voltar.</div>
          </div>
        ) : null}

        <div className="c7w-sep" />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold">Reembolso automático</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--c7-text-3)]">
              {i.reembolso_automatico ? "Ligado. " : "Desligado: todo reembolso espera você aqui. "}O envio automático começa na rodada 4.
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
                  : `Reembolsos dentro das travas (um por compra, até o valor pago, com chave Pix) e até ${brl(i.reembolso_teto_diario)} por dia vão sair sozinhos quando a rodada 4 entrar. O resto continua esperando você.`,
              })
            }
          />
        </div>

        <div className="mt-4">
          <label className="c7w-field" htmlFor="c7w-teto">
            Teto diário do reembolso automático (R$)
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              id="c7w-teto"
              inputMode="decimal"
              value={teto}
              aria-invalid={tetoInvalido}
              onChange={(e) => setTeto(e.target.value.replace(/[^\d.,]/g, ""))}
              className="c7w-input c7w-input--bare min-w-0 flex-1"
            />
            <button
              type="button"
              disabled={tetoIgual || tetoInvalido}
              onClick={() =>
                abrir({
                  campo: "reembolso_teto_diario",
                  valor: tetoNum,
                  titulo: "Mudar o teto diário?",
                  texto: `De ${brl(i.reembolso_teto_diario)} para ${brl(tetoNum)} por dia. O que passar do teto fica esperando você.`,
                })
              }
              className="c7w-btn h-10"
            >
              Salvar
            </button>
          </div>
          {tetoInvalido ? <span className="c7w-field-error">Digite um valor, ex.: 300,00.</span> : null}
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
  | { tipo: "enviar"; r: Reembolso; valor: string }
  | { tipo: "recusar"; r: Reembolso; motivo: string }
  | { tipo: "marcar"; r: Reembolso; enviado: boolean };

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
    (a: AcaoReembolso) => {
      if (a.tipo === "enviar") {
        const v = a.r.tipo === "pedido" ? numero(a.valor) : null;
        return chamar<Resposta>({ acao: "enviar_reembolso", id: a.r.id, valor: v });
      }
      if (a.tipo === "recusar") return chamar<Resposta>({ acao: "recusar_reembolso", id: a.r.id, motivo: a.motivo });
      return chamar<Resposta>({ acao: "marcar_reembolso", id: a.r.id, enviado: a.enviado });
    },
    "Feito.",
    () => setAcao(null),
  );
  const abrir = (a: AcaoReembolso) => {
    executar.limparErro();
    setAcao(a);
  };

  const linhas = q.data?.ok === false ? [] : q.data?.linhas ?? [];
  const botoes = (r: Reembolso) => {
    if (r.status === "pendente" || r.status === "falhou") {
      return (
        <>
          {r.pix_atual ? (
            <button type="button" onClick={() => abrir({ tipo: "enviar", r, valor: r.valor.toFixed(2).replace(".", ",") })} className="c7w-btn c7w-btn--sm c7w-btn--primary">
              <Send size={13} /> Enviar PIX
            </button>
          ) : (
            <button type="button" onClick={() => abrir({ tipo: "enviar", r, valor: r.valor.toFixed(2).replace(".", ",") })} className="c7w-btn c7w-btn--sm">
              Avisar vendedor
            </button>
          )}
          <button type="button" onClick={() => abrir({ tipo: "recusar", r, motivo: "" })} className="c7w-btn c7w-btn--sm">
            Recusar
          </button>
        </>
      );
    }
    if (r.status === "enviando") {
      return (
        <>
          <button type="button" onClick={() => abrir({ tipo: "marcar", r, enviado: true })} className="c7w-btn c7w-btn--sm">
            Saiu: marcar enviado
          </button>
          <button type="button" onClick={() => abrir({ tipo: "marcar", r, enviado: false })} className="c7w-btn c7w-btn--sm">
            Não saiu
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
        <Etiqueta>{r.tipo === "pedido" ? "Pedido não saiu" : "Devolução de saldo"}</Etiqueta>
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

  const valorEnvio = acao?.tipo === "enviar" ? numero(acao.valor) : 0;
  const maximo = acao?.tipo === "enviar" && acao.r.tipo === "pedido" ? acao.r.compra?.valor_pago ?? acao.r.valor : null;
  const valorInvalido = acao?.tipo === "enviar" && !!acao.r.pix_atual && acao.r.tipo === "pedido" && (!(valorEnvio > 0) || (maximo !== null && valorEnvio > maximo));

  return (
    <Cartao
      titulo="Reembolsos"
      sub="Um por compra, até o que o vendedor pagou. PIX sem resposta nunca é reenviado sozinho."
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
        icone={acao?.tipo === "enviar" ? Send : acao?.tipo === "recusar" ? X : CheckCircle2}
        titulo={
          acao?.tipo === "enviar"
            ? acao.r.pix_atual
              ? `Enviar PIX para ${acao.r.vendedor.nome}?`
              : `${acao.r.vendedor.nome} não tem chave Pix`
            : acao?.tipo === "recusar"
              ? "Recusar este reembolso?"
              : acao?.tipo === "marcar"
                ? acao.enviado
                  ? "Marcar como enviado?"
                  : "Marcar como não enviado?"
                : ""
        }
        texto={
          acao?.tipo === "enviar" ? (
            acao.r.pix_atual ? (
              <>
                Sai da carteira ValidaPay da Velo para a chave <strong>{acao.r.pix_atual}</strong>. Não dá para desfazer.
                {acao.r.tipo === "saldo" ? " O valor já saiu do Saldo Velo do vendedor quando a devolução abriu." : ` Máximo: ${brl(maximo)} (o que o vendedor pagou na C7).`}
              </>
            ) : (
              "O reembolso continua pendente e o vendedor recebe um aviso para cadastrar a chave Pix."
            )
          ) : acao?.tipo === "recusar" ? (
            acao.r.tipo === "saldo" ? "O valor volta para o Saldo Velo do vendedor." : "Nenhum dinheiro se move; o reembolso fica recusado."
          ) : acao?.tipo === "marcar" ? (
            acao.enviado
              ? "Só confirme se você viu na ValidaPay que o PIX saiu. Entra no livro-caixa como enviado."
              : "Só confirme se você viu na ValidaPay que o PIX NÃO saiu. Depois dá para tentar de novo ou recusar."
          ) : (
            ""
          )
        }
        rotulo={
          acao?.tipo === "enviar"
            ? acao.r.pix_atual
              ? `Enviar ${brl(acao.r.tipo === "pedido" ? valorEnvio : acao.r.valor)}`
              : "Avisar vendedor"
            : acao?.tipo === "recusar"
              ? "Recusar"
              : "Confirmar"
        }
        perigo={acao?.tipo === "recusar"}
        pendente={executar.isPending}
        erro={executar.erro}
        bloqueado={valorInvalido}
        onConfirmar={() => acao && !valorInvalido && executar.mutate(acao)}
        onFechar={() => setAcao(null)}
      >
        {acao?.tipo === "enviar" && acao.r.tipo === "pedido" && acao.r.pix_atual ? (
          <label className="c7w-field">
            Valor do PIX (R$)
            <input
              inputMode="decimal"
              value={acao.valor}
              aria-invalid={valorInvalido}
              onChange={(e) => setAcao({ ...acao, valor: e.target.value.replace(/[^\d.,]/g, "") })}
              className="c7w-input"
            />
            {valorInvalido ? <span className="c7w-field-error">Entre R$ 0,01 e {brl(maximo)}.</span> : null}
          </label>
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
              <Numero rotulo="Adiantado" valor={q.isLoading ? "…" : brl(q.data?.adiantado)} nota="Reembolsos de pedido pagos" />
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

// ── página ──────────────────────────────────────────────────────────────────
const ABAS: Array<{ id: Aba; rotulo: string }> = [
  { id: "resumo", rotulo: "Resumo" },
  { id: "reembolsos", rotulo: "Reembolsos" },
  { id: "saldos", rotulo: "Saldos" },
  { id: "livro", rotulo: "Livro-caixa" },
  { id: "saques", rotulo: "Saques" },
];

export default function AdminC7WalletPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [aba, setAba] = useState<Aba>("resumo");
  const [vendedorLivro, setVendedorLivro] = useState<Vendedor | null>(null);
  const resumo = useQuery({
    queryKey: ["c7-carteira", "resumo"],
    queryFn: () => chamar<Resumo>({ acao: "resumo" }),
    refetchOnWindowFocus: false,
  });
  const abertos = (resumo.data?.reembolsos_abertos ?? 0) + (resumo.data?.reembolsos_incertos ?? 0);
  const atualizando = qc.isFetching({ queryKey: ["c7-carteira"] }) > 0;

  return (
    <AdminShell
      active="refunds"
      userId={user?.id ?? ""}
      title="Carteira C7"
      subtitle="Dinheiro da compra pela API da C7: conferência, Saldos Velo, livro-caixa, reembolsos por PIX e saques."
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
          {ABAS.map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)} className="c7w-tab">
              {a.rotulo}
              {a.id === "reembolsos" && abertos > 0 ? <span className="c7w-count">{abertos}</span> : null}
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
              <AbaResumo resumo={resumo.data} onAbrirReembolsos={() => setAba("reembolsos")} />
            ) : (
              <ErroCarga mensagem={mensagemDe(resumo.data, resumo.error)} onTentar={() => void resumo.refetch()} />
            )
          ) : null}
          {aba === "reembolsos" ? <AbaReembolsos /> : null}
          {aba === "saldos" ? (
            <AbaSaldos
              onVerLivro={(v) => {
                setVendedorLivro(v);
                setAba("livro");
              }}
            />
          ) : null}
          {aba === "livro" ? <AbaLivro vendedor={vendedorLivro} onLimparVendedor={() => setVendedorLivro(null)} /> : null}
          {aba === "saques" ? <AbaSaques /> : null}
        </div>
      </div>
    </AdminShell>
  );
}
