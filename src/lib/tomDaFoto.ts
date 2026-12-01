/*
  Tom da foto da capa do lado do texto (26/11/2026). O letreiro da capa "foto
  cheia" era sempre branco com um degradê escuro: em foto de estúdio claro a
  imagem ficava acinzentada. Lado claro → letra escura e degradê claro (como
  nas lojas de referência); lado escuro → letra branca.
*/

export type TomDaFoto = "clara" | "escura";

/** Luz média (0–255) de uma faixa vertical da imagem: `de` e `ate` em fração da largura. */
export function luzDaFaixa(px: Uint8ClampedArray, w: number, h: number, de: number, ate: number): number {
  const x0 = Math.max(0, Math.floor(w * de));
  const x1 = Math.min(w, Math.ceil(w * ate));
  let soma = 0;
  let n = 0;
  for (let y = 0; y < h; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4;
      soma += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      n++;
    }
  return n ? soma / n : 0;
}

/** Luz média da faixa de cima da imagem (`ate` em fração da altura): capa "revista", nome e topo por cima. */
export function luzDoTopo(px: Uint8ClampedArray, w: number, h: number, ate = 0.45): number {
  return luzDaFaixa(px, w, Math.max(1, Math.round(h * ate)), 0, 1);
}

/** O texto fica na metade oposta à pessoa; acima de 165 de luz, a letra precisa ser escura. */
export function tomDoLadoDoTexto(px: Uint8ClampedArray, w: number, h: number, pessoaAEsquerda: boolean): TomDaFoto {
  const luz = pessoaAEsquerda ? luzDaFaixa(px, w, h, 0.5, 1) : luzDaFaixa(px, w, h, 0, 0.5);
  return luz > 165 ? "clara" : "escura";
}
