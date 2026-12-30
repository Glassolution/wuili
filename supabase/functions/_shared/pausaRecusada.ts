// O Mercado Livre recusou pausar um anúncio sem estoque. Olha o anúncio de verdade e
// decide: já saiu do ar (acerta o status), dá para zerar a quantidade (também tira do
// ar) ou só o vendedor consegue pausar (a Velo registra o motivo e avisa).

export type LeituraDoAnuncio = { http: number; status?: string | null; variacoes?: Array<string | number> };
export type Decisao = { tipo: "acertar_status"; status: string } | { tipo: "zerar"; corpo: Record<string, unknown> } | { tipo: "avisar" };

export function decidirPausaRecusada(l: LeituraDoAnuncio): Decisao {
  if (l.http === 404) return { tipo: "acertar_status", status: "closed" };
  if (l.http !== 200 || !l.status) return { tipo: "avisar" };
  if (l.status !== "active") return { tipo: "acertar_status", status: l.status };
  return {
    tipo: "zerar",
    corpo: l.variacoes?.length ? { variations: l.variacoes.map((id) => ({ id, available_quantity: 0 })) } : { available_quantity: 0 },
  };
}
