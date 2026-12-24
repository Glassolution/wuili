// "Pedir reembolso" na carteira: todas as vendas do vendedor com a situação de
// cada uma. Ele escolhe uma e a Velo verifica na hora (c7-compra
// "verificar_reembolso"): passou → vai para o admin; não passou → o motivo.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Info, Loader2, Package } from "lucide-react";
import { BotoesJanela, classeBotao, JanelaCarteira, type Variante } from "./JanelaCarteira";
import { CHAVE_ACESSO_C7, chamarC7, formatBRL, type ListaVendasCarteira, rotuloDaVendaNaCarteira, type VendaDaCarteira } from "./compraC7";

type Resultado = { ok: boolean; mensagem?: string; ja_devolvido?: boolean };

const TOM: Record<string, string> = {
  neutro: "bg-[#F4F4F5] text-[#52525B] dark:bg-white/10 dark:text-[#D4D4D8]",
  bom: "bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]",
  aviso: "bg-[#FEF3C7] text-[#92400E] dark:bg-[#78350F] dark:text-[#FDE68A]",
  ruim: "bg-[#FEE2E2] text-[#991B1B] dark:bg-[#7F1D1D] dark:text-[#FECACA]",
};

const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });

// Foto da venda; sem foto ou link quebrado, o ícone de pacote (nunca um quadro vazio).
function FotoDaVenda({ src }: { src: string | null }) {
  const [falhou, setFalhou] = useState(false);
  return (
    <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-lg border border-black/[0.06] bg-white dark:border-white/10 dark:bg-white/5">
      {src && !falhou ? (
        <img src={src} alt="" className="h-full w-full object-contain p-0.5" loading="lazy" referrerPolicy="no-referrer" onError={() => setFalhou(true)} />
      ) : (
        <Package size={18} strokeWidth={1.5} className="text-[#A1A1AA]" />
      )}
    </span>
  );
}

function LinhaVenda({ v, escolhida, onEscolher }: { v: VendaDaCarteira; escolhida: boolean; onEscolher: () => void }) {
  const r = rotuloDaVendaNaCarteira(v);
  const bloqueada = ["ja_devolvido", "aprovado", "pendente", "a_entrar", "creditado"].includes(v.reembolso?.estado ?? "");
  return (
    <li>
      <button
        type="button"
        onClick={onEscolher}
        disabled={bloqueada}
        aria-pressed={escolhida}
        className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:cursor-default ${
          escolhida
            ? "border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/30"
            : "border-black/[0.08] hover:bg-[#FAFAFA] disabled:hover:bg-transparent dark:border-white/10 dark:hover:bg-white/5"
        }`}
      >
        <span
          className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border ${
            escolhida ? "border-[#2563EB]" : "border-black/25 dark:border-white/30"
          } ${bloqueada ? "opacity-30" : ""}`}
        >
          {escolhida && <span className="h-2 w-2 rounded-full bg-[#2563EB]" />}
        </span>
        <FotoDaVenda src={v.imagem} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-[#111111] dark:text-white">{v.titulo}</span>
          <span className="block text-[11px] text-[#8E8E93]">
            #{v.ml_order_id}{v.etq ? ` · ${v.etq}` : ""} · {dataCurta(v.data)}
            {v.valor_pago_c7 !== null ? ` · pago ${formatBRL(v.valor_pago_c7)}` : ""}
          </span>
          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${TOM[r.tom]}`}>{r.texto}</span>
          {v.reembolso?.estado === "recusado" && v.reembolso.motivo_recusa && (
            <span className="mt-1 block text-[11px] text-[#8E8E93]">Motivo: {v.reembolso.motivo_recusa}</span>
          )}
        </span>
      </button>
    </li>
  );
}

export default function PedirReembolsoJanela({ variante, onFechar }: { variante: Variante; onFechar: () => void }) {
  const queryClient = useQueryClient();
  const [pagina, setPagina] = useState(0);
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [verificando, setVerificando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  const q = useQuery({
    queryKey: ["c7-carteira-vendas", pagina],
    staleTime: 20_000,
    retry: false,
    queryFn: () => chamarC7<ListaVendasCarteira>({ acao: "vendas", pagina }),
  });
  const vendas = q.data?.ok ? q.data.vendas : [];
  const total = q.data?.total ?? 0;
  const porPagina = q.data?.por_pagina ?? 20;

  const verificar = async () => {
    if (!escolhida) return;
    setVerificando(true);
    setResultado(null);
    try {
      const r = await chamarC7<Resultado>({ acao: "verificar_reembolso", ml_order_id: escolhida });
      setResultado(r);
      if (r.ok || r.ja_devolvido) {
        setEscolhida(null);
        void queryClient.invalidateQueries({ queryKey: ["c7-carteira-vendas"] });
        void queryClient.invalidateQueries({ queryKey: [CHAVE_ACESSO_C7] });
      }
    } catch (e) {
      setResultado({ ok: false, mensagem: (e as Error).message });
    } finally {
      setVerificando(false);
    }
  };

  return (
    <JanelaCarteira variante={variante} titulo="Pedir reembolso" onFechar={() => !verificando && onFechar()} larga>
      <div className="mt-3 flex gap-2.5 rounded-xl bg-[#EFF6FF] px-3 py-2.5 text-[13px] leading-snug text-[#1E3A8A] dark:bg-[#1E3A8A]/30 dark:text-[#BFDBFE]">
        <Info size={16} className="mt-0.5 shrink-0" />
        <span>
          Vale para vendas canceladas ou reembolsadas no Mercado Livre, pedido em até 48 horas.
          <span className="mt-1 block text-[12px] opacity-80">Aprovado, o valor cai no seu Saldo Velo. Vale para pedidos que a fornecedora ainda não enviou.</span>
        </span>
      </div>

      {resultado && (
        <div
          role="status"
          className={`mt-3 flex gap-2.5 rounded-xl px-3 py-2.5 text-[13px] leading-snug ${
            resultado.ok
              ? "bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]"
              : "bg-[#FEF3C7] text-[#92400E] dark:bg-[#78350F] dark:text-[#FDE68A]"
          }`}
        >
          {resultado.ok ? <CircleCheck size={16} className="mt-0.5 shrink-0" /> : <CircleAlert size={16} className="mt-0.5 shrink-0" />}
          <span>{resultado.mensagem ?? (resultado.ok ? "Pedido enviado para a Velo." : "Não passou na verificação.")}</span>
        </div>
      )}

      <p className="mt-4 text-[12px] font-medium text-[#737373] dark:text-[#A1A1AA]">Suas vendas</p>
      {q.isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="animate-spin text-[#A3A3A3]" size={20} /></div>
      ) : q.data && !q.data.ok ? (
        <p className="py-8 text-center text-[13px] text-[#737373]">{q.data.mensagem ?? "Não deu para abrir as vendas agora."}</p>
      ) : vendas.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-[#737373]">Nenhuma venda do Mercado Livre ainda.</p>
      ) : (
        // data-velo-flat-buttons: a regra global de relevo (index.css, botões com classe "bg-[#1…")
        // pegava o "dark:bg-[#1E3A8A]" da linha e punha sombra borrada no título e no número.
        <ul className="mt-2 space-y-2" data-velo-flat-buttons>
          {vendas.map((v) => (
            <LinhaVenda
              key={v.ml_order_id}
              v={v}
              escolhida={escolhida === v.ml_order_id}
              onEscolher={() => {
                setEscolhida(v.ml_order_id);
                setResultado(null);
              }}
            />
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

      <BotoesJanela variante={variante}>
        <button type="button" disabled={verificando} onClick={onFechar} className={classeBotao(variante, "secundario")}>Fechar</button>
        <button type="button" disabled={verificando || !escolhida} onClick={verificar} className={classeBotao(variante, "principal")}>
          {verificando && <Loader2 size={15} className="animate-spin" />} Verificar reembolso
        </button>
      </BotoesJanela>
    </JanelaCarteira>
  );
}
