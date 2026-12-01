/*
  Recorte da logo da loja (como um PNG sem fundo).

  Muita gente manda a logo com um fundo liso (quadrado branco, fundo preto ou
  ícone de app com cantos arredondados). No topo da loja isso virava um
  quadrado branco ao lado do nome. Aqui:

  1. o fundo liso que encosta na borda é apagado (preenchimento a partir da
     borda: o branco de dentro do desenho, que não encosta na borda, fica);
     PNG já transparente com um quadrado de ícone dentro: o quadrado sai;
  2. as bordas suavizadas do desenho perdem o halo do fundo antigo;
  3. a sobra transparente em volta é cortada, para a logo ter o tamanho certo;
  4. o tom da logo (escura, clara, média ou colorida) diz se ela precisa ser
     invertida para aparecer no topo (logo preta em topo escuro vira branca).

  Só apaga fundo neutro (branco, creme, cinza-claro ou preto): um quadrado de
  cor faz parte da marca e fica como está. Fundo que não é liso (foto) também
  fica. A função é idempotente: logo já recortada passa sem mudança.
*/

export type TomDaLogo = "escura" | "clara" | "media" | "colorida";

export type LogoRecortada = {
  /** Imagem pronta (PNG com transparência) ou a original se não deu para ler. */
  src: string;
  tom: TomDaLogo | null;
  /** Largura ÷ altura depois do corte. */
  proporcao: number;
  recortou: boolean;
};

type Pixels = { px: Uint8ClampedArray; w: number; h: number };
type Cor = [number, number, number];

const OPACO = 128;
/** Até aqui da cor do fundo, o pixel é fundo. */
const PERTO_DO_FUNDO = 48;
/** Daqui para cima, o pixel da borda do desenho é desenho puro (sem mistura com o fundo). */
const LONGE_DO_FUNDO = 160;

const distancia = (a: Cor, b: Cor) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
const corEm = (px: Uint8ClampedArray, i: number): Cor => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
const luz = ([r, g, b]: Cor) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Índices dos pixels da borda da imagem, sem repetir. */
function borda(w: number, h: number): number[] {
  const lista: number[] = [];
  for (let x = 0; x < w; x++) {
    lista.push(x);
    if (h > 1) lista.push((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    lista.push(y * w);
    if (w > 1) lista.push(y * w + w - 1);
  }
  return lista;
}

/** Cor do fundo liso e neutro que cobre a borda, ou null se não há um. */
export function fundoDaBorda({ px, w, h }: Pixels): Cor | null {
  const indices = borda(w, h);
  const opacos = indices.filter((i) => px[i * 4 + 3] >= OPACO);
  // Borda quase toda transparente: não há fundo para apagar.
  if (opacos.length < indices.length * 0.4) return null;
  const soma: Cor = [0, 0, 0];
  for (const i of opacos) {
    const c = corEm(px, i);
    soma[0] += c[0];
    soma[1] += c[1];
    soma[2] += c[2];
  }
  const media: Cor = [soma[0] / opacos.length, soma[1] / opacos.length, soma[2] / opacos.length];
  const iguais = opacos.filter((i) => distancia(corEm(px, i), media) <= 36).length;
  if (iguais < opacos.length * 0.9) return null;
  const neutro = Math.max(...media) - Math.min(...media) <= 30;
  const l = luz(media);
  if (!neutro || (l < 200 && l > 45)) return null;
  return media;
}

/** Apaga o fundo que encosta na borda e tira o halo dele das bordas do desenho. Muda `px`. */
function apagarFundo({ px, w, h }: Pixels, fundo: Cor): boolean {
  const total = w * h;
  const apagado = new Uint8Array(total);
  const passa = (i: number) => px[i * 4 + 3] < OPACO || distancia(corEm(px, i), fundo) <= PERTO_DO_FUNDO;
  const fila: number[] = [];
  for (const i of borda(w, h)) {
    if (!apagado[i] && passa(i)) {
      apagado[i] = 1;
      fila.push(i);
    }
  }
  for (let k = 0; k < fila.length; k++) {
    const i = fila[k];
    const x = i % w;
    const y = (i - x) / w;
    const vizinhos = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
    for (const v of vizinhos) {
      if (v >= 0 && !apagado[v] && passa(v)) {
        apagado[v] = 1;
        fila.push(v);
      }
    }
  }
  if (fila.length === 0) return false;
  // Desenho inteiro "apagado" (imagem lisa): não é logo para recortar.
  if (fila.length === total) return false;

  // Halo: o pixel do desenho colado no fundo é uma mistura dos dois.
  for (let i = 0; i < total; i++) {
    if (apagado[i]) continue;
    const x = i % w;
    const y = (i - x) / w;
    let encosta = false;
    for (let dy = -1; dy <= 1 && !encosta; dy++)
      for (let dx = -1; dx <= 1 && !encosta; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && apagado[ny * w + nx]) encosta = true;
      }
    if (!encosta) continue;
    const c = corEm(px, i);
    const a = Math.min(1, Math.max(0, (distancia(c, fundo) - PERTO_DO_FUNDO) / (LONGE_DO_FUNDO - PERTO_DO_FUNDO)));
    if (a >= 1) continue;
    for (let canal = 0; canal < 3; canal++) {
      const limpo = a > 0 ? (c[canal] - fundo[canal] * (1 - a)) / a : c[canal];
      px[i * 4 + canal] = Math.round(Math.min(255, Math.max(0, limpo)));
    }
    px[i * 4 + 3] = Math.round(px[i * 4 + 3] * a);
  }
  for (let i = 0; i < total; i++) if (apagado[i]) px[i * 4 + 3] = 0;
  return true;
}

/** Corta a sobra transparente em volta do desenho. */
export function aparar({ px, w, h }: Pixels): Pixels {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (px[(y * w + x) * 4 + 3] > 10) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return { px, w, h };
  if (x0 === 0 && y0 === 0 && x1 === w - 1 && y1 === h - 1) return { px, w, h };
  const nw = x1 - x0 + 1;
  const nh = y1 - y0 + 1;
  const novo = new Uint8ClampedArray(nw * nh * 4);
  for (let y = 0; y < nh; y++) novo.set(px.subarray(((y + y0) * w + x0) * 4, ((y + y0) * w + x1 + 1) * 4), y * nw * 4);
  return { px: novo, w: nw, h: nh };
}

/** Tom do desenho (só os pixels visíveis). */
export function tomDaLogo({ px, w, h }: Pixels): TomDaLogo | null {
  let n = 0;
  let coloridos = 0;
  let somaDaLuz = 0;
  for (let i = 0; i < w * h; i++) {
    if (px[i * 4 + 3] < OPACO) continue;
    const c = corEm(px, i);
    n++;
    somaDaLuz += luz(c);
    if (Math.max(...c) - Math.min(...c) > 50) coloridos++;
  }
  if (n === 0) return null;
  if (coloridos > n * 0.15) return "colorida";
  const media = somaDaLuz / n;
  return media < 95 ? "escura" : media > 160 ? "clara" : "media";
}

/**
 * Recorta a logo: apaga o fundo liso (até duas camadas: o fundo da imagem e o
 * quadrado de ícone dentro dele) e corta a sobra. Não muda a entrada.
 */
export function recortarLogo(entrada: Pixels): Pixels & { recortou: boolean; tom: TomDaLogo | null } {
  let atual: Pixels = { px: new Uint8ClampedArray(entrada.px), w: entrada.w, h: entrada.h };
  let recortou = false;
  // Segunda camada só quando a primeira não tinha fundo (ícone de app em PNG transparente):
  // depois de apagar um fundo, o que sobra já é o desenho (um selo preto com miolo branco fica).
  for (let camada = 0; camada < 2 && !recortou; camada++) {
    atual = aparar(atual);
    const fundo = fundoDaBorda(atual);
    if (!fundo) break;
    const copia = new Uint8ClampedArray(atual.px);
    if (!apagarFundo({ ...atual, px: copia }, fundo)) break;
    atual = { ...atual, px: copia };
    recortou = true;
  }
  atual = aparar(atual);
  return { ...atual, recortou, tom: tomDaLogo(atual) };
}

/** A logo precisa ser invertida para aparecer neste topo? Só logo de uma cor só. */
export function inverterNoTopo(tom: TomDaLogo | null, topoEscuro: boolean): boolean {
  return topoEscuro ? tom === "escura" : tom === "clara";
}

/** Logo larga (o nome já está escrito nela): o topo mostra só a logo, sem repetir o nome. */
export const ehLetreiro = (proporcao: number) => proporcao >= 2.4;

/* ----- No navegador ----- */

function carregarImagem(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith("data:")) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Imagem inválida"));
    img.src = src;
  });
}

/**
 * Recorta a logo de uma URL/data URL e devolve um PNG com no máximo `maximo` px
 * no lado maior. Se não der para ler os pixels (CORS), devolve a original.
 */
export async function recortarLogoDaImagem(src: string, maximo = 512): Promise<LogoRecortada> {
  const original: LogoRecortada = { src, tom: null, proporcao: 1, recortou: false };
  try {
    const img = await carregarImagem(src);
    const largura = img.naturalWidth || img.width || maximo;
    const altura = img.naturalHeight || img.height || maximo;
    original.proporcao = largura / altura;
    // Lê grande (até 1024) para recortar com detalhe; reduz só no fim.
    const leitura = Math.min(1, 1024 / Math.max(largura, altura));
    const tela = document.createElement("canvas");
    tela.width = Math.max(1, Math.round(largura * leitura));
    tela.height = Math.max(1, Math.round(altura * leitura));
    const ctx = tela.getContext("2d");
    if (!ctx) return original;
    ctx.drawImage(img, 0, 0, tela.width, tela.height);
    const dados = ctx.getImageData(0, 0, tela.width, tela.height);
    const r = recortarLogo({ px: dados.data, w: tela.width, h: tela.height });

    const recorte = document.createElement("canvas");
    recorte.width = r.w;
    recorte.height = r.h;
    recorte.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(r.px), r.w, r.h), 0, 0);
    const escala = Math.min(1, maximo / Math.max(r.w, r.h));
    const saida = document.createElement("canvas");
    saida.width = Math.max(1, Math.round(r.w * escala));
    saida.height = Math.max(1, Math.round(r.h * escala));
    const ctxSaida = saida.getContext("2d");
    if (!ctxSaida) return original;
    ctxSaida.imageSmoothingQuality = "high";
    ctxSaida.drawImage(recorte, 0, 0, saida.width, saida.height);
    return { src: saida.toDataURL("image/png"), tom: r.tom, proporcao: r.w / r.h, recortou: r.recortou };
  } catch {
    return original;
  }
}
