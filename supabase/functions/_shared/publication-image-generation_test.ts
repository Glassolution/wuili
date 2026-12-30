import { assert, assertEquals, assertMatch, assertNotEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  ensurePublicationPrimaryImage,
  PublicationImageGenerationError,
  publicationImagePrompt,
  generatedPrimaryVerdict,
  planPrimaryGeneration,
  type GenerationRow,
  shouldGeneratePrimary,
  varyPublicationPhotos,
} from './publication-image-generation.ts';
import { criarFotoNoGemini, custoGemini, FalhaDoGemini, MODELOS_FOTO_PUBLICACAO } from './geminiFotoPublicacao.ts';

Deno.test('só gera principal quando ela falta ou foi reprovada, nunca em validação sem publicação', () => {
  assertEquals(shouldGeneratePrimary('no_primary', false), true);
  assertEquals(shouldGeneratePrimary('rejected', false), true);
  assertEquals(shouldGeneratePrimary('approved', false), false);
  assertEquals(shouldGeneratePrimary('inconclusive', false), false);
  assertEquals(shouldGeneratePrimary('no_primary', true), false);
  assertEquals(shouldGeneratePrimary('rejected', false, 2, 0), false);
  assertEquals(shouldGeneratePrimary('no_primary', false, 2, 2), true);
});

Deno.test('prompt da principal exige fundo branco e proíbe características inventadas', () => {
  for (const variation of [0, 1, 2, 3]) {
    const prompt = publicationImagePrompt('Fone TWS-9', variation);
    assertMatch(prompt, /Fone TWS-9/);
    assertMatch(prompt, /Fundo branco puro/);
    assertMatch(prompt, /Não invente outro produto/);
    assertMatch(prompt, /Não acrescente texto/);
  }
  assertNotEquals(publicationImagePrompt('Fone TWS-9', 0), publicationImagePrompt('Fone TWS-9', 1));
});

Deno.test('variação de fotos preserva principal, não duplica e muda a ordem por lojista', () => {
  const photos = ['principal', 'a', 'b', 'c', 'd', 'e'];
  const first = varyPublicationPhotos(photos, 'lojista-1:produto-1');
  const again = varyPublicationPhotos(photos, 'lojista-1:produto-1');
  const other = varyPublicationPhotos(photos, 'lojista-2:produto-1');
  assertEquals(first, again);
  assertEquals(first[0], 'principal');
  assert(first.length >= 3 && first.length <= 6);
  assertEquals(new Set(first).size, first.length);
  assertNotEquals(first, other);
  for (const photo of first) assert(photos.includes(photo));
});

Deno.test('com só três fotos aprovadas mantém as três e a principal', () => {
  const result = varyPublicationPhotos(['principal', 'a', 'b'], 'lojista-1');
  assertEquals(result.length, 3);
  assertEquals(result[0], 'principal');
  assertEquals(new Set(result), new Set(['principal', 'a', 'b']));
});

Deno.test('custo da imagem usa as tarifas do modelo Gemini', () => {
  assertEquals(custoGemini('google/gemini-3-pro-image', { prompt_tokens: 1000, completion_tokens: 1000 }), 0.122);
  assertEquals(custoGemini('google/gemini-3-pro-image'), 0);
});

const foto = { image: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }), prompt: 'edite' };
const geminiFalso = (status: (model: string, corpo: Record<string, unknown>) => number) => {
  const pedidos: string[] = [];
  const fetchFn = ((_url: string, init: RequestInit) => {
    const corpo = JSON.parse(String(init.body));
    pedidos.push(corpo.model + (corpo.image_config ? ' 1:1' : ''));
    assertEquals(corpo.messages[0].content[1].image_url.url, 'data:image/webp;base64,AQID');
    const s = status(corpo.model, corpo);
    return Promise.resolve(new Response(JSON.stringify(s === 200 ? { data: [{ b64_json: 'AQID' }] } : { type: 'erro' }), { status: s }));
  }) as unknown as typeof fetch;
  return { pedidos, fetchFn };
};

Deno.test('só modelos Gemini; aposentado (404) cai para o próximo', async () => {
  assert(MODELOS_FOTO_PUBLICACAO.every(m => m.startsWith('google/gemini-')));
  const g = geminiFalso(m => m === 'google/gemini-3-pro-image' ? 404 : 200);
  assertEquals((await criarFotoNoGemini(foto, g.fetchFn, 'x')).model, 'google/gemini-3.1-flash-image');
  assertEquals(g.pedidos, ['google/gemini-3-pro-image 1:1', 'google/gemini-3.1-flash-image']);
});

Deno.test('sem crédito ou resposta incerta não tenta outro modelo (não cobra duas vezes)', async () => {
  for (const s of [402, 429, 500]) {
    const g = geminiFalso(() => s);
    assertEquals((await assertRejects(() => criarFotoNoGemini(foto, g.fetchFn, 'x'), FalhaDoGemini)).httpStatus, s);
    assertEquals(g.pedidos.length, 1);
  }
  const caiu = await assertRejects(() => criarFotoNoGemini(foto, () => Promise.reject(new Error('rede')), 'x'), FalhaDoGemini);
  assertEquals(caiu.httpStatus, 0);
});

Deno.test('formato 1:1 recusado tenta o mesmo modelo sem ele', async () => {
  const g = geminiFalso((_m, c) => c.image_config ? 400 : 200);
  assertEquals((await criarFotoNoGemini(foto, g.fetchFn, 'x')).model, 'google/gemini-3-pro-image');
  assertEquals(g.pedidos.length, 2);
});

Deno.test('falha do serviço não gasta as tentativas do produto', () => {
  const f = (last_error: string) => row({ status: 'failed', image_url: null, last_error });
  assertEquals(planPrimaryGeneration([f('[serviço] a'), f('[serviço] b'), f('[serviço] c')]).action, 'generate');
  assertEquals(planPrimaryGeneration([f('a'), f('b'), f('c')]).action, 'exhausted');
});

function dbWithHistory(rows: unknown[]): SupabaseClient {
  const query: Record<string, unknown> = {};
  for (const name of ['eq', 'not', 'in', 'order']) query[name] = () => query;
  query.limit = () => Promise.resolve({ data: rows, error: null });
  return { from: () => ({ select: () => query }) } as unknown as SupabaseClient;
}

const generationInput = {
  userId: 'user-1', productKey: 'product-1', title: 'Fone TWS',
  referenceUrl: 'https://example.com/fone.jpg', plan: 'base' as const, background: false,
};

Deno.test('foto já concluída é reutilizada sem outra chamada paga', async () => {
  const db = dbWithHistory([{ id: 'generation-1', image_url: 'https://example.com/gerada.png', status: 'completed', credits_used: 0.1, primary_review_code: null, retry_of: null, created_at: '2026-12-10T10:00:00Z' }]);
  let editCalls = 0;
  const result = await ensurePublicationPrimaryImage(db, generationInput, {
    editImageFn: () => { editCalls++; return Promise.resolve({}); },
  });
  assertEquals(result, { imageUrl: 'https://example.com/gerada.png', generationId: 'generation-1', reused: true, creditsUsed: 0, reviewOnly: true });
  assertEquals(editCalls, 0);
});

Deno.test('resultado incerto não é reenviado nem gera outra cobrança', async () => {
  const db = dbWithHistory([{ id: 'generation-2', status: 'uncertain', image_url: null, primary_review_code: null, retry_of: null, created_at: '2026-12-10T10:00:00Z' }]);
  let editCalls = 0;
  const error = await assertRejects(() => ensurePublicationPrimaryImage(db, generationInput, {
    editImageFn: () => { editCalls++; return Promise.resolve({}); },
  }), PublicationImageGenerationError);
  assertEquals(error.code, 'IMAGE_GENERATION_UNCERTAIN');
  assertEquals(error.queue, false);
  assertEquals(editCalls, 0);
});

const row = (over: Partial<GenerationRow>): GenerationRow => ({
  id: crypto.randomUUID(), status: 'primary_ineligible', image_url: 'https://x/gerada.png',
  primary_review_code: null, primary_review_reason: null, retry_of: null, created_at: '2026-12-10T10:00:00Z', ...over,
});

Deno.test('foto gerada sem análise de principal é reaproveitada para análise, sem nova geração paga', () => {
  const plan = planPrimaryGeneration([row({}), row({ created_at: '2026-12-09T10:00:00Z' })]);
  assertEquals(plan.action, 'review');
  // Legado "rejected" sem análise de principal também não libera nova geração.
  assertEquals(planPrimaryGeneration([row({ status: 'rejected' })]).action, 'review');
});

Deno.test('após reprovação explícita como principal, no máximo uma nova geração por produto e lojista', () => {
  const rejected = row({ primary_review_code: 'SOBREPOSICAO_TEXTO', primary_review_reason: 'texto sobre a foto' });
  const plan = planPrimaryGeneration([rejected]);
  assertEquals(plan.action, 'generate');
  if (plan.action === 'generate') assertEquals(plan.retryOf?.id, rejected.id);
  const retry = row({ primary_review_code: 'FUNDO_INADEQUADO', retry_of: rejected.id, created_at: '2026-12-10T11:00:00Z' });
  assertEquals(planPrimaryGeneration([rejected, retry]).action, 'exhausted');
});

Deno.test('sem histórico gera uma vez; processando, incerto e falhas repetidas não geram', () => {
  assertEquals(planPrimaryGeneration([]).action, 'generate');
  assertEquals(planPrimaryGeneration([row({ status: 'processing', image_url: null })]).action, 'in_progress');
  assertEquals(planPrimaryGeneration([row({ status: 'uncertain', image_url: null })]).action, 'uncertain');
  const failed = () => row({ status: 'failed', image_url: null });
  assertEquals(planPrimaryGeneration([failed(), failed(), failed()]).action, 'exhausted');
  assertEquals(planPrimaryGeneration([row({ status: 'completed' })]).action, 'reuse');
});

Deno.test('nova tentativa leva instrução ajustada ao motivo e preserva texto físico do produto', () => {
  const base = publicationImagePrompt('Lâmpada 60W', 0);
  assertMatch(base, /impressos fisicamente no produto/);
  const retry = publicationImagePrompt('Lâmpada 60W', 0, { code: 'SOBREPOSICAO_TEXTO', reason: 'texto 60W fora do produto' });
  assertMatch(retry, /reprovada por texto sobre a foto/);
  assertMatch(retry, /texto 60W fora do produto/);
});

Deno.test('veredito da foto gerada vem só da análise explícita como principal', () => {
  const url = 'https://x/gerada.png';
  assertEquals(generatedPrimaryVerdict({ clean: [url, 'a', 'b'], rejected: [] }, url)?.approved, true);
  assertEquals(generatedPrimaryVerdict({ clean: [], rejected: [], primaryRejected: [{ url, reason: 'fundo', code: 'FUNDO_INADEQUADO', explicit: true }] }, url)?.code, 'FUNDO_INADEQUADO');
  // Sem análise explícita (só dedução pela secundária) não grava reprovação.
  assertEquals(generatedPrimaryVerdict({ clean: [], rejected: [], primaryRejected: [{ url, reason: 'dedução' }] }, url), null);
});
