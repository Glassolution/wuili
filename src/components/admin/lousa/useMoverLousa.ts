import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/*
 * Arrastar e dar zoom na lousa, como no Figma: arrastar move, dois dedos no
 * trackpad (ou a roda) movem, pinça ou Ctrl/⌘ + roda dão zoom onde está o
 * cursor. A posição vai direto para o estilo, sem renderizar o React a cada
 * quadro: só a porcentagem mostrada é estado.
 */

export const ZOOM_MINIMO = 0.02;
export const ZOOM_MAXIMO = 2;

export type Vista = { x: number; y: number; zoom: number };

const limitar = (zoom: number) => Math.min(ZOOM_MAXIMO, Math.max(ZOOM_MINIMO, zoom));

/** Nova vista com o zoom mudado, sem o ponto (px, py) sair do lugar. */
export const aproximar = (vista: Vista, fator: number, px: number, py: number): Vista => {
  const zoom = limitar(vista.zoom * fator);
  const razao = zoom / vista.zoom;
  return { zoom, x: px - (px - vista.x) * razao, y: py - (py - vista.y) * razao };
};

type GestoDoSafari = Event & { scale: number; clientX: number; clientY: number };

/** Sempre sobra um pedaço das telas à vista: ninguém se perde na lousa vazia. */
export const prender = (vista: Vista, tela: { largura: number; altura: number }, mundo: { largura: number; altura: number }): Vista => {
  const segurar = (valor: number, visivel: number, total: number) => {
    const sobra = Math.min(120, visivel / 3);
    return Math.min(visivel - sobra, Math.max(sobra - total * vista.zoom, valor));
  };
  return {
    zoom: vista.zoom,
    x: segurar(vista.x, tela.largura, mundo.largura),
    y: segurar(vista.y, tela.altura, mundo.altura),
  };
};

export const useMoverLousa = (janela: RefObject<HTMLElement>, mundo: RefObject<HTMLElement>) => {
  const vista = useRef<Vista>({ x: 0, y: 0, zoom: 1 });
  const [porcento, setPorcento] = useState(100);

  const aplicar = useCallback(
    (pedida: Vista, suave = false) => {
      const el = mundo.current;
      const fundo = janela.current;
      if (!el || !fundo) return;
      const nova = prender(
        pedida,
        { largura: fundo.clientWidth, altura: fundo.clientHeight },
        { largura: el.offsetWidth, altura: el.offsetHeight },
      );
      vista.current = nova;
      el.style.transition = suave ? "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)" : "none";
      // Sem `will-change`: com ele o navegador desenha as telas em tamanho cheio mesmo de
      // longe, e a memória de vídeo acaba (quadros em branco).
      el.style.transform = `translate3d(${nova.x}px, ${nova.y}px, 0) scale(${nova.zoom})`;
      el.style.setProperty("--lousa-inverso", String(1 / nova.zoom));
      // Até onde a janela vai, na medida das telas: segura os números das telas compridas à vista.
      el.style.setProperty("--lousa-fim", `${(fundo.clientHeight - nova.y) / nova.zoom}px`);
      const passo = 28 * Math.min(1.6, Math.max(0.7, nova.zoom * 2));
      fundo.style.backgroundSize = `${passo}px ${passo}px`;
      fundo.style.backgroundPosition = `${nova.x}px ${nova.y}px`;
      setPorcento(Math.round(nova.zoom * 100));
    },
    [janela, mundo],
  );

  const zoomNoCentro = useCallback(
    (fator: number) => {
      const el = janela.current;
      if (el) aplicar(aproximar(vista.current, fator, el.clientWidth / 2, el.clientHeight / 2), true);
    },
    [aplicar, janela],
  );

  useEffect(() => {
    const el = janela.current;
    if (!el) return;
    const dedos = new Map<number, { x: number; y: number }>();
    const ponto = (e: { clientX: number; clientY: number }) => {
      const caixa = el.getBoundingClientRect();
      return { x: e.clientX - caixa.left, y: e.clientY - caixa.top };
    };

    const roda = (e: WheelEvent) => {
      e.preventDefault();
      const unidade = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
      const dx = e.deltaX * unidade;
      const dy = e.deltaY * unidade;
      if (e.ctrlKey || e.metaKey) {
        const p = ponto(e);
        // A roda do mouse vem em saltos grandes; a pinça, em passos miúdos.
        aplicar(aproximar(vista.current, Math.exp(-Math.max(-60, Math.min(60, dy)) * 0.008), p.x, p.y));
        return;
      }
      const deLado = e.shiftKey && !dx;
      aplicar({ ...vista.current, x: vista.current.x - (deLado ? dy : dx), y: vista.current.y - (deLado ? 0 : dy) });
    };

    const desceu = (e: PointerEvent) => {
      if (e.button > 1 || (e.target as Element).closest("[data-lousa-controle]")) return;
      dedos.set(e.pointerId, ponto(e));
      el.setPointerCapture(e.pointerId);
      el.dataset.arrastando = "";
    };
    const moveu = (e: PointerEvent) => {
      const antes = dedos.get(e.pointerId);
      if (!antes) return;
      const depois = ponto(e);
      const outro = [...dedos.entries()].find(([id]) => id !== e.pointerId)?.[1];
      dedos.set(e.pointerId, depois);
      if (!outro) {
        aplicar({ ...vista.current, x: vista.current.x + depois.x - antes.x, y: vista.current.y + depois.y - antes.y });
        return;
      }
      const distancia = (a: { x: number; y: number }) => Math.hypot(a.x - outro.x, a.y - outro.y) || 1;
      const meio = { x: (depois.x + outro.x) / 2, y: (depois.y + outro.y) / 2 };
      const movida = {
        ...vista.current,
        x: vista.current.x + (depois.x - antes.x) / 2,
        y: vista.current.y + (depois.y - antes.y) / 2,
      };
      aplicar(aproximar(movida, distancia(depois) / distancia(antes), meio.x, meio.y));
    };
    const soltou = (e: PointerEvent) => {
      dedos.delete(e.pointerId);
      if (!dedos.size) delete el.dataset.arrastando;
    };

    // O Safari avisa a pinça do trackpad por eventos próprios.
    let escala = 1;
    const pincaComecou = (e: Event) => {
      e.preventDefault();
      escala = 1;
    };
    const pinca = (e: Event) => {
      e.preventDefault();
      const gesto = e as GestoDoSafari;
      const p = ponto(gesto);
      aplicar(aproximar(vista.current, gesto.scale / escala, p.x, p.y));
      escala = gesto.scale;
    };

    el.addEventListener("wheel", roda, { passive: false });
    el.addEventListener("pointerdown", desceu);
    el.addEventListener("pointermove", moveu);
    el.addEventListener("pointerup", soltou);
    el.addEventListener("pointercancel", soltou);
    el.addEventListener("gesturestart", pincaComecou);
    el.addEventListener("gesturechange", pinca);
    return () => {
      el.removeEventListener("wheel", roda);
      el.removeEventListener("pointerdown", desceu);
      el.removeEventListener("pointermove", moveu);
      el.removeEventListener("pointerup", soltou);
      el.removeEventListener("pointercancel", soltou);
      el.removeEventListener("gesturestart", pincaComecou);
      el.removeEventListener("gesturechange", pinca);
    };
  }, [aplicar, janela]);

  return { vista, porcento, aplicar, zoomNoCentro };
};
