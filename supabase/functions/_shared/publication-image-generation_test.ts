import { assert, assertEquals, assertMatch, assertNotEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  ensurePublicationPrimaryImage,
  PublicationImageGenerationError,
  publicationImageCreditCost,
  publicationImagePrompt,
  shouldGeneratePrimary,
  varyPublicationPhotos,
} from './publication-image-generation.ts';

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

Deno.test('créditos da imagem usam as tarifas de entrada e saída do modelo', () => {
  const cost = publicationImageCreditCost({
    input_tokens_details: { text_tokens: 100, image_tokens: 50 },
    output_tokens_details: { image_tokens: 1000, text_tokens: 0 },
  });
  assertEquals(cost, 0.1236);
  assertEquals(publicationImageCreditCost(undefined), 0);
});

type ReadQuery = {
  eq: () => ReadQuery;
  not: () => ReadQuery;
  in: () => ReadQuery;
  order: () => ReadQuery;
  limit: () => ReadQuery;
  maybeSingle: () => Promise<{ data: unknown; error: null }>;
};

function dbWithReads(rows: unknown[]): SupabaseClient {
  let index = 0;
  return {
    from: () => {
      const row = rows[index++] ?? null;
      const query: ReadQuery = {
        eq: () => query,
        not: () => query,
        in: () => query,
        order: () => query,
        limit: () => query,
        maybeSingle: () => Promise.resolve({ data: row, error: null }),
      };
      return { select: () => query };
    },
  } as unknown as SupabaseClient;
}

const generationInput = {
  userId: 'user-1', productKey: 'product-1', title: 'Fone TWS',
  referenceUrl: 'https://example.com/fone.jpg', plan: 'base' as const, background: false,
};

Deno.test('foto já concluída é reutilizada sem outra chamada paga', async () => {
  const db = dbWithReads([{ id: 'generation-1', image_url: 'https://example.com/gerada.png', status: 'completed', credits_used: 0.1 }]);
  let editCalls = 0;
  const result = await ensurePublicationPrimaryImage(db, generationInput, {
    editImageFn: () => { editCalls++; return Promise.resolve({}); },
  });
  assertEquals(result, { imageUrl: 'https://example.com/gerada.png', generationId: 'generation-1', reused: true, creditsUsed: 0.1 });
  assertEquals(editCalls, 0);
});

Deno.test('resultado incerto não é reenviado nem gera outra cobrança', async () => {
  const db = dbWithReads([null, { id: 'generation-2', status: 'uncertain' }]);
  let editCalls = 0;
  const error = await assertRejects(() => ensurePublicationPrimaryImage(db, generationInput, {
    editImageFn: () => { editCalls++; return Promise.resolve({}); },
  }), PublicationImageGenerationError);
  assertEquals(error.code, 'IMAGE_GENERATION_UNCERTAIN');
  assertEquals(error.queue, false);
  assertEquals(editCalls, 0);
});
