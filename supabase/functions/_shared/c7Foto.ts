// Ligação por foto + nome (rodada C, 18/12/2026). Regras puras, sem I/O.
//
// Para os produtos que GTIN e SKU não ligaram (em revisão): a C7 Drop e a API
// da C7 são a mesma empresa e costumam usar os mesmos arquivos de imagem. Liga
// quando uma foto bate (mesmo nome de arquivo ou, se a função calcular, mesmo
// conteúdo/hash) E o nome é parecido. Foto igual com nome diferente não liga
// (kits e cores costumam dividir foto). Qualquer disputa vai para a tela de
// admin, onde a ligação é manual. Nada é ligado no chute.
import { normTexto } from "./c7Link.ts";

export const NOME_MINIMO_FOTO = 0.5;
/** Com mais de um produto da API pela foto, o melhor só vence com esta folga no nome. */
const FOLGA_VENCEDOR = 0.2;

const PALAVRAS_VAZIAS = new Set([
  "de", "da", "do", "das", "dos", "e", "com", "para", "p", "em", "a", "o", "as", "os", "um", "uma", "kit", "novo", "nova",
]);

/** Nome do arquivo da imagem, sem pasta, sem extensão e sem query. Nulo se genérico demais. */
export function chaveDeImagem(url: unknown): string | null {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url.trim())) return null;
  let caminho: string;
  try {
    caminho = new URL(url.trim()).pathname;
  } catch {
    return null;
  }
  const arquivo = decodeURIComponent(caminho.split("/").pop() ?? "").toLowerCase();
  const base = arquivo.replace(/\.[a-z0-9]{2,5}$/, "");
  // "1", "foto-2", "image" etc. aparecem em muitos produtos: não servem de prova.
  if (base.length < 8) return null;
  if (/^(img|image|imagem|foto|photo|produto|product|thumb)?[-_ ]?\d{0,4}$/.test(base)) return null;
  return base;
}

const ehUrlDeImagem = (s: string) => /^https?:\/\/\S+\.(jpe?g|png|webp|gif|avif)(\?\S*)?$/i.test(s.trim());

/**
 * Imagens de um produto da API. O nome exato do campo não está documentado
 * ("imagens"), então percorre o objeto procurando URLs de imagem; devolve
 * também em que campos elas estavam, para o diagnóstico mostrar.
 */
export function imagensDaApi(produto: unknown): { urls: string[]; campos: string[] } {
  const urls = new Set<string>();
  const campos = new Set<string>();
  const visitar = (v: unknown, caminho: string, nivel: number, chaveDeImagemPai: boolean) => {
    if (nivel > 5 || v === null || v === undefined) return;
    if (typeof v === "string") {
      const s = v.trim();
      if (ehUrlDeImagem(s) || (chaveDeImagemPai && /^https?:\/\//i.test(s))) {
        urls.add(s);
        campos.add(caminho.replace(/\[\d+\]/g, "[]"));
      }
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((item, i) => visitar(item, `${caminho}[${i}]`, nivel + 1, chaveDeImagemPai));
      return;
    }
    if (typeof v === "object") {
      for (const [k, filho] of Object.entries(v as Record<string, unknown>)) {
        const ehCampoDeImagem = /imag|foto|thumb|picture|photo/i.test(k);
        visitar(filho, caminho ? `${caminho}.${k}` : k, nivel + 1, ehCampoDeImagem || (chaveDeImagemPai && /^(url|src|link)$/i.test(k)));
      }
    }
  };
  visitar(produto, "", 0, false);
  return { urls: [...urls], campos: [...campos].sort() };
}

function tokens(nome: unknown): Set<string> {
  return new Set(normTexto(nome).split(" ").filter((t) => t.length >= 2 && !PALAVRAS_VAZIAS.has(t)));
}

/** Parecença de nomes (Dice sobre as palavras), de 0 a 1. */
export function similaridadeNome(a: unknown, b: unknown): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let comuns = 0;
  for (const t of ta) if (tb.has(t)) comuns++;
  return Math.round(((2 * comuns) / (ta.size + tb.size)) * 100) / 100;
}

export type VeloParaFoto = { external_id: string; title: string | null; images: string[]; cost_price?: number | null };
export type ApiParaFoto = { id: string; nome: string; imagens: string[]; preco?: number | null };
/** url → hash do conteúdo (opcional; a função calcula para o que o nome do arquivo não ligou). */
export type HashesDeImagem = Map<string, string>;

function chavesDasImagens(urls: string[], hashes?: HashesDeImagem): Array<{ chave: string; por: "arquivo" | "hash" }> {
  const out: Array<{ chave: string; por: "arquivo" | "hash" }> = [];
  for (const u of urls) {
    const c = chaveDeImagem(u);
    if (c) out.push({ chave: `a:${c}`, por: "arquivo" });
    const h = hashes?.get(u);
    if (h) out.push({ chave: `h:${h}`, por: "hash" });
  }
  return out;
}

export type IndiceFotos = Map<string, Set<string>>;

export function indexarFotos(apis: ApiParaFoto[], hashes?: HashesDeImagem): IndiceFotos {
  const idx: IndiceFotos = new Map();
  for (const p of apis) {
    for (const { chave } of chavesDasImagens(p.imagens, hashes)) {
      const s = idx.get(chave) ?? new Set<string>();
      s.add(p.id);
      idx.set(chave, s);
    }
  }
  return idx;
}

/** Produtos da API com pelo menos uma foto igual à do produto Velo, e como bateu. */
export function fotosQueBatem(velo: VeloParaFoto, idx: IndiceFotos, hashes?: HashesDeImagem): Map<string, "arquivo" | "hash"> {
  const out = new Map<string, "arquivo" | "hash">();
  for (const { chave, por } of chavesDasImagens(velo.images, hashes)) {
    for (const id of idx.get(chave) ?? []) {
      if (out.get(id) !== "arquivo") out.set(id, por);
    }
  }
  return out;
}

export type LigacaoPorFoto = { external_id: string; c7_product_id: string; por: "arquivo" | "hash"; nome: number };
export type ResultadoFotos = {
  ligados: LigacaoPorFoto[];
  motivos: Record<string, number>;
  /** motivo de cada produto Velo que não ligou */
  naoLigados: Array<{ external_id: string; motivo: string; candidatos: string[] }>;
};

export function ligarPorFoto(velos: VeloParaFoto[], apis: ApiParaFoto[], hashes?: HashesDeImagem): ResultadoFotos {
  const idx = indexarFotos(apis, hashes);
  const porId = new Map(apis.map((p) => [p.id, p]));
  const propostas: LigacaoPorFoto[] = [];
  const naoLigados: ResultadoFotos["naoLigados"] = [];
  for (const v of velos) {
    if (v.images.length === 0) { naoLigados.push({ external_id: v.external_id, motivo: "velo_sem_foto", candidatos: [] }); continue; }
    const batem = fotosQueBatem(v, idx, hashes);
    if (batem.size === 0) { naoLigados.push({ external_id: v.external_id, motivo: "nenhuma_foto_igual", candidatos: [] }); continue; }
    const notas = [...batem].map(([id, por]) => ({ id, por, nome: similaridadeNome(v.title, porId.get(id)?.nome) }))
      .sort((a, b) => b.nome - a.nome);
    const bons = notas.filter((n) => n.nome >= NOME_MINIMO_FOTO);
    if (bons.length === 0) {
      naoLigados.push({ external_id: v.external_id, motivo: "foto_igual_nome_diferente", candidatos: notas.map((n) => n.id) });
      continue;
    }
    if (bons.length > 1 && bons[0].nome - bons[1].nome < FOLGA_VENCEDOR) {
      naoLigados.push({ external_id: v.external_id, motivo: "foto_igual_em_varios_produtos", candidatos: bons.map((n) => n.id) });
      continue;
    }
    propostas.push({ external_id: v.external_id, c7_product_id: bons[0].id, por: bons[0].por, nome: bons[0].nome });
  }
  // Um produto da API disputado por dois produtos Velo não liga nenhum dos dois.
  const uso = new Map<string, number>();
  for (const p of propostas) uso.set(p.c7_product_id, (uso.get(p.c7_product_id) ?? 0) + 1);
  const ligados = propostas.filter((p) => uso.get(p.c7_product_id) === 1);
  for (const p of propostas) {
    if (uso.get(p.c7_product_id)! > 1) naoLigados.push({ external_id: p.external_id, motivo: "produto_api_disputado", candidatos: [p.c7_product_id] });
  }
  const motivos: Record<string, number> = {};
  for (const n of naoLigados) motivos[n.motivo] = (motivos[n.motivo] ?? 0) + 1;
  return { ligados, motivos, naoLigados };
}

export type Candidato = { id: string; foto_bate: "arquivo" | "hash" | null; nome: number; preco_proximo: boolean; nota: number };

/** Candidatos da API para a tela de ligação manual, do mais provável para o menos. */
export function candidatosPara(
  velo: VeloParaFoto,
  apis: ApiParaFoto[],
  idx: IndiceFotos,
  limite = 4,
  hashes?: HashesDeImagem,
): Candidato[] {
  const batem = fotosQueBatem(velo, idx, hashes);
  const custo = Number(velo.cost_price ?? 0);
  const lista = apis.map((p) => {
    const nome = similaridadeNome(velo.title, p.nome);
    const preco = Number(p.preco ?? 0);
    // Preço da API é a faixa VIP (mais barata que a DROPSHIPPING do scraper): folga larga.
    const precoProximo = custo > 0 && preco > 0 && preco / custo >= 0.4 && preco / custo <= 1.6;
    const foto = batem.get(p.id) ?? null;
    const nota = (foto ? 2 : 0) + nome + (precoProximo ? 0.3 : 0);
    return { id: p.id, foto_bate: foto, nome, preco_proximo: precoProximo, nota: Math.round(nota * 100) / 100 };
  });
  return lista.filter((c) => c.foto_bate || c.nome >= 0.2).sort((a, b) => b.nota - a.nota).slice(0, limite);
}
