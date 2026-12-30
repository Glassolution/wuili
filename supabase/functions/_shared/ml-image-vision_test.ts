import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { imageEvidencePrefix } from './ml-image-criterion.ts';
import { fotoBaixavel, imageInput, isInconclusiveImageReason, parseImageVerdict, reclassifySavedEvidence } from './ml-image-input.ts';
import { IMAGE_CRITERION_VERSION } from './ml-image-criterion.ts';
import { primarySizeDecision } from './ml-primary-size.ts';
import { conferirFotosRestantes, falhaSoDestaFoto, filterCleanImagesCached } from './ml-image-vision.ts';
import { imageProductDecision, sequentialVision } from './ml-vision-policy.ts';
import { IMAGE_VISION_MODELS, requestImageVision, shouldUseDirectGemini, visionCreditCost } from './ml-vision-request.ts';
import { IMAGE_VISION_PIPELINES } from './ml-image-criterion.ts';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

Deno.test('falha ou JSON sem booleano não aprova nem reprova foto', () => {
  for (const raw of [null, '', '{}', '{"clean":"true"}', 'invalid']) assertEquals(parseImageVerdict(raw).clean, null);
});
Deno.test('decisões explícitas preservam foto limpa e rejeição real', () => {
  assertEquals(parseImageVerdict('{"veredito":"aprovada","codigo":"OK","localizacao":"FUNDO_LIMPO","justificativa":"foto limpa"}').clean, true);
  assertEquals(parseImageVerdict('{"veredito":"reprovada","codigo":"MARCA_DAGUA","localizacao":"SOBRE_FOTO","justificativa":"marca de água"}').clean, false);
});
Deno.test('falhas antigas de leitura não são cache de reprovação', () => {
  assertEquals(isInconclusiveImageReason('não foi possível validar visualmente a imagem'), true);
  assertEquals(isInconclusiveImageReason('resposta inválida na validação visual'), true);
  assertEquals(isInconclusiveImageReason('marca de água'), false);
});
Deno.test('false por download, formato, timeout, IA ou resposta ilegível é inconclusivo', () => {
  for (const reason of ['falha download', 'formato não suportado', 'timeout', 'erro da IA', 'resposta ilegível', '']) {
    assertEquals(parseImageVerdict(JSON.stringify({ clean: false, reason })).clean, null);
  }
});
Deno.test('vazio ou misto inconclusivo nunca bloqueia; só rejeição explícita bloqueia', () => {
  assertEquals(imageProductDecision({ clean: [], rejected: [], inconclusive: [] }), 'inconclusive');
  assertEquals(imageProductDecision({ clean: [], rejected: [{ url: 'a', reason: 'texto promocional' }], inconclusive: [{ url: 'b', reason: 'timeout' }] }), 'inconclusive');
  assertEquals(imageProductDecision({ clean: [], rejected: [{ url: 'a', reason: 'texto promocional' }], inconclusive: [] }), 'rejected');
  assertEquals(imageProductDecision({ clean: ['a'], rejected: [], inconclusive: [] }), 'approved');
});
Deno.test('nome suspeito da URL não é reprovação visual', async () => {
  let writes = 0;
  const db = { from: () => ({ select: () => ({ in: () => Promise.resolve({ data: [] }) }), upsert: () => { writes++; return Promise.resolve({}); } }) } as unknown as SupabaseClient;
  const result = await filterCleanImagesCached(db, ['https://example.com/banner.jpg'], { maxChecks: 0, dryRun: true });
  assertEquals(result.rejected.length, 0);
  assertEquals(result.inconclusive.length, 1);
  assertEquals(writes, 0);
});
Deno.test('dry-run com aprovação nova não grava cache', async () => {
  let writes = 0;
  const db = { from: () => ({ select: () => ({ in: () => Promise.resolve({ data: [] }) }), upsert: () => { writes++; return Promise.resolve({}); } }) } as unknown as SupabaseClient;
  const original = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(new Response(JSON.stringify({ id: 'dry-test', choices: [{ message: { content: '{"veredito":"aprovada","codigo":"OK","localizacao":"FUNDO_LIMPO","justificativa":"foto limpa"}' } }] }), { headers: { 'Content-Type': 'application/json' } }));
  try {
    const result = await filterCleanImagesCached(db, ['https://example.com/photo.jpg'], { dryRun: true });
    assertEquals(result.clean, ['https://example.com/photo.jpg']);
    assertEquals(writes, 0);
  } finally { globalThis.fetch = original; }
});
Deno.test('erro da IA não interrompe próximo item nem grava reprovação', async () => {
  let writes = 0;
  let calls = 0;
  const db = { from: () => ({ select: () => ({ in: () => Promise.resolve({ data: [] }) }), upsert: () => { writes++; return Promise.resolve({}); } }) } as unknown as SupabaseClient;
  const original = globalThis.fetch;
  globalThis.fetch = () => { calls++; return calls === 1
    ? Promise.resolve(new Response('error', { status: 500 }))
    : Promise.resolve(new Response(JSON.stringify({ id: 'next-test', choices: [{ message: { content: '{"veredito":"aprovada","codigo":"OK","localizacao":"FUNDO_LIMPO","justificativa":"foto limpa"}' } }] }), { headers: { 'Content-Type': 'application/json' } })); };
  try {
    const result = await filterCleanImagesCached(db, ['https://example.com/a.jpg', 'https://example.com/b.jpg'], { dryRun: true });
    assertEquals(result.clean.length > 0, true);
    assertEquals(result.inconclusive.length > 0, true);
    assertEquals(result.rejected.length, 0);
    assertEquals(writes, 0);
  } finally { globalThis.fetch = original; }
});
Deno.test('foto da fornecedora é enviada com bytes e MIME real', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/webp' } }));
  try { assertEquals(await imageInput('https://arquivos.c7drop.com.br/test.webp'), 'data:image/webp;base64,AQID'); }
  finally { globalThis.fetch = original; }
});
Deno.test('cache inconclusivo não rejeita nem grava resultado com análise pendente', async () => {
  const rows = [{ url: 'https://example.com/photo.jpg', clean: false, reason: 'não foi possível validar visualmente a imagem', checked_at: new Date().toISOString() }];
  let writes = 0;
  const db = { from: () => ({ select: () => ({ in: () => Promise.resolve({ data: rows }) }), upsert: () => { writes++; return Promise.resolve({}); } }) } as unknown as SupabaseClient;
  const result = await filterCleanImagesCached(db, [rows[0].url], { maxChecks: 0 });
  assertEquals(result.clean.length, 0);
  assertEquals(result.rejected.length, 0);
  assertEquals(result.inconclusive.length, 1);
  assertEquals(writes, 0);
});
Deno.test('reprovação visual conclusiva permanece bloqueada no cache', async () => {
  const rows = [{ url: 'https://example.com/photo.jpg', clean: false, reason: parseImageVerdict(JSON.stringify({ veredito: 'reprovada', codigo: 'MARCA_DAGUA', localizacao: 'SOBRE_FOTO', justificativa: 'marca de água' }), false).reason, checked_at: new Date().toISOString() }];
  const db = { from: () => ({ select: () => ({ in: () => Promise.resolve({ data: rows }) }) }) } as unknown as SupabaseClient;
  const result = await filterCleanImagesCached(db, [rows[0].url]);
  assertEquals(result.clean.length, 0);
  assertEquals(result.rejected.length, 1);
  assertEquals(result.inconclusive.length, 0);
});
Deno.test('rótulo físico e embalagem original são aprovados', () => {
  for (const location of ['PRODUTO', 'EMBALAGEM']) {
    assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'aprovada', codigo: 'OK', localizacao: location, justificativa: 'Texto impresso na etiqueta da embalagem' })).clean, true);
  }
});
Deno.test('rejeição atribuída a impressão física não é prova de sobreposição', () => {
  assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'reprovada', codigo: 'SOBREPOSICAO_TEXTO', localizacao: 'EMBALAGEM', justificativa: 'Especificações impressas' })).clean, null);
});
Deno.test('medidas sobrepostas não dependem da palavra texto', () => {
  for (const reason of ['Medidas e setas sobrepostas indicando dimensões', 'Texto com dimensões']) {
    assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'reprovada', codigo: 'MEDIDA_SOBREPOSTA', localizacao: 'SOBRE_FOTO', justificativa: reason }), true).clean, false);
  }
});
Deno.test('colagem e ausência do produto exigem evidência na imagem inteira', () => {
  for (const code of ['COLAGEM', 'SEM_PRODUTO']) {
    assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'reprovada', codigo: code, localizacao: 'IMAGEM_INTEIRA', justificativa: 'Evidência visual identificada' }), true).clean, false);
    assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'reprovada', codigo: code, localizacao: 'DESCONHECIDA', justificativa: 'Evidência visual identificada' })).clean, null);
  }
});
Deno.test('resposta antiga sem evidência estruturada exige análise nova', () => {
  assertEquals(parseImageVerdict('{"clean":false,"reason":"texto na embalagem"}').clean, null);
});
Deno.test('cache de critério antigo não rejeita nem desbloqueia produto', async () => {
  let writes = 0;
  const rows = [{ url: 'https://example.com/pack.jpg', clean: false, reason: 'texto na embalagem', checked_at: new Date().toISOString() }];
  const db = { from: () => ({ select: () => ({ in: () => Promise.resolve({ data: rows }) }), upsert: () => { writes++; return Promise.resolve({}); } }) } as unknown as SupabaseClient;
  const result = await filterCleanImagesCached(db, [rows[0].url], { maxChecks: 0, dryRun: true });
  assertEquals(result.rejected.length, 0);
  assertEquals(result.inconclusive.length, 1);
  assertEquals(writes, 0);
});

Deno.test('principal aprova pelo código OK e cache tem escopo próprio', () => {
  const data = { veredito: 'aprovada', codigo: 'OK', localizacao: 'EMBALAGEM', justificativa: 'Etiqueta física original' };
  assertEquals(parseImageVerdict(JSON.stringify(data), true).clean, true);
  assertEquals(parseImageVerdict(JSON.stringify({ ...data, codigo: 'EMBALAGEM_PRINCIPAL', veredito: 'reprovada' }), true).clean, false);
  assertEquals(imageEvidencePrefix(true) === imageEvidencePrefix(false), false);
});
Deno.test('qualquer localização é aceita e não decide o veredito', () => {
  for (const localizacao of ['IMAGEM_INTEIRA', 'CANTO_SUPERIOR', 'DESCONHECIDA', '', 42, null]) {
    assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'reprovada', codigo: 'MARCA_DAGUA', localizacao, justificativa: "marca d'água" })).clean, false);
    assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'reprovada', codigo: 'INSERCAO_CIRCULAR', localizacao, justificativa: 'inserção' }), true).clean, false);
    assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'aprovada', codigo: 'OK', localizacao, justificativa: 'foto limpa' }), true).clean, true);
    assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'inconclusiva', codigo: 'FALHA_TECNICA', localizacao, justificativa: 'não deu' })).clean, null);
  }
  assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'reprovada', codigo: 'MARCA_DAGUA', localizacao: 7, justificativa: 'x' })).evidence.localizacao, 'DESCONHECIDA');
});
Deno.test('banner e inserção circular têm rejeição codificada sem regex do motivo', () => {
  for (const codigo of ['SOBREPOSICAO_TEXTO', 'INSERCAO_CIRCULAR']) {
    assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'reprovada', codigo, localizacao: 'SOBRE_FOTO', justificativa: 'Arte de divulgação adicionada' }), true).clean, false);
  }
});
Deno.test('cerca JSON completa preserva validação estrita do conteúdo', () => {
  const raw = JSON.stringify({ veredito: 'aprovada', codigo: 'OK', localizacao: 'FUNDO_LIMPO', justificativa: 'Fundo limpo' });
  for (const wrapper of ['```json\n' + raw + '\n```', '```\n' + raw + '\n```', '  ```JSON\r\n' + raw + '\r\n```  ']) {
    assertEquals(parseImageVerdict(wrapper, true).clean, true);
  }
  const rejected = JSON.stringify({ veredito: 'reprovada', codigo: 'MARCA_DAGUA', localizacao: 'SOBRE_FOTO', justificativa: 'Marca sobreposta' });
  assertEquals(parseImageVerdict('```json\n' + rejected + '\n```').clean, false);
});
Deno.test('fora do esquema ou cerca incompleta/prosa permanece inconclusivo', () => {
  const raw = JSON.stringify({ veredito: 'aprovada', codigo: 'OK', localizacao: 'PRODUTO', justificativa: 'Produto físico' });
  for (const invalid of ['Prosa\n```json\n' + raw + '\n```', '```json\n' + raw, '```js\n' + raw + '\n```', '```json\n' + raw.slice(0, -1) + ',"extra":true}\n```', raw.slice(0, -1) + ',"extra":true}', raw.replace('"OK"', '"inventado"')]) assertEquals(parseImageVerdict(invalid).clean, null);
});
Deno.test('primeira foto aceita exige principal mesmo após rejeição da primeira URL', async () => {
  const urls = ['https://example.com/rejected.jpg', 'https://example.com/gallery.jpg'];
  const rows = [
    { url: urls[0], clean: false, reason: parseImageVerdict(JSON.stringify({ veredito: 'reprovada', codigo: 'MARCA_DAGUA', localizacao: 'SOBRE_FOTO', justificativa: 'Logo sobreposto' }), false).reason, checked_at: new Date().toISOString() },
    { url: urls[1], clean: true, reason: parseImageVerdict(JSON.stringify({ veredito: 'aprovada', codigo: 'OK', localizacao: 'PRODUTO', justificativa: 'Foto de galeria' }), false).reason, checked_at: new Date().toISOString() },
  ];
  const db = { from: () => ({ select: () => ({ in: () => Promise.resolve({ data: rows }) }) }) } as unknown as SupabaseClient;
  const result = await filterCleanImagesCached(db, urls, { maxChecks: 0, dryRun: true });
  // Sem principal confirmada, a melhor foto limpa (galeria aprovada com código OK) vira a principal.
  assertEquals(result.clean, [urls[1]]);
  assertEquals(result.rejected.length, 1);
});
Deno.test('sem principal aprovada usa foto limpa OK, nunca foto com texto/medida', async () => {
  const urls = ['https://example.com/spec.jpg', 'https://example.com/limpa.jpg'];
  const gal = (codigo: string) => parseImageVerdict(JSON.stringify({ veredito: 'aprovada', codigo, localizacao: 'PRODUTO', justificativa: 'galeria' }), false).reason;
  const rows = [
    { url: urls[0], clean: true, reason: gal('MEDIDA_SOBREPOSTA'), checked_at: new Date().toISOString() },
    { url: urls[1], clean: true, reason: gal('OK'), checked_at: new Date().toISOString() },
  ];
  const db = { from: () => ({ select: () => ({ in: () => Promise.resolve({ data: rows }) }) }) } as unknown as SupabaseClient;
  const result = await filterCleanImagesCached(db, urls, { maxChecks: 0, dryRun: true });
  assertEquals(result.clean[0], urls[1]);
  const onlySpec = await filterCleanImagesCached(db, [urls[0]], { maxChecks: 0, dryRun: true });
  assertEquals(onlySpec.clean.length, 0);
});

Deno.test('medida e inserção secundária mudam por código sem IA e preservam código', () => {
  for (const codigo of ['MEDIDA_SOBREPOSTA', 'INSERCAO_CIRCULAR'] as const) {
    const original = { veredito: 'reprovada', codigo, localizacao: 'SOBRE_FOTO', justificativa: 'evidência salva' } as const;
    const secondary = reclassifySavedEvidence(original);
    assertEquals(secondary.veredito, 'aprovada');
    assertEquals(secondary.codigo, codigo);
    assertEquals(parseImageVerdict(JSON.stringify(secondary)).clean, true);
    assertEquals(reclassifySavedEvidence(original, true).veredito, 'reprovada');
  }
});
Deno.test('texto e colagem antigos exigem revisão sem regex de justificativa', () => {
  for (const codigo of ['SOBREPOSICAO_TEXTO', 'COLAGEM'] as const) assertEquals(reclassifySavedEvidence({ veredito: 'reprovada', codigo, localizacao: 'SOBRE_FOTO', justificativa: 'promoção ou especificação' }).veredito, 'inconclusiva');
});
Deno.test('aprovação por medida ou inserção não ignora evidência promocional', () => {
  for (const codigo of ['MEDIDA_SOBREPOSTA', 'INSERCAO_CIRCULAR'] as const) {
    for (const justificativa of ['arte promocional', 'arte publicitária', 'textos de divulgação', 'banner', 'arte gráfica']) {
      assertEquals(reclassifySavedEvidence({ veredito: 'aprovada', codigo, localizacao: 'SOBRE_FOTO', justificativa }).veredito, 'inconclusiva');
    }
    assertEquals(reclassifySavedEvidence({ veredito: 'reprovada', codigo, localizacao: 'SOBRE_FOTO', justificativa: 'Detalhe da parte interna' }).veredito, 'aprovada');
  }
});
Deno.test('principal mínimo 500x500 em ambas as dimensões', () => {
  assertEquals(primarySizeDecision(500, 500), 'eligible');
  assertEquals(primarySizeDecision(499, 1000), 'too_small');
  assertEquals(primarySizeDecision(1000, 499), 'too_small');
});
Deno.test('secundárias rejeitam só códigos proibidos e embalagem não é principal', () => {
  for (const codigo of ['CONTATO_QR', 'BANNER_PROMOCIONAL', 'PRECO_FRETE', 'SELO_ML', 'VARIOS_PRODUTOS']) assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'reprovada', codigo, localizacao: 'IMAGEM_INTEIRA', justificativa: 'evidência identificada' })).clean, false);
  assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'aprovada', codigo: 'OK', localizacao: 'EMBALAGEM', justificativa: 'embalagem' })).clean, true);
  assertEquals(parseImageVerdict(JSON.stringify({ veredito: 'reprovada', codigo: 'EMBALAGEM_PRINCIPAL', localizacao: 'EMBALAGEM', justificativa: 'embalagem' }), true).clean, false);
});
Deno.test('publicação reordena principal elegível sem perder secundária original', async () => {
  const urls = ['https://example.com/pack.jpg', 'https://example.com/clean.jpg'];
  const ok = { veredito: 'aprovada', codigo: 'OK', localizacao: 'FUNDO_LIMPO', justificativa: 'produto limpo' };
  const rows = urls.map((url, i) => ({ url, clean: true, checked_at: new Date().toISOString(), reason: `[${IMAGE_CRITERION_VERSION}] roles: ` + JSON.stringify({ secondary: i === 0 ? { ...ok, localizacao: 'EMBALAGEM' } : ok, primary: i === 0 ? { veredito: 'reprovada', codigo: 'EMBALAGEM_PRINCIPAL', localizacao: 'EMBALAGEM', justificativa: 'embalagem' } : ok }) }));
  const db = { from: () => ({ select: () => ({ in: () => Promise.resolve({ data: rows }) }) }) } as unknown as SupabaseClient;
  const result = await filterCleanImagesCached(db, urls, { maxChecks: 0, dryRun: true });
  assertEquals(result.clean, [urls[1], urls[0]]);
});

Deno.test('dupla checagem: foto só passa se os dois modelos aprovarem', async () => {
  const ok = { clean: true, reason: 'ok' };
  const no = { clean: false, reason: 'marca' };
  const calls: string[] = [];
  const ask = (answers: Record<string, unknown>) => (m: string) => { calls.push(m); const a = answers[m]; if (a instanceof Error) throw a; return Promise.resolve(a as { clean: boolean | null; reason: string }); };
  assertEquals((await sequentialVision(['g', 't'], ask({ g: ok, t: ok }))).clean, true);
  assertEquals((await sequentialVision(['g', 't'], ask({ g: ok, t: no }))).clean, false);
  calls.length = 0;
  assertEquals((await sequentialVision(['g', 't'], ask({ g: no, t: ok }))).clean, false);
  assertEquals(calls, ['g']);
});

Deno.test('secundária aprovada e principal explicitamente reprovada não é falha técnica', async () => {
  const url = 'https://example.com/pack.jpg';
  const evidence = { veredito: 'aprovada', codigo: 'OK', localizacao: 'PRODUTO', justificativa: 'Produto e embalagem' };
  const rows = [{ url, clean: true, checked_at: new Date().toISOString(), reason: `[${IMAGE_CRITERION_VERSION}] roles: ` + JSON.stringify({ secondary: evidence, primary: { ...evidence, veredito: 'reprovada', codigo: 'EMBALAGEM_PRINCIPAL' } }) }];
  const db = { from: () => ({ select: () => ({ in: () => Promise.resolve({ data: rows }) }) }) } as unknown as SupabaseClient;
  const result = await filterCleanImagesCached(db, [url], { maxChecks: 0, dryRun: true });
  assertEquals(result.inconclusive.length, 0);
  assertEquals(result.primaryRejected?.length, 1);
  assertEquals(result.secondaryApproved, [url]);
  // Regra 09/11: sem principal aprovada, a foto limpa OK da galeria assume a principal.
  assertEquals(result.clean, [url]);
  assertEquals(imageProductDecision(result), 'approved');
});
Deno.test('principal pendente ou falha técnica nunca vira rejeição conclusiva', () => {
  assertEquals(imageProductDecision({ clean: [], rejected: [], inconclusive: [{ url: 'b', reason: 'timeout' }], secondaryApproved: ['a', 'b'], primaryRejected: [{ url: 'a', reason: 'embalagem' }] }), 'inconclusive');
});
Deno.test('dupla checagem: falha, tempo esgotado ou formato inválido em qualquer modelo fica inconclusiva', async () => {
  const ok = { clean: true, reason: 'ok' };
  const ask = (a: unknown, b: unknown) => (m: string) => { const x = m === 'g' ? a : b; return x instanceof Error ? Promise.reject(x) : Promise.resolve(x as { clean: boolean | null; reason: string }); };
  assertEquals((await sequentialVision(['g', 't'], ask(ok, new Error('timeout')))).clean, null);
  assertEquals((await sequentialVision(['g', 't'], ask(ok, { clean: null, reason: 'resposta fora do esquema' }))).clean, null);
  assertEquals((await sequentialVision(['g', 't'], ask(new Error('503'), ok))).clean, null);
  assertEquals((await sequentialVision(['g', 't'], ask({ clean: null, reason: 'x' }, ok))).clean, null);
});
Deno.test('fotos usam somente Gemini 3.8 e não existe pipeline 3.6/GPT para novas chamadas', () => {
  assertEquals(IMAGE_VISION_MODELS, ['google/gemini-3.8-flash']);
  assertEquals(IMAGE_CRITERION_VERSION, 'two-level-v6-2026-11-14+gemini-3.8-flash');
  assertEquals(Object.keys(IMAGE_VISION_PIPELINES), ['gemini']);
});
Deno.test('crédito esgotado usa Gemini direto; negação de provedor não troca de caminho', () => {
  assertEquals(shouldUseDirectGemini(402), true);
  assertEquals(shouldUseDirectGemini(403, 'credit_limit_reached'), true);
  assertEquals(shouldUseDirectGemini(403, 'provider_access_denied'), false);
  assertEquals(shouldUseDirectGemini(429), false);
});
Deno.test('custo do alerta usa tarifa Gemini 3.8 e desconto de cache', () => {
  const cost = visionCreditCost({ prompt_tokens: 1000, completion_tokens: 100, prompt_tokens_details: { cached_tokens: 200 } });
  assertEquals(Math.abs(cost - 0.00396) < 1e-12, true);
});
Deno.test('402 do gateway usa a mesma chave direta do suporte sem nova tentativa no gateway', async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get('GEMINI_API_KEY');
  Deno.env.set('GEMINI_API_KEY', 'teste-sem-segredo');
  const urls: string[] = [];
  globalThis.fetch = (input) => {
    urls.push(String(input));
    if (urls.length === 1) return Promise.resolve(new Response(JSON.stringify({ error: { type: 'credit_limit_reached', message: 'sem créditos' } }), { status: 402, headers: { 'Content-Type': 'application/json' } }));
    return Promise.resolve(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"veredito":"aprovada","codigo":"OK","localizacao":"FUNDO_LIMPO","justificativa":"foto limpa"}' }] } }] }), { headers: { 'Content-Type': 'application/json' } }));
  };
  try {
    const result = await requestImageVision('https://example.com/new-photo.jpg');
    assertEquals(result.provider, 'gemini_direct');
    assertEquals(result.creditCost, 0);
    assertEquals(urls.length, 2);
    assertEquals(urls[1].includes('generativelanguage.googleapis.com'), true);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) Deno.env.delete('GEMINI_API_KEY'); else Deno.env.set('GEMINI_API_KEY', originalKey);
  }
});

function publicationDb(cacheRows: unknown[]) {
  const writes: Array<Record<string, unknown>> = [];
  const db = {
    from(table: string) {
      if (table === 'catalog_image_analysis_results') return {
        select: () => ({ in: () => ({ like: () => ({ order: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }) }) }) }),
        insert: (row: Record<string, unknown>) => { writes.push(row); return Promise.resolve({ error: null }); },
      };
      if (table === 'ml_image_vision_cache') return { select: () => ({ in: () => Promise.resolve({ data: cacheRows, error: null }) }) };
      throw new Error(`tabela inesperada: ${table}`);
    },
    rpc(name: string) {
      if (name === 'publication_image_gate' || name === 'record_publication_image_usage') return Promise.resolve({ data: true, error: null });
      if (name === 'claim_publication_image_analysis_v2') return Promise.resolve({ data: [{ claimed: true, claim_status: 'claimed', inconclusive_attempts: 0, retry_after: null }], error: null });
      if (name === 'finish_publication_image_analysis') return Promise.resolve({ data: null, error: null });
      return Promise.resolve({ data: null, error: null });
    },
  } as unknown as SupabaseClient;
  return { db, writes };
}

Deno.test('publicação reutiliza URL conhecida e analisa todas as fotos novas, sem parar na terceira', async () => {
  const urls = ['a', 'b', 'c', 'd'].map(x => `https://example.com/${x}.jpg`);
  const ok = { veredito: 'aprovada', codigo: 'OK', localizacao: 'FUNDO_LIMPO', justificativa: 'foto limpa' };
  const cacheRows = [{ url: urls[0], clean: true, checked_at: new Date().toISOString(), reason: `[${IMAGE_CRITERION_VERSION}] roles: ${JSON.stringify({ secondary: ok, primary: ok })}` }];
  const { db, writes } = publicationDb(cacheRows);
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (_input, init) => {
    const body = JSON.parse(String(init?.body));
    const content = body.messages?.[1]?.content;
    const image = Array.isArray(content) ? content.find((part: { type?: string }) => part.type === 'image_url') : null;
    calls.push(image?.image_url?.url ?? 'data-url');
    return Promise.resolve(new Response(JSON.stringify({ id: 'test', choices: [{ message: { content: JSON.stringify(ok) } }] }), { headers: { 'Content-Type': 'application/json' } }));
  };
  try {
    const result = await filterCleanImagesCached(db, urls, { publication: { productId: '123e4567-e89b-42d3-a456-426614174000', title: 'Teste' } });
    assertEquals(calls.length, 3);
    assertEquals(calls.some(call => call.endsWith('/a.jpg')), false);
    assertEquals(result.clean.length, 4);
    assertEquals(writes.length, 3);
  } finally { globalThis.fetch = original; }
});

Deno.test('produto com todas as fotos aprovadas publica sem chamar IA', async () => {
  const ok = { veredito: 'aprovada', codigo: 'OK', localizacao: 'FUNDO_LIMPO', justificativa: 'foto limpa' };
  const urls = ['a', 'b', 'c'].map(x => `https://example.com/${x}.jpg`);
  const cacheRows = urls.map((url, index) => ({ url, clean: true, checked_at: new Date().toISOString(), reason: `[${IMAGE_CRITERION_VERSION}] roles: ${JSON.stringify({ secondary: ok, ...(index === 0 ? { primary: ok } : {}) })}` }));
  const { db } = publicationDb(cacheRows);
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = () => { calls++; return Promise.reject(new Error('IA não deveria ser chamada')); };
  try {
    const result = await filterCleanImagesCached(db, urls, { publication: { productId: '123e4567-e89b-42d3-a456-426614174000', title: 'Teste' } });
    assertEquals(result.clean, urls);
    assertEquals(calls, 0);
  } finally { globalThis.fetch = original; }
});

Deno.test('nova análise da mesma foto (após inconclusiva) grava evidência com chave própria', async () => {
  const ok = { veredito: 'aprovada', codigo: 'OK', localizacao: 'FUNDO_LIMPO', justificativa: 'foto limpa' };
  const url = 'https://example.com/retry.jpg';
  const keys: string[] = [];
  for (let i = 0; i < 2; i++) {
    const { db, writes } = publicationDb([]);
    const original = globalThis.fetch;
    globalThis.fetch = () => Promise.resolve(new Response(JSON.stringify({ id: 't', choices: [{ message: { content: JSON.stringify(ok) } }] }), { headers: { 'Content-Type': 'application/json' } }));
    try {
      await filterCleanImagesCached(db, [url], { publication: { productId: '123e4567-e89b-42d3-a456-426614174000', title: 'Teste' } });
    } finally { globalThis.fetch = original; }
    keys.push(String(writes[0]?.record_key));
  }
  assertEquals(keys[0] === keys[1], false);
  assertEquals(keys.every(k => k.includes(url)), true);
});

Deno.test('evidência gravada preenche todas as colunas obrigatórias', async () => {
  const ok = { veredito: 'aprovada', codigo: 'OK', localizacao: 'FUNDO_LIMPO', justificativa: 'foto limpa' };
  const { db, writes } = publicationDb([]);
  const original = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(new Response(JSON.stringify({ id: 't', choices: [{ message: { content: JSON.stringify(ok) } }] }), { headers: { 'Content-Type': 'application/json' } }));
  try {
    await filterCleanImagesCached(db, ['https://example.com/x.jpg'], { publication: { productId: '123e4567-e89b-42d3-a456-426614174000', title: 'Teste' } });
  } finally { globalThis.fetch = original; }
  // Mirrors NOT NULL columns without default in catalog_image_analysis_results.
  for (const col of ['run_id', 'record_key', 'image_url', 'verdict', 'reason_code', 'evidence_location', 'justification', 'criterion_version', 'model', 'analyzed_at', 'method']) {
    assertEquals(writes[0]?.[col] !== undefined && writes[0]?.[col] !== null, true, `coluna ${col}`);
  }
});

Deno.test('erro ao gravar evidência vira erro interno, separado de falha da IA', async () => {
  const ok = { veredito: 'aprovada', codigo: 'OK', localizacao: 'FUNDO_LIMPO', justificativa: 'foto limpa' };
  const { db } = publicationDb([]);
  const base = db.from.bind(db);
  (db as unknown as { from: (t: string) => unknown }).from = (t: string) => t === 'catalog_image_analysis_results'
    ? { ...(base(t) as object), insert: () => Promise.resolve({ error: { message: 'violates not-null constraint' } }) }
    : base(t);
  const original = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(new Response(JSON.stringify({ id: 't', choices: [{ message: { content: JSON.stringify(ok) } }] }), { headers: { 'Content-Type': 'application/json' } }));
  try {
    const result = await filterCleanImagesCached(db, ['https://example.com/y.jpg'], { publication: { productId: '123e4567-e89b-42d3-a456-426614174000', title: 'Teste' } });
    assertEquals(result.internalErrors?.length, 1);
    assertEquals(result.clean.length, 0);
    assertEquals(result.rejected.length, 0);
  } finally { globalThis.fetch = original; }
});

Deno.test('structured-pt-v3: aprovação OK reaproveitada e reprovação válida preservada sem IA', async () => {
  const urls = ['a', 'b', 'c', 'rejected'].map(x => `https://arquivos.c7drop.com.br/${x}.png`);
  const ok = { veredito: 'aprovada', codigo: 'OK', localizacao: 'FUNDO_LIMPO', justificativa: 'Foto limpa' };
  const cache = urls.map((url, i) => ({ url, clean: i < 3, checked_at: '2026-11-08', reason: '[structured-pt-v3-2026-11-08] galeria: ' + JSON.stringify(i < 3 ? ok : { ...ok, veredito: 'reprovada', codigo: 'MARCA_DAGUA' }) }));
  const { db } = publicationDb(cache);
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (_input, init) => {
    if (init?.method === 'POST') { calls++; return Promise.reject(new Error('Não deve analisar')); }
    const png = new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,1,244,0,0,1,244,8,2,0,0,0,0,0,0,0]);
    return Promise.resolve(new Response(png, { headers: { 'Content-Type': 'image/png' } }));
  };
  try {
    const result = await filterCleanImagesCached(db, urls, { publication: { title: 'Legacy' } });
    assertEquals(result.clean, urls.slice(0, 3));
    assertEquals(result.rejected.map(x => x.url), [urls[3]]);
    assertEquals(calls, 0);
  } finally { globalThis.fetch = original; }
});

Deno.test('reprovação antiga por inserção circular é reanalisada, nunca aprovada automaticamente', async () => {
  const url = 'https://example.com/ambiguous.jpg';
  const reason = '[structured-pt-v3-2026-11-08] galeria: ' + JSON.stringify({ veredito: 'reprovada', codigo: 'INSERCAO_CIRCULAR', localizacao: 'SOBRE_FOTO', justificativa: 'Detalhe ampliado' });
  const { db } = publicationDb([{ url, clean: false, checked_at: '2026-11-08', reason }]);
  const rpc = db.rpc.bind(db);
  let observed: unknown;
  (db as unknown as { rpc: (name: string, args?: Record<string, unknown>) => unknown }).rpc = (name, args) => {
    if (name === 'claim_publication_image_analysis_v2') observed = args?.p_observed_reason;
    return rpc(name);
  };
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = () => { calls++; return Promise.resolve(new Response(JSON.stringify({ id: 'legacy-call', choices: [{ message: { content: JSON.stringify({ veredito: 'reprovada', codigo: 'BANNER_PROMOCIONAL', localizacao: 'SOBRE_FOTO', justificativa: 'Promoção' }) } }] }), { headers: { 'Content-Type': 'application/json' } })); };
  try {
    const result = await filterCleanImagesCached(db, [url], { publication: { title: 'Legacy' } });
    assertEquals(observed, reason);
    assertEquals(calls, 1);
    assertEquals(result.clean.length, 0);
    assertEquals(result.rejected.length, 1);
  } finally { globalThis.fetch = original; }
});

Deno.test('foto do nosso Storage é baixada; caminho privado e outros sites não', () => {
  const nosso = 'https://projeto.supabase.co';
  assertEquals(fotoBaixavel(new URL(nosso + '/storage/v1/object/public/product-images/a.png'), nosso), true);
  assertEquals(fotoBaixavel(new URL(nosso + '/rest/v1/profiles'), nosso), false);
  assertEquals(fotoBaixavel(new URL('https://outro.supabase.co/storage/v1/object/public/a.png'), nosso), false);
  assertEquals(fotoBaixavel(new URL('https://arquivos.c7integra.com.br/a.png'), ''), true);
});
Deno.test('404 de foto enviada por endereço não derruba a fila; em bytes é falha do modelo', () => {
  assertEquals(falhaSoDestaFoto('https://x/a.jpg', { httpStatus: 404 }), true);
  assertEquals(falhaSoDestaFoto('data:image/png;base64,AQ', { httpStatus: 404 }), false);
  assertEquals(falhaSoDestaFoto('https://x/a.jpg', { httpStatus: 402 }), false);
});

/** Banco falso da publicação: vereditos salvos e nenhuma chamada de IA. */
function bancoComVereditos(urls: string[], chamadas: string[]) {
  const linhas = urls.map(image_url => ({
    image_url, image_role: 'secondary', verdict: 'aprovada', reason_code: 'OK', evidence_location: 'FUNDO_LIMPO', justification: 'ok',
    criterion_version: 'two-level-v6-2026-11-14', model: 'google/gemini-3.8-flash', analyzed_at: '2026-12-29T00:00:00Z', run_id: image_url,
  }));
  const q = (data: unknown[]) => { const o: Record<string, unknown> = {}; for (const n of ['select', 'in', 'like', 'order']) o[n] = () => o; o.limit = () => Promise.resolve({ data, error: null }); o.then = (f: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(f); return o; };
  return { from: (t: string) => q(t === 'catalog_image_analysis_results' ? linhas : []), rpc: (n: string) => { chamadas.push(n); return Promise.resolve({ data: true, error: null }); } } as unknown as SupabaseClient;
}
Deno.test('foto criada pela Velo com tamanho bom vira principal; foto apagada na origem só sai da lista', async () => {
  Deno.env.set('SUPABASE_URL', 'https://projeto.supabase.co');
  const gerada = 'https://projeto.supabase.co/storage/v1/object/public/product-images/u/publicacoes/a.png';
  const outras = ['https://arquivos.c7drop.com.br/1.jpg', 'https://arquivos.c7drop.com.br/2.jpg'];
  const apagada = 'https://c7drop.com.br/wp-content/x.png';
  const png = new Uint8Array(33); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 4, 0, 0, 0, 4, 0]);
  const original = globalThis.fetch;
  globalThis.fetch = ((u: string) => Promise.resolve(
    u === apagada ? new Response(null, { status: 302, headers: { location: 'https://www.c7drop.com.br/wp-content/x.png' } })
    : u.startsWith('https://www.c7drop') ? new Response('', { status: 404 })
    : new Response(png, { headers: { 'content-type': 'image/png' } }))) as unknown as typeof fetch;
  const chamadas: string[] = [];
  try {
    const r = await filterCleanImagesCached(bancoComVereditos([gerada, ...outras], chamadas), [gerada, ...outras, apagada], { publication: { background: true } });
    assertEquals(r.clean, [gerada, ...outras]);
    assertEquals(r.inconclusive, []);
    assertEquals(r.rejected.map(x => x.url), [apagada]);
    assertEquals(chamadas.includes('publication_image_pause'), false);
  } finally { globalThis.fetch = original; Deno.env.delete('SUPABASE_URL'); }
});
Deno.test('não conseguir medir a foto não segura a publicação', async () => {
  const urls = ['https://site.exemplo/1.jpg', 'https://site.exemplo/2.jpg', 'https://site.exemplo/3.jpg'];
  const r = await filterCleanImagesCached(bancoComVereditos(urls, []), urls, { publication: {} });
  assertEquals(r.clean, urls);
});

/** Banco com vereditos e IA falsa: devolve o que foi perguntado e gravado. */
async function comIa<T>(linhas: Record<string, unknown>[], responder: (url: string, principal: boolean) => Record<string, string> | number, rodar: (db: SupabaseClient) => Promise<T>) {
  const { db: base, writes } = publicationDb([]);
  const rpcs: string[] = [];
  const db = { rpc: (n: string) => { rpcs.push(n); return (base as unknown as { rpc: (n: string) => unknown }).rpc(n); }, from: (t: string) => t !== 'catalog_image_analysis_results' ? base.from(t) : {
    select: () => ({ in: () => ({ like: () => ({ order: () => ({ limit: () => Promise.resolve({ data: linhas, error: null }) }) }) }) }),
    insert: (row: Record<string, unknown>) => { writes.push(row); return Promise.resolve({ error: null }); },
  } } as unknown as SupabaseClient;
  const png = new Uint8Array(33); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 4, 0, 0, 0, 4, 0]);
  const perguntas: string[] = []; const original = globalThis.fetch; let ultima = '';
  globalThis.fetch = ((u: string, init?: RequestInit) => {
    if (String(u).startsWith('https://arquivos.c7drop')) { ultima = String(u); return Promise.resolve(new Response(png, { headers: { 'content-type': 'image/png' } })); }
    const principal = String(init?.body).includes('Esta é a FOTO PRINCIPAL');
    perguntas.push(`${ultima.at(-5)}${principal ? 'P' : 'S'}`);
    const r = responder(ultima, principal);
    return Promise.resolve(typeof r === 'number' ? new Response('{}', { status: r }) : new Response(JSON.stringify({ id: 't', choices: [{ message: { content: JSON.stringify(r) } }] }), { headers: { 'Content-Type': 'application/json' } }));
  }) as unknown as typeof fetch;
  try { return { r: await rodar(db), perguntas, writes, rpcs }; } finally { globalThis.fetch = original; }
}
const foto = (n: number) => `https://arquivos.c7drop.com.br/${n}.png`;
const sim = { veredito: 'aprovada', codigo: 'OK', localizacao: 'FUNDO_LIMPO', justificativa: 'ok' };
const naoCapa = { veredito: 'reprovada', codigo: 'FUNDO_INADEQUADO', localizacao: 'FUNDO', justificativa: 'cenário' };
const PRODUTO = '123e4567-e89b-42d3-a456-426614174000';
const salva = (n: number, over: Record<string, unknown> = {}) => ({ image_url: foto(n), image_role: 'secondary', verdict: 'aprovada', reason_code: 'OK', evidence_location: 'x', justification: 'ok', criterion_version: IMAGE_CRITERION_VERSION, model: 'google/gemini-3.8-flash', analyzed_at: '2026-12-29T00:00:00Z', run_id: `r${n}`, method: 'publication_single', ...over });
const capaRecusadaDepois = (n: number) => salva(n, { image_role: 'primary', verdict: 'reprovada', reason_code: 'FUNDO_INADEQUADO', method: 'followup_primary', run_id: `p${n}` });

Deno.test('publicação para nas seis boas; a conferência posterior completa o resto e as principais', async () => {
  const urls = [1, 2, 3, 4, 5, 6, 7, 8].map(foto);
  const a = await comIa([], () => sim, db => filterCleanImagesCached(db, urls, { publication: { productId: PRODUTO } }));
  assertEquals(a.r.clean, urls.slice(0, 6)); assertEquals(a.r.pending, urls.slice(6)); assertEquals(a.perguntas.length, 6);
  const b = await comIa(urls.slice(0, 6).map((_, i) => salva(i + 1)), (u, p) => p && u !== foto(3) ? naoCapa : sim, db => conferirFotosRestantes(db, urls, { productId: PRODUTO }));
  assertEquals(b.perguntas.filter(p => p.endsWith('S')), ['7S', '8S']);
  assertEquals(b.perguntas.filter(p => p.endsWith('P')).length, 8);
  assertEquals(b.r.primaryApproved, [foto(3)]);
  assertEquals(b.writes.filter(w => w.image_role === 'primary').every(w => w.method === 'followup_primary'), true);
});

Deno.test('foto sem resposta não segura quem já tem três boas com principal', async () => {
  const r = await comIa([1, 2, 3].map(n => salva(n)), () => 500, db => filterCleanImagesCached(db, [1, 2, 3, 4].map(foto), { publication: { productId: PRODUTO } }));
  assertEquals(r.r.clean, [1, 2, 3].map(foto)); assertEquals(r.r.inconclusive.length, 1);
});

Deno.test('recusa como principal vinda depois troca a capa, mas nunca deixa o produto sem nenhuma', async () => {
  const urls = [1, 2, 3].map(foto), linhas = [1, 2, 3].map(n => salva(n));
  const aprovada3 = salva(3, { image_role: 'primary', run_id: 'p3', method: 'followup_primary' });
  const com = await comIa([...linhas, capaRecusadaDepois(1), aprovada3], () => 500, db => filterCleanImagesCached(db, urls, { publication: {} }));
  assertEquals(com.r.clean[0], foto(2)); // 2 ainda não foi conferida como capa: segue valendo
  assertEquals(com.r.primaryApproved, [foto(2), foto(3)]);
  const todas = await comIa([...linhas, ...[1, 2, 3].map(capaRecusadaDepois)], () => 500, db => filterCleanImagesCached(db, urls, { publication: {} }));
  assertEquals(todas.r.clean[0], foto(1)); assertEquals(todas.r.primaryApproved, [foto(1)]);
  assertEquals(imageProductDecision(todas.r), 'approved'); assertEquals(todas.perguntas.length, 0);
});

Deno.test('falha da IA na conferência posterior não pausa a fila de publicações', async () => {
  const r = await comIa([1, 2, 3].map(n => salva(n)), () => 403, db => conferirFotosRestantes(db, [1, 2, 3, 4].map(foto), { productId: PRODUTO }));
  assertEquals(r.rpcs.includes('publication_image_pause'), false);
  const p = await comIa([], () => 403, db => filterCleanImagesCached(db, [1, 2, 3].map(foto), { publication: { productId: PRODUTO } }));
  assertEquals(p.rpcs.includes('publication_image_pause'), true);
});
