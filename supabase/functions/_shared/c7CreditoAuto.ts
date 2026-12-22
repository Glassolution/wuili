// "C7 creditou" automático (22/12/2026): escolhe os créditos "a entrar" que fecham exato
// com o dinheiro que apareceu na carteira da C7. Regra conservadora: um único crédito de
// mesmo valor, ou todos os candidatos juntos. Dois de mesmo valor, ou soma que não fecha →
// nada (fica para o admin). Testado em c7CreditoAuto.test.ts.
export function escolherCreditos<T extends { valor: number }>(sobra: number, candidatos: T[]): T[] {
  const cent = (v: number) => Math.round(v * 100);
  const alvo = cent(sobra);
  if (alvo <= 0 || candidatos.length === 0) return [];
  const iguais = candidatos.filter((k) => cent(k.valor) === alvo);
  if (iguais.length === 1) return iguais;
  if (iguais.length > 1) return [];
  return cent(candidatos.reduce((a, k) => a + k.valor, 0)) === alvo ? candidatos : [];
}
