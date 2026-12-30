// Cria a foto principal do anúncio a partir da foto real, só com Gemini.
// Mesmo endpoint e formato que generate-product-image já usa em produção.

/** Do melhor para o mais simples. Um modelo aposentado (404) cai para o próximo. */
export const MODELOS_FOTO_PUBLICACAO = [
  'google/gemini-3-pro-image',
  'google/gemini-3.1-flash-image',
  'google/gemini-2.5-flash-image',
] as const;

const ENDPOINT = 'https://ai.gateway.lovable.dev/v1/images/generations';

type Uso = { prompt_tokens?: number; completion_tokens?: number; input_tokens?: number; output_tokens?: number };

/** Custo por token de entrada/saída, na mesma unidade usada na conferência de fotos. */
const CUSTO: Record<string, [number, number]> = {
  'google/gemini-3-pro-image': [0.000002, 0.00012],
  'google/gemini-3.1-flash-image': [0.0000005, 0.00006],
  'google/gemini-2.5-flash-image': [0.0000003, 0.00003],
};

export function custoGemini(model?: string, uso?: Uso): number {
  const preco = CUSTO[model ?? ''];
  if (!uso || !preco) return 0;
  const entrada = Math.max(0, uso.prompt_tokens ?? uso.input_tokens ?? 0);
  const saida = Math.max(0, uso.completion_tokens ?? uso.output_tokens ?? 0);
  return Math.round((entrada * preco[0] + saida * preco[1]) * 1e6) / 1e6;
}

/** httpStatus 0 = não dá para saber se a foto foi criada (e cobrada). */
export class FalhaDoGemini extends Error {
  constructor(message: string, public readonly httpStatus: number, public readonly type?: string) {
    super(message);
    this.name = 'FalhaDoGemini';
  }
}

async function comoDataUrl(image: Blob): Promise<string> {
  const bytes = new Uint8Array(await image.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:${image.type || 'image/jpeg'};base64,${btoa(binary)}`;
}

/**
 * Só tenta o próximo modelo quando a recusa é certa e sem cobrança (400/404).
 * Queda de rede ou erro 5xx pode ter cobrado: para e nunca repete sozinho.
 */
export async function criarFotoNoGemini(
  input: { image: Blob; prompt: string },
  fetchFn: typeof fetch = fetch,
  chave = Deno.env.get('LOVABLE_API_KEY') ?? '',
): Promise<{ b64: string; model: string; usage?: Uso }> {
  const foto = await comoDataUrl(input.image);
  const tentativas: [string, boolean][] = [
    [MODELOS_FOTO_PUBLICACAO[0], true],
    ...MODELOS_FOTO_PUBLICACAO.map((model): [string, boolean] => [model, false]),
  ];
  let falha: FalhaDoGemini | undefined;
  const fora = new Set<string>();
  for (const [model, quadrada] of tentativas) {
    if (fora.has(model)) continue;
    let response: Response;
    try {
      response = await fetchFn(ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: [
            { type: 'text', text: input.prompt },
            { type: 'image_url', image_url: { url: foto } },
          ] }],
          modalities: ['image', 'text'],
          ...(quadrada ? { image_config: { aspect_ratio: '1:1', image_size: '1K' } } : {}),
        }),
        signal: AbortSignal.timeout(110_000),
      });
    } catch (cause) {
      throw new FalhaDoGemini(`Gemini sem resposta: ${String(cause).slice(0, 200)}`, 0);
    }
    const corpo = await response.json().catch(() => null) as {
      data?: Array<{ b64_json?: string }>; usage?: Uso; type?: string; message?: string; error?: { type?: string; message?: string };
    } | null;
    if (response.ok) {
      const b64 = corpo?.data?.[0]?.b64_json;
      if (!b64) throw new FalhaDoGemini(`${model} respondeu sem imagem`, 0);
      return { b64, model, usage: corpo?.usage };
    }
    const type = corpo?.error?.type ?? corpo?.type;
    falha = new FalhaDoGemini(`${model} recusou (HTTP ${response.status}): ${(corpo?.error?.message ?? corpo?.message ?? '').slice(0, 200)}`, response.status, type);
    console.warn('[publication-image] gemini', JSON.stringify({ model, quadrada, status: response.status, type }));
    if (response.status === 404) fora.add(model);
    if (![400, 404].includes(response.status)) break;
  }
  throw falha ?? new FalhaDoGemini('Nenhum modelo Gemini disponível', 404);
}
