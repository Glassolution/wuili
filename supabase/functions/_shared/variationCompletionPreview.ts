import {
  getVariationAttributes,
  matchVariationAttribute,
  type CategoryAttrDef,
} from "./ml-variations.ts";
import type { OpcaoDaFornecedora } from "./supplierOptions.ts";

export type ExistingVariation = {
  id?: string | number | null;
  price?: number | null;
  available_quantity?: number | null;
  sold_quantity?: number | null;
  attribute_combinations?: Array<{
    id?: string | null;
    value_id?: string | null;
    value_name?: string | null;
  }> | null;
};

export type OptionPreview = {
  chave: string;
  nome: string;
  valor: string;
  custo: number;
  preco_sugerido: number;
  estoque: number | null;
  status: "publicada" | "faltando" | "sem_estoque" | "revisao_manual";
  categoria_aceita_variacao: boolean;
  atributos_categoria: string[];
  variacao_id: string | null;
  preco_atual: number | null;
  preco_divergente: boolean;
};

export type CompletionPreview = {
  status: string;
  opcoes: OptionPreview[];
  variacoes_nao_reconhecidas: Array<{ id: string; valores: string[]; preco: number | null }>;
  totais: {
    opcoes_fornecedora: number;
    opcoes_elegiveis: number;
    publicadas: number;
    faltando: number;
    sem_estoque: number;
    revisao_manual: number;
    precos_divergentes: number;
    nao_reconhecidas: number;
  };
};

const norm = (value: unknown) =>
  String(value ?? "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const money = (value: number) => Math.round(value * 100) / 100;
const hasStock = (option: { estoque: number | null }) => option.estoque === null || option.estoque > 0;

/** Regra permanente da Velo: preço sugerido de toda opção = seu custo × 2. */
export function suggestedOptionPrice(cost: number): number {
  return money(Math.max(0, Number(cost) || 0) * 2);
}

function variationKey(variation: ExistingVariation, index: number): string {
  return String(variation.id ?? `indice_${index}`);
}

function variationValues(variation: ExistingVariation): string[] {
  return (variation.attribute_combinations ?? [])
    .map((attribute) => String(attribute.value_name ?? "").trim())
    .filter(Boolean);
}

function candidateAttributeIds(
  option: OpcaoDaFornecedora,
  allOptions: OpcaoDaFornecedora[],
  variationAttrs: CategoryAttrDef[],
): string[] {
  const direct = matchVariationAttribute(option.nome, variationAttrs);
  if (direct?.id) return [String(direct.id).toUpperCase()];

  const values = allOptions
    .filter((candidate) => norm(candidate.nome) === norm(option.nome))
    .map((candidate) => norm(candidate.valor));
  const ids = new Set<string>();
  const add = (id: unknown) => {
    const clean = String(id ?? "").toUpperCase();
    if (clean) ids.add(clean);
  };

  // Alguns fornecedores chamam voltagem de "Tipo"; os valores comprovam o eixo.
  if (values.length > 0 && values.every((value) => /^\d+(?:[.,]\d+)?\s*(?:v|volt|volts)$/.test(value))) {
    variationAttrs.filter((attribute) => String(attribute.id ?? "").toUpperCase() === "VOLTAGE")
      .forEach((attribute) => add(attribute.id));
  }

  const name = norm(option.nome);
  if (["cor", "cores", "color", "colour", "cor principal"].includes(name)) {
    variationAttrs.filter((attribute) => {
      const id = String(attribute.id ?? "").toUpperCase();
      return id === "COLOR" || id.endsWith("_COLOR") || norm(attribute.name).startsWith("cor");
    }).forEach((attribute) => add(attribute.id));
  } else if (name === "tipo") {
    variationAttrs.filter((attribute) => String(attribute.id ?? "").toUpperCase() === "MODEL")
      .forEach((attribute) => add(attribute.id));
  }
  return [...ids];
}

/**
 * Compara as opções reais da fornecedora com as variações que o ML devolveu.
 * Não monta combinações novas nem decide escrita: ambiguidade fica para revisão.
 */
export function buildVariationCompletionPreview(params: {
  options: OpcaoDaFornecedora[];
  existingVariations: ExistingVariation[];
  categoryAttrs: CategoryAttrDef[];
  itemStatus: string;
  soldQuantity: number;
  hasFamilyName?: boolean;
}): CompletionPreview {
  const variationAttrs = getVariationAttributes(params.categoryAttrs);
  const existing = params.existingVariations ?? [];
  const matches = params.options.map((option) => {
    const attributeIds = candidateAttributeIds(option, params.options, variationAttrs);
    const acceptedIds = new Set(attributeIds);
    const found = existing.flatMap((variation, index) => {
      const combinations = variation.attribute_combinations ?? [];
      const hit = combinations.some((combination) => {
        if (norm(combination.value_name) !== norm(option.valor)) return false;
        return acceptedIds.size === 0 || acceptedIds.has(String(combination.id ?? "").toUpperCase());
      });
      return hit ? [{ variation, key: variationKey(variation, index) }] : [];
    });
    return { option, attributeIds, found };
  });

  const keyOwners = new Map<string, number[]>();
  matches.forEach((match, optionIndex) => {
    match.found.forEach(({ key }) => {
      const owners = keyOwners.get(key) ?? [];
      owners.push(optionIndex);
      keyOwners.set(key, owners);
    });
  });

  const recognizedKeys = new Set<string>();
  const opcoes: OptionPreview[] = matches.map(({ option, attributeIds, found }, optionIndex) => {
    const unique = found.length === 1 && keyOwners.get(found[0].key)?.length === 1;
    const ambiguous = found.length > 0 && !unique;
    if (unique) recognizedKeys.add(found[0].key);
    if (ambiguous) found.forEach(({ key }) => recognizedKeys.add(key));

    const current = unique ? found[0].variation : null;
    const currentPrice = current && Number.isFinite(Number(current.price)) ? Number(current.price) : null;
    const suggested = suggestedOptionPrice(option.custo);
    const status = !hasStock(option)
      ? "sem_estoque"
      : ambiguous
      ? "revisao_manual"
      : current
      ? "publicada"
      : "faltando";

    return {
      chave: option.chave,
      nome: option.nome,
      valor: option.valor,
      custo: option.custo,
      preco_sugerido: suggested,
      estoque: option.estoque,
      status,
      categoria_aceita_variacao: attributeIds.length > 0,
      atributos_categoria: attributeIds,
      variacao_id: current ? variationKey(current, existing.indexOf(current)) : null,
      preco_atual: currentPrice,
      preco_divergente: currentPrice !== null && Math.abs(currentPrice - suggested) >= 0.005,
    };
  });

  const variacoesNaoReconhecidas = existing.flatMap((variation, index) => {
    const key = variationKey(variation, index);
    if (recognizedKeys.has(key)) return [];
    return [{
      id: key,
      valores: variationValues(variation),
      preco: Number.isFinite(Number(variation.price)) ? Number(variation.price) : null,
    }];
  });

  const count = (status: OptionPreview["status"]) => opcoes.filter((option) => option.status === status).length;
  const totais = {
    opcoes_fornecedora: opcoes.length,
    opcoes_elegiveis: opcoes.filter(hasStock).length,
    publicadas: count("publicada"),
    faltando: count("faltando"),
    sem_estoque: count("sem_estoque"),
    revisao_manual: count("revisao_manual"),
    precos_divergentes: opcoes.filter((option) => option.preco_divergente).length,
    nao_reconhecidas: variacoesNaoReconhecidas.length,
  };

  let status = "completo";
  if (opcoes.length < 2) status = "sem_opcoes";
  else if (params.itemStatus !== "active") status = `ignorado_${params.itemStatus}`;
  else if (params.hasFamilyName) status = "catalogo_family_name";
  else if (totais.revisao_manual > 0) status = "revisao_manual";
  else if (totais.faltando > 0 && params.soldQuantity > 0) status = "incompleto_com_vendas";
  else if (totais.faltando > 0 && existing.length === 0) status = "incompleto_item_simples";
  else if (totais.faltando > 0) status = "incompleto";
  else if (totais.precos_divergentes > 0) status = "precos_divergentes";
  else if (totais.nao_reconhecidas > 0) status = "revisao_manual";
  else if (totais.opcoes_elegiveis === 0) status = "sem_estoque";

  return { status, opcoes, variacoes_nao_reconhecidas: variacoesNaoReconhecidas, totais };
}
