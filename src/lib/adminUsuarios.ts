/* Contas da tela de Usuários do admin (testadas em adminUsuarios.test.ts). */

/** Números de página: até 7 mostra todos; depois, as pontas e as vizinhas. */
export const paginasVisiveis = (pagina: number, total: number): Array<number | "…"> => {
  const faixa = (de: number, ate: number) => Array.from({ length: ate - de + 1 }, (_, i) => de + i);
  if (total <= 7) return faixa(1, total);
  if (pagina <= 4) return [...faixa(1, 5), "…", total];
  if (pagina >= total - 3) return [1, "…", ...faixa(total - 4, total)];
  return [1, "…", ...faixa(pagina - 1, pagina + 1), "…", total];
};

export type LinhaDaPlanilha = { nome: string; email: string; acesso: string; ultimoAcesso: string; cadastro: string };

/** Nome e e-mail vêm do usuário: um texto começado por = + - @ viraria fórmula no Excel. */
const celula = (valor: string) => {
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return `"${seguro.replace(/"/g, '""')}"`;
};

/** CSV que o Excel em português abre certo: BOM, ponto e vírgula e aspas. */
export const montarCsvDeUsuarios = (linhas: LinhaDaPlanilha[]) =>
  "\uFEFF" +
  [
    ["Nome", "E-mail", "Acesso", "Último acesso", "Cadastro"],
    ...linhas.map((l) => [l.nome, l.email, l.acesso, l.ultimoAcesso, l.cadastro]),
  ]
    .map((linha) => linha.map(celula).join(";"))
    .join("\r\n");
