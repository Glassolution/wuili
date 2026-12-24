// "C7 creditou" automático (22/12/2026): escolhe os créditos "a entrar" que fecham exato
// com o dinheiro que apareceu na carteira da C7. Regra conservadora: um único crédito de
// mesmo valor, ou todos os candidatos juntos. Dois de mesmo valor, ou soma que não fecha →
// nada (fica para o admin). Desde a 0110 os candidatos incluem os reembolsos adiantados pelo
// colchão da Velo (voltam ao colchão), na mesma lista e com a mesma regra. Testado em c7CreditoAuto.test.ts.
export function escolherCreditos<T extends { valor: number }>(sobra: number, candidatos: T[]): T[] {
  const cent = (v: number) => Math.round(v * 100);
  const alvo = cent(sobra);
  if (alvo <= 0 || candidatos.length === 0) return [];
  const iguais = candidatos.filter((k) => cent(k.valor) === alvo);
  if (iguais.length === 1) return iguais;
  if (iguais.length > 1) return [];
  return cent(candidatos.reduce((a, k) => a + k.valor, 0)) === alvo ? candidatos : [];
}

/**
 * Créditos "a entrar" que podem fechar com o dinheiro novo na carteira: os de pedido que a
 * C7 cancelou/estornou/reembolsou (status da compra) e os de reembolso de venda aprovado
 * (a C7 credita sem mudar o status do pedido). Sem estes, um crédito da
 * C7 ficava sem par e travava os próximos automáticos até o admin marcar à mão (0108).
 */
export function filtrarCandidatos<T extends { compra_id: string; origem?: string | null }>(
  creditos: T[],
  statusDaCompra: Map<string, string | null>,
  semEnvio: Set<string>,
): T[] {
  return creditos.filter((k) => k.origem === "reembolso_venda" || semEnvio.has(String(statusDaCompra.get(k.compra_id) ?? "")));
}
