import { useLayoutEffect, useRef } from "react";

import { AGENTES_DA_MONTAGEM, suave } from "@/lib/cursoresDaMontagem";

/**
 * Fase "Páginas" da montagem ao vivo (27/11/2026). Depois da página inicial, o Tilo cria as
 * outras páginas da loja (catálogo, produto, busca, login, sacola, contato) na tela: cada bloco
 * da página entra na vez dele enquanto o Tilo desenha a caixa em volta, com a medida, como fez
 * com as seções da página inicial.
 *
 * Fica dentro do contêiner escalado da loja, como os CursoresDaMontagem. Os blocos são os filhos
 * do conteúdo da página (`[data-pagina-da-loja]`, posto pela LojaModa), descendo enquanto houver
 * um filho só (moldura → cartão → partes).
 */

const ATLAS = AGENTES_DA_MONTAGEM.atlas;
/** Os blocos entram entre 6% e 80% da etapa; o resto é a página pronta na tela. */
const COMECO = 0.06;
const FIM = 0.8;

const SetaDoCursor = ({ cor }: { cor: string }) => (
  <svg viewBox="0 0 20 22" className="h-[22px] w-[20px] drop-shadow-[0_2px_3px_rgba(0,0,0,0.25)]" aria-hidden>
    <path d="M2.2 1.6 18 9.4c.9.4.8 1.7-.2 2l-6.3 1.8-2.6 6.1c-.4.9-1.7.9-2-.1L1 3c-.3-1 .5-1.8 1.2-1.4Z" fill={cor} stroke="white" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);

/** Blocos da página; um bloco baixinho (uma linha de aviso, um divisor) entra junto com o anterior. */
function blocosDaPagina(raiz: Element): HTMLElement[][] {
  let el: Element = raiz;
  for (let k = 0; k < 4 && el.children.length === 1; k++) el = el.children[0];
  const grupos: HTMLElement[][] = [];
  for (const x of el.children) {
    if (!(x instanceof HTMLElement) || x.offsetHeight === 0) continue;
    if (x.offsetHeight < 28 && grupos.length > 0) grupos[grupos.length - 1].push(x);
    else grupos.push([x]);
  }
  return grupos;
}

const MontagemDasPaginas = ({
  progresso,
  rotulo,
  escala,
  folha,
}: {
  /** 0 → 1 dentro da etapa da página. */
  progresso: number;
  rotulo: string;
  escala: number;
  /** A folha que rola (para seguir o bloco da vez). */
  folha: HTMLDivElement | null;
}) => {
  const raiz = useRef<HTMLDivElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const medida = useRef<HTMLSpanElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const ultimoBloco = useRef<Element | null>(null);

  useLayoutEffect(() => {
    const r = raiz.current;
    const pagina = r?.parentElement?.querySelector("[data-pagina-da-loja]");
    if (!r || !pagina || escala <= 0) return;
    const blocos = blocosDaPagina(pagina);
    const n = Math.max(1, blocos.length);
    const passo = (FIM - COMECO) / n;
    let daVez: { el: HTMLElement; k: number } | null = null;
    blocos.forEach((grupo, i) => {
      const k = (progresso - (COMECO + i * passo)) / passo;
      const a = Math.min(1, Math.max(0, k * 1.6));
      for (const el of grupo) {
        el.style.opacity = a >= 1 ? "" : String(a);
        el.style.translate = a >= 1 ? "" : `0 ${Math.round((1 - suave(a)) * 16)}px`;
      }
      if (k >= 0 && k < 1) daVez = { el: grupo[0], k };
    });

    const base = r.getBoundingClientRect();
    const cx = caixa.current;
    const cu = cursor.current;
    const atual = daVez as { el: HTMLElement; k: number } | null;
    if (!atual) {
      if (cx) cx.style.opacity = "0";
      if (cu) cu.style.opacity = "0";
      return;
    }
    const b = atual.el.getBoundingClientRect();
    const c = { x: (b.left - base.left) / escala, y: (b.top - base.top) / escala, w: b.width / escala, h: b.height / escala };
    const k = suave(Math.min(1, atual.k * 1.15));
    const w = Math.max(4, c.w * k);
    const h = Math.max(4, c.h * k);
    if (cx) {
      cx.style.opacity = String(1 - Math.max(0, (atual.k - 0.85) / 0.15));
      cx.style.transform = `translate(${c.x}px, ${c.y}px)`;
      cx.style.width = `${w}px`;
      cx.style.height = `${h}px`;
      if (medida.current) medida.current.textContent = `${Math.round(w)} × ${Math.round(h)}`;
    }
    if (cu) {
      cu.style.opacity = "1";
      cu.style.transform = `translate(${c.x + w - 2}px, ${c.y + h - 2}px) scale(${1 / escala})`;
    }
    // Bloco novo fora da tela: a folha rola até ele.
    if (folha && ultimoBloco.current !== atual.el) {
      ultimoBloco.current = atual.el;
      const f = folha.getBoundingClientRect();
      // Só quando o bloco começa escondido (atrás do chat ou acima da tela); ele fica a 1/3 da
      // altura, sem rolar além do fim da página (no login, rolar até o bloco mostrava o rodapé).
      const pagina = atual.el.closest("[data-pagina-da-loja]")?.getBoundingClientRect();
      if (b.top < f.top || b.top > f.bottom - 170) {
        const quanto = b.top - f.top - f.height / 3;
        const limite = pagina ? pagina.bottom - f.bottom + 40 : quanto;
        folha.scrollBy({ top: quanto > 0 ? Math.min(quanto, Math.max(0, limite)) : quanto, behavior: "smooth" });
      }
    }
  });

  if (escala <= 0) return null;
  const traco = 1.5 / escala;
  return (
    <div ref={raiz} aria-hidden className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
      <div ref={caixa} className="absolute left-0 top-0 rounded-[2px] bg-[#2563EB]/[0.035]" style={{ opacity: 0, outline: `${traco}px solid #2563EB`, willChange: "transform, width, height" }}>
        <span className="absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${1 / escala})` }}>
          <span className="m-1.5 inline-flex items-center gap-1.5 whitespace-nowrap rounded-[5px] bg-[#2563EB] px-1.5 py-[2px] text-[10.5px] font-semibold text-white">
            {rotulo}
            <span ref={medida} className="font-normal tabular-nums text-white/80" />
          </span>
        </span>
        {["left-0 top-0", "right-0 top-0", "left-0 bottom-0", "right-0 bottom-0"].map((canto) => (
          <span key={canto} className={`absolute ${canto} border-[#2563EB] bg-white`} style={{ width: 7 / escala, height: 7 / escala, borderWidth: traco, margin: -3.5 / escala }} />
        ))}
      </div>
      <div ref={cursor} className="absolute left-0 top-0 origin-top-left" style={{ opacity: 0, willChange: "transform" }}>
        <SetaDoCursor cor={ATLAS.cor} />
        <span
          className="absolute left-[14px] top-[21px] flex items-center whitespace-nowrap rounded-full py-[3px] pl-2 pr-2.5 text-[11.5px] font-semibold text-white shadow-[0_4px_10px_-4px_rgba(0,0,0,0.35)]"
          style={{ background: ATLAS.cor }}
        >
          {ATLAS.nome}
        </span>
      </div>
    </div>
  );
};

export default MontagemDasPaginas;
