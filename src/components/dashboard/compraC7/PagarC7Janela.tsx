// Janela "Pagar" do pedido: cotação da C7 → paga com o Saldo Velo ou PIX do que
// falta → acompanha até o pedido sair na C7. Desktop = modal no centro;
// celular = folha que sobe de baixo (experiências separadas).
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, Copy, Loader2, X } from "lucide-react";
import { veloToast } from "@/components/ui/velo-toast";
import EscolherVariacao from "./EscolherVariacao";
import { chamarC7, type CompraC7, esperandoLote, formatBRL, type ItemParaEscolher, type RespostaC7, textoDoLote } from "./compraC7";

type Fase = "carregando" | "escolha" | "cotacao" | "pix" | "lote" | "processando" | "feita" | "fim" | "erro";

const faseDaCompra = (c: CompraC7 | undefined): Fase => {
  if (!c) return "erro";
  if (c.estado === "aguardando_pix") return c.recarga ? "pix" : "cotacao";
  if (esperandoLote(c)) return "lote";
  if (c.estado === "na_fila" || c.estado === "enviando") return "processando";
  if (c.estado === "feita") return "feita";
  if (c.estado === "cotada") return "cotacao";
  return "fim";
};

function minutosRestantes(expira: string | null | undefined): number | null {
  if (!expira) return null;
  const ms = Date.parse(expira) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, Math.ceil(ms / 60_000)) : null;
}

export default function PagarC7Janela({
  aberto,
  mlOrderId,
  variante,
  onFechar,
  onMudou,
}: {
  aberto: boolean;
  mlOrderId: string;
  variante: "desktop" | "mobile";
  onFechar: () => void;
  onMudou?: () => void;
}) {
  const [fase, setFase] = useState<Fase>("carregando");
  const [resp, setResp] = useState<RespostaC7 | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pagando, setPagando] = useState(false);
  const [aEscolher, setAEscolher] = useState<ItemParaEscolher[]>([]);
  const [escolhas, setEscolhas] = useState<Record<string, string>>({});
  // Pacote com produto de fora da Velo: o vendedor confirma que manda o resto por conta própria.
  const [ciente, setCiente] = useState(false);
  // Resposta de uma cotação antiga (janela fechada, outra venda) não entra na tela.
  const pedido = useRef(0);
  const pagandoRef = useRef(false);
  const [, setRelogio] = useState(0);
  const compraId = resp?.compra?.id;
  const onMudouRef = useRef(onMudou);
  onMudouRef.current = onMudou;

  const aplicar = useCallback((r: RespostaC7) => {
    if (r.compra) {
      setResp((antes) => ({ ...(antes ?? {}), ...r, compra: r.compra }));
      setFase(faseDaCompra(r.compra));
    }
  }, []);

  // Cota (ou mostra a compra que já existe). Sem certeza da variação, abre a escolha antes.
  const cotar = useCallback((extra: Record<string, unknown> = {}) => {
    const n = ++pedido.current;
    setFase("carregando");
    setMensagem(null);
    setAviso(null);
    chamarC7({ acao: "cotar", ml_order_id: mlOrderId, ...extra })
      .then((r) => {
        if (n !== pedido.current) return;
        if (r.motivo === "escolher_variacao" && r.itens?.length) {
          setAEscolher(r.itens);
          // Uma opção só já vem marcada: falta confirmar.
          setEscolhas(Object.fromEntries(r.itens.filter((i) => i.opcoes.length === 1 && i.opcoes[0].disponivel).map((i) => [i.chave, i.opcoes[0].id])));
          if (extra.escolhas) setAviso("O que a fornecedora tem mudou. Confira a escolha.");
          setFase("escolha");
          return;
        }
        if (!r.ok || !r.compra) {
          setMensagem(r.mensagem ?? "Não deu para cotar agora.");
          setFase("erro");
          return;
        }
        setResp(r);
        setFase(faseDaCompra(r.compra));
      })
      .catch((e: Error) => {
        if (n !== pedido.current) return;
        setMensagem(e.message);
        setFase("erro");
      });
  }, [mlOrderId]);

  useEffect(() => {
    if (!aberto) return;
    setCiente(false);
    cotar();
    const p = pedido;
    return () => {
      p.current++;
    };
  }, [aberto, cotar]);

  // PIX ou pedido em andamento: consulta a cada 4 s.
  useEffect(() => {
    if (!aberto || !compraId || (fase !== "pix" && fase !== "processando")) return;
    const t = window.setInterval(() => {
      setRelogio((n) => n + 1);
      chamarC7({ acao: "estado", compra_id: compraId })
        .then((r) => {
          if (!r.ok || !r.compra) return;
          const nova = faseDaCompra(r.compra);
          aplicar(r);
          if (nova !== fase) onMudouRef.current?.();
        })
        .catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(t);
  }, [aberto, compraId, fase, aplicar]);

  // Esc fecha (só no desktop; no celular a folha tem o botão).
  useEffect(() => {
    if (!aberto) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [aberto, onFechar]);

  if (!aberto) return null;
  const compra = resp?.compra;
  const total = Number(compra?.total ?? 0);
  const saldo = Number(resp?.saldo ?? 0);
  const falta = Math.max(0, Math.round((total - saldo) * 100) / 100);
  const recargaValor = falta > 0 ? Math.max(10, Math.ceil(falta * 100) / 100) : 0;
  const etiquetaPronta = resp?.etiqueta_pronta !== false;
  const deFora = Number(resp?.itens_fora ?? 0);
  // Com a C7 fora do ar não sai PIX: só paga quem tem o total no Saldo Velo.
  const semPixAgora = compra?.estimada === true && falta > 0;
  const escolheuTudo = aEscolher.length > 0 && aEscolher.every((i) => escolhas[i.chave]);
  const classeBotao = `mt-5 flex w-full items-center justify-center gap-2 bg-[#2563EB] font-semibold text-white transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-black/30 ${variante === "mobile" ? "h-14 rounded-2xl text-[15px]" : "h-11 rounded-lg text-[14px]"}`;

  const pagar = async () => {
    // O ref trava o segundo toque antes de a tela redesenhar (o servidor também só aceita um pagamento por envio).
    if (!compra || pagandoRef.current) return;
    pagandoRef.current = true;
    setPagando(true);
    setAviso(null);
    try {
      const r = await chamarC7({ acao: "pagar", compra_id: compra.id, total_visto: compra.total, ciente_fora: ciente });
      if (r.compra) aplicar(r);
      if (!r.ok) {
        if (r.motivo === "total_mudou") setAviso(r.mensagem ?? "O total mudou.");
        else if (r.motivo === "escolher_variacao") cotar();
        else if (r.motivo === "itens_de_fora") setResp((antes) => ({ ...(antes ?? { ok: true }), itens_fora: r.itens_fora ?? 1 }));
        else veloToast.error(r.mensagem ?? "Não deu para pagar agora.");
      } else {
        onMudouRef.current?.();
      }
    } catch (e) {
      veloToast.error((e as Error).message);
    } finally {
      pagandoRef.current = false;
      setPagando(false);
    }
  };

  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      veloToast.success("Código PIX copiado.");
    } catch {
      veloToast.error("Não deu para copiar. Selecione o código e copie.");
    }
  };

  const conteudo = (
    <div className="flex flex-col">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#737373]">Compra na C7</p>
          <h2 className="mt-1 text-[18px] font-semibold tracking-tight text-[#0A0A0A]">
            {fase === "escolha" ? "Qual vai para o comprador?" : fase === "pix" ? "Pague o PIX" : fase === "lote" ? "Pedido pago" : fase === "processando" ? "Fazendo o pedido" : fase === "feita" ? "Pedido feito" : "Pagar pedido"}
          </h2>
        </div>
        <button type="button" onClick={onFechar} aria-label="Fechar" className="-mr-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#737373] hover:bg-[#F5F5F5] hover:text-[#0A0A0A]">
          <X size={18} strokeWidth={1.8} />
        </button>
      </div>

      {fase === "carregando" && (
        <div className="flex items-center gap-2 py-10 text-[13px] text-[#737373]">
          <Loader2 size={16} className="animate-spin" /> Consultando o preço na C7...
        </div>
      )}

      {fase === "erro" && (
        <>
          <div className="mt-5 rounded-xl bg-[#FAFAFA] p-4 text-[13px] leading-relaxed text-[#525252]">{mensagem}</div>
          <button type="button" onClick={() => cotar()} className={`mt-3 w-full border border-black/[0.1] bg-white font-semibold text-[#0A0A0A] transition hover:bg-[#FAFAFA] ${variante === "mobile" ? "h-14 rounded-2xl text-[15px]" : "h-11 rounded-lg text-[14px]"}`}>
            Tentar de novo
          </button>
        </>
      )}

      {fase === "escolha" && (
        <>
          <p className="mt-2 text-[13px] leading-relaxed text-[#737373]">Escolha o item da fornecedora igual ao que você vendeu. Vale só para este pedido.</p>
          {aviso && <p className="mt-3 rounded-xl bg-[#FFFBEB] p-3 text-[12px] text-[#92400E]">{aviso}</p>}
          <EscolherVariacao itens={aEscolher} escolhas={escolhas} onEscolher={(chave, opcao) => setEscolhas((e) => ({ ...e, [chave]: opcao }))} />
          <div className="sticky bottom-0 bg-white">
            <button type="button" disabled={!escolheuTudo} onClick={() => cotar({ escolhas, refazer_escolha: true })} className={classeBotao}>
              {aEscolher.every((i) => i.opcoes.length === 1) ? "Confirmar e continuar" : "Continuar"}
            </button>
          </div>
        </>
      )}

      {compra && (fase === "cotacao" || fase === "fim") && (
        <>
          <div className="mt-5 space-y-2.5">
            {compra.itens.map((i, n) => (
              <div key={n} className="flex items-start justify-between gap-3 text-[13px]">
                <span className="min-w-0 text-[#0A0A0A]">
                  <span className="text-[#737373]">{i.quantidade}× </span>
                  {i.nome}
                </span>
                <span className="shrink-0 font-medium tabular-nums text-[#0A0A0A]">{formatBRL(i.preco_total)}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-2 border-t border-black/[0.06] pt-4 text-[13px]">
            {compra.taxa_flex > 0 && (
              <div className="flex justify-between"><span className="text-[#737373]">Taxa FLEX da C7</span><span className="tabular-nums text-[#0A0A0A]">{formatBRL(compra.taxa_flex)}</span></div>
            )}
            <div className="flex justify-between text-[15px] font-semibold"><span className="text-[#0A0A0A]">Total</span><span className="tabular-nums text-[#0A0A0A]">{formatBRL(total)}</span></div>
            <div className="flex justify-between"><span className="text-[#737373]">Seu Saldo Velo</span><span className="tabular-nums text-[#0A0A0A]">{formatBRL(saldo)}</span></div>
          </div>

          {fase === "fim" ? (
            <div className="mt-5 rounded-xl bg-[#FAFAFA] p-4 text-[13px] leading-relaxed text-[#525252]">{compra.erro ?? "Esta compra foi encerrada."}</div>
          ) : (
            <>
              {compra.erro && <p className="mt-4 rounded-xl bg-[#FEF2F2] p-3 text-[12px] text-[#B91C1C]">{compra.erro}</p>}
              {resp?.tem_escolha && (
                <button type="button" onClick={() => cotar({ refazer_escolha: true })} className="mt-3 self-start text-[12px] font-semibold text-[#0A0A0A] underline underline-offset-2">
                  Trocar variação
                </button>
              )}
              {aviso && <p className="mt-4 rounded-xl bg-[#FFFBEB] p-3 text-[12px] text-[#92400E]">{aviso}</p>}
              {compra.estimada && (
                <p className="mt-4 rounded-xl bg-[#FFFBEB] p-3 text-[12px] leading-relaxed text-[#92400E]">
                  A C7 está fora do ar. Este é o último preço que a Velo tem: pague com o Saldo Velo e o pedido vai quando ela voltar. Se o preço subir, o valor volta para o seu saldo e você decide.
                </p>
              )}
              {deFora > 0 && (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={ciente}
                  onClick={() => setCiente((v) => !v)}
                  className={`mt-4 flex w-full items-start gap-3 rounded-xl border p-3 text-left text-[12px] leading-relaxed text-[#525252] transition ${ciente ? "!border-neutral-900 bg-[#FAFAFA]" : "border-black/[0.1] bg-white"}`}
                >
                  <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border ${ciente ? "border-neutral-900 bg-neutral-900 text-white" : "border-black/20 bg-white"}`}>{ciente && <Check size={13} strokeWidth={3} />}</span>
                  <span>
                    Este pacote tem {deFora === 1 ? "1 produto que não é" : `${deFora} produtos que não são`} da Velo. A C7 envia só os itens acima; eu cuido do resto e combino o envio, porque a etiqueta é uma só.
                  </span>
                </button>
              )}
              <p className="mt-4 flex gap-2 rounded-xl bg-[#F5F5F5] p-3 text-[12px] leading-relaxed text-[#525252]">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>
                  A Velo manda os pedidos para a C7 em lote, só em dia útil: {compra.flex ? "FLEX às 11h" : "às 12h"}. O valor fica reservado no seu Saldo Velo até lá.
                  Se o prazo de despacho do Mercado Livre vencer antes, o pedido sai na hora.
                </span>
              </p>
              {falta > 0 && !semPixAgora && (
                <p className="mt-4 text-[12px] leading-relaxed text-[#737373]">
                  Falta {formatBRL(falta)}. O PIX mínimo é de R$ 10,00{recargaValor > falta ? `; os ${formatBRL(recargaValor - falta)} que sobrarem ficam no seu Saldo Velo para a próxima compra` : ""}.
                </p>
              )}
              <button
                type="button"
                onClick={pagar}
                disabled={pagando || !etiquetaPronta || semPixAgora || (deFora > 0 && !ciente)}
                className={classeBotao}
              >
                {pagando && <Loader2 size={16} className="animate-spin" />}
                {!etiquetaPronta ? "Aguardando a etiqueta do Mercado Livre" : semPixAgora ? `Faltam ${formatBRL(falta)} no Saldo Velo` : falta > 0 ? `Pagar ${formatBRL(recargaValor)} com PIX` : "Pagar com Saldo Velo"}
              </button>
              <p className="mt-3 text-center text-[12px] text-[#737373]">Não compre no site da C7: a Velo faz o pedido por você.</p>
            </>
          )}
        </>
      )}

      {compra && fase === "pix" && compra.recarga && (
        <div className="mt-5">
          <div className="grid place-items-center rounded-2xl border border-black/[0.06] bg-[#FAFAFA] p-5">
            {compra.recarga.qr_code_url ? (
              <img src={compra.recarga.qr_code_url} alt="QR Code do PIX" className="h-48 w-48 rounded-lg bg-white object-contain p-2" />
            ) : (
              <Loader2 size={20} className="animate-spin text-[#737373]" />
            )}
            <p className="mt-3 text-[20px] font-semibold tabular-nums text-[#0A0A0A]">{formatBRL(compra.recarga.valor)}</p>
            {minutosRestantes(compra.recarga.expira_em) !== null && (
              <p className="mt-0.5 text-[12px] text-[#737373]">Vale por mais {minutosRestantes(compra.recarga.expira_em)} min</p>
            )}
          </div>
          {compra.recarga.copia_e_cola && (
            <button
              type="button"
              onClick={() => copiar(compra.recarga!.copia_e_cola!)}
              className={`mt-3 flex w-full items-center justify-center gap-2 border border-black/[0.1] bg-white font-semibold text-[#0A0A0A] transition hover:bg-[#FAFAFA] ${variante === "mobile" ? "h-14 rounded-2xl text-[15px]" : "h-11 rounded-lg text-[14px]"}`}
            >
              <Copy size={15} strokeWidth={1.8} /> Copiar código PIX
            </button>
          )}
          <p className="mt-4 flex items-center justify-center gap-2 text-[12px] text-[#737373]">
            <Loader2 size={13} className="animate-spin" /> Assim que o PIX cair, o valor fica reservado e o pedido entra no próximo lote da C7.
          </p>
        </div>
      )}

      {compra && fase === "lote" && (
        <div className="flex flex-col items-center py-8 text-center">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-[#0A0A0A] text-white"><Check size={22} strokeWidth={2.5} /></div>
          <p className="mt-3 text-[15px] font-semibold text-[#0A0A0A]">O pedido vai para a C7 {textoDoLote(compra.lote_em)}</p>
          <p className="mt-1 max-w-[320px] text-[12px] leading-relaxed text-[#737373]">
            {formatBRL(compra.total)} reservados no seu Saldo Velo. Antes de comprar, a Velo confere se a venda continua ativa no Mercado Livre; se for cancelada, o valor volta para o seu saldo.
          </p>
          <p className="mt-3 text-[12px] text-[#737373]">Pode fechar esta janela.</p>
        </div>
      )}

      {fase === "processando" && (
        <div className="flex flex-col items-center py-10 text-center">
          <Loader2 size={22} className="animate-spin text-[#0A0A0A]" />
          <p className="mt-3 text-[14px] font-medium text-[#0A0A0A]">Pagamento recebido. Fazendo o pedido na C7...</p>
          <p className="mt-1 text-[12px] text-[#737373]">Pode fechar esta janela; o pedido segue sozinho.</p>
        </div>
      )}

      {compra && fase === "feita" && (
        <div className="flex flex-col items-center py-8 text-center">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-[#0A0A0A] text-white"><Check size={22} strokeWidth={2.5} /></div>
          <p className="mt-3 text-[15px] font-semibold text-[#0A0A0A]">Pedido feito na C7</p>
          {(compra.etq || compra.c7_pedido_id) && <p className="mt-1 text-[12px] text-[#737373]">Pedido {compra.etq ?? compra.c7_pedido_id} · {formatBRL(compra.valor_pago ?? compra.total)}</p>}
          {saldo > 0 && <p className="mt-3 text-[12px] text-[#737373]">Ficaram {formatBRL(saldo)} no seu Saldo Velo para a próxima compra.</p>}
        </div>
      )}
    </div>
  );

  // Direto no body: dentro do painel, o botão do WhatsApp ficava por cima da janela.
  if (variante === "mobile") {
    return createPortal(
      <div className="fixed inset-0 z-[80] md:hidden" role="dialog" aria-modal="true" aria-label="Pagar pedido">
        <button type="button" aria-label="Fechar" onClick={onFechar} className="absolute inset-0 bg-black/40" />
        <div className="absolute inset-x-0 bottom-0 max-h-[92vh] overflow-y-auto rounded-t-[28px] bg-white px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-black/15" />
          {conteudo}
        </div>
      </div>,
      document.body,
    );
  }
  return createPortal(
    <div className="fixed inset-0 z-[80] hidden items-center justify-center p-4 md:flex" role="dialog" aria-modal="true" aria-label="Pagar pedido">
      <button type="button" aria-label="Fechar" onClick={onFechar} className="absolute inset-0 bg-black/40" />
      <div className="relative max-h-[90vh] w-full max-w-[440px] overflow-y-auto rounded-2xl border border-black/[0.08] bg-white p-6 shadow-[0_24px_64px_rgba(0,0,0,0.18)]">
        {conteudo}
      </div>
    </div>,
    document.body,
  );
}
