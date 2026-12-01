/*
  Botão de arrastar da abertura do /vender (01/12/2026, no modelo da página de
  exemplo do dono): pílula branca "Iniciar agora" num trilho cinza, que a pessoa
  arrasta para a direita. Tocar (ou Enter) também inicia, para ninguém travar.
*/
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, type AnimationPlaybackControls } from "framer-motion";
import { ArrowRight, ChevronRight } from "lucide-react";

const FOLGA = 8; // p-2 do trilho
const PASSOU_DO_PONTO = 0.55;

export const BotaoDeslizar = ({ texto, aoConfirmar }: { texto: string; aoConfirmar: () => void }) => {
  const trilho = useRef<HTMLDivElement>(null);
  const pilula = useRef<HTMLButtonElement>(null);
  const x = useMotionValue(0);
  const [limite, setLimite] = useState(0);
  const semMovimento = useReducedMotion();
  const arrastou = useRef(false);
  const confirmou = useRef(false);
  const balanco = useRef<AnimationPlaybackControls | null>(null);

  useLayoutEffect(() => {
    const medir = () => {
      if (!trilho.current || !pilula.current) return;
      setLimite(Math.max(0, trilho.current.clientWidth - pilula.current.offsetWidth - FOLGA * 2));
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, []);

  // Balanço de leve para mostrar que dá para arrastar; para no primeiro toque.
  useEffect(() => {
    if (semMovimento || limite === 0) return;
    balanco.current = animate(x, [0, 18, 0], {
      duration: 1.3,
      ease: "easeInOut",
      repeat: Infinity,
      repeatDelay: 1.4,
      delay: 1,
    });
    return () => balanco.current?.stop();
  }, [limite, semMovimento, x]);

  const pararBalanco = () => balanco.current?.stop();

  const confirmar = () => {
    if (confirmou.current) return;
    confirmou.current = true;
    pararBalanco();
    if (semMovimento) {
      aoConfirmar();
      return;
    }
    animate(x, limite, { duration: 0.22, ease: "easeOut" }).then(aoConfirmar);
  };

  return (
    <div className="w-full">
      <div ref={trilho} className="relative h-[72px] w-full rounded-[24px] bg-[#EAE9E5] p-2 ring-1 ring-black/[0.04]">
        <motion.button
          ref={pilula}
          type="button"
          aria-label={`${texto}: arraste para a direita ou toque`}
          drag={limite > 0 ? "x" : false}
          dragConstraints={{ left: 0, right: limite }}
          dragElastic={0.04}
          dragMomentum={false}
          style={{ x }}
          onPointerDown={pararBalanco}
          onDragStart={() => {
            arrastou.current = true;
          }}
          onDragEnd={() => {
            if (x.get() >= limite * PASSOU_DO_PONTO) confirmar();
            else animate(x, 0, { type: "spring", stiffness: 420, damping: 32 });
            // O clique que o navegador dispara ao soltar não pode contar como toque.
            window.setTimeout(() => {
              arrastou.current = false;
            }, 0);
          }}
          onClick={() => {
            if (!arrastou.current) confirmar();
          }}
          className="relative z-10 flex h-full cursor-grab touch-none select-none items-center gap-6 rounded-[18px] bg-white pl-6 pr-2 shadow-[0_10px_24px_-14px_rgba(17,17,17,0.45)] outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] active:cursor-grabbing"
        >
          <span className="whitespace-nowrap text-[15.5px] font-semibold text-[#111111]">{texto}</span>
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#F1F0EC] text-[#111111]">
            <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2.4} />
          </span>
        </motion.button>
      </div>
      <p className="mt-3 text-center text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#A3A099]">Deslize para iniciar</p>
      <div aria-hidden="true" className="mt-1 flex justify-center text-[#A3A099]">
        {[0, 1, 2].map((posicao) => (
          <motion.span
            key={posicao}
            animate={semMovimento ? undefined : { opacity: [0.2, 1, 0.2] }}
            transition={{ duration: 1.2, repeat: Infinity, delay: posicao * 0.18 }}
          >
            <ChevronRight className="-mx-[3px] h-4 w-4" strokeWidth={2.6} />
          </motion.span>
        ))}
      </div>
    </div>
  );
};
