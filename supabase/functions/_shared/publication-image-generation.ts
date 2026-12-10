import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { editImage, GatewayError } from 'npm:@lovable.dev/ai-gateway';
import type {} from './ai-gateway/models.d.ts';
import { PLAN_LIMITS, type PlanKey } from './plan-limits.ts';
import { utcUsageMonth } from './usagePeriods.ts';
import { imageCallAllowed, recordImageFailure, recordImageUsage } from './publication-image-state.ts';

export const PUBLICATION_IMAGE_MODEL = 'openai/gpt-image-2.5-sunburst' as const;
const BUCKET = 'product-images';
const MAX_REFERENCE_BYTES = 15 * 1024 * 1024;
const GENERATION_LEASE_MS = 15 * 60 * 1000;

export type PublicationImageDecision = 'approved' | 'rejected' | 'inconclusive' | 'no_primary';

/** A validação em modo administrativo nunca faz uma geração paga. */
export function shouldGeneratePrimary(
  decision: PublicationImageDecision,
  validateOnly: boolean,
  secondaryApproved = 0,
  primaryRejected = 0,
): boolean {
  // Quando há mais secundárias aprovadas do que principais recusadas, uma delas
  // já foi escolhida como principal. Nesse caso o problema é quantidade de
  // galeria, não falta de capa, e gerar outra capa não resolveria.
  const primaryMissing = secondaryApproved === primaryRejected;
  return !validateOnly && primaryMissing && (decision === 'no_primary' || decision === 'rejected');
}

const ANGLES = [
  'vista frontal centralizada',
  'vista em três quartos, levemente voltada para a esquerda',
  'vista em três quartos, levemente voltada para a direita',
  'vista frontal com leve elevação da câmera',
] as const;

const RETRY_FIXES: Record<string, string> = {
  SOBREPOSICAO_TEXTO: 'A tentativa anterior foi reprovada por texto sobre a foto. Não coloque NENHUM texto, número ou etiqueta fora do produto; mantenha só o que está impresso fisicamente na peça.',
  MEDIDA_SOBREPOSTA: 'A tentativa anterior foi reprovada por medidas sobrepostas. Remova linhas de dimensão, setas e números fora do produto.',
  MARCA_DAGUA: "A tentativa anterior foi reprovada por marca d'água. Remova qualquer nome, site ou marca d'água digital sobre a imagem.",
  LOGO_LOJA: 'A tentativa anterior foi reprovada por logotipo de loja. Remova logotipos que não estejam fisicamente no produto.',
  BANNER_PROMOCIONAL: 'A tentativa anterior foi reprovada por arte promocional. Remova faixas, selos, frases de venda e qualquer arte acrescentada.',
  INSERCAO_CIRCULAR: 'A tentativa anterior foi reprovada por detalhe ampliado ou inserção. Mostre uma única vista do produto, sem círculos ou quadros de detalhe.',
  COLAGEM: 'A tentativa anterior foi reprovada por colagem. Mostre uma única fotografia do produto, sem montagem de quadros.',
  EMBALAGEM_PRINCIPAL: 'A tentativa anterior foi reprovada por mostrar embalagem. Mostre só o produto, sem caixa ou embalagem.',
  FUNDO_INADEQUADO: 'A tentativa anterior foi reprovada pelo fundo. Use fundo branco puro (#FFFFFF) sem cenário, gradiente ou textura.',
  BORDA: 'A tentativa anterior foi reprovada por borda. Não use moldura nem borda; o fundo branco vai até as bordas da imagem.',
  VARIOS_PRODUTOS: 'A tentativa anterior foi reprovada por mostrar produtos diferentes. Mostre apenas as peças deste produto.',
  SEM_PRODUTO: 'A tentativa anterior foi reprovada porque o produto não estava claro. Mostre o produto inteiro, grande e nítido.',
};

/** Instrução extra para a única nova tentativa, ajustada ao motivo real da reprovação. */
export function publicationRetryInstruction(code?: string | null, reason?: string | null): string {
  const fix = (code && RETRY_FIXES[code]) || 'A tentativa anterior foi reprovada como foto principal. Corrija o problema apontado mantendo o produto fiel.';
  return reason ? `${fix} Motivo apontado: ${reason.slice(0, 300)}` : fix;
}

export function publicationImagePrompt(title: string, variation: number, retry?: { code?: string | null; reason?: string | null }): string {
  const angle = ANGLES[Math.abs(Math.trunc(variation)) % ANGLES.length];
  return `Edite a foto enviada e crie a foto principal de um anúncio de e-commerce do produto "${title}".

A foto enviada é a referência obrigatória. Mostre exatamente o mesmo produto ou kit, preservando formato, cor, quantidade de peças, proporções, materiais, botões, detalhes e marcas físicas já existentes. Não invente outro produto, cor, modelo, acessório ou característica.

Composição desta variação: ${angle}, produto inteiro e centralizado, ocupando cerca de 70% de uma imagem quadrada 1:1.
Fundo branco puro e uniforme (#FFFFFF) de ponta a ponta, iluminação suave de estúdio, foco nítido, cores fiéis e uma sombra de contato discreta sob o produto.
Mostre somente o produto e as peças que já fazem parte da oferta. Remova cenário, pessoas, mãos, móveis, suportes decorativos, embalagem solta, molduras, colagens, inserções e objetos que não façam parte do produto.
Não acrescente texto, preço, selo, logotipo, marca d'água, borda ou elemento promocional. Remova somente arte, banner, selo, marca d'água e textos acrescentados digitalmente sobre a foto. Textos impressos fisicamente no produto (por exemplo potência, voltagem ou modelo gravados na peça) fazem parte dele e devem permanecer fiéis, sem criar nem alterar palavras.
Fotografia realista de catálogo, nunca ilustração ou aparência de render 3D.${retry ? `\n${publicationRetryInstruction(retry.code, retry.reason)}` : ''}`;
}

export function publicationImageCreditCost(usage?: {
  input_tokens_details?: { image_tokens?: number; text_tokens?: number };
  output_tokens_details?: { image_tokens?: number; text_tokens?: number };
}): number {
  if (!usage) return 0;
  const inputText = Math.max(0, usage.input_tokens_details?.text_tokens ?? 0);
  const inputImage = Math.max(0, usage.input_tokens_details?.image_tokens ?? 0);
  const outputImage = Math.max(0, usage.output_tokens_details?.image_tokens ?? 0);
  return Math.round((inputText * 0.00002 + inputImage * 0.000032 + outputImage * 0.00012) * 1e6) / 1e6;
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Mantém a principal aprovada e muda seleção/ordem das demais por lojista. */
export function varyPublicationPhotos(photos: string[], seed: string): string[] {
  const unique = [...new Set(photos)];
  if (unique.length <= 2) return unique;
  const randomState = { value: stableHash(seed) || 1 };
  const random = () => {
    randomState.value = (Math.imul(randomState.value, 1664525) + 1013904223) >>> 0;
    return randomState.value / 4294967296;
  };
  const secondary = unique.slice(1);
  for (let index = secondary.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [secondary[index], secondary[other]] = [secondary[other], secondary[index]];
  }
  const wanted = Math.min(unique.length, Math.max(3, 4 + Math.floor(random() * 3)));
  return [unique[0], ...secondary].slice(0, wanted);
}

async function referenceHash(url: string): Promise<string> {
  const bytes = new TextEncoder().encode(url);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

type ImageUsage = Parameters<typeof publicationImageCreditCost>[0];
type EditResult = {
  data?: Array<{ b64_json?: string; url?: string }>;
  usage?: ImageUsage;
};
type EditInput = { image: Blob; prompt: string; runId: string };
type EditImageFn = (input: EditInput) => Promise<EditResult>;

export class PublicationImageGenerationError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly httpStatus: number,
    public readonly queue: boolean,
    public readonly retryKind?: 'credit' | 'temporary',
  ) {
    super(message);
    this.name = 'PublicationImageGenerationError';
  }
}

function generationError(error: unknown): PublicationImageGenerationError {
  if (error instanceof PublicationImageGenerationError) return error;
  const gateway = error instanceof GatewayError ? error : undefined;
  const status = gateway?.httpStatus ?? 500;
  const uncertain = gateway?.outcome === 'unknown' || status >= 500 || !gateway;
  if (uncertain) {
    return new PublicationImageGenerationError(
      'Não consegui confirmar a criação da foto principal. Nenhum anúncio foi enviado e não vou repetir uma cobrança incerta automaticamente.',
      'IMAGE_GENERATION_UNCERTAIN', 502, false,
    );
  }
  const message = status === 429
    ? 'O serviço de imagens está ocupado. Seu pedido ficou salvo para continuar depois.'
    : status === 402 || status === 403
      ? 'Não foi possível criar a foto agora. Seu pedido ficou salvo para continuar quando o serviço estiver disponível.'
      : 'Não foi possível criar uma foto principal para este produto. Nenhum anúncio foi enviado.';
  return new PublicationImageGenerationError(
    message,
    status === 402 || status === 403 ? 'IMAGE_COMPLIANCE_UNAVAILABLE' : 'IMAGE_GENERATION_FAILED',
    status === 402 || status === 403 || status === 429 ? 503 : status,
    status === 402 || status === 403 || status === 429,
    status === 402 || status === 403 ? 'credit' : status === 429 ? 'temporary' : undefined,
  );
}

async function updateGeneration(
  db: SupabaseClient,
  id: string,
  owner: string,
  values: Record<string, unknown>,
): Promise<void> {
  const { error } = await db.from('publication_image_generations').update({
    ...values,
    updated_at: new Date().toISOString(),
  }).eq('id', id).eq('lease_owner', owner).eq('status', 'processing');
  if (error) throw new Error(error.message);
}

async function downloadImage(url: string, fetchFn: typeof fetch): Promise<Blob> {
  const response = await fetchFn(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new PublicationImageGenerationError('Não consegui abrir a foto original do produto.', 'IMAGE_REFERENCE_UNAVAILABLE', 400, false);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_REFERENCE_BYTES) {
    throw new PublicationImageGenerationError('A foto original está vazia ou é grande demais para ser tratada.', 'IMAGE_REFERENCE_UNAVAILABLE', 400, false);
  }
  const type = response.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
  if (!type.startsWith('image/')) throw new PublicationImageGenerationError('A referência enviada não é uma imagem válida.', 'IMAGE_REFERENCE_UNAVAILABLE', 400, false);
  return new Blob([bytes], { type });
}

function base64Bytes(value: string): Uint8Array {
  return Uint8Array.from(atob(value), character => character.charCodeAt(0));
}

export type GenerationRow = {
  id: string; status: string; image_url: string | null; credits_used?: number | string | null;
  primary_review_code: string | null; primary_review_reason?: string | null; retry_of: string | null; created_at: string;
};
export type GenerationPlan =
  | { action: 'reuse'; row: GenerationRow }
  | { action: 'review'; row: GenerationRow }
  | { action: 'in_progress' | 'uncertain' | 'exhausted' }
  | { action: 'generate'; retryOf: GenerationRow | null };

const MAX_FAILED_BEFORE_MODEL = 3;

/**
 * Decide, por lojista e produto, sem nunca usar o estado como gatilho de
 * cobrança: só "generate" chama o modelo pago. Uma foto ainda não analisada
 * como principal é reaproveitada para análise; depois de uma reprovação
 * explícita como principal existe no máximo UMA nova geração.
 */
export function planPrimaryGeneration(rows: GenerationRow[]): GenerationPlan {
  const latest = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const completed = latest.find(row => row.status === 'completed' && row.image_url);
  if (completed) return { action: 'reuse', row: completed };
  if (latest.some(row => row.status === 'uncertain')) return { action: 'uncertain' };
  if (latest.some(row => row.status === 'processing')) return { action: 'in_progress' };
  const unreviewed = latest.find(row => ['primary_ineligible', 'rejected'].includes(row.status) && row.image_url && !row.primary_review_code);
  if (unreviewed) return { action: 'review', row: unreviewed };
  const explicit = latest.find(row => ['primary_ineligible', 'rejected'].includes(row.status) && row.primary_review_code);
  if (explicit) return latest.some(row => row.retry_of) ? { action: 'exhausted' } : { action: 'generate', retryOf: explicit };
  if (latest.filter(row => row.status === 'failed').length >= MAX_FAILED_BEFORE_MODEL) return { action: 'exhausted' };
  return { action: 'generate', retryOf: null };
}

export type GeneratedPrimary = {
  imageUrl: string;
  generationId: string;
  reused: boolean;
  creditsUsed: number;
  /** true quando nenhuma chamada paga foi feita nesta solicitação. */
  reviewOnly?: boolean;
};

/**
 * Gera no máximo uma foto por tentativa durável. O registro processing/uncertain
 * impede que a fila automática ou um clique duplo faça outra chamada paga.
 */
export async function ensurePublicationPrimaryImage(
  db: SupabaseClient,
  input: {
    userId: string;
    productKey: string;
    title: string;
    referenceUrl: string;
    plan: PlanKey;
    background: boolean;
  },
  deps: { editImageFn?: EditImageFn; fetchFn?: typeof fetch } = {},
): Promise<GeneratedPrimary> {
  const hash = await referenceHash(input.referenceUrl);
  const { data: history, error: historyError } = await db.from('publication_image_generations')
    .select('id,status,image_url,credits_used,primary_review_code,primary_review_reason,retry_of,created_at')
    .eq('user_id', input.userId).eq('product_key', input.productKey)
    .order('created_at', { ascending: false }).limit(200);
  if (historyError) throw new Error(historyError.message);
  const plan = planPrimaryGeneration((history ?? []) as GenerationRow[]);
  if (plan.action === 'reuse' || plan.action === 'review') {
    return { imageUrl: plan.row.image_url!, generationId: plan.row.id, reused: true, creditsUsed: 0, reviewOnly: true };
  }
  if (plan.action === 'uncertain') throw new PublicationImageGenerationError(
    'Não consegui confirmar a criação da foto principal. Nenhum anúncio foi enviado e não vou repetir uma cobrança incerta automaticamente.',
    'IMAGE_GENERATION_UNCERTAIN', 502, false,
  );
  if (plan.action === 'in_progress') throw new PublicationImageGenerationError(
    'A foto principal já está sendo criada. Seu pedido ficou salvo para continuar quando ela estiver pronta.',
    'IMAGE_GENERATION_IN_PROGRESS', 503, true, 'temporary',
  );
  if (plan.action === 'exhausted') throw new PublicationImageGenerationError(
    'Este produto ainda não tem uma foto principal aceita pelas regras do Mercado Livre. Seu pedido ficou guardado aguardando foto, sem novas tentativas pagas.',
    'PRIMARY_PHOTO_UNAVAILABLE', 409, false,
  );
  const retryOf = plan.action === 'generate' ? plan.retryOf : null;

  if (!await imageCallAllowed(db, input.background)) {
    throw new PublicationImageGenerationError(
      'A criação de fotos está temporariamente pausada. Seu pedido ficou salvo para continuar depois.',
      'IMAGE_COMPLIANCE_UNAVAILABLE', 503, true, 'temporary',
    );
  }

  const limit = PLAN_LIMITS[input.plan].aiImagesPerMonth;
  if (limit !== null) {
    const { count, error } = await db.from('ai_image_generations')
      .select('id', { count: 'exact', head: true }).eq('user_id', input.userId).gte('created_at', utcUsageMonth().start);
    if (error) throw new Error(error.message);
    if ((count ?? 0) >= limit) throw new PublicationImageGenerationError(
      `Você atingiu o limite de ${limit} imagens com IA do seu plano neste mês.`,
      'IMAGE_GENERATION_LIMIT', 429, false,
    );
  }

  const { count: attempts, error: attemptsError } = await db.from('publication_image_generations')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', input.userId).eq('product_key', input.productKey).eq('reference_hash', hash);
  if (attemptsError) throw new Error(attemptsError.message);
  const attempt = (attempts ?? 0) + 1;
  const variation = (stableHash(`${input.userId}:${input.productKey}:${hash}`) + attempt - 1) % ANGLES.length;
  const owner = crypto.randomUUID();
  const { data: generation, error: insertError } = await db.from('publication_image_generations').insert({
    user_id: input.userId,
    product_key: input.productKey,
    reference_url: input.referenceUrl,
    reference_hash: hash,
    attempt,
    variation,
    status: 'processing',
    model: PUBLICATION_IMAGE_MODEL,
    provider: 'lovable_gateway',
    lease_owner: owner,
    lease_expires_at: new Date(Date.now() + GENERATION_LEASE_MS).toISOString(),
    retry_of: retryOf?.id ?? null,
  }).select('id').single();
  if (insertError || !generation) {
    if ((insertError as { code?: string } | null)?.code === '23505') throw new PublicationImageGenerationError(
      'A foto principal já está sendo criada. Seu pedido ficou salvo para continuar quando ela estiver pronta.',
      'IMAGE_GENERATION_IN_PROGRESS', 503, true, 'temporary',
    );
    throw new Error(insertError?.message ?? 'Não foi possível reservar a geração da foto');
  }

  const runId = crypto.randomUUID();
  let generationStarted = false;
  try {
    const reference = await downloadImage(input.referenceUrl, deps.fetchFn ?? fetch);
    const edit = deps.editImageFn ?? ((editInput: EditInput) => editImage({
      model: PUBLICATION_IMAGE_MODEL,
      image: editInput.image,
      prompt: editInput.prompt,
      size: '1024x1024',
      quality: 'high',
      background: 'opaque',
      output_format: 'png',
      n: 1,
    }, { maxRetries: 0, runId: editInput.runId }));
    generationStarted = true;
    const result = await edit({ image: reference, prompt: publicationImagePrompt(input.title, variation, retryOf ? { code: retryOf.primary_review_code, reason: retryOf.primary_review_reason } : undefined), runId });

    let bytes: Uint8Array | undefined;
    const output = result.data?.[0];
    if (output?.b64_json) bytes = base64Bytes(output.b64_json);
    else if (output?.url) {
      const download = await (deps.fetchFn ?? fetch)(output.url, { signal: AbortSignal.timeout(30000) });
      if (download.ok) bytes = new Uint8Array(await download.arrayBuffer());
    }
    if (!bytes?.byteLength) throw new Error('A IA concluiu a chamada, mas não devolveu uma imagem utilizável');

    const path = `${input.userId}/publicacoes/${hash}-${attempt}.png`;
    const { error: uploadError } = await db.storage.from(BUCKET).upload(path, bytes, {
      contentType: 'image/png', cacheControl: '31536000', upsert: false,
    });
    if (uploadError) throw new Error(`Falha ao guardar a foto gerada: ${uploadError.message}`);
    const imageUrl = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    if (!imageUrl) throw new Error('Falha ao obter o endereço público da foto gerada');
    const creditsUsed = publicationImageCreditCost(result.usage);
    await updateGeneration(db, generation.id, owner, {
      status: 'completed', image_url: imageUrl, credits_used: creditsUsed,
      completed_at: new Date().toISOString(), lease_expires_at: null, last_error: null,
    });

    // A foto já está guardada e marcada como pronta; uma falha só de métrica
    // não pode provocar outra geração nem apagar o resultado.
    try { await recordImageUsage(db, creditsUsed, false); }
    catch (usageError) { console.warn('[publication-image] consumo diário não registrado:', String(usageError)); }
    const { error: quotaError } = await db.from('ai_image_generations').insert({ user_id: input.userId, mode: 'produto' });
    if (quotaError) console.warn('[publication-image] cota mensal não registrada:', quotaError.message);
    // Não liberamos aqui uma pausa da revisão Gemini: a geração usa outro
    // modelo, então seu sucesso não prova que a análise visual voltou.
    return { imageUrl, generationId: generation.id, reused: false, creditsUsed };
  } catch (cause) {
    // Antes de chamar o modelo, uma falha de rede é só download da referência:
    // não houve geração nem cobrança, então não deve virar um bloqueio incerto.
    const safeCause = !generationStarted && !(cause instanceof PublicationImageGenerationError)
      ? new PublicationImageGenerationError('Não consegui baixar a foto original do produto. Tente novamente.', 'IMAGE_REFERENCE_UNAVAILABLE', 400, false)
      : cause;
    const mapped = generationError(safeCause);
    const status = mapped.code === 'IMAGE_GENERATION_UNCERTAIN' ? 'uncertain' : 'failed';
    try { await updateGeneration(db, generation.id, owner, { status, last_error: mapped.message.slice(0, 500), lease_expires_at: null }); }
    catch (writeError) { console.error('[publication-image] falha ao marcar resultado:', String(writeError)); }
    const gateway = cause instanceof GatewayError ? cause : undefined;
    if (gateway && [402, 403, 429].includes(gateway.httpStatus ?? 0)) {
      try { await recordImageFailure(db, {
        status: gateway.httpStatus,
        type: gateway.remote?.type,
        message: gateway.message,
      }); }
      catch (pauseError) { console.error('[publication-image] falha ao pausar geração:', String(pauseError)); }
    }
    throw mapped;
  }
}

/**
 * Grava o resultado da análise explícita como principal. Aprovada mantém a
 * foto reutilizável; reprovada vira primary_ineligible com o motivo real.
 * Sem análise conclusiva nada muda (a foto será analisada de novo, sem gerar).
 */
export async function recordGeneratedPrimaryReview(
  db: SupabaseClient,
  generationId: string,
  review: { approved: boolean; code: string; reason: string },
): Promise<void> {
  const { error } = await db.from('publication_image_generations').update({
    status: review.approved ? 'completed' : 'primary_ineligible',
    primary_review_code: review.code.slice(0, 60),
    primary_review_reason: review.reason.slice(0, 500),
    primary_reviewed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('id', generationId).in('status', ['completed', 'primary_ineligible', 'rejected']);
  if (error) console.warn('[publication-image] análise da foto gerada não registrada:', error.message);
}

type FilterLike = {
  clean: string[];
  rejected: { url: string; reason: string }[];
  primaryRejected?: { url: string; reason: string; code?: string; explicit?: boolean }[];
};

/** Resultado da foto gerada vindo só da análise explícita (nunca da localização). */
export function generatedPrimaryVerdict(filtered: FilterLike, url: string):
  { approved: boolean; code: string; reason: string } | null {
  if (filtered.clean[0] === url) return { approved: true, code: 'OK', reason: 'Aprovada como foto principal' };
  const primary = filtered.primaryRejected?.find(row => row.url === url && row.explicit);
  if (primary) return { approved: false, code: primary.code ?? 'REPROVADA_PRINCIPAL', reason: primary.reason };
  const secondary = filtered.rejected.find(row => row.url === url);
  if (secondary) {
    const code = /"codigo":"([A-Z_]+)"/.exec(secondary.reason)?.[1] ?? 'REPROVADA';
    return { approved: false, code, reason: secondary.reason };
  }
  return null;
}
