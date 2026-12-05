/*
  Geração de imagem direto na API do Gemini (GEMINI_API_KEY), sem passar pelo
  gateway da Lovable: os créditos da Lovable ficam para o trabalho no projeto.
  O custo passa a ser o da conta do Google dona da chave.
*/

export type ConfigDaImagem = { aspectRatio: string; imageSize?: "1K" | "2K" | "4K" };

/** Modelos tentados em ordem. O nome do Pro mudou de "-preview" para estável; vale o que existir. */
export const MODELOS_PRO = ["gemini-3-pro-image", "gemini-3-pro-image-preview"];
export const MODELO_RAPIDO = "gemini-2.5-flash-image";

/**
 * Ordem dos modelos por tipo de imagem (05/12/2026, custo): só a capa em tela
 * cheia usa o Pro (~US$ 0,134). As imagens pequenas da loja (cards de
 * categoria e atalhos, `detalhe`) saem no Flash (~US$ 0,039); o Pro fica só
 * de reserva, se o Flash falhar, para o card não ficar sem foto.
 */
export function tentativasDoGemini(tipo: "detalhe" | "telaCheia" | "padrao" | "estudio"): [string, ConfigDaImagem | null][] {
  const pro = (config: ConfigDaImagem): [string, ConfigDaImagem | null][] => MODELOS_PRO.map((m) => [m, config]);
  // Foto de estúdio de um produto do catálogo (05/12/2026): Flash quadrado (~US$ 0,039); Pro 1K só de reserva.
  if (tipo === "estudio") return [[MODELO_RAPIDO, { aspectRatio: "1:1" }], ...pro({ aspectRatio: "1:1", imageSize: "1K" })];
  if (tipo === "detalhe") return [[MODELO_RAPIDO, { aspectRatio: "4:3" }], ...pro({ aspectRatio: "4:3", imageSize: "1K" })];
  if (tipo === "telaCheia") return [...pro({ aspectRatio: "16:9", imageSize: "2K" }), [MODELO_RAPIDO, { aspectRatio: "16:9" }]];
  return [[MODELO_RAPIDO, null]];
}

/** Foto de entrada (o produto do catálogo), em base64. */
export type ImagemDeEntrada = { mimeType: string; data: string };

export function pedidoDoGemini(prompt: string, config: ConfigDaImagem | null, entrada?: ImagemDeEntrada | null) {
  return {
    contents: [{ role: "user", parts: [...(entrada ? [{ inlineData: entrada }] : []), { text: prompt }] }],
    generationConfig: {
      responseModalities: ["IMAGE"],
      ...(config ? { imageConfig: config } : {}),
    },
  };
}

type RespostaDoGemini = {
  candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> }; finishReason?: string }>;
  promptFeedback?: { blockReason?: string };
};

/** Devolve a imagem como data URL (o mesmo formato que o gateway devolvia) ou null. */
export function imagemDaResposta(resposta: RespostaDoGemini): string | null {
  for (const parte of resposta.candidates?.[0]?.content?.parts ?? []) {
    const { mimeType, data } = parte.inlineData ?? {};
    if (mimeType?.startsWith("image/") && data) return `data:${mimeType};base64,${data}`;
  }
  return null;
}

export type ResultadoDoGemini =
  | { ok: true; imageUrl: string }
  | { ok: false; status: number; motivo: string };

export async function gerarNoGemini(
  chave: string,
  modelo: string,
  prompt: string,
  config: ConfigDaImagem | null,
  fazerFetch: typeof fetch = fetch,
  entrada?: ImagemDeEntrada | null,
): Promise<ResultadoDoGemini> {
  let resposta: Response;
  try {
    resposta = await fazerFetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
      body: JSON.stringify(pedidoDoGemini(prompt, config, entrada)),
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    // Rede ou tempo esgotado: quem chama tenta o próximo modelo ou a reserva.
    return { ok: false, status: 0, motivo: "rede" };
  }
  if (!resposta.ok) {
    // Só o código e o status: o corpo pode repetir o prompt.
    const corpo = await resposta.json().catch(() => null) as { error?: { status?: string } } | null;
    return { ok: false, status: resposta.status, motivo: corpo?.error?.status ?? "erro" };
  }
  const json = await resposta.json() as RespostaDoGemini;
  if (json.promptFeedback?.blockReason) return { ok: false, status: 400, motivo: `recusa_${json.promptFeedback.blockReason}` };
  const imageUrl = imagemDaResposta(json);
  if (!imageUrl) return { ok: false, status: 502, motivo: `sem_imagem_${json.candidates?.[0]?.finishReason ?? "?"}` };
  return { ok: true, imageUrl };
}

/**
 * Endereço da foto do produto que a função pode baixar: só https, sem IP, localhost ou
 * domínio interno (a função não pode virar ponte para a rede de dentro).
 */
export function fotoDeProdutoPermitida(endereco: string): boolean {
  let url: URL;
  try {
    url = new URL(endereco);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return false;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (/^[\d.]+$/.test(host) || host.includes(":") || host.startsWith("[")) return false;
  return host.includes(".");
}

/** Baixa a foto do produto (até 8 MB, só imagem, 15 s) e devolve em base64 para o Gemini. */
export async function baixarFotoDoProduto(endereco: string, fazerFetch: typeof fetch = fetch): Promise<ImagemDeEntrada | null> {
  if (!fotoDeProdutoPermitida(endereco)) return null;
  try {
    const resposta = await fazerFetch(endereco, { redirect: "error", signal: AbortSignal.timeout(15_000) });
    const tipo = (resposta.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!resposta.ok || !/^image\/(png|jpe?g|webp)$/.test(tipo)) return null;
    const bytes = new Uint8Array(await resposta.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > 8 * 1024 * 1024) return null;
    let binario = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { mimeType: tipo === "image/jpg" ? "image/jpeg" : tipo, data: btoa(binario) };
  } catch {
    return null;
  }
}
