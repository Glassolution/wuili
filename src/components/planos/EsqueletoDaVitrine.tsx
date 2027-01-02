/* Skeleton do modal de planos. Repete a estrutura da `VitrineDosPlanos` (título,
   faixa e três cartões) para a troca pelo conteúdo não dar pulo. Fica por cima do
   conteúdo real, ocupando a mesma área (`absolute inset-0`). */
import { Esqueleto } from "@/components/Esqueleto";

const LARGURAS = ["w-[62%]", "w-[70%]", "w-[66%]", "w-[74%]", "w-[58%]"];

const Linhas = ({ quantas }: { quantas: number }) => (
  <div className="space-y-[17px]">
    {Array.from({ length: quantas }, (_, indice) => (
      <div key={indice} className="flex items-center gap-3">
        <Esqueleto className="h-3.5 w-3.5 rounded-full" />
        <Esqueleto className={`h-3 ${LARGURAS[indice % LARGURAS.length]}`} />
      </div>
    ))}
  </div>
);

/** `comFaixa`: a faixa da garantia só aparece para quem ainda não tem plano. */
export const EsqueletoDaVitrine = ({ comFaixa }: { comFaixa: boolean }) => (
  <div aria-hidden="true" className="h-full overflow-hidden">
    <div className="flex flex-col items-center pt-2">
      <Esqueleto className="h-7 w-60 rounded-[8px]" />
      <Esqueleto className="mt-3 h-3.5 w-[min(460px,80%)]" />
      {comFaixa && <Esqueleto className="mt-6 h-11 w-full max-w-[690px] rounded-[10px]" />}
    </div>
    <div className="mx-auto mt-6 grid max-w-[480px] gap-4 min-[860px]:max-w-none min-[860px]:grid-cols-3 min-[860px]:gap-3 lg:gap-5">
      {[5, 9, 10].map((recursos) => (
        <div key={recursos} className="rounded-[20px] shadow-[0_0_0_1px_#E5E7EB]">
          <div className="border-b border-[#E5E7EB] p-5">
            <div className="flex items-center gap-3">
              <Esqueleto className="h-11 w-11 rounded-[12px]" />
              <Esqueleto className="h-4 w-28" />
            </div>
            <Esqueleto className="mt-5 h-6 w-36 rounded-[8px]" />
            <Esqueleto className="mt-5 h-10 w-full rounded-full" />
          </div>
          <div className="px-5 pb-6 pt-6">
            <Linhas quantas={4} />
            <hr className="my-5 border-[#E5E7EB]" />
            <Linhas quantas={recursos} />
          </div>
        </div>
      ))}
    </div>
  </div>
);
