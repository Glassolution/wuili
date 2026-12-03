/**
 * Regras comuns da fala do Tilo.
 *
 * Os textos fixos já nascem curtos. Esta camada impede que uma resposta do
 * modelo ou um nome de produto reintroduza hífens, travessões ou uma sequência
 * de emojis na conversa.
 */
export const REGRAS_DA_FALA_DO_TILO = `Escreva no máximo 3 frases curtas por resposta, com uma ideia e uma pergunta por vez. Lista só quando houver escolha, até 4 opções, uma por linha e sem marcador. Nunca use hífen ou travessão. Negrito somente na palavra que a pessoa deve escrever ou no nome de um produto. No máximo um emoji, nunca em erro ou recusa. Use linguagem simples e adapte o tom ao cadastro, à memória e ao histórico.`;

type OpcoesDaFala = { maxFrases?: number; semNegrito?: boolean };

export const polirFalaDoTilo = (texto: string, opcoes: OpcoesDaFala = {}): string => {
  let encontrouEmoji = false;

  let limpo = String(texto ?? "")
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
  // Generated agent prose uses plain text; confirmed product names can still be bold in fixed replies.
  if (opcoes.semNegrito) limpo = limpo.replace(/\*+/g, "");
  if (opcoes.maxFrases) {
    const finais = [...limpo.matchAll(/[.!?](?=\s|$)/g)];
    const ultimo = finais[opcoes.maxFrases - 1];
    if (ultimo?.index !== undefined) limpo = limpo.slice(0, ultimo.index + 1);
  }
  return limpo.trim();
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
export const criarPolidorIncremental = (opcoes: OpcoesDaFala = {}) => {
  let encontrouEmoji = false;
  let bruto = "";
  let emitido = "";
  if (opcoes.maxFrases || opcoes.semNegrito) return (pedaco: string): string => {
    bruto += pedaco;
    const limpo = polirFalaDoTilo(bruto, opcoes);
    const delta = limpo.startsWith(emitido) ? limpo.slice(emitido.length) : "";
    if (delta) emitido = limpo;
    return delta;
  };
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
