/**
 * Regras comuns da fala do Tilo.
 *
 * Os textos fixos já nascem curtos. Esta camada impede que uma resposta do
 * modelo ou um nome de produto reintroduza hífens, travessões ou uma sequência
 * de emojis na conversa.
 */
export const polirFalaDoTilo = (texto: string): string => {
  let encontrouEmoji = false;

  return String(texto ?? "")
    .replace(/^[ \t]*[-–—][ \t]+/gm, "")
    .replace(/\s+[–—]\s+/g, ": ")
    .replace(/[–—]/g, ":")
    .replace(/-/g, " ")
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, (emoji) => {
      if (encontrouEmoji) return "";
      encontrouEmoji = true;
      return emoji;
    })
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    // Markdown junta linhas simples num parágrafo. Dois espaços antes da
    // quebra preservam uma opção por linha sem usar marcador de hífen.
    .replace(/([^\n])\n(?!\n)/g, "$1  \n")
    .trim();
};

export const polirRespostaDoTilo = <T extends Record<string, unknown>>(body: T): T =>
  typeof body.message === "string"
    ? { ...body, message: polirFalaDoTilo(body.message) }
    : body;

/**
 * Versão para texto que chega aos pedaços (streaming): troca traços pelo mesmo
 * critério e guarda o estado do emoji entre os pedaços. O texto final sempre
 * passa de novo por `polirFalaDoTilo`, que fecha os espaços.
 */
export const criarPolidorIncremental = () => {
  let encontrouEmoji = false;
  return (pedaco: string): string =>
    String(pedaco ?? "")
      .replace(/[–—]/g, ":")
      .replace(/-/g, " ")
      .replace(/\p{Extended_Pictographic}\uFE0F?/gu, (emoji) => {
        if (encontrouEmoji) return "";
        encontrouEmoji = true;
        return emoji;
      });
};
