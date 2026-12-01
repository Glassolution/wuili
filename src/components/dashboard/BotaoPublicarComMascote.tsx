import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { motion, useReducedMotion, useSpring } from "framer-motion";
import mascoteImg from "@/assets/mascote-velo-espiando.webp";

/*
  Botão "Publicar produto" da página do produto (desktop) com o mascote da Velo
  (29/11/2026, pedido do dono): com o mouse ou o foco no botão, o mascote sobe de
  trás dele e espia por cima da borda; ao sair, desce e some. Ele fica atrás do
  botão (z menor) dentro de uma janela recortada que termina na base do botão,
  então escondido não aparece nem em cima nem embaixo. A imagem não tem olhos:
  eles são desenhados por cima, como no mascote da home (AtlasMascote), seguem o
  cursor e piscam.
*/

// Imagem recortada 360 × 280 (Tilo, o urso de boina); aqui em 92 de largura.
const LARGURA = 92;
const ALTURA = Math.round((LARGURA * 280) / 360);
const ALTURA_BOTAO = 48;
// Quanto do mascote fica atrás do botão quando ele está espiando.
const ESCONDIDO_ATRAS = 8;
// Posição e tamanho dos olhos ovais na imagem, os mesmos do AtlasMascote.
const OLHOS = [
  { x: 32.2, y: 54.97 },
  { x: 66.12, y: 51.76 },
];
const OLHO_LARGURA = Math.round(LARGURA * 0.05 * 10) / 10;
const OLHO_ALTURA = Math.round(LARGURA * 0.059 * 10) / 10;
const DESVIO_MAXIMO = 1.8;

type Props = { onClick: () => void };

const BotaoPublicarComMascote = ({ onClick }: Props) => {
  const [espiando, setEspiando] = useState(false);
  const reduzirMovimento = useReducedMotion();
  const corpoRef = useRef<HTMLDivElement>(null);
  const [piscando, setPiscando] = useState(false);
  const olhoX = useSpring(0, { stiffness: 220, damping: 20 });
  const olhoY = useSpring(0, { stiffness: 220, damping: 20 });

  // Enquanto espia, os olhos seguem o cursor.
  useEffect(() => {
    if (!espiando || reduzirMovimento) return;
    let quadro = 0;
    const aoMover = (evento: PointerEvent) => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => {
        const caixa = corpoRef.current?.getBoundingClientRect();
        if (!caixa) return;
        const dx = evento.clientX - (caixa.left + caixa.width * 0.55);
        const dy = evento.clientY - (caixa.top + caixa.height * 0.55);
        const distancia = Math.hypot(dx, dy) || 1;
        const forca = Math.min(distancia / 160, 1) * DESVIO_MAXIMO;
        olhoX.set((dx / distancia) * forca);
        olhoY.set((dy / distancia) * forca);
      });
    };
    window.addEventListener("pointermove", aoMover, { passive: true });
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("pointermove", aoMover);
    };
  }, [espiando, reduzirMovimento, olhoX, olhoY]);

  // Pisca logo depois de aparecer e, enquanto fica, de vez em quando.
  useEffect(() => {
    if (!espiando || reduzirMovimento) return;
    const timers: number[] = [];
    const piscar = (depois: number) => {
      timers.push(window.setTimeout(() => setPiscando(true), depois));
      timers.push(window.setTimeout(() => setPiscando(false), depois + 130));
    };
    piscar(520);
    const intervalo = window.setInterval(() => piscar(0), 2800);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.clearInterval(intervalo);
      setPiscando(false);
    };
  }, [espiando, reduzirMovimento]);

  const subida = -(ALTURA_BOTAO - ESCONDIDO_ATRAS);

  return (
    <div
      className="relative"
      onMouseEnter={() => setEspiando(true)}
      onMouseLeave={() => setEspiando(false)}
      onFocus={() => setEspiando(true)}
      onBlur={() => setEspiando(false)}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-10 z-0 overflow-hidden"
        style={{ width: LARGURA, height: ALTURA_BOTAO + ALTURA }}
      >
        <div
          ref={corpoRef}
          className="absolute bottom-0 left-0"
          style={{
            width: LARGURA,
            height: ALTURA,
            transform: `translateY(${espiando ? subida : ALTURA}px)`,
            opacity: reduzirMovimento ? (espiando ? 1 : 0) : 1,
            transition: reduzirMovimento
              ? "opacity 150ms ease"
              : espiando
                ? "transform 420ms cubic-bezier(.34,1.45,.55,1)"
                : "transform 260ms cubic-bezier(.4,0,.7,.2)",
          }}
        >
          <img src={mascoteImg} alt="" draggable={false} className="block h-full w-full select-none" />
          {OLHOS.map((olho) => (
            <motion.span
              key={olho.x}
              className="absolute rounded-full"
              style={{
                left: `${olho.x}%`,
                top: `${olho.y}%`,
                width: OLHO_LARGURA,
                height: OLHO_ALTURA,
                marginLeft: -OLHO_LARGURA / 2,
                marginTop: -OLHO_ALTURA / 2,
                x: olhoX,
                y: olhoY,
                background: "radial-gradient(circle at 38% 34%, #3A3A40 0%, #0A0A0C 55%, #000 100%)",
                boxShadow: "0 1px 1px rgba(0,0,20,0.35)",
              }}
              animate={{ scaleY: piscando ? 0.12 : 1 }}
              transition={{ duration: 0.07 }}
            >
              <span
                className="absolute rounded-full bg-white"
                style={{ width: 1.5, height: 1.5, right: 1, top: 1, opacity: piscando ? 0 : 0.9 }}
              />
            </motion.span>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onClick}
        data-dashboard-tour="produto-importar"
        className="group relative z-10 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-[#2563EB] px-5 text-[14.5px] font-medium tracking-[-0.01em] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(30,58,138,0.25),0_10px_24px_-12px_rgba(37,99,235,0.6)] transition-[background-color,transform] duration-200 hover:bg-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/35 focus-visible:ring-offset-2 active:scale-[0.985] motion-reduce:transition-none"
      >
        Publicar produto
        <ArrowUpRight
          size={16}
          strokeWidth={2}
          aria-hidden="true"
          className="transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none"
        />
      </button>
    </div>
  );
};

export default BotaoPublicarComMascote;
