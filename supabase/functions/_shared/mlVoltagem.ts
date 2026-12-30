// Voltagem no formato da lista do Mercado Livre. "110v" não existe lá: o valor
// aceito é "127V" ("Revise o valor "110v" no campo Voltagem").

type ValorDaLista = { id?: string; name?: string };

const EQUIVALENTE: Record<string, string> = {
  '100': '127', '110': '127', '115': '127', '117': '127', '120': '127', '125': '127', '127': '127',
  '220': '220', '230': '220', '240': '220',
};

function tensoes(texto: string): string[] {
  const limpo = texto.toLowerCase().replace(',', '.').replace(/\d+(?:\.\d+)?\s*(?:hz|kw|w|ma|a)\b/g, ' ');
  if (/bivolt/.test(limpo)) return ['127', '220'];
  const numeros = (limpo.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => EQUIVALENTE[n] ?? String(Number(n)));
  return [...new Set(numeros)].sort((a, b) => Number(a) - Number(b));
}

/** Devolve o valor da lista do ML, ou null quando o texto não fala de tensão. */
export function voltagemDaLista(texto: unknown, valores: ValorDaLista[] = []): { value_id?: string; value_name: string } | null {
  const alvo = tensoes(String(texto ?? '')).join('/');
  if (!alvo) return null;
  const achado = valores.find((v) => tensoes(String(v.name ?? '')).join('/') === alvo);
  if (achado?.name) return { ...(achado.id ? { value_id: achado.id } : {}), value_name: achado.name };
  return { value_name: `${alvo}V` };
}

/**
 * Valores de uma variação de voltagem. Se duas opções virassem a mesma (110V e
 * 127V), o ML recusaria a repetição: nesse caso ficam os textos originais.
 */
export function voltagensDaVariacao(textos: string[], valores: ValorDaLista[] = []): Array<{ value_id?: string; value_name: string }> {
  const novos = textos.map((t) => voltagemDaLista(t, valores) ?? { value_name: t });
  return new Set(novos.map((v) => v.value_name)).size === textos.length ? novos : textos.map((t) => ({ value_name: t }));
}
