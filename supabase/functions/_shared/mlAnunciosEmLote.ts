// Leitor único de vários anúncios do Mercado Livre: GET /items/bulk?ids= (até 20 por chamada).
// O endereço antigo, /items?ids=, responde 410. Formatos aceitos na resposta, por item:
//   { id, status_code, body }  sem filtro de campos
//   { body } ou {}             com filtro (relato de uso real: some o id e o código)
//   { code, body }             formato antigo
// O anúncio é reconhecido só por body.id, nunca pela posição. Sem body válido = sem resposta:
// fica fora do mapa, e quem chama NÃO pode tratar como encerrado, pausado ou sem estoque.

export const MAXIMO_POR_LOTE = 20;
export type CorpoDoAnuncio = Record<string, unknown> & { id: string };
export type LeituraEmLote = { anuncios: Map<string, CorpoDoAnuncio>; falhasHttp: number[] };
type Buscar = (url: string, init?: RequestInit) => Promise<Response>;

export function lerCorpos(pedidos: string[], resposta: unknown): Map<string, CorpoDoAnuncio> {
  const validos = new Set(pedidos);
  const saida = new Map<string, CorpoDoAnuncio>();
  if (!Array.isArray(resposta)) return saida;
  for (const linha of resposta as Array<{ code?: unknown; status_code?: unknown; body?: unknown } | null>) {
    const codigo = linha?.status_code ?? linha?.code;
    if (codigo != null && Number(codigo) !== 200) continue;
    const corpo = linha?.body as CorpoDoAnuncio | null | undefined;
    if (corpo && typeof corpo === "object" && typeof corpo.id === "string" && validos.has(corpo.id)) saida.set(corpo.id, corpo);
  }
  return saida;
}

// Se o filtro de campos não trouxer nada e a leitura completa trouxer, as próximas chamadas nem tentam o filtro.
let filtroNaoFunciona = false;

/** `campos` sem prefixo (ex.: ["status"]); o id vai sempre. Sem `campos`, vem o anúncio inteiro. */
export async function lerAnunciosEmLote(o: { ids: string[]; token: string | null; campos?: string[]; buscar: Buscar; origem: string }): Promise<LeituraEmLote> {
  const ids = [...new Set(o.ids.filter(Boolean))];
  const r: LeituraEmLote = { anuncios: new Map(), falhasHttp: [] };
  const filtro = o.campos?.length ? `&attributes=${["id", ...o.campos.filter((c) => c !== "id")].map((c) => `body.${c}`).join(",")}` : "";

  const chamar = async (lote: string[], extra: string): Promise<{ http: number; corpos: Map<string, CorpoDoAnuncio> }> => {
    try {
      const res = await o.buscar(`https://api.mercadolibre.com/items/bulk?ids=${lote.join(",")}${extra}`, {
        headers: o.token ? { Authorization: `Bearer ${o.token}` } : {},
      });
      if (!res.ok) {
        const texto = (await res.text().catch(() => "")).slice(0, 200);
        console.error(`[${o.origem}] leitura em lote do ML: HTTP ${res.status} (${lote.length} anúncios) ${texto}`);
        return { http: res.status, corpos: new Map() };
      }
      return { http: 200, corpos: lerCorpos(lote, await res.json().catch(() => null)) };
    } catch (e) {
      console.error(`[${o.origem}] leitura em lote do ML: sem conexão (${lote.length} anúncios) ${(e as Error).message}`);
      return { http: 0, corpos: new Map() };
    }
  };

  for (let i = 0; i < ids.length; i += MAXIMO_POR_LOTE) {
    const lote = ids.slice(i, i + MAXIMO_POR_LOTE);
    const comFiltro = filtro !== "" && !filtroNaoFunciona;
    let l = await chamar(lote, comFiltro ? filtro : "");
    if (comFiltro && l.corpos.size === 0 && (l.http === 200 || l.http === 400)) {
      l = await chamar(lote, "");
      if (l.corpos.size > 0) {
        filtroNaoFunciona = true;
        console.warn(`[${o.origem}] o filtro de campos do ML não devolveu nada; lendo o anúncio inteiro`);
      }
    }
    if (l.http !== 200) r.falhasHttp.push(l.http);
    for (const [id, corpo] of l.corpos) r.anuncios.set(id, corpo);
  }
  return r;
}
