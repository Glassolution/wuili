/* Skeleton do conteúdo das Configurações (01/12/2026): o mesmo desenho das
   seções (cartão com foto, linhas de campo brancas, três campos curtos lado a
   lado e o botão embaixo à direita), com o brilho suave da Velo. Aparece na
   abertura do modal e enquanto o código da seção carrega. */
import { Esqueleto } from "@/components/Esqueleto";

const cartao = "rounded-[12px] border border-[#E6E6E3] bg-white dark:border-white/10 dark:bg-[#18181B]";

export const EsqueletoDasConfiguracoes = () => (
  <div aria-hidden="true" className="space-y-3">
    <div className={`${cartao} flex items-center gap-4 px-5 py-4 sm:px-7`}>
      <Esqueleto className="h-11 w-11 shrink-0" />
      <div className="min-w-0 flex-1">
        <Esqueleto className="h-3.5 w-32" />
        <Esqueleto className="mt-2 h-3 w-48 max-w-full" />
      </div>
      <Esqueleto className="h-8 w-24 shrink-0 rounded-[8px]" />
    </div>

    {["w-40", "w-28", "w-52"].map((largura) => (
      <div key={largura} className={`${cartao} flex min-h-[54px] items-center gap-4 px-5 py-3 sm:px-7`}>
        <Esqueleto className="h-3.5 w-20 shrink-0 sm:w-[110px]" />
        <Esqueleto className={`h-3 ${largura} max-w-[50%]`} />
        <Esqueleto className="ml-auto h-6 w-6 shrink-0 rounded-[7px]" />
      </div>
    ))}

    <div className="grid gap-3 sm:grid-cols-3">
      {["w-24", "w-28", "w-20"].map((largura) => (
        <div key={largura} className={`${cartao} min-h-[76px] px-5 py-4 sm:px-7`}>
          <Esqueleto className="h-3.5 w-16" />
          <Esqueleto className={`mt-2.5 h-3 ${largura}`} />
        </div>
      ))}
    </div>

    <div className="flex justify-end pt-5">
      <Esqueleto className="h-10 w-40 rounded-[9px]" />
    </div>
  </div>
);
