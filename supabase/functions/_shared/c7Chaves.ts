// Chaves da API da C7 em rodízio só para as recargas PIX (21/12/2026).
// Testado em c7Chaves.test.ts (vitest).
//
// A C7 deixa no máximo 5 PIX de recarga pendentes por chave, cada um válido por 1 h.
// Com uma chave só, 5 PIX abandonados travariam os depósitos de todos os vendedores.
// Vagas: 1 = chave principal (C7_API_KEY, webhook C7_WEBHOOK_SECRET); 2 a 10 =
// C7_API_KEY_RECARGA_<n> com o segredo do webhook dela em C7_WEBHOOK_SECRET_RECARGA_<n>
// (a C7 manda o aviso da recarga para a URL de webhook da chave que criou o PIX,
// assinado com o segredo dessa chave). As extras vão primeiro; a principal (que também
// faz catálogo e pedidos) só entra quando as extras estão cheias.
// A recarga guarda a vaga (c7_recargas.chave_n) e é consultada sempre com a mesma chave.
// Nunca logar chave nem segredo: só o NOME do secret.

export const MAX_PENDENTES_POR_CHAVE = 5;
/** O PIX da C7 vale 1 h; folga de 5 min para a C7 já ter expirado do lado dela. */
export const VALIDADE_PIX_MS = 65 * 60_000;
export const VAGAS_EXTRAS = [2, 3, 4, 5, 6, 7, 8, 9, 10];

export const nomeDaChave = (n: number) => (n === 1 ? "C7_API_KEY" : `C7_API_KEY_RECARGA_${n}`);
export const nomeDoSegredo = (n: number) => (n === 1 ? "C7_WEBHOOK_SECRET" : `C7_WEBHOOK_SECRET_RECARGA_${n}`);

export type LerVar = (nome: string) => string | null;

export const lerVar: LerVar = (nome) => {
  try {
    const v = (globalThis as { Deno?: { env: { get(n: string): string | undefined } } }).Deno?.env.get(nome)?.trim();
    return v ? v : null;
  } catch {
    return null;
  }
};

/** Vagas com chave cadastrada, na ordem de preferência para recarga: extras, depois a principal. */
export function vagasDeRecarga(ler: LerVar = lerVar): number[] {
  const extras = VAGAS_EXTRAS.filter((n) => ler(nomeDaChave(n)));
  return ler(nomeDaChave(1)) ? [...extras, 1] : extras;
}

/**
 * Ordem para tentar gerar o PIX: só vagas com menos de 5 abertos; extras antes da
 * principal; entre as extras, a mais vazia primeiro (empate: a de número menor).
 */
export function ordemDasVagas(vagas: number[], abertos: Record<number, number>): number[] {
  const livres = vagas.filter((n) => (abertos[n] ?? 0) < MAX_PENDENTES_POR_CHAVE);
  const peso = (n: number) => (n === 1 ? 1 : 0);
  return livres.sort((a, b) => peso(a) - peso(b) || (abertos[a] ?? 0) - (abertos[b] ?? 0) || a - b);
}

/** Segredos de webhook de todas as vagas com chave (a assinatura vale se bater com qualquer um). */
export function segredosDoWebhook(ler: LerVar = lerVar): string[] {
  const vagas = [1, ...VAGAS_EXTRAS].filter((n) => n === 1 || ler(nomeDaChave(n)));
  return vagas.map((n) => ler(nomeDoSegredo(n))).filter((s): s is string => !!s);
}

/** Chave extra sem o segredo do webhook: a recarga só cai pela consulta (mais lenta). Para o admin. */
export function vagasSemSegredo(ler: LerVar = lerVar): number[] {
  return VAGAS_EXTRAS.filter((n) => ler(nomeDaChave(n)) && !ler(nomeDoSegredo(n)));
}

/** "A C7 já tem 5 PIX abertos nesta chave" (o texto exato não é documentado: confere código e texto). */
export const ehLimiteDePendentes = (status: number, erro: { codigo?: string; mensagem?: string }) =>
  status === 429 || erro.codigo === "limite_excedido" || /pendente/i.test(erro.mensagem ?? "");
