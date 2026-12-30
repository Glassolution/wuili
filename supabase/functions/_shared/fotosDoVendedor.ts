// Cada vendedor recebe uma foto principal e uma ordem próprias, sempre entre as
// fotos já aprovadas, e a mesma combinação toda vez que publicar aquele produto.
// Aqui nunca se cria foto nem se chama IA; qualquer falha devolve uma escolha válida.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { checkPrimarySize } from './ml-primary-size.ts';

export function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  // Espalha o resultado: endereços quase iguais não podem cair sempre na mesma ordem.
  hash ^= hash >>> 16; hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13; hash = Math.imul(hash, 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/** Ordem própria do vendedor: a nota de cada foto não depende das outras fotos. */
export const ordenarPara = (fotos: string[], semente: string): string[] =>
  [...fotos].sort((a, b) => stableHash(`${semente}|${b}`) - stableHash(`${semente}|${a}`) || a.localeCompare(b));

export type EntradaDasFotos = {
  /** Todas as fotos aprovadas conhecidas do produto. */
  aprovadas: string[];
  /** As que podem ser principal; a primeira é a padrão. */
  principais: string[];
  semente: string;
  /** Combinação já guardada para este vendedor. */
  guardada?: string[] | null;
  /** Principais já usadas por outros vendedores neste produto (com repetição). */
  usadas?: string[];
};

/** Decisão pura. Devolve de 3 a 6 fotos, com a principal em primeiro. */
export function escolherFotos({ aprovadas, principais, semente, guardada, usadas = [] }: EntradaDasFotos): string[] {
  const fotos = [...new Set(aprovadas)];
  const podem = [...new Set(principais)].filter(url => fotos.includes(url));
  if (podem.length === 0) return fotos.slice(0, 6);
  const principalGuardada = guardada?.[0] && podem.includes(guardada[0]) ? guardada[0] : null;
  if (principalGuardada && guardada!.length >= 3 && guardada!.every(url => fotos.includes(url))) return [...guardada!];
  const uso = (url: string) => usadas.filter(u => u === url).length;
  const principal = principalGuardada ?? ordenarPara(podem, `${semente}|capa`).sort((a, b) => uso(a) - uso(b))[0];
  const demais = ordenarPara(fotos.filter(url => url !== principal), semente);
  return [principal, ...demais].slice(0, 4 + stableHash(`${semente}|quantas`) % 3);
}

/** Lê a combinação guardada, escolhe e guarda. Nunca lança erro. */
export async function fotosDoVendedor(
  db: SupabaseClient,
  entrada: { userId: string; productKey: string; aprovadas: string[]; principais: string[]; gravar: boolean },
  medir: typeof checkPrimarySize = checkPrimarySize,
): Promise<string[]> {
  const semente = `${entrada.userId}:${entrada.productKey}`;
  const base = { aprovadas: entrada.aprovadas, semente };
  const padrao = entrada.principais.slice(0, 1);
  try {
    const [{ data: minha, error }, { data: outras }] = await Promise.all([
      db.from('publication_photo_choices').select('photos').eq('user_id', entrada.userId).eq('product_key', entrada.productKey).maybeSingle(),
      db.from('publication_photo_choices').select('main_url').eq('product_key', entrada.productKey).neq('user_id', entrada.userId).limit(1000),
    ]);
    if (error) throw new Error(error.message);
    const guardada = Array.isArray(minha?.photos) ? (minha.photos as unknown[]).filter((u): u is string => typeof u === 'string') : null;
    const usadas = (outras ?? []).map(linha => String(linha.main_url));
    let principais = entrada.principais;
    let fotos = escolherFotos({ ...base, principais, guardada, usadas });
    // Principal diferente da padrão: confere o tamanho mínimo antes de usar.
    while (fotos[0] !== padrao[0] && fotos[0] !== guardada?.[0] && await medir(fotos[0]) !== 'eligible') {
      principais = principais.filter(url => url !== fotos[0]);
      fotos = escolherFotos({ ...base, principais, guardada, usadas });
    }
    if (entrada.gravar && JSON.stringify(fotos) !== JSON.stringify(guardada)) {
      const { error: erroGravar } = await db.from('publication_photo_choices').upsert({
        user_id: entrada.userId, product_key: entrada.productKey, photos: fotos, main_url: fotos[0], updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id,product_key' });
      if (erroGravar) console.warn('[fotos-do-vendedor] combinação não guardada:', erroGravar.message);
    }
    return fotos;
  } catch (e) {
    console.warn('[fotos-do-vendedor] usando a principal padrão:', String(e));
    return escolherFotos({ ...base, principais: padrao });
  }
}
