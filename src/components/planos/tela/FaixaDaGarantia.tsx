import { type CSSProperties, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import "./FaixaDaGarantia.css";

/*
  Faixa da garantia, na composição da referência do dono (30/12/2026): texto, trilha de
  quadradinhos e cápsula de vidro. Sem desconto e sem contagem regressiva, como havia lá:
  a Velo não tem oferta com prazo. O que se mostra é a garantia de 7 dias.
*/
const POPPINS = "[font-family:'Poppins',ui-sans-serif,system-ui,sans-serif]";
const DIAS = 7;
const CASAS = 12;
// Azul → ciano, um passo por dia.
const CORES = ["#2B8CFF", "#2196FF", "#17A2FF", "#0EAEFF", "#08BBFF", "#03C8FF", "#00D9FF", "#22E4FF"];

/* Conta de 1 a 7 junto com os quadradinhos que acendem. */
function useContagem() {
  const [dia, setDia] = useState(() =>
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? DIAS : 1,
  );
  useEffect(() => {
    if (dia >= DIAS) return;
    const espera = window.setTimeout(() => setDia((n) => n + 1), dia === 1 ? 480 : 110);
    return () => window.clearTimeout(espera);
  }, [dia]);
  return dia;
}

const FaixaDaGarantia = () => {
  const dia = useContagem();

  return (
    <section aria-label="Garantia de 7 dias" className="relative isolate overflow-hidden rounded-[16px] bg-[#010F2E] text-white">
      <div aria-hidden="true" className="faixa-luz absolute inset-0 -z-10" />
      <div aria-hidden="true" className="faixa-brilho absolute inset-x-0 top-0 h-px" />
      <div aria-hidden="true" className="faixa-brilho absolute inset-x-0 -top-3 h-5 opacity-50 blur-[9px]" />

      <div className="grid items-center gap-x-10 gap-y-7 p-6 sm:p-7 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div>
          <p className="text-[12px] font-medium uppercase leading-4 tracking-[0.13em] text-[#1FD5F5]">Garantia Velo</p>
          <h2 className={`${POPPINS} mt-2.5 max-w-[500px] text-balance text-[23px] font-semibold leading-[1.2] tracking-[-0.01em] sm:text-[25px]`}>
            7 dias para conhecer a Velo por dentro e decidir
          </h2>
          <p className="mt-2.5 max-w-[500px] text-[15px] leading-[1.55] text-[#B9CDE6]">
            Assine, use o painel completo e, se não for para você, peça o reembolso da assinatura nesse prazo.
          </p>
          <a
            href="#planos"
            className="mt-5 inline-flex h-11 items-center rounded-[7px] bg-white px-5 text-[15px] font-semibold text-[#04204F] transition-colors hover:bg-[#DDF3FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Escolher meu plano
          </a>
        </div>

        {/* O texto ao lado já diz tudo: trilha e cápsula são só desenho para o leitor de tela. */}
        <div aria-hidden="true" className="w-full max-w-[324px]">
          <div className="grid grid-cols-12 items-center gap-1">
            <span className="faixa-etiqueta col-span-3 w-fit whitespace-nowrap rounded-full bg-[linear-gradient(90deg,#0A9BFF,#00D3FF)] px-3 py-1 text-[13px] font-semibold leading-4 text-[#021B45] shadow-[0_2px_16px_-2px_rgba(0,196,255,0.55)]">
              7 dias
            </span>
            <span className="faixa-linha col-span-4 h-0.5" />
          </div>
          <div className="mt-2 grid grid-cols-12 gap-1">
            {Array.from({ length: CASAS }, (_, i) =>
              i < DIAS ? (
                <span
                  key={i}
                  className="faixa-dia aspect-square rounded-[6px]"
                  style={{ "--i": i, "--de": CORES[i], "--ate": CORES[i + 1] } as CSSProperties}
                />
              ) : (
                <span key={i} className="aspect-square rounded-[6px] border border-white/20 bg-white/[0.07]" />
              ),
            )}
          </div>
          <div className="mt-2 grid grid-cols-12 text-[12px] leading-4 text-[#B9CDE6]">
            <span className="col-span-4">Pagamento</span>
            <span className="col-span-3 text-right">Dia 7</span>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="hidden items-center gap-4 rounded-full border border-[#5CB8E6]/40 bg-white/[0.14] py-3 pl-5 pr-7 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] sm:flex sm:w-fit"
        >
          <ShieldCheck size={26} strokeWidth={1.6} className="shrink-0 text-[#5FE3FF]" />
          <span className="flex flex-col items-center">
            <span className={`${POPPINS} text-[21px] font-semibold leading-6 tabular-nums`}>{String(dia).padStart(2, "0")}</span>
            <span className="text-[12px] leading-4 tracking-[0.06em] text-[#D5E6F7]">DIAS</span>
          </span>
          <span className="h-8 w-px bg-white/25" />
          <span className="text-[14px] font-medium leading-[1.3]">
            para pedir
            <br />o reembolso
          </span>
        </div>
      </div>
    </section>
  );
};

export default FaixaDaGarantia;
