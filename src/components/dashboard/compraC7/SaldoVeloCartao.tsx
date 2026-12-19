// Cartão "Saldo Velo" no topo de Pedidos: saldo, histórico (livro do vendedor) e
// "Pedir devolução por PIX" (fica pendente para o admin aprovar na Carteira C7).
// Só aparece com a compra pela API liberada para o usuário (c7-compra "acesso").
// Desktop = cartão com borda e janela no centro; celular = cartão cinza e folhas
// que sobem de baixo (experiências separadas).
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Loader2, Wallet, X } from "lucide-react";
import PixKeyModal from "@/components/dashboard/PixKeyModal";
import { veloToast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import {
  CHAVE_ACESSO_C7,
  chamarC7,
  formatBRL,
  type LivroSaldo,
  TIPOS_DO_SALDO,
  useAcessoC7,
} from "./compraC7";

type Variante = "desktop" | "mobile";

function Janela({ variante, titulo, onFechar, children }: { variante: Variante; titulo: string; onFechar: () => void; children: ReactNode }) {
  if (variante === "mobile") {
    return (
      <div className="fixed inset-0 z-[80] md:hidden" role="dialog" aria-modal="true" aria-label={titulo}>
        <button type="button" aria-label="Fechar" onClick={onFechar} className="absolute inset-0 bg-black/40" />
        <div className="absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-[28px] bg-white px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-black/15" />
          <p className="text-[17px] font-semibold text-[#111111]">{titulo}</p>
          {children}
        </div>
      </div>
    );
  }
  return (
    <div className="fixed inset-0 z-[80] hidden items-center justify-center p-4 md:flex" role="dialog" aria-modal="true" aria-label={titulo}>
      <button type="button" aria-label="Fechar" onClick={onFechar} className="absolute inset-0 bg-black/40" />
      <div className="relative max-h-[85vh] w-full max-w-[460px] overflow-y-auto rounded-2xl border border-black/[0.08] bg-white p-6 shadow-[0_24px_64px_rgba(0,0,0,0.18)]">
        <div className="flex items-start justify-between gap-3">
          <p className="text-[16px] font-semibold text-[#0A0A0A]">{titulo}</p>
          <button type="button" aria-label="Fechar" onClick={onFechar} className="-mr-1 -mt-1 grid h-8 w-8 place-items-center rounded-lg text-[#737373] hover:bg-[#F5F5F5]">
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const dataCurta = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

function Historico({ variante, onFechar }: { variante: Variante; onFechar: () => void }) {
  const [pagina, setPagina] = useState(0);
  const q = useQuery({
    queryKey: ["c7-saldo-livro", pagina],
    staleTime: 30_000,
    retry: false,
    queryFn: () => chamarC7<LivroSaldo>({ acao: "livro", pagina }),
  });
  const movimentos = q.data?.ok ? q.data.movimentos : [];
  const total = q.data?.total ?? 0;
  const porPagina = q.data?.por_pagina ?? 30;
  return (
    <Janela variante={variante} titulo="Histórico do Saldo Velo" onFechar={onFechar}>
      {q.isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="animate-spin text-[#A3A3A3]" size={20} /></div>
      ) : q.data && !q.data.ok ? (
        <p className="py-8 text-center text-[13px] text-[#737373]">{q.data.mensagem ?? "Não deu para abrir o histórico agora."}</p>
      ) : movimentos.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-[#737373]">Nenhuma movimentação ainda.</p>
      ) : (
        <ul className="mt-3 divide-y divide-black/[0.06]">
          {movimentos.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-3">
              <span className="min-w-0">
                <span className="block truncate text-[14px] text-[#111111]">{TIPOS_DO_SALDO[m.tipo] ?? m.tipo}</span>
                <span className="block text-[12px] text-[#8E8E93]">{dataCurta(m.created_at)} · saldo {formatBRL(m.saldo_depois)}</span>
              </span>
              <span className={`shrink-0 text-[14px] font-semibold tabular-nums ${Number(m.valor) >= 0 ? "text-[#15803D]" : "text-[#111111]"}`}>
                {Number(m.valor) >= 0 ? "+" : "−"}{formatBRL(Math.abs(Number(m.valor)))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {total > porPagina && (
        <div className="mt-3 flex items-center justify-between text-[13px]">
          <button type="button" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)} className="h-9 rounded-lg px-3 font-semibold text-[#2563EB] disabled:text-[#C7C7CC]">Mais recentes</button>
          <span className="text-[#8E8E93]">{pagina + 1} de {Math.ceil(total / porPagina)}</span>
          <button type="button" disabled={(pagina + 1) * porPagina >= total} onClick={() => setPagina((p) => p + 1)} className="h-9 rounded-lg px-3 font-semibold text-[#2563EB] disabled:text-[#C7C7CC]">Mais antigas</button>
        </div>
      )}
    </Janela>
  );
}

export default function SaldoVeloCartao({ variante }: { variante: Variante }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const acesso = useAcessoC7(user?.id);
  const [historico, setHistorico] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [chavePix, setChavePix] = useState(false);
  const [pedindo, setPedindo] = useState(false);

  const a = acesso.data;
  if (!a?.ativo) return null;
  const saldo = Number(a.saldo ?? 0);
  const devolucao = a.devolucao ?? null;
  const podePedir = saldo >= 1 && !devolucao;

  const recarregar = () => queryClient.invalidateQueries({ queryKey: [CHAVE_ACESSO_C7] });

  const abrirPedido = () => {
    if (!a.tem_chave_pix) {
      setChavePix(true);
      return;
    }
    setConfirmar(true);
  };

  const pedir = async () => {
    setPedindo(true);
    try {
      const r = await chamarC7({ acao: "devolver_saldo" });
      if (r.motivo === "sem_chave_pix") {
        setConfirmar(false);
        setChavePix(true);
        veloToast.error(r.mensagem ?? "Cadastre sua chave Pix.");
      } else if (!r.ok) veloToast.error(r.mensagem ?? "Não deu para pedir agora.");
      else {
        setConfirmar(false);
        veloToast.success(r.mensagem ?? "Devolução pedida. O PIX cai na sua chave depois da análise da Velo.");
        queryClient.invalidateQueries({ queryKey: ["c7-compra-lista"] });
        queryClient.invalidateQueries({ queryKey: ["c7-saldo-livro"] });
      }
    } catch (e) {
      veloToast.error((e as Error).message);
    } finally {
      setPedindo(false);
      void recarregar();
    }
  };

  const linhaDevolucao = devolucao ? (
    <p className="mt-1 text-[12px] text-[#8E8E93]">Devolução de {formatBRL(devolucao.valor)} em análise. O PIX cai na sua chave quando a Velo aprovar.</p>
  ) : null;

  const janelas = (
    <>
      {historico && <Historico variante={variante} onFechar={() => setHistorico(false)} />}
      {confirmar && (
        <Janela variante={variante} titulo="Pedir devolução por PIX" onFechar={() => !pedindo && setConfirmar(false)}>
          <p className="mt-2 text-[14px] leading-relaxed text-[#525252]">
            Os <strong className="font-semibold text-[#111111]">{formatBRL(saldo)}</strong> do seu Saldo Velo saem agora do saldo e vão para a sua chave Pix depois da análise da Velo. Se a devolução não for aprovada, o valor volta para o saldo.
          </p>
          <div className={`mt-5 flex gap-2 ${variante === "mobile" ? "flex-col-reverse" : "justify-end"}`}>
            <button type="button" disabled={pedindo} onClick={() => setConfirmar(false)} className={`font-semibold text-[#111111] ${variante === "mobile" ? "h-12 rounded-2xl bg-[#F2F2F7] text-[15px]" : "h-10 rounded-lg border border-black/[0.1] px-4 text-[13px] hover:bg-[#FAFAFA]"}`}>
              Agora não
            </button>
            <button type="button" disabled={pedindo} onClick={pedir} className={`inline-flex items-center justify-center gap-2 bg-[#2563EB] font-semibold text-white disabled:opacity-60 ${variante === "mobile" ? "h-12 rounded-2xl text-[15px]" : "h-10 rounded-lg px-4 text-[13px] hover:bg-[#1D4ED8]"}`}>
              {pedindo && <Loader2 size={15} className="animate-spin" />} Pedir devolução
            </button>
          </div>
        </Janela>
      )}
      <PixKeyModal open={chavePix} onClose={() => { setChavePix(false); void recarregar(); }} />
    </>
  );

  if (variante === "mobile") {
    return (
      <div className="mx-5 mt-3 rounded-2xl bg-[#F2F2F7] px-3.5 py-3">
        <div className="flex items-center gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-[#111111]">
            <Wallet size={15} strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] text-[#8E8E93]">Saldo Velo</span>
            <span className="block text-[17px] font-semibold tabular-nums text-[#111111]">{formatBRL(saldo)}</span>
          </span>
          <button type="button" onClick={() => setHistorico(true)} className="inline-flex shrink-0 items-center gap-0.5 text-[13px] font-semibold text-[#2563EB] active:opacity-70">
            Histórico <ChevronRight size={14} strokeWidth={2} />
          </button>
        </div>
        {linhaDevolucao}
        {podePedir && (
          <button type="button" onClick={abrirPedido} className="mt-2.5 h-10 w-full rounded-xl bg-white text-[14px] font-semibold text-[#111111] active:opacity-70">
            Pedir devolução por PIX
          </button>
        )}
        {janelas}
      </div>
    );
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-4 rounded-2xl border border-black/[0.08] bg-white px-5 py-4">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#F4F4F5] text-[#18181B]">
        <Wallet size={16} strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] text-[#71717A]">Saldo Velo</p>
        <p className="text-[20px] font-semibold tabular-nums text-[#18181B]">{formatBRL(saldo)}</p>
        {linhaDevolucao}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" onClick={() => setHistorico(true)} className="h-9 rounded-lg px-3 text-[13px] font-semibold text-[#2563EB] hover:bg-[#F5F9FF]">
          Histórico
        </button>
        {podePedir && (
          <button type="button" onClick={abrirPedido} className="h-9 rounded-lg border border-black/[0.1] bg-white px-3.5 text-[13px] font-semibold text-[#18181B] hover:bg-[#FAFAFA]">
            Pedir devolução por PIX
          </button>
        )}
      </div>
      {janelas}
    </div>
  );
}
