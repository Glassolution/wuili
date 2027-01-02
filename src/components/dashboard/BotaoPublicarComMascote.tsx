import { ArrowUpRight } from "lucide-react";
import { RostoDoTilo } from "@/components/tilo/RostoDoTilo";

/*
  Botão "Publicar produto" da página do produto (desktop). Com o mouse ou o foco nele, o
  rosto do Tilo sobe de trás do botão; ao sair, desce e some. Fica numa janela recortada
  que termina na base do botão, então escondido não aparece nem em cima nem embaixo.
*/

type Props = { onClick: () => void };

const BotaoPublicarComMascote = ({ onClick }: Props) => {
  return (
    <div className="group relative">
      <div aria-hidden="true" className="pointer-events-none absolute bottom-0 right-8 z-0 h-[100px] w-16 overflow-hidden text-[#2563EB]">
        <RostoDoTilo
          expressao="feliz"
          largura={56}
          className="absolute left-1 top-full opacity-0 transition-[transform,opacity] duration-300 ease-[cubic-bezier(.4,0,.7,.2)] group-focus-within:translate-y-[-94px] group-focus-within:opacity-100 group-focus-within:duration-[420ms] group-focus-within:ease-[cubic-bezier(.34,1.3,.55,1)] group-hover:translate-y-[-94px] group-hover:opacity-100 group-hover:duration-[420ms] group-hover:ease-[cubic-bezier(.34,1.3,.55,1)] motion-reduce:transition-none"
        />
      </div>

      <button
        type="button"
        onClick={onClick}
        data-dashboard-tour="produto-importar"
        className="group/botao relative z-10 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-[#2563EB] px-5 text-[14.5px] font-medium tracking-[-0.01em] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(30,58,138,0.25),0_10px_24px_-12px_rgba(37,99,235,0.6)] transition-[background-color,transform] duration-200 hover:bg-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/35 focus-visible:ring-offset-2 active:scale-[0.985] motion-reduce:transition-none"
      >
        Publicar produto
        <ArrowUpRight
          size={16}
          strokeWidth={2}
          aria-hidden="true"
          className="transition-transform duration-200 group-hover/botao:-translate-y-0.5 group-hover/botao:translate-x-0.5 motion-reduce:transition-none"
        />
      </button>
    </div>
  );
};

export default BotaoPublicarComMascote;
