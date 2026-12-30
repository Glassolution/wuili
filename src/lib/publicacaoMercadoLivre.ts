import { supabase, supabaseAnonKey, supabaseUrl } from "@/integrations/supabase/client";
import {
  marcasInventadas,
  organizarMarcaNoTitulo,
  podeSerMarcaDoProduto,
  REGRA_MARCA_NO_TITULO,
} from "../../supabase/functions/_shared/tituloMarca";

/**
 * Núcleo da publicação no Mercado Livre.
 *
 * Vive aqui, e não dentro do modal do catálogo, porque agora existem dois
 * lugares que publicam: o modal de sempre e o Tilo, que conduz a publicação
 * dentro da própria conversa. Inferência de marca, montagem de atributos e a
 * chamada da `ml-publish` precisam ser as mesmas nos dois — um anúncio publicado
 * pelo chat não pode sair diferente do publicado pelo catálogo.
 */

export type ProdutoDoCatalogo = {
  id: string;
  title: string;
  description: string | null;
  // O catálogo grava `images`, `variants` e `ml_attributes` como json solto; o
  // formato varia por fornecedor e é normalizado na hora do uso.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  images: any;
  cost_price: number;
  suggested_price: number;
  margin_percent: number;
  category: string | null;
  source: string;
  original_url?: string;
  stock_quantity?: number | null;
  external_id?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  variants?: any;
  brand?: string | null;
  model?: string | null;
  supplier_name?: string | null;
  weight?: number | null;
  product_url?: string | null;
};

export { REGRA_MARCA_NO_TITULO };

/** Teto de caracteres do título de anúncio no Mercado Livre. */
export const MAX_TITULO_ML = 60;

const normalizeText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const KNOWN_BRANDS: Array<{ label: string; patterns: string[] }> = [
  { label: "Panini", patterns: ["panini"] },
  { label: "X-Cell", patterns: ["x-cell", "x cell", "xcell"] },
  { label: "Laikou", patterns: ["laikou"] },
  { label: "Hegai", patterns: ["hegai"] },
  { label: "Vortita", patterns: ["vortita"] },
  { label: "Queen Oil", patterns: ["queen oil", "queenoil"] },
  { label: "OleAura", patterns: ["oleaura", "ole aura"] },
  { label: "Samsung", patterns: ["samsung"] },
  { label: "Apple", patterns: ["apple", "iphone", "ipad", "macbook"] },
  { label: "Xiaomi", patterns: ["xiaomi", "redmi", "poco"] },
  { label: "Motorola", patterns: ["motorola", "moto g", "moto e"] },
  { label: "LG", patterns: ["lg"] },
  { label: "Philips", patterns: ["philips"] },
  { label: "Mondial", patterns: ["mondial"] },
  { label: "Britânia", patterns: ["britania"] },
  { label: "Philco", patterns: ["philco"] },
  { label: "Cadence", patterns: ["cadence"] },
  { label: "Oster", patterns: ["oster"] },
  { label: "Arno", patterns: ["arno"] },
  { label: "Tramontina", patterns: ["tramontina"] },
  { label: "Stanley", patterns: ["stanley"] },
  { label: "JBL", patterns: ["jbl"] },
  { label: "Sony", patterns: ["sony"] },
  { label: "Intelbras", patterns: ["intelbras"] },
  { label: "Multilaser", patterns: ["multilaser"] },
  { label: "Positivo", patterns: ["positivo"] },
  { label: "Logitech", patterns: ["logitech"] },
  { label: "Baseus", patterns: ["baseus"] },
  { label: "Ugreen", patterns: ["ugreen"] },
  { label: "Anker", patterns: ["anker"] },
  { label: "Lenovo", patterns: ["lenovo"] },
  { label: "Dell", patterns: ["dell"] },
  { label: "HP", patterns: ["hp"] },
  { label: "Canon", patterns: ["canon"] },
  { label: "Epson", patterns: ["epson"] },
  { label: "Elgin", patterns: ["elgin"] },
  { label: "WAP", patterns: ["wap"] },
  { label: "Karcher", patterns: ["karcher", "kärcher"] },
  { label: "Black+Decker", patterns: ["black+decker", "black decker", "black-decker"] },
  { label: "Fisher-Price", patterns: ["fisher-price", "fisher price"] },
  { label: "Hot Wheels", patterns: ["hot wheels"] },
  { label: "Barbie", patterns: ["barbie"] },
  { label: "Lego", patterns: ["lego"] },
  { label: "Hasbro", patterns: ["hasbro"] },
  { label: "Mattel", patterns: ["mattel"] },
  { label: "Nike", patterns: ["nike"] },
  { label: "Adidas", patterns: ["adidas"] },
  { label: "Puma", patterns: ["puma"] },
  { label: "Olympikus", patterns: ["olympikus"] },
  { label: "Mizuno", patterns: ["mizuno"] },
  { label: "Asics", patterns: ["asics"] },
  { label: "Havaianas", patterns: ["havaianas"] },
  { label: "Crocs", patterns: ["crocs"] },
  { label: "Nivea", patterns: ["nivea", "nívea"] },
  { label: "L'Oréal", patterns: ["loreal", "l'oreal", "l'oréal"] },
  { label: "Garnier", patterns: ["garnier"] },
  { label: "Maybelline", patterns: ["maybelline"] },
  { label: "Ruby Rose", patterns: ["ruby rose"] },
  { label: "Macrilan", patterns: ["macrilan"] },
  { label: "Vult", patterns: ["vult"] },
  { label: "Eudora", patterns: ["eudora"] },
  { label: "Natura", patterns: ["natura"] },
  { label: "O Boticário", patterns: ["o boticario", "boticario"] },
  { label: "Avon", patterns: ["avon"] },
  { label: "Pantene", patterns: ["pantene"] },
  { label: "Dove", patterns: ["dove"] },
  { label: "Oral-B", patterns: ["oral-b", "oral b"] },
  { label: "Colgate", patterns: ["colgate"] },
  { label: "Gillette", patterns: ["gillette"] },
];

export const GENERIC_BRAND = "Genérica";

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const hasBrandPattern = (haystack: string, pattern: string) => {
  const normalizedPattern = normalizeText(pattern);
  if (/^[a-z0-9]{1,3}$/.test(normalizedPattern)) {
    return new RegExp(`(^|[^a-z0-9])${escapeRegExp(normalizedPattern)}([^a-z0-9]|$)`).test(haystack);
  }
  return haystack.includes(normalizedPattern);
};

const cleanBrandCandidate = (value: string | null | undefined) => {
  const cleaned = (value ?? "")
    .replace(/\s+/g, " ")
    .replace(/^[:"'`´\-–—\s]+|[:"'`´\-–—\s]+$/g, "")
    .replace(/\b(modelo|model|produto|product)\b.*$/i, "")
    .trim();

  const normalized = normalizeText(cleaned);
  const invalid = [
    "c7drop",
    "c7 drop",
    "fornecedor",
    "fornecedor verificado",
    "sem marca",
    "nao informado",
    "não informado",
    "generico",
    "genérico",
  ];

  if (!cleaned || cleaned.length > 36 || invalid.includes(normalized)) return "";
  if (/^(maquina|descascador|caixa|kit|suporte|envelope|produto|album|figurinha)\b/i.test(cleaned)) return "";
  return cleaned;
};

const extractExplicitBrand = (value: string) => {
  const match = value.match(/\b(?:marca|brand)\s*[:\-–—]\s*([A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9&+.'’\-\s]{1,34})/i);
  return cleanBrandCandidate(match?.[1]);
};

/** Quantas vezes o custo a Velo sugere cobrar. É também o valor inicial do slider. */
export const MULTIPLICADOR_SUGERIDO = 2.5;

export const isStickerAlbumProduct = (product: ProdutoDoCatalogo | null, title: string) => {
  const haystack = normalizeText(`${title} ${product?.title ?? ""} ${product?.category ?? ""}`);
  return (
    haystack.includes("figurinha") ||
    haystack.includes("album") ||
    haystack.includes("copa do mundo") ||
    haystack.includes("fifa")
  );
};

export const inferProductBrand = (product: ProdutoDoCatalogo | null, title: string) => {
  const savedBrand = cleanBrandCandidate(product?.brand);
  if (savedBrand) return savedBrand;

  const sourceText = [
    title,
    product?.title,
    product?.description,
    product?.category,
    product?.supplier_name,
  ].filter(Boolean).join(" ");

  if (isStickerAlbumProduct(product, title)) return "Panini";

  const explicitBrand = extractExplicitBrand(sourceText);
  if (explicitBrand) return explicitBrand;

  const normalizedSource = normalizeText(sourceText);
  // Marca famosa citada só como compatibilidade ("Para iPhone") não é a marca do
  // produto: com ela na ficha, o Mercado Livre pede nota de originalidade.
  const titulos = normalizeText(`${product?.title ?? ""} ${title}`);
  const posicao = (entry: { patterns: string[] }) => {
    const onde = entry.patterns.map((p) => titulos.indexOf(normalizeText(p))).filter((i) => i >= 0);
    return onde.length ? Math.min(...onde) : Number.MAX_SAFE_INTEGER;
  };
  const knownBrand = KNOWN_BRANDS
    .filter((entry) => entry.patterns.some((pattern) => hasBrandPattern(normalizedSource, pattern)))
    .filter((entry) => podeSerMarcaDoProduto(entry.label, product?.title ?? "") || (
      !entry.patterns.some((p) => hasBrandPattern(normalizeText(product?.title ?? ""), p)) &&
      podeSerMarcaDoProduto(entry.label, title)
    ))
    .sort((a, b) => posicao(a) - posicao(b))[0];
  if (knownBrand) return knownBrand.label;

  const supplierBrand = cleanBrandCandidate(product?.supplier_name);
  if (supplierBrand) return supplierBrand;

  return GENERIC_BRAND;
};

export const inferStickerAlbumName = (product: ProdutoDoCatalogo | null, title: string) => {
  const haystack = normalizeText(`${title} ${product?.title ?? ""}`);
  if (haystack.includes("fifa") || haystack.includes("copa do mundo")) return "Copa do Mundo FIFA 2026";
  return "Álbum colecionável";
};

// ── Imagens ─────────────────────────────────────────────────────────────────

/** O catálogo grava `images` ora como array, ora como string json. */
export const listaDeImagens = (images: unknown): string[] => {
  try {
    const bruto = typeof images === "string" ? JSON.parse(images) : images;
    return Array.isArray(bruto) ? bruto.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
};

export const primeiraImagemDoProduto = (images: unknown): string | null => listaDeImagens(images)[0] ?? null;

// ── Atributos do anúncio ────────────────────────────────────────────────────

export type AtributoMl = { id: string; value_id?: string; value_name?: string };

/** "Unidade" e "Kit" têm id fixo no Mercado Livre. */
const FORMATO_DE_VENDA = {
  unit: { id: "SALE_FORMAT", value_id: "1359391", value_name: "Unidade" },
  kit: { id: "SALE_FORMAT", value_id: "1359392", value_name: "Kit" },
} as const;

export type FormatoDeVenda = keyof typeof FORMATO_DE_VENDA;

/**
 * Atributos obrigatórios do anúncio.
 *
 * Marca e modelo o Mercado Livre exige em boa parte das categorias; nome do
 * álbum e formato de venda só entram em figurinhas, onde a publicação é
 * recusada sem eles.
 */
export const montarAtributosMl = (dados: {
  marca?: string;
  modelo?: string;
  nomeDoAlbum?: string;
  formatoDeVenda?: FormatoDeVenda;
  exigeAtributosDeAlbum?: boolean;
}): AtributoMl[] => [
  ...(dados.marca?.trim() ? [{ id: "BRAND", value_name: dados.marca.trim() }] : []),
  ...(dados.modelo?.trim() ? [{ id: "MODEL", value_name: dados.modelo.trim() }] : []),
  ...(dados.exigeAtributosDeAlbum && dados.nomeDoAlbum?.trim()
    ? [{ id: "ALBUM_NAME", value_name: dados.nomeDoAlbum.trim() }]
    : []),
  ...(dados.exigeAtributosDeAlbum ? [{ ...FORMATO_DE_VENDA[dados.formatoDeVenda ?? "unit"] }] : []),
];

// ── Publicação ──────────────────────────────────────────────────────────────

/**
 * Erro de publicação com o código que a `ml-publish` devolve.
 *
 * O código importa: `ML_SELLER_CANNOT_LIST` abre o tutorial de verificação da
 * conta, e os de categoria pedem outra mensagem. Sem ele, quem chama só teria
 * um texto solto para tentar interpretar.
 */
export class ErroDePublicacao extends Error {
  codigo?: string;
  /**
   * Códigos crus que o Mercado Livre devolve quando bloqueia a conta do
   * vendedor (ex.: "address_pending", "phone_pending"). É com eles que a UI
   * monta o modal explicando exatamente o que falta preencher no cadastro.
   */
  sellerCodes?: string[];

  constructor(mensagem: string, codigo?: string, sellerCodes?: string[]) {
    super(mensagem);
    this.name = "ErroDePublicacao";
    this.codigo = codigo;
    this.sellerCodes = sellerCodes;
  }
}

export type ResultadoDaPublicacao = {
  pendente?: boolean;
  pendingId?: string;
  permalink: string;
  item_id: string;
  /** Verdadeiro quando o produto foi publicado por variação e alguma delas falhou. */
  parcial?: boolean;
  variacoesTotal?: number;
  variacoesPublicadas?: number;
  variacoesComFalha?: Array<{ valor: string | null; erro: string }>;
  mensagem?: string;
  /** Aviso pós-publicação: o ML pode ter gravado o anúncio sem Mercado Envios. */
  aviso_envio?: string;
};


export type DadosDaPublicacao = {
  produto: ProdutoDoCatalogo;
  titulo: string;
  preco: number;
  descricao: string;
  marca: string;
  modelo: string;
  atributos: AtributoMl[];
  /** Teto de 10 unidades por anúncio, igual ao modal do catálogo. */
  estoque: number;
  override?: { categoryId?: string; sizeGridId?: string };
  /**
   * Opções da fornecedora escolhidas pelo vendedor, com o preço de venda de
   * cada uma. A `ml-publish` confere tudo de novo com o catálogo no banco.
   */
  opcoes?: Array<{ chave: string; preco: number }>;
};

/**
 * Publica o anúncio chamando a Edge Function `ml-publish`.
 *
 * Usa `fetch` direto em vez de `supabase.functions.invoke` de propósito: o
 * invoke consome o corpo da resposta em status não-2xx (o Response já chega
 * drenado dentro do FunctionsHttpError), e aí o código do erro
 * (CATEGORY_REQUIRES_MANUAL, ML_SELLER_CANNOT_LIST) se perde. Com fetch, status
 * e corpo saem de uma leitura só.
 */
/**
 * Monta o corpo aceito pela função `ml-publish`. Exportado para a fila de
 * publicação pendente guardar exatamente o mesmo conteúdo que seria enviado
 * agora — assim a publicação automática não diverge da manual.
 */
export const montarCorpoDePublicacao = (dados: DadosDaPublicacao) => {
  const { produto } = dados;
  return {
    product: {
      id: produto.id,
      external_id: produto.external_id,
      cj_product_id: null,
      cj_product_url: produto.original_url ?? null,
      cj_variant_id: null,
      title: dados.titulo.trim(),
      price: dados.preco,
      cost_price: produto.cost_price ?? 0,
      description: dados.descricao || `${dados.titulo} - Produto de alta qualidade com envio rápido.`,
      images: listaDeImagens(produto.images),
      // Estoque real do catálogo (sem teto artificial de 10 unidades).
      available_quantity: Math.max(1, Math.floor(dados.estoque)),
      condition: "new",
      brand: dados.marca.trim() || null,
      model: dados.modelo.trim() || null,
      ml_attributes: dados.atributos,
      weight: typeof produto.weight === "number" ? produto.weight : null,
      product_url: produto.product_url ?? null,
      override_category_id: dados.override?.categoryId,
      size_grid_id: dados.override?.sizeGridId,
      ...(dados.opcoes && dados.opcoes.length > 0 ? { selected_options: dados.opcoes } : {}),
    },
  };
};

export const publicarNoMercadoLivre = async (dados: DadosDaPublicacao): Promise<ResultadoDaPublicacao> => {
  const { data: sessao } = await supabase.auth.getSession();
  const accessToken = sessao?.session?.access_token ?? supabaseAnonKey;
  const corpo = montarCorpoDePublicacao(dados);

  let status = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- resposta da função, formato varia por erro
  let resposta: any = null;
  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/ml-publish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(corpo),
    });
    status = res.status;
    const bruto = await res.text();
    try {
      resposta = bruto ? JSON.parse(bruto) : null;
    } catch {
      resposta = { raw: bruto };
    }
  } catch (erroDeRede) {
    throw new ErroDePublicacao(
      erroDeRede instanceof Error ? erroDeRede.message : "Erro de rede ao publicar",
      "NETWORK",
    );
  }

  if (status < 200 || status >= 300 || resposta?.error) {
    const sellerCodes = Array.isArray(resposta?.seller_codes)
      ? resposta.seller_codes.filter((c: unknown): c is string => typeof c === "string")
      : undefined;
    throw new ErroDePublicacao(
      resposta?.error || resposta?.message || "Erro ao publicar",
      resposta?.code,
      sellerCodes,
    );
  }

  if (status === 202 && resposta?.queued === true && typeof resposta?.pending_publication_id === 'string') {
    return { permalink: '', item_id: '', pendente: true, pendingId: resposta.pending_publication_id, mensagem: resposta.message };
  }

  return {
    permalink: resposta?.permalink,
    item_id: resposta?.item_id,
    aviso_envio: typeof resposta?.aviso_envio === "string" ? resposta.aviso_envio : undefined,
    ...(typeof resposta?.variations_total === "number"
      ? {
        parcial: Boolean(resposta?.partial),
        variacoesTotal: resposta.variations_total,
        variacoesPublicadas: resposta.variations_published,
        variacoesComFalha: Array.isArray(resposta?.variations_failed)
          ? resposta.variations_failed.map((f: { value?: string | null; error?: string }) => ({
            valor: f?.value ?? null,
            erro: f?.error ?? "Falha ao publicar variação",
          }))
          : [],
        mensagem: resposta?.message,
      }
      : {}),
    // Criado, mas pausado até o Mercado Livre gravar as medidas da embalagem.
    ...(typeof resposta?.aviso_medidas === "string" ? { mensagem: resposta.aviso_medidas } : {}),
  };
};

/** Mensagem de erro pronta para o usuário, a partir do código da `ml-publish`. */
export const mensagemDoErroDePublicacao = (erro: unknown): string => {
  if (erro instanceof ErroDePublicacao) {
    if (erro.codigo === "CATEGORY_REQUIRES_MANUAL" || erro.codigo === "CATEGORY_LOW_CONFIDENCE") {
      return "Não foi possível publicar este produto no Mercado Livre no momento. Tente outro produto.";
    }
    return erro.message;
  }
  return erro instanceof Error ? erro.message : "Erro inesperado ao publicar";
};

// ── Título e descrição com IA ───────────────────────────────────────────────

/** Remove cercas/aspas da resposta e mantém o teto do ML sem cortar palavra. */
export const normalizarTituloSugerido = (valor: unknown): string => {
  if (typeof valor !== "string") return "";
  const primeiraLinha = valor
    .replace(/```(?:json|text)?/gi, "")
    .split("\n")
    .map((linha) => linha.trim())
    .find(Boolean) ?? "";
  const limpo = primeiraLinha
    .replace(/^(?:título|titulo)\s*:\s*/i, "")
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (limpo.length <= MAX_TITULO_ML) return limpo;
  const corte = limpo.slice(0, MAX_TITULO_ML);
  const ultimoEspaco = corte.lastIndexOf(" ");
  return (ultimoEspaco >= 35 ? corte.slice(0, ultimoEspaco) : corte).trim();
};

const semAcento = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const palavrasDoTitulo = (texto: string) =>
  semAcento(texto).split(/[^a-z0-9]+/).filter((palavra) => palavra.length >= 3);

/**
 * A sugestão da IA só troca o título original se parecer um título inteiro do
 * mesmo produto: tamanho mínimo, termina em letra ou número e repete pelo menos
 * duas palavras do original. Resposta cortada ("/ FT-", "Fone Condução De")
 * ou recado de erro fica de fora.
 */
export const tituloSugeridoEhConfiavel = (original: string, sugestao: string): boolean => {
  const texto = sugestao.trim();
  if (texto.length < 20) return false;
  if (!/^[\p{L}\p{N}]/u.test(texto) || !/[\p{L}\p{N})]$/u.test(texto)) return false;
  const palavras = palavrasDoTitulo(texto);
  if (palavras.length < 3) return false;
  const ultima = semAcento(texto).split(/\s+/).pop() ?? "";
  if (["de", "da", "do", "das", "dos", "com", "sem", "para", "e", "em"].includes(ultima)) return false;
  const doOriginal = new Set(palavrasDoTitulo(original));
  const emComum = palavras.filter((palavra) => doOriginal.has(palavra)).length;
  return emComum >= Math.min(2, doOriginal.size);
};

/** Título que já vem no campo: o do catálogo, no teto do ML e com a marca do aparelho no fim. */
export const tituloInicialDoAnuncio = (tituloDoCatalogo: string): string =>
  organizarMarcaNoTitulo(tituloDoCatalogo.slice(0, MAX_TITULO_ML), tituloDoCatalogo);

/**
 * Sugere um título diferente sem sair dos fatos do produto. A sugestão aparece
 * no campo editável; se a IA falhar, o título original continua preenchido.
 */
export const gerarTituloVariadoComIa = async (dados: {
  titulo: string;
  categoria?: string | null;
}): Promise<string> => {
  const prompt = `Reescreva o título de um produto para o Mercado Livre com uma formulação DIFERENTE da original, mantendo exatamente o mesmo produto.

Título original: ${dados.titulo}
Categoria: ${dados.categoria || "Não informada"}

Regras:
- Português brasileiro natural, com as palavras que um comprador usaria na busca.
- Preserve marca, modelo, quantidade, cor, tamanho, voltagem e demais fatos existentes.
- ${REGRA_MARCA_NO_TITULO}
- Não invente atributos, benefícios, público, desconto, frete, prazo ou garantia.
- Não use preço, promoção, excesso de adjetivos nem palavras em caixa alta.
- Máximo de ${MAX_TITULO_ML} caracteres.
- Responda APENAS com o novo título, sem aspas, comentários ou explicação.`;

  const { data, error } = await supabase.functions.invoke("chat", {
    body: { mode: "product_title", messages: [{ role: "user", content: prompt }] },
  });
  if (error) throw new Error("Não foi possível sugerir outro título agora.");
  const titulo = normalizarTituloSugerido(data?.response || data?.choices?.[0]?.message?.content);
  if (!titulo || !tituloSugeridoEhConfiavel(dados.titulo, titulo)) {
    throw new Error("A IA não devolveu um título utilizável.");
  }
  if (marcasInventadas(titulo, dados.titulo).length > 0) {
    throw new Error("A IA citou uma marca que não é do produto.");
  }
  // O prompt pede, mas quem garante a marca do aparelho no fim é o código.
  return organizarMarcaNoTitulo(titulo, dados.titulo);
};

/**
 * Descrição de anúncio escrita pela IA.
 *
 * O prompt é o mesmo do modal do catálogo, para o texto sair no mesmo padrão
 * independentemente de onde a pessoa publicou.
 */
export const gerarDescricaoComIa = async (dados: {
  titulo: string;
  categoria?: string | null;
  preco: number;
}): Promise<string> => {
  const preco = dados.preco.toFixed(2).replace(".", ",");
  const categoria = dados.categoria || "Não informada";
  const prompt = `Você é um especialista em copywriting para e-commerce brasileiro.
Gere uma descrição de produto persuasiva e completa para o Mercado Livre
com base nestas informações:

Nome: ${dados.titulo}
Categoria: ${categoria}
Preço: R$ ${preco}

A descrição deve ter:
- 4 a 6 parágrafos
- Parágrafo 1: apresentação do produto e principal benefício
- Parágrafo 2: características técnicas e diferenciais
- Parágrafo 3: para quem é indicado e situações de uso
- Parágrafo 4: garantia de qualidade e satisfação
- Parágrafo 5: call-to-action persuasivo
- Tom: confiante, vendedor e acessível
- Idioma: português brasileiro
- Não use bullet points, escreva em parágrafos corridos
- Mínimo 300 palavras

Retorne APENAS a descrição, sem introdução, sem comentários.`;

  const { data, error } = await supabase.functions.invoke("chat", {
    body: { mode: "product_description", messages: [{ role: "user", content: prompt }] },
  });

  if (error) {
    // O motivo real fica no console; o usuário recebe algo acionável.
    console.warn("[gerar-descricao] falha:", error);
    throw new Error("Erro ao gerar descrição. Tente novamente em instantes.");
  }

  const texto = data?.response || data?.choices?.[0]?.message?.content || "";
  if (typeof texto !== "string" || !texto.trim()) {
    throw new Error("Não foi possível gerar a descrição agora.");
  }
  return texto.trim();
};

