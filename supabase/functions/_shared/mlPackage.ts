// Peso e medidas da embalagem — regra única usada tanto na publicação
// (ml-publish) quanto na correção em massa dos anúncios já no ar
// (ml-fix-dimensions). Sem estes dados o Mercado Livre aplica a tabela de
// "pacote grande" e o frete fica absurdo.

export type PesoMedidas = {
  weightGrams: number;
  dimsCm: [number, number, number];
  /** "AxBxC,cm" — só para leitura humana e anúncios antigos; o ML não tem mais SELLER_PACKAGE_DIMENSIONS */
  dimsValName: string;
  /** "AxBxC,gramas" — formato de shipping.dimensions */
  shippingDimensions: string;
  weightValName: string;
  estimado: boolean;
};

const PESO_POR_CATEGORIA: Array<[RegExp, number]> = [
  [/beleza|cosm|maquiag|cabelo/, 0.2],
  [/moda|roupa|vestu|calc|acess/, 0.3],
  [/bebê|beb[eê]|crian/, 0.4],
  [/eletr[oô]n|gadget|fone|celular/, 0.5],
  [/pet/, 0.5],
  [/organiza|utilid/, 0.6],
  [/esport|lazer|fitness/, 0.8],
  [/casa|jardim|cozinh/, 0.8],
];

export function pesoPorCategoria(categoria: string | null | undefined): number {
  const cat = (categoria ?? "").toString().toLowerCase();
  const match = PESO_POR_CATEGORIA.find(([re]) => re.test(cat));
  return match ? match[1] : 0.4;
}

export function medidasPorPeso(rawWeightKg: number): [number, number, number] {
  if (rawWeightKg <= 0.3) return [20, 15, 5];
  if (rawWeightKg <= 1) return [25, 20, 10];
  if (rawWeightKg <= 3) return [35, 25, 15];
  if (rawWeightKg <= 6) return [40, 30, 20];
  return [50, 40, 30];
}

export function montarPesoMedidas(
  rawWeightKg: number | null | undefined,
  categoria?: string | null,
): PesoMedidas {
  const estimado = !(typeof rawWeightKg === "number" && rawWeightKg > 0);
  const peso = estimado ? pesoPorCategoria(categoria) : (rawWeightKg as number);
  const weightGrams = Math.max(50, Math.round(peso * 1000));
  const dimsCm = medidasPorPeso(peso);
  return {
    weightGrams,
    dimsCm,
    dimsValName: `${dimsCm[0]}x${dimsCm[1]}x${dimsCm[2]},cm`,
    shippingDimensions: `${dimsCm[0]}x${dimsCm[1]}x${dimsCm[2]},${weightGrams}`,
    weightValName: `${weightGrams} g`,
    estimado,
  };
}

export type AtributoML = { id: string; value_id?: string; value_name?: string };

export const IDS_EMBALAGEM = [
  "SELLER_PACKAGE_HEIGHT",
  "SELLER_PACKAGE_WIDTH",
  "SELLER_PACKAGE_LENGTH",
  "SELLER_PACKAGE_WEIGHT",
] as const;

/**
 * Os quatro atributos de embalagem que o ML pede, em cm e gramas inteiras.
 * A ficha das categorias usa valor com unidade ("20 cm"); a documentação também
 * fala em número puro ("20"), por isso as duas formas.
 */
export function atributosDaEmbalagem(pacote: PesoMedidas, comUnidade = true): AtributoML[] {
  const [comprimento, largura, altura] = pacote.dimsCm;
  const cm = comUnidade ? " cm" : "";
  return [
    { id: "SELLER_PACKAGE_HEIGHT", value_name: `${altura}${cm}` },
    { id: "SELLER_PACKAGE_WIDTH", value_name: `${largura}${cm}` },
    { id: "SELLER_PACKAGE_LENGTH", value_name: `${comprimento}${cm}` },
    { id: "SELLER_PACKAGE_WEIGHT", value_name: `${pacote.weightGrams}${comUnidade ? " g" : ""}` },
  ];
}

export const semEmbalagem = <T extends { id?: unknown }>(attrs: T[]): T[] =>
  attrs.filter((a) => !String(a?.id ?? "").toUpperCase().startsWith("SELLER_PACKAGE_"));

/**
 * Formatos para tentar, em ordem, quando o ML recusa a embalagem. Todos vão no
 * item (nunca na variação). O último não manda atributo nenhum: o anúncio ainda
 * leva shipping.dimensions, então a recusa das medidas não impede publicar.
 */
export function tentativasDeEmbalagem(pacote: PesoMedidas, tinhaNaVariacao: boolean): AtributoML[][] {
  return [
    ...(tinhaNaVariacao ? [atributosDaEmbalagem(pacote)] : []),
    atributosDaEmbalagem(pacote, false),
    [],
  ];
}

type ItemML = {
  shipping?: { dimensions?: string | null } | null;
  attributes?: Array<{ id?: string; value_name?: string | null }> | null;
};

/** Um anúncio só é considerado OK quando tem medidas E peso gravados no ML. */
export function anuncioTemMedidas(item: ItemML | null | undefined): boolean {
  const dims = item?.shipping?.dimensions;
  const attrs = item?.attributes ?? [];
  const get = (id: string) =>
    attrs.find((a) => String(a?.id ?? "").toUpperCase() === id)?.value_name ?? null;
  const attrDims = get("SELLER_PACKAGE_DIMENSIONS");
  const attrPeso = get("SELLER_PACKAGE_WEIGHT");
  // O ML normaliza as medidas em atributos separados (altura/largura/comprimento).
  const temTrio = ["SELLER_PACKAGE_HEIGHT", "SELLER_PACKAGE_WIDTH", "SELLER_PACKAGE_LENGTH"]
    .every((id) => {
      const v = get(id);
      return typeof v === "string" && /\d/.test(v);
    });
  const temDims = Boolean(
    temTrio ||
      (typeof dims === "string" && /\d+x\d+x\d+/.test(dims)) ||
      (typeof attrDims === "string" && /\d+x\d+x\d+/.test(attrDims)),
  );
  const temPeso = Boolean(
    (typeof dims === "string" && /,\s*\d+/.test(dims)) ||
      (typeof attrPeso === "string" && /\d/.test(attrPeso)),
  );
  return temDims && temPeso;
}

export type ResultadoGarantia = {
  ok: boolean;
  jaEstavaOk: boolean;
  corrigido: boolean;
  antes: string | null;
  depois: string | null;
  erro?: string;
};

/**
 * Lê o anúncio no ML; se estiver sem peso/medidas, envia a correção e lê de
 * novo para confirmar. Só faz GET e PUT dos campos de embalagem — não toca em
 * preço, título, fotos ou estoque.
 */
export async function garantirMedidasNoAnuncio(
  accessToken: string,
  itemId: string,
  pacote: PesoMedidas,
): Promise<ResultadoGarantia> {
  const ler = async (): Promise<ItemML | null> => {
    const res = await fetch(
      `https://api.mercadolibre.com/items/${itemId}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) {
      console.log(`[mlPackage] GET ${itemId} falhou: ${res.status}`);
      return null;
    }
    return (await res.json()) as ItemML;
  };

  const antesItem = await ler();
  if (!antesItem) {
    return { ok: false, jaEstavaOk: false, corrigido: false, antes: null, depois: null, erro: "não foi possível ler o anúncio no Mercado Livre" };
  }
  const antes = antesItem.shipping?.dimensions ?? null;
  if (anuncioTemMedidas(antesItem)) {
    return { ok: true, jaEstavaOk: true, corrigido: false, antes, depois: antes };
  }

  // Auto-correção: tentamos os formatos aceitos pelo ML, um após o outro, até
  // o anúncio ficar com peso/medidas. Nada disso depende de ação do usuário.
  const tentativas: Array<Record<string, unknown>> = [
    // 1) atributos separados (caminho suportado em anúncio ativo)
    {
      attributes: [
        { id: "SELLER_PACKAGE_WEIGHT", value_name: pacote.weightValName },
        { id: "SELLER_PACKAGE_LENGTH", value_name: `${pacote.dimsCm[0]} cm` },
        { id: "SELLER_PACKAGE_WIDTH", value_name: `${pacote.dimsCm[1]} cm` },
        { id: "SELLER_PACKAGE_HEIGHT", value_name: `${pacote.dimsCm[2]} cm` },
      ],
    },
    // 2) mesmos atributos sem a unidade no texto
    {
      attributes: [
        { id: "SELLER_PACKAGE_WEIGHT", value_name: `${pacote.weightGrams}` },
        { id: "SELLER_PACKAGE_LENGTH", value_name: `${pacote.dimsCm[0]}` },
        { id: "SELLER_PACKAGE_WIDTH", value_name: `${pacote.dimsCm[1]}` },
        { id: "SELLER_PACKAGE_HEIGHT", value_name: `${pacote.dimsCm[2]}` },
      ],
    },
    // 3) atributo combinado de dimensões + peso
    {
      attributes: [
        { id: "SELLER_PACKAGE_DIMENSIONS", value_name: pacote.dimsValName },
        { id: "SELLER_PACKAGE_WEIGHT", value_name: pacote.weightValName },
      ],
    },
    // 4) shipping.dimensions (funciona em parte dos anúncios)
    { shipping: { dimensions: pacote.shippingDimensions } },
  ];

  let ultimoErro: string | null = null;
  for (let i = 0; i < tentativas.length; i++) {
    const put = await fetch(`https://api.mercadolibre.com/items/${itemId}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(tentativas[i]),
    });
    if (!put.ok) {
      const erro = await put.text().catch(() => "");
      ultimoErro = `Mercado Livre recusou a atualização das medidas (${put.status}) ${erro.slice(0, 200)}`;
      console.log(`[mlPackage] ${itemId} tentativa ${i + 1} falhou: ${ultimoErro}`);
      continue;
    }
    const depoisItem = await ler();
    if (anuncioTemMedidas(depoisItem)) {
      return {
        ok: true,
        jaEstavaOk: false,
        corrigido: true,
        antes,
        depois: depoisItem?.shipping?.dimensions ?? pacote.shippingDimensions,
      };
    }
    ultimoErro = "o anúncio continuou sem peso/medidas após a correção";
    const attrsPacote = (depoisItem?.attributes ?? []).filter((a) =>
      String(a?.id ?? "").startsWith("SELLER_PACKAGE")
    );
    console.log(
      `[mlPackage] pos-PUT ${itemId} tentativa=${i + 1} attrs=${JSON.stringify(attrsPacote)}`,
    );
  }

  return {
    ok: false,
    jaEstavaOk: false,
    corrigido: false,
    antes,
    depois: null,
    erro: ultimoErro ?? "não foi possível gravar peso/medidas",
  };
}

/** Reativa o anúncio que pausamos sozinhos enquanto corrigíamos as medidas. */
export async function reativarAnuncio(accessToken: string, itemId: string): Promise<boolean> {
  const res = await fetch(`https://api.mercadolibre.com/items/${itemId}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ status: "active" }),
  });
  return res.ok;
}

/** Pausa o anúncio — usado quando não foi possível gravar peso/medidas. */
export async function pausarAnuncio(accessToken: string, itemId: string): Promise<boolean> {
  const res = await fetch(`https://api.mercadolibre.com/items/${itemId}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ status: "paused" }),
  });
  return res.ok;
}
