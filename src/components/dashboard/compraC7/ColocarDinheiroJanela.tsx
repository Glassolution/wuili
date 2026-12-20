// "Colocar dinheiro" no Saldo Velo: PIX de recarga gerado dentro da Velo (mínimo
// R$ 10). O valor entra no saldo quando a C7 confirma o pagamento (webhook); a
// janela consulta o estado a cada 5 s e avisa quando caiu.
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Loader2 } from "lucide-react";
import { veloToast } from "@/components/ui/velo-toast";
import { BotoesJanela, classeBotao, JanelaCarteira, type Variante } from "./JanelaCarteira";
import { CHAVE_ACESSO_C7, chamarC7, formatBRL, type RecargaAvulsa } from "./compraC7";

const VALORES = [10, 50, 100, 200];
const MINIMO = 10;
const MAXIMO = 10_000;

type RespostaRecarga = { ok: boolean; recarga?: RecargaAvulsa; saldo?: number; mensagem?: string; reaproveitado?: boolean };

const lerValor = (t: string) => Number(t.replace(/[^\d,]/g, "").replace(",", "."));

export default function ColocarDinheiroJanela({ variante, sugestao, onFechar }: { variante: Variante; sugestao?: number; onFechar: () => void }) {
  const queryClient = useQueryClient();
  const inicial = sugestao && sugestao > MINIMO ? Math.ceil(sugestao) : 50;
  const [texto, setTexto] = useState(String(inicial));
  const [gerando, setGerando] = useState(false);
  const [recarga, setRecarga] = useState<RecargaAvulsa | null>(null);
  const [copiado, setCopiado] = useState(false);
  const valor = lerValor(texto);
  const valido = Number.isFinite(valor) && valor >= MINIMO && valor <= MAXIMO;

  const atualizarTudo = () => {
    void queryClient.invalidateQueries({ queryKey: [CHAVE_ACESSO_C7] });
    void queryClient.invalidateQueries({ queryKey: ["c7-saldo-livro"] });
    void queryClient.invalidateQueries({ queryKey: ["c7-compra-lista"] });
  };

  // Consulta o PIX a cada 5 s enquanto pendente.
  useEffect(() => {
    if (!recarga || recarga.status !== "pendente") return;
    const t = window.setInterval(async () => {
      const r = await chamarC7<RespostaRecarga>({ acao: "recarga_estado", id: recarga.id }).catch(() => null);
      if (!r?.ok || !r.recarga) return;
      setRecarga(r.recarga);
      if (r.recarga.status === "pago") {
        veloToast.success(`${formatBRL(r.recarga.valor_creditado || r.recarga.valor)} entraram no seu Saldo Velo.`);
        atualizarTudo();
      }
    }, 5000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reinicia só quando muda o PIX ou o estado dele
  }, [recarga?.id, recarga?.status]);

  const gerar = async () => {
    if (!valido) return;
    setGerando(true);
    try {
      const r = await chamarC7<RespostaRecarga>({ acao: "recarregar", valor: Math.round(valor * 100) / 100 });
      if (!r.ok || !r.recarga) veloToast.error(r.mensagem ?? "Não deu para gerar o PIX agora.");
      else {
        setRecarga(r.recarga);
        // Um PIX aberto por vez: se já havia um, a Velo mostra o mesmo.
        if (r.reaproveitado) veloToast.info(r.mensagem ?? "Você já tinha um PIX aberto. Use este.");
      }
    } catch (e) {
      veloToast.error((e as Error).message);
    } finally {
      setGerando(false);
    }
  };

  const copiar = async (t: string) => {
    try {
      await navigator.clipboard.writeText(t);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch {
      veloToast.error("Não deu para copiar. Segure o código e copie à mão.");
    }
  };

  const mobile = variante === "mobile";
  const textoFraco = "text-[#737373] dark:text-[#A1A1AA]";

  if (recarga?.status === "pago") {
    return (
      <JanelaCarteira variante={variante} titulo="Dinheiro no saldo" onFechar={onFechar}>
        <div className="flex flex-col items-center py-6 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-[#DCFCE7] text-[#15803D] dark:bg-[#14532D] dark:text-[#86EFAC]">
            <Check size={22} />
          </span>
          <p className="mt-3 text-[15px] font-semibold text-[#111111] dark:text-white">
            {formatBRL(recarga.valor_creditado || recarga.valor)} no seu Saldo Velo
          </p>
          <p className={`mt-1 text-[13px] ${textoFraco}`}>Os próximos pedidos já podem ser pagos com o saldo.</p>
        </div>
        <BotoesJanela variante={variante}>
          <button type="button" onClick={onFechar} className={classeBotao(variante, "principal")}>Pronto</button>
        </BotoesJanela>
      </JanelaCarteira>
    );
  }

  if (recarga && recarga.status === "pendente") {
    return (
      <JanelaCarteira variante={variante} titulo={`PIX de ${formatBRL(recarga.valor)}`} onFechar={onFechar}>
        <p className={`mt-2 text-[13px] leading-relaxed ${textoFraco}`}>
          Pague no app do seu banco. O valor entra no Saldo Velo assim que o PIX for confirmado; pode fechar esta janela.
        </p>
        <div className="mt-4 flex justify-center">
          {recarga.qr_code_url ? (
            <img src={recarga.qr_code_url} alt="QR Code do PIX" className="h-48 w-48 rounded-lg bg-white object-contain p-2" />
          ) : (
            <div className={`grid h-48 w-48 place-items-center rounded-lg bg-[#F5F5F5] text-center text-[12px] dark:bg-white/5 ${textoFraco}`}>Use o copia e cola</div>
          )}
        </div>
        {recarga.copia_e_cola && (
          <button
            type="button"
            onClick={() => copiar(recarga.copia_e_cola!)}
            className={`mt-4 w-full ${classeBotao(variante, "principal")}`}
          >
            {copiado ? <Check size={15} /> : <Copy size={15} />} {copiado ? "Copiado" : "Copiar código PIX"}
          </button>
        )}
        <p className={`mt-3 flex items-center justify-center gap-2 text-[12px] ${textoFraco}`}>
          <Loader2 size={13} className="animate-spin" /> Esperando o pagamento
        </p>
      </JanelaCarteira>
    );
  }

  return (
    <JanelaCarteira variante={variante} titulo="Colocar dinheiro no Saldo Velo" onFechar={() => !gerando && onFechar()}>
      <p className={`mt-2 text-[13px] leading-relaxed ${textoFraco}`}>
        Os pedidos são pagos com o Saldo Velo. Coloque dinheiro por PIX aqui mesmo, na Velo.
      </p>
      <p className={`mt-1 text-[12px] leading-snug ${textoFraco}`}>
        PIX mínimo de R$ 10. O valor entra no saldo em poucos segundos depois do pagamento.
      </p>
      <div className="mt-4 grid grid-cols-4 gap-2">
        {VALORES.map((v) => {
          const ativo = valor === v;
          return (
            <button
              key={v}
              type="button"
              onClick={() => setTexto(String(v))}
              className={`h-10 rounded-xl text-[14px] font-semibold tabular-nums ${
                ativo
                  ? "bg-[#2563EB] text-white"
                  : "bg-[#F4F4F5] text-[#111111] hover:bg-[#EBEBEB] dark:bg-white/10 dark:text-white dark:hover:bg-white/15"
              }`}
            >
              R$ {v}
            </button>
          );
        })}
      </div>
      <label className="mt-4 block">
        <span className={`text-[12px] ${textoFraco}`}>Outro valor</span>
        <div className="mt-1 flex h-12 items-center rounded-xl border border-black/[0.12] bg-white px-3 focus-within:border-[#2563EB] dark:border-white/15 dark:bg-white/5">
          <span className={`text-[15px] ${textoFraco}`}>R$</span>
          <input
            inputMode="decimal"
            value={texto}
            onChange={(e) => setTexto(e.target.value.replace(/[^\d,]/g, "").slice(0, 9))}
            className="ml-2 h-full w-full bg-transparent text-[16px] font-semibold tabular-nums text-[#111111] outline-none dark:text-white"
            aria-label="Valor da recarga"
          />
        </div>
      </label>
      {!valido && texto !== "" && (
        <p className="mt-2 text-[12px] text-[#B91C1C] dark:text-[#FCA5A5]">Escolha um valor entre {formatBRL(MINIMO)} e {formatBRL(MAXIMO)}.</p>
      )}
      {recarga && recarga.status !== "pendente" && (
        <p className={`mt-2 text-[12px] ${textoFraco}`}>O PIX anterior {recarga.status === "expirado" ? "expirou" : "não foi concluído"}. Gere outro.</p>
      )}
      <BotoesJanela variante={variante}>
        <button type="button" disabled={gerando} onClick={onFechar} className={classeBotao(variante, "secundario")}>Agora não</button>
        <button type="button" disabled={gerando || !valido} onClick={gerar} className={classeBotao(variante, "principal")}>
          {gerando && <Loader2 size={15} className="animate-spin" />} Gerar PIX{valido ? ` de ${formatBRL(valor)}` : ""}
        </button>
      </BotoesJanela>
      {mobile && <div className="h-1" />}
    </JanelaCarteira>
  );
}
