import { useState } from "react";
import { ArrowRight, Check, Loader2 } from "lucide-react";

import { confirmarAcaoDoTilo } from "@/lib/tiloStream";
import { Button } from "@/components/ui/button";

export type AcaoParaConfirmar = {
  proposta_id: string;
  acao: string;
  anuncio_id: string;
  anuncio_titulo: string;
  mudancas: Array<{ campo: string; antes: string; depois: string }>;
  params?: Record<string, unknown>;
  perigo?: boolean;
  label: string;
  resultado?: { ok: boolean; message: string; incerto?: boolean } | null;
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
  onResultado: (resultado: { ok: boolean; message: string; incerto?: boolean }) => void | Promise<void>;
}) => {
  const [confirmando, setConfirmando] = useState(false);
  const feito = acao.resultado ?? null;

  const confirmar = async () => {
    setConfirmando(true);
    try {
      const resultado = await confirmarAcaoDoTilo({ proposta_id: acao.proposta_id });
      await onResultado(resultado);
    } finally {
      setConfirmando(false);
    }
  };

  return (
    <div
      className={`w-full max-w-[440px] rounded-lg border bg-card p-3 ${acao.perigo ? "border-destructive" : "border-border"}`}
    >
      <p className={`line-clamp-2 font-semibold text-foreground ${compacto ? "text-[12px]" : "text-[13px]"}`}>{acao.anuncio_titulo}</p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {acao.mudancas.map((m, i) => (
          <li key={`${m.campo}-${i}`} className="break-words text-[12px] leading-5 text-foreground">
            <span className="text-muted-foreground">{m.campo}: </span>
            <span className="line-through">{m.antes}</span>
            <ArrowRight className="mx-1 inline h-3 w-3 text-muted-foreground" aria-hidden />
            <span className="font-semibold text-foreground">{m.depois}</span>
          </li>
        ))}
      </ul>
      {acao.perigo && !feito && <p className="mt-2 text-[11.5px] text-destructive">Encerrar não tem volta.</p>}
      <div className="mt-3">
        {feito ? (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
            {feito.ok ? <Check className="h-3.5 w-3.5" /> : null}
            {feito.ok ? "Confirmado" : feito.incerto ? "Resultado não confirmado" : "Não foi feito"}
          </span>
        ) : (
          <Button
            variant={acao.perigo ? "destructive" : "pilotBlue"}
            type="button"
            onClick={() => void confirmar()}
            disabled={confirmando || !acao.proposta_id}
            className="h-8 px-3.5 text-[12px]"
          >
            {confirmando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {confirmando ? "Confirmando…" : acao.label}
          </Button>
        )}
      </div>
    </div>
  );
};
