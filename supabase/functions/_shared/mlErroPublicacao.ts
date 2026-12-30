// Leitura das causas de recusa do Mercado Livre na publicação. Sem rede.

export type CausaML = { code?: unknown; message?: unknown; type?: unknown; attribute_id?: unknown };

/** Só o que barrou o anúncio. O ML manda avisos (type "warning") na mesma lista. */
export function causasQueBarram(cause: unknown): CausaML[] {
  const todas = (Array.isArray(cause) ? cause : []).filter((c): c is CausaML => Boolean(c) && typeof c === "object");
  const erros = todas.filter((c) => String(c.type ?? "").toLowerCase() !== "warning");
  return erros.length > 0 ? erros : todas;
}

/** O ML barrou por causa das medidas ou do peso da embalagem? */
export function barradoPelaEmbalagem(mlData: unknown): boolean {
  const cause = (mlData as { cause?: unknown } | null)?.cause;
  return causasQueBarram(cause).some((c) =>
    String(c.type ?? "").toLowerCase() !== "warning" &&
    /seller[._]package/i.test(`${c.code ?? ""} ${c.message ?? ""}`)
  );
}

export function barradoPeloPreco(mlData: unknown): boolean {
  const cause = (mlData as { cause?: unknown } | null)?.cause;
  return causasQueBarram(cause).some((c) => String(c.code ?? "").startsWith("item.price"));
}

/**
 * Atributos citados entre colchetes numa mensagem do ML, ex.:
 * "The attributes [GTIN] are required for category [MLB456045]" → ["GTIN"].
 * Id de categoria, de anúncio ou de catálogo (MLB123) não é atributo.
 */
export function atributosCitados(mensagem: string): string[] {
  const ids = new Set<string>();
  for (const [, dentro] of mensagem.matchAll(/\[([A-Z0-9_,\s]+)\]/g)) {
    for (const parte of dentro.split(",")) {
      const id = parte.trim().toUpperCase();
      if (/^[A-Z][A-Z0-9_]*$/.test(id) && !/^M[A-Z]{2}\d+$/.test(id)) ids.add(id);
    }
  }
  return [...ids];
}

/** O real só aceita 2 casas; com mais, o ML recusa o anúncio. */
export function precoEmReais(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

export const MENSAGEM_EMBALAGEM =
  "O anúncio não foi publicado: o Mercado Livre não aceitou as medidas da embalagem deste produto. Sem elas, ele cobraria frete de produto grande. A Velo já tentou os dois formatos e avisou a equipe, então tentar de novo agora não resolve. Os outros produtos podem ser publicados normalmente.";
export const MENSAGEM_PRECO =
  "O Mercado Livre não aceitou o preço deste anúncio. Confira o valor de venda e publique de novo.";
