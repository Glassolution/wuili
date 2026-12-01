/* Skeleton da vitrine do modal de planos (01/12/2026). Repete a estrutura da
   `VitrineDosPlanos` (logo e X, título, rótulo, painel cinza com dois cartões
   brancos, faixa de baixo e rodapé) para a troca pelo conteúdo não dar pulo.
   Fica por cima do conteúdo real, ocupando a mesma área (`absolute inset-0`). */
import { Esqueleto } from "@/components/Esqueleto";

const CartaoEsqueleto = ({ linhas }: { linhas: number }) => (
  <div className="relative flex flex-col rounded-[12px] px-[5px] pb-[5px] pt-8">
    <div className="flex flex-1 flex-col rounded-[6px] bg-white px-5 pb-4 pt-4 sm:px-6">
      <div className="flex items-center gap-2.5">
        <Esqueleto className="h-5 w-5 rounded-[6px]" />
        <Esqueleto className="h-4 w-20" />
      </div>
      <Esqueleto className="mt-3.5 h-8 w-40 rounded-[10px]" />
      <Esqueleto className="mt-2 h-2.5 w-24" />
      <div className="mt-4 border-t border-[#ECEBE7]" />
      <Esqueleto className="mt-3.5 h-2.5 w-28" />
      <div className="mt-3 space-y-3">
        {Array.from({ length: linhas }, (_, indice) => (
          <div key={indice} className="flex items-center gap-2.5">
            <Esqueleto className="h-3.5 w-3.5 rounded-[4px]" />
            <Esqueleto className={`h-3 ${["w-[78%]", "w-[64%]", "w-[52%]", "w-[70%]", "w-[58%]", "w-[46%]"][indice % 6]}`} />
          </div>
        ))}
      </div>
      <div className="mt-4 border-t border-[#ECEBE7]" />
      <Esqueleto className="mt-3.5 h-3 w-[62%]" />
      <div className="mt-auto flex items-end justify-between pt-4">
        <Esqueleto className="h-11 w-36" />
        <Esqueleto className="h-[84px] w-[84px] rounded-[28px] sm:h-[92px] sm:w-[92px]" />
      </div>
    </div>
  </div>
);

export const EsqueletoDaVitrine = () => (
  <div aria-hidden="true" className="flex h-full flex-col">
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <Esqueleto className="h-7 w-7 rounded-[8px]" />
        <Esqueleto className="h-3.5 w-12" />
      </div>
      <Esqueleto className="h-8 w-8" />
    </div>

    <div className="-mt-1 flex flex-col items-center">
      <Esqueleto className="h-8 w-[min(440px,82%)] rounded-[10px]" />
      <Esqueleto className="mt-3 h-3 w-[min(280px,62%)] [@media(min-width:768px)_and_(max-height:860px)]:hidden" />
      <Esqueleto className="mt-3 h-2.5 w-28" />
    </div>

    <div className="mt-4 grid gap-3 rounded-[14px] bg-[#E8E7E3] p-2 sm:p-3 md:flex-1 md:grid-cols-2">
      <CartaoEsqueleto linhas={5} />
      <CartaoEsqueleto linhas={6} />
    </div>

    <div className="mt-3 flex flex-col gap-4 rounded-[14px] bg-[#E8E7E3] px-5 py-4 sm:flex-row sm:items-center sm:gap-6">
      <div className="min-w-0 flex-1">
        <Esqueleto claro className="h-4 w-56" />
        <Esqueleto claro className="mt-2.5 h-3 w-[min(340px,80%)]" />
        <Esqueleto claro className="mt-2 h-2.5 w-[min(460px,90%)]" />
      </div>
      <div className="flex items-center gap-6">
        <Esqueleto claro className="h-11 w-40" />
        <Esqueleto claro className="hidden h-[84px] w-[84px] rounded-[28px] sm:block" />
      </div>
    </div>

    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <Esqueleto className="h-3 w-48" />
      <Esqueleto className="h-3 w-[min(420px,80%)]" />
    </div>
  </div>
);
