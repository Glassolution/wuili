// Bloco "Compra na C7" da tela do pedido (desktop e celular separados):
// botão Pagar, estado da compra, rastreio, Saldo Velo e devolução pelo WhatsApp
// da C7. Só aparece quando o envio todo está ligado à C7 e o pagamento pela Velo
// está liberado. O "Comprar no fornecedor" fica em "Outras opções" até a compra começar.
import { useState } from "react";
import { Archive, Clock, MessageCircle, Truck, Wallet } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import PixKeyModal from "@/components/dashboard/PixKeyModal";
import { veloToast } from "@/components/ui/velo-toast";
import { OutrasOpcoesC7 } from "./OutrasOpcoesC7";
import PagarC7Janela from "./PagarC7Janela";
import { chamarC7, diaMes, esperandoLote, formatBRL, linkDevolucaoC7, MOTIVOS_C7, rotuloDaCompra, textoDoLote, useListaC7 } from "./compraC7";

/** Situação da venda para a C7 (a mesma consulta da lista; o React Query junta as duas). */
export function useVendaC7(mlOrderId: string | null | undefined) {
  const q = useListaC7([mlOrderId]);
  const venda = mlOrderId ? q.data?.vendas?.[mlOrderId] : undefined;
  return {
    carregando: q.isLoading,
    ativo: q.data?.ativo === true,
    pelaApi: q.data?.ativo === true && venda?.pela_api === true,
    venda,
    saldo: Number(q.data?.saldo ?? 0),
    devolucao: q.data?.devolucao ?? null,
    recarregar: q.refetch,
  };
}

const DICA_PAGAR = "Os pedidos vão para a fornecedora em dias úteis: às 12h (às 11h no FLEX). Vendas depois desse horário vão no próximo dia útil.";
const DICA_GUARDADO = "Devolução sem defeito não gera reembolso em dinheiro. O produto fica guardado na fornecedora por 60 dias.";
const REGRAS_DEVOLUCAO = "Este botão é para devolução do produto. Sem defeito: não gera dinheiro; o produto fica guardado na fornecedora por 60 dias. Com defeito: troca. Produto errado ou indisponível: o valor fica a entrar no seu Saldo Velo. Venda cancelada no Mercado Livre antes do envio: peça o reembolso em até 48 horas em Pedidos › Saldo Velo.";

export default function CompraC7Bloco({
  mlOrderId,
  variante,
  abrirAoCarregar = false,
  produto,
  fornecedor = null,
}: {
  mlOrderId: string;
  variante: "desktop" | "mobile";
  abrirAoCarregar?: boolean;
  produto: string;
  fornecedor?: string | null;
}) {
  const { pelaApi, venda, saldo, devolucao, recarregar } = useVendaC7(mlOrderId);
  const queryClient = useQueryClient();
  // Desktop e celular ficam montados juntos (um escondido): só abre a janela do que está na tela.
  const [aberta, setAberta] = useState(
    () => abrirAoCarregar && typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches === (variante === "desktop"),
  );
  const [pedindo, setPedindo] = useState(false);
  const [chavePix, setChavePix] = useState(false);
  if (!pelaApi || !venda) return null;

  const compra = venda.compra;
  const rotulo = rotuloDaCompra(compra);
  const emAndamento = compra && ["aguardando_pix", "na_fila", "enviando"].includes(compra.estado);
  const feita = compra?.estado === "feita";
  const podePagar = venda.pode_pagar;
  const motivo = !podePagar && !compra ? MOTIVOS_C7[venda.motivo ?? ""] ?? null : null;
  const atualizar = () => {
    queryClient.invalidateQueries({ queryKey: ["c7-compra-lista"] });
    void recarregar();
  };

  const pedirDevolucao = async () => {
    setPedindo(true);
    try {
      const r = await chamarC7({ acao: "devolver_saldo" });
      if (r.motivo === "sem_chave_pix") {
        setChavePix(true);
        veloToast.error(r.mensagem ?? "Cadastre sua chave Pix.");
      } else if (!r.ok) veloToast.error(r.mensagem ?? "Não deu para pedir agora.");
      else {
        veloToast.success(r.mensagem ?? "Saque pedido. O PIX é pago na sexta-feira, na sua chave Pix.");
        atualizar();
      }
    } catch (e) {
      veloToast.error((e as Error).message);
    } finally {
      setPedindo(false);
    }
  };

  const linkWhats = linkDevolucaoC7({ etq: compra?.etq ?? null, mlOrderIds: compra?.ml_order_ids ?? [mlOrderId], produtos: [produto] });
  const noLote = esperandoLote(compra);
  const botaoPrincipal = feita ? null : (
    <button
      type="button"
      onClick={() => setAberta(true)}
      disabled={!podePagar && !emAndamento && compra?.estado !== "cotada"}
      className={`flex items-center justify-center gap-2 bg-[#2563EB] font-semibold text-white transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-black/30 ${variante === "mobile" ? "h-14 w-full rounded-2xl text-[15px]" : "h-10 rounded-lg px-4 text-[13px]"}`}
    >
      <Wallet size={variante === "mobile" ? 17 : 15} strokeWidth={1.8} />
      {emAndamento ? (compra?.estado === "aguardando_pix" ? "Ver PIX" : "Acompanhar pagamento") : podePagar || compra?.estado === "cotada" ? "Pagar pedido" : motivo ?? "Pagar pedido"}
    </button>
  );
  // Texto miúdo embaixo do Pagar (some quando a compra já está em andamento).
  const dicaPagar = botaoPrincipal && !emAndamento ? (
    <p className={`mt-1.5 text-[11.5px] leading-snug text-[#737373] ${variante === "mobile" ? "text-center" : "max-w-[260px]"}`}>{DICA_PAGAR}</p>
  ) : null;

  const linhaSaldo = (saldo > 0 || devolucao) && (
    <p className="text-[12px] text-[#737373]">
      Saldo Velo: <span className="font-semibold text-[#0A0A0A]">{formatBRL(saldo)}</span>
      {devolucao ? (
        <span> · saque de {formatBRL(devolucao.valor)} pedido{devolucao.previsto_texto ? `, pago na ${devolucao.previsto_texto}` : ""}</span>
      ) : saldo >= 1 ? (
        <>
          {" · "}
          <button type="button" onClick={pedirDevolucao} disabled={pedindo} className="font-semibold text-[#0A0A0A] underline underline-offset-2 disabled:opacity-50">
            sacar
          </button>
        </>
      ) : null}
    </p>
  );

  const detalhes = (
    <div className={variante === "mobile" ? "mt-3 space-y-1.5" : "space-y-1.5"}>
      {rotulo && (
        <p className="text-[13px] text-[#0A0A0A]">
          <span className="font-semibold">{rotulo}</span>
          {compra?.total ? <span className="text-[#737373]"> · {formatBRL(compra.valor_pago ?? compra.total)}</span> : null}
          {compra?.flex ? <span className="text-[#737373]"> · inclui taxa FLEX da C7 (R$ 15,00)</span> : null}
        </p>
      )}
      {motivo && !rotulo && <p className="text-[13px] text-[#737373]">{motivo}</p>}
      {noLote && (
        <p className="flex items-start gap-1.5 text-[12px] leading-relaxed text-[#737373]">
          <Clock size={13} strokeWidth={1.8} className="mt-[2px] shrink-0" />
          <span>O valor já está reservado no seu Saldo Velo. O pedido vai para a C7 <span className="font-semibold text-[#0A0A0A]">{textoDoLote(compra?.lote_em)}</span>, junto com os outros do lote.</span>
        </p>
      )}
      {compra?.etq && (
        <p className="text-[12px] text-[#737373]">
          Pedido na C7: <span className="font-semibold tabular-nums text-[#0A0A0A]">{compra.etq}</span>
        </p>
      )}
      {compra?.guardado_ate && (
        <p className="flex items-start gap-1.5 rounded-lg bg-[#F5F5F5] px-2.5 py-2 text-[12px] leading-relaxed text-[#525252]">
          <Archive size={13} strokeWidth={1.8} className="mt-[2px] shrink-0" />
          <span>{DICA_GUARDADO} Guardado até <span className="font-semibold text-[#0A0A0A]">{diaMes(compra.guardado_ate)}</span>.</span>
        </p>
      )}
      {compra?.rastreio && (
        <p className="flex items-center gap-1.5 text-[12px] text-[#737373]">
          <Truck size={13} strokeWidth={1.8} /> Rastreio{" "}
          {compra.rastreio_url ? (
            <a href={compra.rastreio_url} target="_blank" rel="noreferrer" className="font-semibold text-[#0A0A0A] underline underline-offset-2">{compra.rastreio}</a>
          ) : (
            <span className="font-semibold text-[#0A0A0A]">{compra.rastreio}</span>
          )}
        </p>
      )}
      {(compra?.estado === "recusada" || compra?.estado === "ja_paga_fora" || compra?.estado === "cancelada") && compra.erro && (
        <p className="text-[12px] text-[#B91C1C]">{compra.erro}</p>
      )}
      {linhaSaldo}
    </div>
  );

  const devolucaoC7 = feita && (
    <div className={variante === "mobile" ? "mt-4" : "mt-5 border-t border-black/[0.06] pt-4"}>
      <a
        href={linkWhats}
        target="_blank"
        rel="noreferrer"
        className={`inline-flex items-center justify-center gap-2 border border-black/[0.1] bg-white font-semibold text-[#0A0A0A] transition hover:bg-[#FAFAFA] ${variante === "mobile" ? "h-12 w-full rounded-2xl text-[14px]" : "h-10 rounded-lg px-4 text-[13px]"}`}
      >
        <MessageCircle size={15} strokeWidth={1.8} /> Devolução ou reembolso
      </a>
      <p className="mt-2 text-[11px] leading-relaxed text-[#A3A3A3]">{REGRAS_DEVOLUCAO}</p>
    </div>
  );

  // Compra andando ou feita: comprar no site duplicaria o pedido.
  const outras = feita || emAndamento || compra?.estado === "ja_paga_fora" || compra?.estado === "cancelada"
    ? null
    : <OutrasOpcoesC7 fornecedor={fornecedor} variante={variante} />;

  const janela = (
    <PagarC7Janela aberto={aberta} mlOrderId={mlOrderId} variante={variante} onFechar={() => { setAberta(false); atualizar(); }} onMudou={atualizar} />
  );

  if (variante === "mobile") {
    return (
      <div>
        {botaoPrincipal}
        {dicaPagar}
        {detalhes}
        {outras}
        {devolucaoC7}
        {janela}
        <PixKeyModal open={chavePix} onClose={() => setChavePix(false)} />
      </div>
    );
  }
  return (
    <section className="mt-5 rounded-2xl border border-black/[0.08] bg-white p-6 sm:p-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold text-[#0A0A0A]">Compra na C7</h2>
          <div className="mt-2">{detalhes}</div>
        </div>
        {botaoPrincipal && <div className="shrink-0">{botaoPrincipal}{dicaPagar}</div>}
      </div>
      {outras}
      {devolucaoC7}
      {janela}
      <PixKeyModal open={chavePix} onClose={() => setChavePix(false)} />
    </section>
  );
}
