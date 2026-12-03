import { useState } from "react";
import { ArrowRight, Check, Loader2 } from "lucide-react";

import { confirmarAcaoDoTilo } from "@/lib/tiloStream";

export type AcaoParaConfirmar = {
  acao: string;
  anuncio_id: string;
  anuncio_titulo: string;
  mudancas: Array<{ campo: string; antes: string; depois: string }>;
  params?: Record<string, unknown>;
  perigo?: boolean;
  label: string;
  resultado?: { ok: boolean; message: string } | null;
};

/**
 * Card de confirmação do Tilo agente: mostra antes → depois e só muda o anúncio
 * no clique em Confirmar. O servidor confere tudo de novo antes de executar.
 */
export const TiloConfirmarAcao = ({
  acao,
  compacto = false,
  onResultado,
}: {
  acao: AcaoParaConfirmar;
  compacto?: boolean;
  onResultado: (resultado: { ok: boolean; message: string }) => void | Promise<void>;
}) => {
  const [confirmando, setConfirmando] = useState(false);
  const feito = acao.resultado ?? null;

  const confirmar = async () => {
    setConfirmando(true);
    try {
      const resultado = await confirmarAcaoDoTilo({ acao: acao.acao, anuncio_id: acao.anuncio_id, params: acao.params });
      await onResultado(resultado);
    } finally {
      setConfirmando(false);
    }
  };

  return (
    <div
      className={`w-full max-w-[440px] rounded-xl border bg-white p-3 ${acao.perigo ? "!border-rose-200" : "!border-[#E4E7EC]"}`}
    >
      <p className={`line-clamp-2 font-semibold text-[#303030] ${compacto ? "text-[12px]" : "text-[13px]"}`}>{acao.anuncio_titulo}</p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {acao.mudancas.map((m, i) => (
          <li key={`${m.campo}-${i}`} className="text-[12px] leading-5 text-[#555]">
            <span className="text-[#8A8A8A]">{m.campo}: </span>
            <span className="line-through decoration-[#BDBDBD]">{m.antes}</span>
            <ArrowRight className="mx-1 inline h-3 w-3 text-[#8A8A8A]" aria-hidden />
            <span className="font-semibold text-[#1F1F1F]">{m.depois}</span>
          </li>
        ))}
      </ul>
      {acao.perigo && !feito && <p className="mt-2 text-[11.5px] text-rose-700">Encerrar não tem volta.</p>}
      <div className="mt-3">
        {feito ? (
          <span className={`inline-flex items-center gap-1.5 text-[12px] font-semibold ${feito.ok ? "text-emerald-700" : "text-[#8A8A8A]"}`}>
            {feito.ok ? <Check className="h-3.5 w-3.5" /> : null}
            {feito.ok ? "Confirmado" : "Não foi feito"}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => void confirmar()}
            disabled={confirmando}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold text-white transition-colors disabled:cursor-wait disabled:opacity-60 ${
              acao.perigo ? "bg-rose-600 hover:bg-rose-700" : "bg-[#2563EB] hover:bg-[#1D4ED8]"
            }`}
          >
            {confirmando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {confirmando ? "Confirmando…" : acao.label}
          </button>
        )}
      </div>
    </div>
  );
};
