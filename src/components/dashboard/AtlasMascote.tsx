import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, useSpring } from "framer-motion";
import mascoteImg from "@/assets/mascote-velo-espiando.webp";

// Tilo, o urso de boina (29/11/2026). Medidas da imagem recortada
// (mascote-velo-espiando.webp, 360x280, olhos apagados para serem desenhados aqui).
const LARGURA = 120;
// As patas passam 8% da borda reta do corpo: é o quanto "seguram" a caixa.
const DEDOS = 7;
// Centro de cada olho na imagem (em %) e o tamanho do olho oval em relação à largura.
const OLHOS = [
  { x: 32.2, y: 54.97 },
  { x: 66.12, y: 51.76 },
];
const OLHO_LARGURA = Math.round(LARGURA * 0.05 * 10) / 10;
const OLHO_ALTURA = Math.round(LARGURA * 0.059 * 10) / 10;
const DESVIO_MAXIMO = 2.1;

type Props = {
  focada: boolean;
  digitando: boolean;
  enviando: boolean;
  onClick: () => void;
  tamanhoReduzido?: boolean;
};

/**
 * Tilo, o mascote da Velo, espiando por cima da caixa do chat, com as patas na borda.
 * Os olhos são desenhados por cima da imagem para seguir o cursor e piscar.
 */
const AtlasMascote = ({ focada, digitando, enviando, onClick, tamanhoReduzido = false }: Props) => {
  const reduceMotion = useReducedMotion();
  const largura = tamanhoReduzido ? 96 : LARGURA;
  const altura = Math.round((largura * 280) / 360);
  // No tamanho reduzido, faz o corpo cruzar a borda alguns pixels para a base
  // reta da imagem encostar no contorno em vez de parecer suspensa acima dele.
  const dedos = tamanhoReduzido ? 5 : DEDOS;
  const corpoRef = useRef<HTMLButtonElement>(null);
  const [piscando, setPiscando] = useState(false);
  const [pulo, setPulo] = useState(0);
  const olhoX = useSpring(0, { stiffness: 220, damping: 20 });
  const olhoY = useSpring(0, { stiffness: 220, damping: 20 });

  // Olhos seguem o cursor pela página; enquanto a pessoa escreve, olham para o texto.
  useEffect(() => {
    if (reduceMotion) return;
    if (digitando) {
      // O texto fica embaixo e à direita do mascote.
      olhoX.set(DESVIO_MAXIMO * 0.6);
      olhoY.set(DESVIO_MAXIMO * 0.9);
      return;
    }
    let quadro = 0;
    const aoMover = (event: PointerEvent) => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => {
        const el = corpoRef.current;
        if (!el) return;
        const caixa = el.getBoundingClientRect();
        const dx = event.clientX - (caixa.left + caixa.width * 0.55);
        const dy = event.clientY - (caixa.top + caixa.height * 0.55);
        const distancia = Math.hypot(dx, dy) || 1;
        const forca = Math.min(distancia / 220, 1) * DESVIO_MAXIMO;
        olhoX.set((dx / distancia) * forca);
        olhoY.set((dy / distancia) * forca);
      });
    };
    window.addEventListener("pointermove", aoMover, { passive: true });
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("pointermove", aoMover);
    };
  }, [reduceMotion, digitando, olhoX, olhoY]);

  // Pisca de vez em quando (às vezes duas vezes seguidas).
  useEffect(() => {
    if (reduceMotion) return;
    const timers: number[] = [];
    const piscar = (depois: number) => {
      timers.push(window.setTimeout(() => setPiscando(true), depois));
      timers.push(window.setTimeout(() => setPiscando(false), depois + 130));
    };
    const agendar = () => {
      const espera = 2600 + Math.random() * 3200;
      timers.push(
        window.setTimeout(() => {
          piscar(0);
          if (Math.random() < 0.25) piscar(260);
          agendar();
        }, espera),
      );
    };
    agendar();
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [reduceMotion]);

  // O corpo nunca sobe: as mãos ficam sempre presas na borda da caixa (25/11/2026).
  // Foco, clique, hover e "enviando" só esticam o corpo a partir da base (scaleY com
  // origem embaixo), então os dedos, a 7px do pé, se mexem menos de 1px.
  const esticado = focada || digitando ? 1.045 : 1;
  const animacaoCorpo = reduceMotion
    ? { y: 0, scaleY: 1 }
    : enviando
      ? { y: 0, scaleY: [esticado, esticado + 0.05, esticado], transition: { duration: 0.7, repeat: Infinity, ease: "easeInOut" as const } }
      : { y: 0, scaleY: esticado };

  return (
    // Janela com overflow escondido: o mascote "sai" de trás da borda da caixa.
    <div
      className="pointer-events-none absolute left-4 z-[2] overflow-hidden"
      style={{ bottom: `calc(100% - ${dedos}px)`, width: largura, height: altura + 30 }}
    >
      <motion.div
        className="absolute bottom-0 left-0"
        style={{ width: largura, height: altura, transformOrigin: "50% 100%" }}
        // Mantém a base presa ao topo do chat desde a primeira frame; a animação
        // anterior subia o corpo depois da caixa e dava a impressão de flutuar.
        initial={false}
        animate={animacaoCorpo}
        transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 240, damping: 20, delay: 0.35 }}
      >
        <motion.button
          ref={corpoRef}
          key={pulo}
          type="button"
          onClick={() => {
            setPulo((n) => n + 1);
            onClick();
          }}
          aria-label="Falar com o Tilo"
          className="pointer-events-auto relative block h-full w-full cursor-pointer rounded-t-[54px] outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFA]/40"
          style={{ background: "transparent", boxShadow: "none", transformOrigin: "50% 100%" }}
          initial={reduceMotion || pulo === 0 ? false : { scaleY: 1 }}
          animate={reduceMotion || pulo === 0 ? undefined : { scaleY: [1, 1.09, 0.97, 1], scaleX: [1, 0.97, 1.02, 1] }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          whileHover={reduceMotion ? undefined : { scaleY: 1.03 }}
        >
          <img
            src={mascoteImg}
            alt=""
            draggable={false}
            width={largura}
            height={altura}
            className="block h-full w-full select-none"
          />
          {OLHOS.map((olho, i) => (
            <motion.span
              key={i}
              aria-hidden="true"
              className="absolute rounded-full"
              style={{
                left: `${olho.x}%`,
                top: `${olho.y}%`,
                width: OLHO_LARGURA * (largura / LARGURA),
                height: OLHO_ALTURA * (largura / LARGURA),
                marginLeft: -(OLHO_LARGURA * (largura / LARGURA)) / 2,
                marginTop: -(OLHO_ALTURA * (largura / LARGURA)) / 2,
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
                style={{ width: 1.8 * (largura / LARGURA), height: 1.8 * (largura / LARGURA), right: 1.2, top: 1.2, opacity: piscando ? 0 : 0.9 }}
              />
            </motion.span>
          ))}
        </motion.button>
      </motion.div>
    </div>
  );
};

export default AtlasMascote;
