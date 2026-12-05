/**
 * A única exceção à conversa sem respostas prontas é a escolha das categorias
 * da loja. Botões de mensagens antigas ficam ocultos para não repetir uma
 * escolha que a conversa já deixou para trás.
 */
export const deveMostrarRespostasDeCategoria = (
  etapa: string | null | undefined,
  ehUltimaMensagem: boolean,
): boolean => (etapa === "categorias" || etapa === "modelo") && ehUltimaMensagem;
