// Limpeza das vendas de fora da Velo: segura as que têm nome parecido com o de um produto da C7. Sem I/O.
import { tokens } from "./c7Foto.ts";

export const PARECIDO_MINIMO = 0.7;

export type Candidato = { id: string; ml_order_id: string | null; titulo: string | null; sem_dados_do_item: boolean; reembolso_ml: boolean };

/**
 * Diz se um título lembra o de algum produto da C7 (mesma conta de similaridadeNome, por índice de
 * palavras: comparar cada título com o catálogo inteiro estouraria o tempo da função).
 */
export function pareceDaVelo(titulosC7: string[]): (titulo: string | null) => boolean {
  const tamanho: number[] = [];
  const indice = new Map<string, number[]>();
  titulosC7.forEach((t, n) => {
    const ts = tokens(t);
    tamanho[n] = ts.size;
    for (const p of ts) indice.set(p, [...(indice.get(p) ?? []), n]);
  });
  const vistos = new Map<string, boolean>();
  return (titulo) => {
    const t = (titulo ?? "").trim();
    let r = vistos.get(t);
    if (r === undefined) {
      const meus = tokens(t);
      const comuns = new Map<number, number>();
      for (const p of meus) for (const n of indice.get(p) ?? []) comuns.set(n, (comuns.get(n) ?? 0) + 1);
      r = [...comuns].some(([n, c]) => (2 * c) / (meus.size + tamanho[n]) >= PARECIDO_MINIMO);
      vistos.set(t, r);
    }
    return r;
  };
}

export function separarParecidas(linhas: Candidato[], parece: (t: string | null) => boolean) {
  const apagaveis: Candidato[] = [], parecidas: Candidato[] = [];
  for (const l of linhas) (parece(l.titulo) ? parecidas : apagaveis).push(l);
  return { apagaveis, parecidas };
}
