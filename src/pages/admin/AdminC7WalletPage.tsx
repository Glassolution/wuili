import { useEffect, useState, type ReactNode } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BookOpen, CheckCircle2, Loader2, RefreshCw, Send, Undo2, X } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { veloToast } from "@/components/ui/velo-toast";

/**
 * Carteira C7 (Etapa 2, rodada 3, 18/12/2026): o dinheiro da compra pela API da C7.
 * Interruptores, conferência (carteira da C7 × soma dos Saldos Velo), saldos e
 * livro-caixa por vendedor, reembolsos por PIX (ValidaPay), devolução de saldo e
 * saques da C7. Tudo passa pela função c7-carteira-admin; dinheiro só se move
 * pelas funções do banco (trava, chave única, livro).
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

const TIPOS_LIVRO: Record<string, string> = {
  recarga: "PIX recebido",
  estorno_recarga: "Estorno de PIX",
  pedido: "Pedido na C7",
  pedido_volta: "Pedido devolvido",
  devolucao_pix: "Devolução por PIX",
  devolucao_volta: "Devolução recusada",
  ajuste: "Ajuste",
};
const STATUS_REEMBOLSO: Record<Reembolso["status"], { rotulo: string; cor: string }> = {
  pendente: { rotulo: "Pendente", cor: "var(--at-orange)" },
  enviando: { rotulo: "Sem confirmação", cor: "var(--at-bad)" },
  falhou: { rotulo: "Falhou", cor: "var(--at-bad)" },
  enviado: { rotulo: "Enviado", cor: "var(--at-good)" },
  recusado: { rotulo: "Recusado", cor: "var(--at-text-4)" },
};
const MODOS: Array<{ valor: Resumo["interruptores"]["compra_api"]; rotulo: string; texto: string }> = [
  { valor: "desligada", rotulo: "Desligada", texto: "Ninguém vê o botão Pagar. Todos seguem com o Comprar no fornecedor." },
  { valor: "admin", rotulo: "Só admin", texto: "Só contas admin veem o botão Pagar (teste real)." },
  { valor: "todos", rotulo: "Todos", texto: "Todos os vendedores pagam pela Velo os envios ligados à C7." },
];

const brl = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(n));
const dataHora = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const dataCurta = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR");
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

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
const Cartao = ({ titulo, children, acao }: { titulo: string; children: ReactNode; acao?: ReactNode }) => (
  <section className="admin-card p-4 sm:p-5">
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-[14px] font-semibold text-[var(--at-text)]">{titulo}</h2>
      {acao}
    </div>
    {children}
  </section>
);

const Numero = ({ rotulo, valor, destaque, nota }: { rotulo: string; valor: ReactNode; destaque?: "bom" | "ruim"; nota?: string }) => (
  <div className="min-w-0 rounded-[10px] bg-[var(--at-chip-bg)] p-3">
    <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--at-text-3)]">{rotulo}</p>
    <p
      className="mt-1 truncate text-[18px] font-semibold tabular-nums"
      style={{ color: destaque === "ruim" ? "var(--at-bad)" : destaque === "bom" ? "var(--at-good)" : "var(--at-text)" }}
    >
      {valor}
    </p>
    {nota ? <p className="mt-0.5 text-[11px] leading-snug text-[var(--at-text-3)]">{nota}</p> : null}
  </div>
);

const Etiqueta = ({ cor, children }: { cor: string; children: ReactNode }) => (
  <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ color: cor, background: "var(--at-chip-bg)" }}>
    {children}
  </span>
);

/** Confirmação antes de qualquer mudança. */
function Confirmar({
  aberto,
  titulo,
  texto,
  rotulo,
  perigo,
  pendente,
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
  onConfirmar: () => void;
  onFechar: () => void;
  children?: ReactNode;
}) {
  useEffect(() => {
    if (!aberto) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && !pendente && onFechar();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [aberto, pendente, onFechar]);
  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={titulo}>
      <button type="button" aria-label="Fechar" onClick={() => !pendente && onFechar()} className="absolute inset-0 bg-black/40" />
      <div className="admin-card relative w-full max-w-[440px] rounded-b-none p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:rounded-b-[inherit]">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[15px] font-semibold text-[var(--at-text)]">{titulo}</h3>
          <button type="button" onClick={onFechar} disabled={pendente} aria-label="Fechar" className="text-[var(--at-text-3)]">
            <X size={16} />
          </button>
        </div>
        <div className="mt-2 text-[13px] leading-relaxed text-[var(--at-text-2)]">{texto}</div>
        {children ? <div className="mt-3">{children}</div> : null}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onFechar} disabled={pendente} className="admin-pill h-10 px-4 text-[13px]">
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirmar}
            disabled={pendente}
            className="admin-btn-primary inline-flex h-10 items-center justify-center gap-2 px-4 text-[13px] disabled:opacity-60"
            style={perigo ? { background: "var(--at-bad)", borderColor: "var(--at-bad)" } : undefined}
          >
            {pendente ? <Loader2 size={14} className="animate-spin" /> : null}
            {rotulo}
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
    <div className="mt-4 flex items-center justify-between text-[12px] text-[var(--at-text-3)]">
      <span>
        Página {pagina + 1} de {paginas} · {total} linhas
      </span>
      <div className="flex gap-2">
        <button type="button" disabled={pagina === 0} onClick={() => onPagina(pagina - 1)} className="admin-pill h-8 px-3 disabled:opacity-40">
          Anterior
        </button>
        <button type="button" disabled={pagina + 1 >= paginas} onClick={() => onPagina(pagina + 1)} className="admin-pill h-8 px-3 disabled:opacity-40">
          Próxima
        </button>
      </div>
    </div>
  );
};

const Vazio = ({ children }: { children: ReactNode }) => <p className="py-8 text-center text-[13px] text-[var(--at-text-3)]">{children}</p>;
const Carregando = () => (
  <div className="flex items-center justify-center gap-2 py-8 text-[13px] text-[var(--at-text-3)]">
    <Loader2 size={15} className="animate-spin" /> Carregando...
  </div>
);

// ── resumo ──────────────────────────────────────────────────────────────────
type Mudanca = { campo: "compra_api" | "reembolso_automatico" | "reembolso_teto_diario"; valor: string | boolean | number; titulo: string; texto: string };

function AbaResumo({ resumo, onAbrirReembolsos }: { resumo: Resumo; onAbrirReembolsos: () => void }) {
  const qc = useQueryClient();
  const [mudanca, setMudanca] = useState<Mudanca | null>(null);
  const [teto, setTeto] = useState(String(resumo.interruptores.reembolso_teto_diario));
  useEffect(() => setTeto(String(resumo.interruptores.reembolso_teto_diario)), [resumo.interruptores.reembolso_teto_diario]);
  const c = resumo.conferencia;
  const i = resumo.interruptores;

  const mudar = useMutation({
    mutationFn: (m: Mudanca) => chamar<Resposta>({ acao: "interruptor", campo: m.campo, valor: m.valor }),
    onSuccess: (r) => {
      if (!r.ok) veloToast.error(r.mensagem ?? "Não deu para mudar.");
      else veloToast.success("Alterado.");
      setMudanca(null);
      void qc.invalidateQueries({ queryKey: ["c7-carteira", "resumo"] });
    },
    onError: (e: Error) => veloToast.error(e.message),
  });

  const conferir = useMutation({
    mutationFn: () => chamar<Resposta>({ acao: "conferir" }),
    onSuccess: () => {
      veloToast.success("Conferência registrada.");
      void qc.invalidateQueries({ queryKey: ["c7-carteira", "resumo"] });
    },
    onError: (e: Error) => veloToast.error(e.message),
  });

  const sobra = c.diferenca === null ? null : Math.round((c.diferenca - c.pendente_c7 - c.em_pedidos) * 100) / 100;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <Cartao
          titulo="Conferência"
          acao={
            <button type="button" onClick={() => conferir.mutate()} disabled={conferir.isPending} className="admin-pill inline-flex h-8 items-center gap-1.5 px-3 text-[12px] disabled:opacity-60">
              {conferir.isPending ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />} Registrar agora
            </button>
          }
        >
          {!c.ok ? (
            <p className="mb-3 flex items-start gap-2 rounded-[10px] p-3 text-[12px]" style={{ background: "var(--at-chip-bg)", color: "var(--at-bad)" }}>
              <AlertTriangle size={14} className="mt-0.5 shrink-0" /> Não deu para ler a carteira da C7: {c.erro}
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Numero rotulo="Carteira da C7" valor={brl(c.carteira_c7)} nota="GET /carteira, agora" />
            <Numero rotulo="Soma dos Saldos Velo" valor={brl(c.soma_saldos)} nota="Dinheiro dos vendedores" />
            <Numero
              rotulo="Diferença"
              valor={c.diferenca === null ? "—" : `${c.diferenca > 0 ? "+" : ""}${brl(c.diferenca)}`}
              destaque={c.diferenca === null ? undefined : c.menor ? "ruim" : "bom"}
              nota={c.menor ? "A carteira está MENOR que os saldos" : "Carteira cobre os saldos"}
            />
            <Numero rotulo="Em pedidos agora" valor={brl(c.em_pedidos)} nota="Reservado, C7 ainda não cobrou" />
            <Numero rotulo="C7 deve à Velo" valor={brl(c.pendente_c7)} nota="Adiantado − sacado" />
            <Numero rotulo="Sobra sem explicação" valor={brl(sobra)} destaque={sobra !== null && Math.abs(sobra) >= 0.01 ? "ruim" : undefined} nota="Diferença − em pedidos − C7 deve" />
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--at-text-3)]">
            <span>Gasto hoje na chave: {brl(c.gasto_hoje)} de {brl(c.limite_diario)}</span>
            <span>
              Última conferência automática:{" "}
              {resumo.ultima_conferencia ? (
                <span style={{ color: resumo.ultima_conferencia.menor ? "var(--at-bad)" : undefined }}>
                  {dataHora(resumo.ultima_conferencia.em)}
                  {resumo.ultima_conferencia.menor ? " (carteira menor)" : " (ok)"}
                </span>
              ) : (
                "ainda não rodou"
              )}
            </span>
          </div>
        </Cartao>

        {resumo.reembolsos_abertos + resumo.reembolsos_incertos > 0 ? (
          <button type="button" onClick={onAbrirReembolsos} className="admin-card flex items-center justify-between gap-3 p-4 text-left">
            <span className="text-[13px] text-[var(--at-text)]">
              <strong>{resumo.reembolsos_abertos}</strong> reembolso(s) esperando você
              {resumo.reembolsos_incertos > 0 ? (
                <span style={{ color: "var(--at-bad)" }}> · {resumo.reembolsos_incertos} PIX sem confirmação</span>
              ) : null}
            </span>
            <span className="admin-pill inline-flex h-8 items-center px-3 text-[12px]">Ver</span>
          </button>
        ) : null}
      </div>

      <Cartao titulo="Interruptores">
        <p className="text-[12px] font-medium text-[var(--at-text-2)]">Compra pela API</p>
        <div className="mt-2 grid grid-cols-3 gap-1 rounded-[10px] bg-[var(--at-chip-bg)] p-1">
          {MODOS.map((m) => (
            <button
              key={m.valor}
              type="button"
              onClick={() =>
                m.valor !== i.compra_api &&
                setMudanca({ campo: "compra_api", valor: m.valor, titulo: `Compra pela API: ${m.rotulo}`, texto: m.texto })
              }
              className="h-9 rounded-[8px] text-[12px] font-semibold transition"
              style={
                m.valor === i.compra_api
                  ? { background: "var(--at-tab-on)", color: "var(--at-tab-on-text)" }
                  : { color: "var(--at-text-2)" }
              }
            >
              {m.rotulo}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12px] leading-snug text-[var(--at-text-3)]">{MODOS.find((m) => m.valor === i.compra_api)?.texto}</p>
        {i.api_fora ? (
          <p className="mt-2 text-[12px]" style={{ color: "var(--at-bad)" }}>
            A sync da C7 está de reserva (falhas seguidas): o botão Pagar está escondido até voltar.
          </p>
        ) : null}

        <div className="mt-5 flex items-start justify-between gap-3 border-t border-[var(--at-card-line)] pt-4">
          <div>
            <p className="text-[12px] font-medium text-[var(--at-text-2)]">Reembolso automático</p>
            <p className="mt-0.5 text-[12px] leading-snug text-[var(--at-text-3)]">
              Desligado: todo reembolso espera você aqui. O envio automático começa na rodada 4.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={i.reembolso_automatico}
            onClick={() =>
              setMudanca({
                campo: "reembolso_automatico",
                valor: !i.reembolso_automatico,
                titulo: i.reembolso_automatico ? "Desligar o reembolso automático?" : "Ligar o reembolso automático?",
                texto: i.reembolso_automatico
                  ? "Todo reembolso volta a esperar a sua aprovação."
                  : `Reembolsos dentro das travas (um por compra, até o valor pago, com chave Pix) e até ${brl(i.reembolso_teto_diario)} por dia vão sair sozinhos quando a rodada 4 entrar. O resto continua esperando você.`,
              })
            }
            className="relative h-6 w-11 shrink-0 rounded-full transition"
            style={{ background: i.reembolso_automatico ? "var(--at-good)" : "#d4d4d8" }}
          >
            <span className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all" style={{ left: i.reembolso_automatico ? 22 : 2 }} />
          </button>
        </div>

        <div className="mt-4">
          <label htmlFor="teto" className="text-[12px] font-medium text-[var(--at-text-2)]">
            Teto diário do reembolso automático (R$)
          </label>
          <div className="mt-2 flex gap-2">
            <div className="relative min-w-0 flex-1">
              <input
                id="teto"
                inputMode="decimal"
                value={teto}
                onChange={(e) => setTeto(e.target.value.replace(/[^\d.,]/g, ""))}
                className="admin-control h-10 w-full text-[13px] tabular-nums"
              />
            </div>
            <button
              type="button"
              disabled={Number(teto.replace(",", ".")) === i.reembolso_teto_diario || !(Number(teto.replace(",", ".")) >= 0) || teto === ""}
              onClick={() =>
                setMudanca({
                  campo: "reembolso_teto_diario",
                  valor: Number(teto.replace(",", ".")),
                  titulo: "Mudar o teto diário?",
                  texto: `De ${brl(i.reembolso_teto_diario)} para ${brl(Number(teto.replace(",", ".")))} por dia. O que passar do teto fica esperando você.`,
                })
              }
              className="admin-pill h-10 px-4 text-[13px] disabled:opacity-40"
            >
              Salvar
            </button>
          </div>
        </div>
      </Cartao>

      <Confirmar
        aberto={mudanca !== null}
        titulo={mudanca?.titulo ?? ""}
        texto={mudanca?.texto ?? ""}
        rotulo="Confirmar"
        pendente={mudar.isPending}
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
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState<"abertos" | "todos">("abertos");
  const [pagina, setPagina] = useState(0);
  const [acao, setAcao] = useState<AcaoReembolso | null>(null);
  const q = useQuery({
    queryKey: ["c7-carteira", "reembolsos", filtro, pagina],
    queryFn: () => chamar<Resposta & { linhas: Reembolso[]; total: number }>({ acao: "reembolsos", filtro, pagina }),
    placeholderData: keepPreviousData,
  });

  const executar = useMutation({
    mutationFn: (a: AcaoReembolso) => {
      if (a.tipo === "enviar") {
        const v = a.r.tipo === "pedido" ? Number(a.valor.replace(",", ".")) : null;
        return chamar<Resposta>({ acao: "enviar_reembolso", id: a.r.id, valor: v });
      }
      if (a.tipo === "recusar") return chamar<Resposta>({ acao: "recusar_reembolso", id: a.r.id, motivo: a.motivo });
      return chamar<Resposta>({ acao: "marcar_reembolso", id: a.r.id, enviado: a.enviado });
    },
    onSuccess: (r) => {
      if (r.ok) veloToast.success("Feito.");
      else veloToast.error(r.mensagem ?? "Não deu.");
      setAcao(null);
      void qc.invalidateQueries({ queryKey: ["c7-carteira"] });
    },
    onError: (e: Error) => veloToast.error(e.message),
  });

  const linhas = q.data?.linhas ?? [];
  const botoes = (r: Reembolso) => {
    if (r.status === "pendente" || r.status === "falhou") {
      return (
        <>
          <button
            type="button"
            disabled={!r.pix_atual}
            title={r.pix_atual ? undefined : "Sem chave Pix"}
            onClick={() => setAcao({ tipo: "enviar", r, valor: r.valor.toFixed(2).replace(".", ",") })}
            className="admin-btn-primary inline-flex h-9 items-center justify-center gap-1.5 px-3 text-[12px] disabled:opacity-40"
          >
            <Send size={13} /> Enviar PIX
          </button>
          {!r.pix_atual ? (
            <button type="button" onClick={() => setAcao({ tipo: "enviar", r, valor: r.valor.toFixed(2).replace(".", ",") })} className="admin-pill h-9 px-3 text-[12px]">
              Avisar vendedor
            </button>
          ) : null}
          <button type="button" onClick={() => setAcao({ tipo: "recusar", r, motivo: "" })} className="admin-pill h-9 px-3 text-[12px]">
            Recusar
          </button>
        </>
      );
    }
    if (r.status === "enviando") {
      return (
        <>
          <button type="button" onClick={() => setAcao({ tipo: "marcar", r, enviado: true })} className="admin-pill h-9 px-3 text-[12px]">
            Saiu: marcar enviado
          </button>
          <button type="button" onClick={() => setAcao({ tipo: "marcar", r, enviado: false })} className="admin-pill h-9 px-3 text-[12px]">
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
        <Etiqueta cor={STATUS_REEMBOLSO[r.status].cor}>{STATUS_REEMBOLSO[r.status].rotulo}</Etiqueta>
        <Etiqueta cor="var(--at-text-2)">{r.tipo === "pedido" ? "Pedido não saiu" : "Devolução de saldo"}</Etiqueta>
        {r.pedido_pelo_vendedor ? <Etiqueta cor="var(--at-blue)">Pedido pelo vendedor</Etiqueta> : null}
      </div>
      <p className="mt-1.5 text-[12px] text-[var(--at-text-2)]">{r.motivo}</p>
      {r.compra ? (
        <p className="mt-0.5 text-[12px] text-[var(--at-text-3)]">
          C7 nº {r.compra.c7_pedido_id ?? "—"} · {r.compra.c7_status ?? "—"} · pago {brl(r.compra.valor_pago)} · ML {r.compra.ml_order_ids?.join(", ")}
        </p>
      ) : null}
      <p className="mt-0.5 text-[12px] text-[var(--at-text-3)]">
        Pix: {r.pix_atual ?? <span style={{ color: "var(--at-bad)" }}>sem chave</span>} · aberto {dataHora(r.created_at)}
        {r.enviado_em ? ` · enviado ${dataHora(r.enviado_em)}` : ""}
      </p>
      {r.erro ? <p className="mt-0.5 text-[12px]" style={{ color: r.status === "enviando" || r.status === "falhou" ? "var(--at-bad)" : "var(--at-text-3)" }}>{r.erro}</p> : null}
    </>
  );

  const valorEnvio = acao?.tipo === "enviar" ? Number(acao.valor.replace(",", ".")) : 0;
  const maximo = acao?.tipo === "enviar" && acao.r.tipo === "pedido" ? acao.r.compra?.valor_pago ?? acao.r.valor : null;
  const valorInvalido = acao?.tipo === "enviar" && acao.r.tipo === "pedido" && (!(valorEnvio > 0) || (maximo !== null && valorEnvio > maximo));

  return (
    <Cartao
      titulo="Reembolsos"
      acao={
        <div className="flex gap-1 rounded-[10px] bg-[var(--at-chip-bg)] p-1">
          {(["abertos", "todos"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => {
                setFiltro(f);
                setPagina(0);
              }}
              className="h-7 rounded-[8px] px-3 text-[12px] font-semibold"
              style={filtro === f ? { background: "var(--at-tab-on)", color: "var(--at-tab-on-text)" } : { color: "var(--at-text-2)" }}
            >
              {f === "abertos" ? "Abertos" : "Todos"}
            </button>
          ))}
        </div>
      }
    >
      {q.isLoading ? (
        <Carregando />
      ) : linhas.length === 0 ? (
        <Vazio>{filtro === "abertos" ? "Nenhum reembolso esperando." : "Nenhum reembolso ainda."}</Vazio>
      ) : (
        <>
          {/* Desktop: linhas largas */}
          <div className="hidden divide-y divide-[var(--at-card-line)] md:block">
            {linhas.map((r) => (
              <div key={r.id} className="flex items-start gap-4 py-3">
                <div className="w-48 shrink-0">
                  <p className="truncate text-[13px] font-semibold text-[var(--at-text)]">{r.vendedor.nome}</p>
                  <p className="truncate text-[12px] text-[var(--at-text-3)]">{r.vendedor.email}</p>
                </div>
                <div className="min-w-0 flex-1">{detalhe(r)}</div>
                <div className="w-28 shrink-0 text-right text-[15px] font-semibold tabular-nums text-[var(--at-text)]">{brl(r.valor)}</div>
                <div className="flex w-56 shrink-0 flex-wrap justify-end gap-1.5">{botoes(r)}</div>
              </div>
            ))}
          </div>
          {/* Celular: cartões */}
          <div className="flex flex-col gap-3 md:hidden">
            {linhas.map((r) => (
              <div key={r.id} className="rounded-[10px] border border-[var(--at-card-line)] p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-[var(--at-text)]">{r.vendedor.nome}</p>
                    <p className="truncate text-[12px] text-[var(--at-text-3)]">{r.vendedor.email}</p>
                  </div>
                  <p className="shrink-0 text-[15px] font-semibold tabular-nums text-[var(--at-text)]">{brl(r.valor)}</p>
                </div>
                <div className="mt-2">{detalhe(r)}</div>
                {botoes(r) ? <div className="mt-3 flex flex-wrap gap-1.5 [&>button]:flex-1">{botoes(r)}</div> : null}
              </div>
            ))}
          </div>
          <Paginacao pagina={pagina} total={q.data?.total ?? 0} onPagina={setPagina} />
        </>
      )}

      <Confirmar
        aberto={acao !== null}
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
        onConfirmar={() => acao && !valorInvalido && executar.mutate(acao)}
        onFechar={() => setAcao(null)}
      >
        {acao?.tipo === "enviar" && acao.r.tipo === "pedido" && acao.r.pix_atual ? (
          <label className="block text-[12px] text-[var(--at-text-2)]">
            Valor
            <input
              inputMode="decimal"
              value={acao.valor}
              onChange={(e) => setAcao({ ...acao, valor: e.target.value.replace(/[^\d.,]/g, "") })}
              className="admin-control mt-1 h-10 w-full text-[13px] tabular-nums"
            />
            {valorInvalido ? <span className="mt-1 block" style={{ color: "var(--at-bad)" }}>Entre R$ 0,01 e {brl(maximo)}.</span> : null}
          </label>
        ) : null}
        {acao?.tipo === "recusar" ? (
          <input
            placeholder="Motivo (opcional)"
            value={acao.motivo}
            onChange={(e) => setAcao({ ...acao, motivo: e.target.value })}
            className="admin-control h-10 w-full text-[13px]"
          />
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
  <input
    type="search"
    value={valor}
    onChange={(e) => onMudar(e.target.value)}
    placeholder="Buscar vendedor por nome ou e-mail"
    aria-label="Buscar vendedor"
    className="admin-control h-10 min-w-0 flex-1 text-[13px]"
  />
);

function AbaSaldos({ onVerLivro }: { onVerLivro: (v: Vendedor) => void }) {
  const qc = useQueryClient();
  const { texto, setTexto, busca } = useBusca();
  const [pagina, setPagina] = useState(0);
  const [devolver, setDevolver] = useState<{ v: LinhaSaldo; valor: string } | null>(null);
  useEffect(() => setPagina(0), [busca]);
  const q = useQuery({
    queryKey: ["c7-carteira", "saldos", busca, pagina],
    queryFn: () => chamar<Resposta & { linhas: LinhaSaldo[]; total: number }>({ acao: "saldos", busca, pagina }),
    placeholderData: keepPreviousData,
  });
  const enviar = useMutation({
    mutationFn: (d: { v: LinhaSaldo; valor: string }) => chamar<Resposta>({ acao: "devolver_saldo", user_id: d.v.user_id, valor: Number(d.valor.replace(",", ".")) }),
    onSuccess: (r) => {
      if (r.ok) veloToast.success("Devolução enviada.");
      else veloToast.error(r.mensagem ?? "Não deu.");
      setDevolver(null);
      void qc.invalidateQueries({ queryKey: ["c7-carteira"] });
    },
    onError: (e: Error) => veloToast.error(e.message),
  });
  const linhas = q.data?.linhas ?? [];
  const valorDev = devolver ? Number(devolver.valor.replace(",", ".")) : 0;
  const devInvalido = devolver !== null && (!(valorDev > 0) || valorDev > devolver.v.saldo);

  const acoes = (l: LinhaSaldo) => (
    <>
      <button type="button" onClick={() => onVerLivro(l)} className="admin-pill inline-flex h-8 items-center gap-1.5 px-3 text-[12px]">
        <BookOpen size={13} /> Livro
      </button>
      <button
        type="button"
        disabled={!(l.saldo > 0) || !l.tem_pix}
        title={!l.tem_pix ? "Sem chave Pix" : undefined}
        onClick={() => setDevolver({ v: l, valor: l.saldo.toFixed(2).replace(".", ",") })}
        className="admin-pill inline-flex h-8 items-center gap-1.5 px-3 text-[12px] disabled:opacity-40"
      >
        <Undo2 size={13} /> Devolver
      </button>
    </>
  );

  return (
    <Cartao titulo="Saldos Velo">
      <div className="mb-3 flex gap-2">
        <CampoBusca valor={texto} onMudar={setTexto} />
      </div>
      {q.isLoading ? (
        <Carregando />
      ) : linhas.length === 0 ? (
        <Vazio>{busca ? "Nenhum vendedor com Saldo Velo nessa busca." : "Nenhum vendedor com Saldo Velo ainda."}</Vazio>
      ) : (
        <>
          <table className="hidden w-full text-left text-[13px] md:table">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-[var(--at-text-3)]">
                <th className="pb-2 font-medium">Vendedor</th>
                <th className="pb-2 font-medium">Chave Pix</th>
                <th className="pb-2 text-right font-medium">Saldo Velo</th>
                <th className="pb-2 text-right font-medium">Atualizado</th>
                <th className="pb-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--at-card-line)]">
              {linhas.map((l) => (
                <tr key={l.user_id}>
                  <td className="py-2.5">
                    <p className="font-semibold text-[var(--at-text)]">{l.nome}</p>
                    <p className="text-[12px] text-[var(--at-text-3)]">{l.email}</p>
                  </td>
                  <td className="py-2.5 text-[12px]" style={{ color: l.tem_pix ? "var(--at-text-2)" : "var(--at-bad)" }}>{l.tem_pix ? "Cadastrada" : "Sem chave"}</td>
                  <td className="py-2.5 text-right font-semibold tabular-nums" style={{ color: l.saldo < 0 ? "var(--at-bad)" : "var(--at-text)" }}>{brl(l.saldo)}</td>
                  <td className="py-2.5 text-right text-[12px] text-[var(--at-text-3)]">{dataHora(l.atualizado_em)}</td>
                  <td className="py-2.5">
                    <div className="flex justify-end gap-1.5">{acoes(l)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-col gap-2 md:hidden">
            {linhas.map((l) => (
              <div key={l.user_id} className="rounded-[10px] border border-[var(--at-card-line)] p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-[var(--at-text)]">{l.nome}</p>
                    <p className="truncate text-[12px] text-[var(--at-text-3)]">{l.email}</p>
                  </div>
                  <p className="shrink-0 text-[15px] font-semibold tabular-nums" style={{ color: l.saldo < 0 ? "var(--at-bad)" : "var(--at-text)" }}>{brl(l.saldo)}</p>
                </div>
                <div className="mt-2 flex gap-1.5 [&>button]:flex-1">{acoes(l)}</div>
              </div>
            ))}
          </div>
          <Paginacao pagina={pagina} total={q.data?.total ?? 0} onPagina={setPagina} />
        </>
      )}
      <Confirmar
        aberto={devolver !== null}
        titulo={`Devolver Saldo Velo de ${devolver?.v.nome ?? ""}?`}
        texto={`Sai do Saldo Velo do vendedor e vai por PIX (ValidaPay) para a chave cadastrada. Não dá para desfazer. Saldo atual: ${brl(devolver?.v.saldo)}.`}
        rotulo={`Devolver ${brl(valorDev)}`}
        pendente={enviar.isPending}
        onConfirmar={() => devolver && !devInvalido && enviar.mutate(devolver)}
        onFechar={() => setDevolver(null)}
      >
        {devolver ? (
          <label className="block text-[12px] text-[var(--at-text-2)]">
            Valor
            <input
              inputMode="decimal"
              value={devolver.valor}
              onChange={(e) => setDevolver({ ...devolver, valor: e.target.value.replace(/[^\d.,]/g, "") })}
              className="admin-control mt-1 h-10 w-full text-[13px] tabular-nums"
            />
            {devInvalido ? <span className="mt-1 block" style={{ color: "var(--at-bad)" }}>Entre R$ 0,01 e {brl(devolver.v.saldo)}.</span> : null}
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
  const linhas = q.data?.linhas ?? [];
  const cor = (v: number) => (v > 0 ? "var(--at-good)" : "var(--at-text)");
  return (
    <Cartao titulo="Livro-caixa">
      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        {vendedor ? (
          <div className="admin-pill flex h-10 min-w-0 flex-1 items-center justify-between gap-2 px-3 text-[13px]">
            <span className="truncate">
              <strong>{vendedor.nome}</strong> <span className="text-[var(--at-text-3)]">{vendedor.email}</span>
            </span>
            <button type="button" onClick={onLimparVendedor} aria-label="Ver todos" className="text-[var(--at-text-3)]">
              <X size={14} />
            </button>
          </div>
        ) : (
          <CampoBusca valor={texto} onMudar={setTexto} />
        )}
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="admin-control h-10 text-[13px] sm:w-52" aria-label="Tipo de lançamento">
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
      ) : linhas.length === 0 ? (
        <Vazio>Nenhum lançamento.</Vazio>
      ) : (
        <>
          <table className="hidden w-full text-left text-[13px] md:table">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-[var(--at-text-3)]">
                <th className="pb-2 font-medium">Quando</th>
                <th className="pb-2 font-medium">Vendedor</th>
                <th className="pb-2 font-medium">Lançamento</th>
                <th className="pb-2 text-right font-medium">Valor</th>
                <th className="pb-2 text-right font-medium">Saldo depois</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--at-card-line)]">
              {linhas.map((m) => (
                <tr key={m.id}>
                  <td className="py-2.5 text-[12px] text-[var(--at-text-3)]">{dataHora(m.created_at)}</td>
                  <td className="py-2.5 text-[var(--at-text)]">{m.vendedor.nome}</td>
                  <td className="py-2.5">
                    <p className="text-[var(--at-text)]">{TIPOS_LIVRO[m.tipo] ?? m.tipo}</p>
                    {m.observacao ? <p className="text-[12px] text-[var(--at-text-3)]">{m.observacao}</p> : null}
                  </td>
                  <td className="py-2.5 text-right font-semibold tabular-nums" style={{ color: cor(m.valor) }}>
                    {m.valor > 0 ? "+" : ""}
                    {brl(m.valor)}
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-[var(--at-text-2)]">{brl(m.saldo_depois)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-col divide-y divide-[var(--at-card-line)] md:hidden">
            {linhas.map((m) => (
              <div key={m.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-[13px] text-[var(--at-text)]">{TIPOS_LIVRO[m.tipo] ?? m.tipo}</p>
                  <p className="truncate text-[12px] text-[var(--at-text-3)]">
                    {m.vendedor.nome} · {dataHora(m.created_at)}
                  </p>
                  {m.observacao ? <p className="text-[12px] text-[var(--at-text-3)]">{m.observacao}</p> : null}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[13px] font-semibold tabular-nums" style={{ color: cor(m.valor) }}>
                    {m.valor > 0 ? "+" : ""}
                    {brl(m.valor)}
                  </p>
                  <p className="text-[11px] tabular-nums text-[var(--at-text-3)]">saldo {brl(m.saldo_depois)}</p>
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
  const qc = useQueryClient();
  const [data, setData] = useState(hojeSP());
  const [valor, setValor] = useState("");
  const [obs, setObs] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const q = useQuery({
    queryKey: ["c7-carteira", "saques"],
    queryFn: () => chamar<Resposta & { linhas: Saque[]; adiantado: number; sacado: number; pendente: number }>({ acao: "saques" }),
  });
  const registrar = useMutation({
    mutationFn: () => chamar<Resposta>({ acao: "registrar_saque", valor: Number(valor.replace(",", ".")), data, observacao: obs }),
    onSuccess: (r) => {
      if (r.ok) {
        veloToast.success("Saque registrado.");
        setValor("");
        setObs("");
      } else veloToast.error(r.mensagem ?? "Não deu.");
      setConfirmando(false);
      void qc.invalidateQueries({ queryKey: ["c7-carteira"] });
    },
    onError: (e: Error) => veloToast.error(e.message),
  });
  const v = Number(valor.replace(",", "."));
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <div className="flex flex-col gap-4">
        <Cartao titulo="Adiantado × sacado">
          <div className="grid grid-cols-3 gap-2">
            <Numero rotulo="Adiantado" valor={brl(q.data?.adiantado)} nota="Reembolsos de pedido pagos" />
            <Numero rotulo="Sacado" valor={brl(q.data?.sacado)} nota="Saques da C7" />
            <Numero rotulo="Pendente" valor={brl(q.data?.pendente)} destaque={(q.data?.pendente ?? 0) > 0 ? "ruim" : undefined} nota="A C7 deve à Velo" />
          </div>
        </Cartao>
        <Cartao titulo="Registrar saque da C7">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-[12px] text-[var(--at-text-2)]">
              Data
              <input type="date" value={data} max={hojeSP()} onChange={(e) => setData(e.target.value)} className="admin-control mt-1 h-10 w-full text-[13px]" />
            </label>
            <label className="text-[12px] text-[var(--at-text-2)]">
              Valor
              <input inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, ""))} className="admin-control mt-1 h-10 w-full text-[13px] tabular-nums" />
            </label>
          </div>
          <label className="mt-2 block text-[12px] text-[var(--at-text-2)]">
            Observação
            <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: saque pelo painel da C7" className="admin-control mt-1 h-10 w-full text-[13px]" />
          </label>
          <button type="button" disabled={!(v > 0) || !data} onClick={() => setConfirmando(true)} className="admin-btn-primary mt-3 h-10 w-full text-[13px] disabled:opacity-40">
            Registrar saque
          </button>
        </Cartao>
      </div>
      <Cartao titulo="Saques registrados">
        {q.isLoading ? (
          <Carregando />
        ) : (q.data?.linhas ?? []).length === 0 ? (
          <Vazio>Nenhum saque registrado.</Vazio>
        ) : (
          <div className="flex flex-col divide-y divide-[var(--at-card-line)]">
            {(q.data?.linhas ?? []).map((s) => (
              <div key={s.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-[13px] text-[var(--at-text)]">{dataCurta(s.sacado_em)}</p>
                  {s.observacao ? <p className="text-[12px] text-[var(--at-text-3)]">{s.observacao}</p> : null}
                </div>
                <p className="shrink-0 text-[13px] font-semibold tabular-nums text-[var(--at-text)]">{brl(s.valor)}</p>
              </div>
            ))}
          </div>
        )}
      </Cartao>
      <Confirmar
        aberto={confirmando}
        titulo="Registrar este saque?"
        texto={`${brl(v)} sacados da carteira da C7 em ${data ? dataCurta(data) : "—"}. Só registra; o saque em si é feito no painel da C7.`}
        rotulo="Registrar"
        pendente={registrar.isPending}
        onConfirmar={() => registrar.mutate()}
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
          className="admin-pill inline-flex h-9 items-center gap-1.5 px-3 text-[13px]"
        >
          <RefreshCw size={14} className={resumo.isFetching ? "animate-spin" : ""} /> Atualizar
        </button>
      }
    >
      <div className="-mx-1 mb-4 flex gap-1 overflow-x-auto px-1 pb-1">
        {ABAS.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => setAba(a.id)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition"
            style={aba === a.id ? { background: "var(--at-tab-on)", color: "var(--at-tab-on-text)" } : { background: "var(--at-chip-bg)", color: "var(--at-text-2)" }}
          >
            {a.rotulo}
            {a.id === "reembolsos" && abertos > 0 ? (
              <span className="rounded-full px-1.5 text-[11px]" style={{ background: "var(--at-orange)", color: "#fff" }}>
                {abertos}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {aba === "resumo" ? (
        resumo.isLoading ? (
          <Carregando />
        ) : resumo.data?.ok ? (
          <AbaResumo resumo={resumo.data} onAbrirReembolsos={() => setAba("reembolsos")} />
        ) : (
          <Vazio>{resumo.data?.mensagem ?? (resumo.error as Error | null)?.message ?? "Não deu para carregar."}</Vazio>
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
    </AdminShell>
  );
}
