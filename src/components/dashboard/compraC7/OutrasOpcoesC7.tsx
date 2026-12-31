// "Outras opções" do pedido (31/12/2026): o "Comprar no fornecedor" vira o último recurso,
// fechado por padrão e com o aviso de que pela Velo sai mais barato.
import { useState } from "react";
import { ChevronDown, ExternalLink, Info } from "lucide-react";
import { MOTIVOS_C7, type VendaC7 } from "./compraC7";

export function OutrasOpcoesC7({ fornecedor, variante }: { fornecedor: string | null; variante: "desktop" | "mobile" }) {
  const [aberto, setAberto] = useState(false);
  if (!fornecedor) return null;
  const celular = variante === "mobile";
  return (
    <div className={celular ? "mt-3" : "mt-5 border-t border-black/[0.06] pt-3"}>
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
        className={`flex items-center gap-1.5 text-[13px] font-medium text-[#737373] transition hover:text-[#0A0A0A] ${celular ? "h-11 w-full justify-center" : "h-8"}`}
      >
        Outras opções
        <ChevronDown size={14} strokeWidth={1.8} className={`transition-transform ${aberto ? "rotate-180" : ""}`} />
      </button>
      {aberto && (
        <div className={`rounded-xl bg-[#F5F5F5] p-3.5 ${celular ? "" : "mt-2 max-w-[440px]"}`}>
          <p className="text-[12px] leading-relaxed text-[#525252]">
            Pela Velo sai mais barato: você paga o preço VIP e o pedido vai sozinho para a fornecedora. No site dela, o preço é o normal e a compra fica por sua conta.
          </p>
          <a
            href={fornecedor}
            target="_blank"
            rel="noopener noreferrer"
            className={`mt-3 inline-flex items-center justify-center gap-2 border border-black/[0.1] bg-white font-medium text-[#0A0A0A] transition hover:bg-[#FAFAFA] ${celular ? "h-12 w-full rounded-2xl text-[14px]" : "h-9 rounded-lg px-3.5 text-[13px]"}`}
          >
            Comprar no fornecedor <ExternalLink size={13} strokeWidth={1.8} />
          </a>
        </div>
      )}
    </div>
  );
}

/** Pagamento pela Velo ligado, mas este pedido não pode ser pago agora: diz por quê. */
export function SemPagamentoC7({ venda, fornecedor, variante }: { venda: VendaC7 | undefined; fornecedor: string | null; variante: "desktop" | "mobile" }) {
  const texto = MOTIVOS_C7[venda?.motivo ?? ""] ?? "Este pedido ainda não pode ser pago pela Velo.";
  const aviso = (
    <p className="flex items-start gap-2 text-[13px] leading-relaxed text-[#525252]">
      <Info size={15} strokeWidth={1.8} className="mt-0.5 shrink-0 text-[#737373]" /> {texto}
    </p>
  );
  const opcoes = <OutrasOpcoesC7 fornecedor={venda?.motivo === "venda_encerrada" ? null : fornecedor} variante={variante} />;
  if (variante === "mobile") return <div><div className="rounded-2xl bg-[#F5F5F5] p-4">{aviso}</div>{opcoes}</div>;
  return (
    <section className="mt-5 rounded-2xl border border-black/[0.08] bg-white p-6 sm:p-7">
      <h2 className="text-[16px] font-semibold text-[#0A0A0A]">Compra na C7</h2>
      <div className="mt-2">{aviso}</div>
      {opcoes}
    </section>
  );
}
