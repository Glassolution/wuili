// Janela da carteira (Saldo Velo): no desktop abre no centro; no celular, folha
// que sobe de baixo. Experiências separadas, claro e escuro.
import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

export type Variante = "desktop" | "mobile";

export function JanelaCarteira({
  variante,
  titulo,
  onFechar,
  children,
  larga = false,
  lateral = false,
}: {
  variante: Variante;
  titulo: string;
  onFechar: () => void;
  children: ReactNode;
  larga?: boolean;
  /** Desktop: painel que entra pela direita, em vez da janela no centro. */
  lateral?: boolean;
}) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onFechar]);

  if (variante === "mobile") {
    return (
      <div className="fixed inset-0 z-[80] md:hidden" role="dialog" aria-modal="true" aria-label={titulo}>
        <button type="button" aria-label="Fechar" onClick={onFechar} className="absolute inset-0 bg-black/40" />
        <div className="absolute inset-x-0 bottom-0 max-h-[90vh] overflow-y-auto rounded-t-[28px] bg-white px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 dark:bg-[#1C1C1E]">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-black/15 dark:bg-white/20" />
          <p className="text-[17px] font-semibold text-[#111111] dark:text-white">{titulo}</p>
          {children}
        </div>
      </div>
    );
  }
  if (lateral) {
    return (
      <div className="fixed inset-0 z-[80] hidden md:block" role="dialog" aria-modal="true" aria-label={titulo}>
        <button type="button" aria-label="Fechar" onClick={onFechar} className="absolute inset-0 bg-black/30" />
        <div className="absolute inset-y-0 right-0 flex w-full max-w-[420px] flex-col border-l border-black/[0.08] bg-white shadow-[-24px_0_64px_rgba(0,0,0,0.14)] dark:border-white/10 dark:bg-[#18181B]">
          <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-6 py-4 dark:border-white/10">
            <p className="text-[16px] font-semibold text-[#0A0A0A] dark:text-white">{titulo}</p>
            <button
              type="button"
              aria-label="Fechar"
              onClick={onFechar}
              className="-mr-1 grid h-8 w-8 place-items-center rounded-lg text-[#737373] hover:bg-[#F5F5F5] dark:text-[#A1A1AA] dark:hover:bg-white/10"
            >
              <X size={16} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-6 pb-6">{children}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="fixed inset-0 z-[80] hidden items-center justify-center p-4 md:flex" role="dialog" aria-modal="true" aria-label={titulo}>
      <button type="button" aria-label="Fechar" onClick={onFechar} className="absolute inset-0 bg-black/40" />
      <div
        className={`relative max-h-[85vh] w-full overflow-y-auto rounded-2xl border border-black/[0.08] bg-white p-6 shadow-[0_24px_64px_rgba(0,0,0,0.18)] dark:border-white/10 dark:bg-[#18181B] ${larga ? "max-w-[620px]" : "max-w-[460px]"}`}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-[16px] font-semibold text-[#0A0A0A] dark:text-white">{titulo}</p>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onFechar}
            className="-mr-1 -mt-1 grid h-8 w-8 place-items-center rounded-lg text-[#737373] hover:bg-[#F5F5F5] dark:text-[#A1A1AA] dark:hover:bg-white/10"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Botões no pé da janela: no celular empilhados (principal embaixo), no desktop à direita. */
export function BotoesJanela({ variante, children }: { variante: Variante; children: ReactNode }) {
  return <div className={`mt-5 flex gap-2 ${variante === "mobile" ? "flex-col-reverse" : "justify-end"}`}>{children}</div>;
}

export function classeBotao(variante: Variante, tipo: "principal" | "secundario") {
  const base = "inline-flex items-center justify-center gap-2 font-semibold disabled:opacity-60";
  const tamanho = variante === "mobile" ? "h-12 rounded-2xl text-[15px]" : "h-10 rounded-lg px-4 text-[13px]";
  const cor =
    tipo === "principal"
      ? "bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
      : variante === "mobile"
        ? "bg-[#F2F2F7] text-[#111111] dark:bg-white/10 dark:text-white"
        : "border border-black/[0.1] text-[#111111] hover:bg-[#FAFAFA] dark:border-white/15 dark:text-white dark:hover:bg-white/5";
  return `${base} ${tamanho} ${cor}`;
}
