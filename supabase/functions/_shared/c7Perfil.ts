// Perfil dos campos da API da C7 para CRIAR produto no catálogo (preparação da
// etapa "API como fonte de produtos novos", 18/12/2026). Só leitura, sem I/O.
//
// O scraper só cria produto com título, descrição, >= 3 fotos (senão entra
// bloqueado), categoria (ou deduzida do título), marca, peso, NCM, GTIN e SKU.
// Os nomes dos campos de descrição, categoria, marca e medidas na API não estão
// documentados, então aqui se procura por padrão de nome e se mede quantos
// produtos trazem cada coisa.
import { chaveDeImagem, imagensDaApi } from "./c7Foto.ts";

type Obj = Record<string, unknown>;
const ehObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

const semHtml = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** Maior texto entre os campos cujo nome tem "descri" (descricao, descricao_curta, description…). */
export function descricaoDaApi(p: unknown): { texto: string | null; campo: string | null } {
  if (!ehObj(p)) return { texto: null, campo: null };
  let melhor: { texto: string; campo: string } | null = null;
  for (const [k, v] of Object.entries(p)) {
    if (!/descri/i.test(k) || typeof v !== "string") continue;
    const t = semHtml(v);
    if (t && (!melhor || t.length > melhor.texto.length)) melhor = { texto: t, campo: k };
  }
  return melhor ?? { texto: null, campo: null };
}

/** Nome(s) de categoria: string, objeto {nome|name} ou lista deles, em campos com "categor". */
export function categoriasDaApi(p: unknown): string[] {
  if (!ehObj(p)) return [];
  const out: string[] = [];
  const pegar = (v: unknown) => {
    if (typeof v === "string" && v.trim()) out.push(v.trim());
    else if (Array.isArray(v)) v.forEach(pegar);
    else if (ehObj(v)) pegar(v.nome ?? v.name ?? v.titulo ?? v.categoria ?? v.category);
  };
  for (const [k, v] of Object.entries(p)) if (/categor/i.test(k)) pegar(v);
  return [...new Set(out)];
}

export function marcaDaApi(p: unknown): string | null {
  if (!ehObj(p)) return null;
  for (const [k, v] of Object.entries(p)) {
    if (!/marca|brand/i.test(k)) continue;
    if (typeof v === "string" && v.trim()) return v.trim();
    if (ehObj(v)) {
      const n = v.nome ?? v.name;
      if (typeof n === "string" && n.trim()) return n.trim();
    }
    if (Array.isArray(v) && v.length > 0) {
      const primeiro = v[0];
      if (typeof primeiro === "string" && primeiro.trim()) return primeiro.trim();
      if (ehObj(primeiro) && typeof (primeiro.nome ?? primeiro.name) === "string") return String(primeiro.nome ?? primeiro.name).trim();
    }
  }
  return null;
}

/** Peso e medidas: procura em "dimensoes" (ou parecido) e no próprio produto. */
export function medidasDaApi(p: unknown): { peso: boolean; medidas: boolean; campos: string[] } {
  if (!ehObj(p)) return { peso: false, medidas: false, campos: [] };
  const fontes: Obj[] = [p];
  for (const [k, v] of Object.entries(p)) if (/dimens|medida|embalag/i.test(k) && ehObj(v)) fontes.push(v);
  const campos = new Set<string>();
  let peso = false;
  let medidas = 0;
  for (const f of fontes) {
    for (const [k, v] of Object.entries(f)) {
      const n = typeof v === "number" ? v : Number(v);
      if (!Number.isFinite(n) || n <= 0) continue;
      if (/peso|weight/i.test(k)) { peso = true; campos.add(k); }
      if (/altura|largura|comprimento|profundidade|height|width|length|depth/i.test(k)) { medidas++; campos.add(k); }
    }
  }
  return { peso, medidas: medidas >= 3, campos: [...campos].sort() };
}

const mediana = (v: number[]) => {
  if (v.length === 0) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

/** Fotos distintas pelo nome do arquivo (mesma régua do "pelo menos 3 fotos" do scraper). */
function fotosDistintas(urls: string[]): number {
  return new Set(urls.map((u) => chaveDeImagem(u) ?? u)).size;
}

export function perfilParaCriar(produtos: unknown[], todos: unknown[]) {
  const camposTopo = new Map<string, number>();
  for (const p of todos) if (ehObj(p)) for (const k of Object.keys(p)) camposTopo.set(k, (camposTopo.get(k) ?? 0) + 1);

  let com3Fotos = 0, com1Foto = 0, comDescricao = 0, comDescricaoBoa = 0, comCategoria = 0, comMarca = 0, comPeso = 0, comMedidas = 0, comNcm = 0;
  const tamanhos: number[] = [];
  const camposDescricao = new Map<string, number>();
  const camposMedidas = new Map<string, number>();
  const categorias = new Map<string, number>();
  for (const p of produtos) {
    const fotos = fotosDistintas(imagensDaApi(p).urls);
    if (fotos >= 1) com1Foto++;
    if (fotos >= 3) com3Fotos++;
    const d = descricaoDaApi(p);
    if (d.texto) {
      comDescricao++;
      tamanhos.push(d.texto.length);
      if (d.texto.length >= 100) comDescricaoBoa++;
      camposDescricao.set(d.campo!, (camposDescricao.get(d.campo!) ?? 0) + 1);
    }
    const cats = categoriasDaApi(p);
    if (cats.length > 0) {
      comCategoria++;
      categorias.set(cats[0], (categorias.get(cats[0]) ?? 0) + 1);
    }
    if (marcaDaApi(p)) comMarca++;
    const m = medidasDaApi(p);
    if (m.peso) comPeso++;
    if (m.medidas) comMedidas++;
    for (const c of m.campos) camposMedidas.set(c, (camposMedidas.get(c) ?? 0) + 1);
    if (ehObj(p) && String(p.ncm ?? "").replace(/\D/g, "").length === 8) comNcm++;
  }
  const topo = (m: Map<string, number>, n = 15) => Object.fromEntries([...m].sort((a, b) => b[1] - a[1]).slice(0, n));
  return {
    avaliados: produtos.length,
    campos_do_produto_na_api: topo(camposTopo, 40),
    fotos: { com_3_ou_mais: com3Fotos, com_pelo_menos_1: com1Foto, sem_foto: produtos.length - com1Foto },
    descricao: {
      com_descricao: comDescricao,
      com_100_caracteres_ou_mais: comDescricaoBoa,
      mediana_caracteres: mediana(tamanhos),
      campos: topo(camposDescricao),
    },
    categoria: { com_categoria: comCategoria, mais_comuns: topo(categorias, 10) },
    marca: { com_marca: comMarca },
    peso_e_medidas: { com_peso: comPeso, com_3_medidas: comMedidas, campos: topo(camposMedidas) },
    ncm: { com_ncm_8_digitos: comNcm },
    exemplos: produtos.slice(0, 3).map((p) => {
      const o = ehObj(p) ? p : {};
      const d = descricaoDaApi(p);
      return {
        id: o.id ?? null,
        nome: o.nome ?? null,
        fotos: fotosDistintas(imagensDaApi(p).urls),
        primeira_foto: imagensDaApi(p).urls[0] ?? null,
        descricao_inicio: d.texto ? d.texto.slice(0, 160) : null,
        categorias: categoriasDaApi(p),
        marca: marcaDaApi(p),
        medidas: medidasDaApi(p),
      };
    }),
  };
}
