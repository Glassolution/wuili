// Verificação visual das fotos com memória (cache) compartilhada por URL.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { visionCheck } from "./ml-content-sanitizer.ts";
import { parseImageVerdict, isExplicitVisualRejection } from "./ml-image-input.ts";
import { imageEvidencePrefix } from './ml-image-criterion.ts';
import { IMAGE_CRITERION_VERSION, type ImageVerdict } from './ml-image-criterion.ts';
import { checkPrimarySize } from './ml-primary-size.ts';
import { savedPublicationRoles, type SavedImageRow } from './saved-publication-images.ts';
import { imageCallAllowed, isTerminalImageFailure, recordImageFailure, recordImageSuccess, recordImageUsage } from './publication-image-state.ts';
import { requestImageVision, IMAGE_VISION_MODELS, isCreditImageFailure } from './ml-vision-request.ts';
import { FotoInexistente, imageInput } from './ml-image-input.ts';
import { sequentialVision } from './ml-vision-policy.ts';
import { imageFailureRetry } from './image-retry-policy.ts';
import { imageClaimFailure } from './publication-recovery.ts';
import { imageFailureDetails } from './ml-vision-request.ts';

export type VisionFilterResult = {
  clean: string[];
  rejected: { url: string; reason: string }[];
  inconclusive: { url: string; reason: string; code?: string; provider?: string; call_id?: string | null }[];
  primaryRejected?: { url: string; reason: string; code?: string; explicit?: boolean }[];
  secondaryApproved?: string[];
  /** Aprovadas que podem ser principal; a primeira é a padrão. */
  primaryApproved?: string[];
  /** Sem resposta ainda: a publicação já tinha fotos boas e não esperou por elas. */
  pending?: string[];
  creditUnavailable?: boolean;
  /** Database/code failures inside the review (not AI, not photo). */
  internalErrors?: { url: string; error: string }[];
};

/** A failure writing review state/evidence: our bug, never the photo's fault. */
export class ImageReviewInternalError extends Error {}

/**
 * 400/404 numa foto enviada só pelo endereço: a IA não conseguiu abrir aquela
 * foto. O serviço está de pé; não pode pausar a fila de todo mundo. Com a foto
 * enviada em bytes, um 404 é do modelo e continua sendo falha geral.
 */
export function falhaSoDestaFoto(input: string | undefined, error: unknown): boolean {
  const e = error as { httpStatus?: number; status?: number } | undefined;
  return input !== undefined && !input.startsWith('data:') && [400, 404].includes(e?.httpStatus ?? e?.status ?? 0);
}

/** Conferência da principal feita depois de publicar: ordena as escolhas, nunca tira a única que havia. */
const METODO_DEPOIS = 'followup_primary';
/** Só estas podem servir de principal; as outras já têm motivo próprio de recusa. */
const CODIGOS_PARA_PRINCIPAL = ['OK', 'SOBREPOSICAO_TEXTO'];
const MAXIMO_NO_ANUNCIO = 6;

/** Quanto tempo um veredito continua valendo na auditoria legada (desativada). */
const VALIDADE_DIAS = 60;

/** Filtra fotos para a auditoria legada; a publicação usa o fluxo global abaixo. */
export async function filterCleanImagesCached(
  supabase: SupabaseClient,
  urls: string[],
  opts: { max?: number; maxChecks?: number; dryRun?: boolean; forceRecheck?: boolean; publication?: { productId?: string; title?: string; background?: boolean } } = {},
): Promise<VisionFilterResult> {
  if (opts.publication) return filterPublicationImages(supabase, urls, opts.publication, opts.dryRun === true);
  const max = opts.max ?? 6;
  const maxChecks = opts.maxChecks ?? urls.length * 2;
  const rejected: { url: string; reason: string }[] = [];
  const inconclusive: { url: string; reason: string }[] = [];
  const primaryRejected: { url: string; reason: string }[] = [];
  const candidatos: string[] = [];
  for (const url of urls) if (!candidatos.includes(url)) candidatos.push(url);
  if (candidatos.length === 0) return { clean: [], rejected, inconclusive };

  const limite = new Date(Date.now() - VALIDADE_DIAS * 864e5).toISOString();
  const { data: cacheRows } = await supabase.from("ml_image_vision_cache").select("url, clean, reason, checked_at").in("url", candidatos.slice(0, 50));
  const cache = new Map<string, { clean: boolean; reason?: string }>();
  for (const row of cacheRows ?? []) {
    if (String(row.checked_at) >= limite && typeof row.reason === 'string') cache.set(row.url as string, { clean: row.clean === true, reason: row.reason });
  }
  const clean: string[] = [];
  const evidenceByUrl = new Map<string, { secondary?: ImageVerdict; primary?: ImageVerdict }>();
  const changed = new Set<string>();
  let analises = 0;
  const rolePrefix = `[${IMAGE_CRITERION_VERSION}] roles: `;
  for (const url of candidatos) {
    const reason = cache.get(url)?.reason;
    if (!opts.forceRecheck && reason?.startsWith(rolePrefix)) {
      try { evidenceByUrl.set(url, JSON.parse(reason.slice(rolePrefix.length))); } catch { /* invalid cache needs analysis */ }
    } else if (!opts.forceRecheck && reason) {
      for (const primary of [false, true]) {
        const prefix = imageEvidencePrefix(primary);
        if (reason.startsWith(prefix)) {
          const parsed = parseImageVerdict(reason.slice(prefix.length), primary);
          if (parsed.clean !== null) evidenceByUrl.set(url, { [primary ? 'primary' : 'secondary']: parsed.evidence });
        }
      }
    }
  }
  async function check(url: string, primary: boolean) {
    const roles = evidenceByUrl.get(url) ?? {};
    const key = primary ? 'primary' : 'secondary';
    const saved = roles[key];
    if (saved) {
      const parsed = parseImageVerdict(JSON.stringify(saved), primary);
      if (parsed.clean !== null) return parsed;
    }
    if (analises >= maxChecks) return { clean: null, reason: 'limite de análise atingido' };
    if (primary) {
      const size = await checkPrimarySize(url);
      if (size === 'unavailable') return { clean: null, reason: 'falha técnica ao verificar resolução da principal' };
      if (size === 'too_small') {
        const evidence: ImageVerdict = { veredito: 'reprovada', codigo: 'RESOLUCAO_INSUFICIENTE', localizacao: 'IMAGEM_INTEIRA', justificativa: 'Foto principal menor que 500x500 pixels' };
        roles.primary = evidence; evidenceByUrl.set(url, roles); changed.add(url);
        return parseImageVerdict(JSON.stringify(evidence), true);
      }
    }
    analises++;
    let v;
    try { v = await visionCheck(url, primary); }
    catch { v = { clean: null, reason: 'análise indisponível: falha inesperada' }; }
    if (v.clean === null || (v.clean === false && !isExplicitVisualRejection(v.reason))) return { clean: null, reason: v.reason ?? 'análise inconclusiva' };
    const prefix = imageEvidencePrefix(primary);
    if (v.reason?.startsWith(prefix)) {
      roles[key] = parseImageVerdict(v.reason.slice(prefix.length), primary).evidence;
      evidenceByUrl.set(url, roles); changed.add(url);
    }
    return v;
  }
  let primaryUrl: string | undefined;
  for (const url of candidatos) {
    if (primaryUrl && clean.length >= max) break;
    const secondary = await check(url, false);
    if (secondary.clean === null) { inconclusive.push({ url, reason: secondary.reason ?? 'análise inconclusiva' }); continue; }
    if (!secondary.clean) { rejected.push({ url, reason: secondary.reason ?? 'reprovação visual' }); continue; }
    clean.push(url);
    if (!primaryUrl) {
      const primary = await check(url, true);
      if (primary.clean === true) primaryUrl = url;
      else if (primary.clean === null) inconclusive.push({ url, reason: primary.reason ?? 'principal inconclusiva' });
      else primaryRejected.push({ url, reason: primary.reason ?? 'principal reprovada' });
    }
  }
  if (!primaryUrl) primaryUrl = clean.find(url => evidenceByUrl.get(url)?.secondary?.codigo === 'OK');
  if (changed.size && !opts.dryRun) {
    const { error } = await supabase.from("ml_image_vision_cache").upsert(
      [...changed].map(url => ({ url, clean: evidenceByUrl.get(url)?.secondary?.veredito === 'aprovada', reason: rolePrefix + JSON.stringify(evidenceByUrl.get(url)), checked_at: new Date().toISOString() })),
      { onConflict: "url" },
    );
    if (error) console.warn("[ml-image-vision] não foi possível gravar o cache:", error.message);
  }
  return { clean: primaryUrl ? [primaryUrl, ...clean.filter(url => url !== primaryUrl)].slice(0, max) : [], rejected, inconclusive, primaryRejected, secondaryApproved: clean };
}

type CacheEntry = { url: string; clean: boolean | null; reason: string | null; checked_at: string };
type ClaimRow = { claimed: boolean; inconclusive_attempts: number; retry_after: string | null; reason?: string | null; claim_status?: string };

function cachedEvidence(entry: CacheEntry): SavedImageRow[] {
  const reason = entry.reason ?? '';
  const match = /^\[(two-level-[^\]]+)\] roles: (.+)$/.exec(reason);
  const single = /^\[(two-level-[^\]]+|structured-pt-v3-[^\]]+)\] (galeria|principal): (.+)$/.exec(reason);
  if (!match && !single) return [];
  const rows: SavedImageRow[] = [];
  try {
    if (single) {
      const primary = single[2] === 'principal';
      const parsed = parseImageVerdict(single[3], primary);
      const legacy = single[1].startsWith('structured-pt-v3-');
      // Only explicit secondary OK approvals or still-prohibited rejections
      // survive legacy criteria. Ambiguous old text/insertions require Gemini.
      const reusable = parsed.clean !== null && (!legacy || !primary && (parsed.clean === false || parsed.evidence.codigo === 'OK'));
      if (reusable) rows.push({
        image_url: entry.url, image_role: primary ? 'primary' : 'secondary', verdict: parsed.evidence.veredito,
        reason_code: parsed.evidence.codigo, evidence_location: parsed.evidence.localizacao,
        justification: parsed.evidence.justificativa, criterion_version: legacy ? 'two-level-legacy-validated' : single[1],
        model: legacy ? 'historical-unknown' : single[1].includes('gemini-3.6-flash') || single[1] === 'two-level-v4-2026-11-08' ? 'google/gemini-3.6-flash' : 'google/gemini-3.8-flash',
        analyzed_at: entry.checked_at, run_id: 'cache-single',
      });
      return rows;
    }
    if (!match) return rows;
    const roles = JSON.parse(match[2]);
    for (const role of ['secondary', 'primary']) {
      const parsed = parseImageVerdict(JSON.stringify(roles[role]), role === 'primary');
      if (parsed.clean === null) continue;
      const model = match[1].includes('gpt-6.1-terra')
        ? 'google/gemini-3.8-flash+openai/gpt-6.1-terra'
        : match[1].includes('gemini-3.6-flash') || match[1] === 'two-level-v4-2026-11-08'
          ? 'google/gemini-3.6-flash'
          : 'google/gemini-3.8-flash';
      rows.push({
        image_url: entry.url, image_role: role, verdict: parsed.evidence.veredito,
        reason_code: parsed.evidence.codigo, evidence_location: parsed.evidence.localizacao,
        justification: parsed.evidence.justificativa, criterion_version: match[1], model,
        analyzed_at: entry.checked_at, run_id: 'cache',
      });
    }
  } catch { /* Invalid cache is not a verdict. */ }
  return rows;
}

/**
 * Confere as fotos que ficaram para trás de um produto que acabou de ser
 * publicado. Só guarda respostas; falha aqui não pausa a fila nem o anúncio.
 */
export async function conferirFotosRestantes(db: SupabaseClient, urls: string[], opts: { productId: string; title?: string; prazoMs?: number }): Promise<VisionFilterResult> {
  return await filterPublicationImages(db, urls, { productId: opts.productId, title: opts.title, background: true, completa: true, ate: Date.now() + (opts.prazoMs ?? 150_000) }, false);
}

type OpcoesDaPublicacao = { productId?: string; title?: string; background?: boolean; completa?: boolean; ate?: number };

/** Análise da publicação: vereditos por URL, valem para todos os vendedores. Achou as boas, não espera o resto. */
async function filterPublicationImages(db: SupabaseClient, urls: string[], opts: OpcoesDaPublicacao, dryRun: boolean): Promise<VisionFilterResult> {
  const candidates = [...new Set(urls)].slice(0, 50);
  const rows: SavedImageRow[] = [];
  // Evidence follows the URL, not the customer or product that first submitted it.
  const { data, error } = await db.from('catalog_image_analysis_results')
    .select('image_url,image_role,verdict,reason_code,evidence_location,justification,criterion_version,model,analyzed_at,run_id,method')
    .in('image_url', candidates).like('criterion_version', 'two-level-%')
    .order('analyzed_at', { ascending: false }).limit(3000);
  if (error) throw new Error(error.message);
  rows.push(...(data ?? []) as SavedImageRow[]);

  const { data: cache, error: cacheError } = await db.from('ml_image_vision_cache').select('url,reason,clean,checked_at').in('url', candidates);
  if (cacheError) throw new Error(cacheError.message);
  for (const entry of cache ?? []) rows.push(...cachedEvidence(entry as CacheEntry));
  const roles = savedPublicationRoles(rows, candidates);
  const observedReasons = new Map((cache ?? []).map(entry => [entry.url as string, entry.reason as string | null]));
  const rejected: VisionFilterResult['rejected'] = [];
  const inconclusive: VisionFilterResult['inconclusive'] = [];
  const primaryRejected: NonNullable<VisionFilterResult['primaryRejected']> = [];
  let halted = false;
  let creditUnavailable = false;
  const internalErrors: NonNullable<VisionFilterResult['internalErrors']> = [];
  const runId = crypto.randomUUID();

  async function check(url: string) {
    const saved = roles.get(url)?.secondary ?? (roles.get(url)?.primary?.verdict === 'aprovada' ? roles.get(url)?.primary : undefined);
    if (saved) return parseImageVerdict(JSON.stringify({ veredito: saved.verdict, codigo: saved.reason_code, localizacao: saved.evidence_location, justificativa: saved.justification }), false);
    if (dryRun) return { clean: null, reason: 'Foto ainda sem veredito; validação sem IA' };
    if (halted || !await imageCallAllowed(db, opts.background === true)) { halted = true; return { clean: null, reason: 'Conferência de fotos temporariamente indisponível' }; }

    // Foto apagada na origem sai da lista e a publicação segue com as outras.
    let input: string | undefined;
    let downloadError: unknown;
    try { input = await imageInput(url); }
    catch (cause) {
      if (cause instanceof FotoInexistente) return { clean: false, reason: cause.message };
      downloadError = cause;
    }

    const owner = crypto.randomUUID();
    let { data: claimData, error: claimError } = await db.rpc('claim_publication_image_analysis_v2', { p_url: url, p_owner: owner, p_observed_reason: observedReasons.get(url) ?? null });
    if (claimError) throw new ImageReviewInternalError(`Falha ao reservar análise: ${claimError.message}`);
    let claim = (claimData?.[0] ?? null) as ClaimRow | null;
    if (!claim?.claimed) {
      const { data: fresh, error: freshError } = await db.from('ml_image_vision_cache').select('url,reason,clean,checked_at').eq('url', url).maybeSingle();
      if (freshError) throw new ImageReviewInternalError(freshError.message);
      if (fresh) {
        const freshRoles = savedPublicationRoles(cachedEvidence(fresh as CacheEntry), [url]);
        const current = freshRoles.get(url);
        if (current) roles.set(url, current);
        const decision = current?.secondary ?? (current?.primary?.verdict === 'aprovada' ? current.primary : undefined);
        if (decision) return parseImageVerdict(JSON.stringify({ veredito: decision.verdict, codigo: decision.reason_code, localizacao: decision.evidence_location, justificativa: decision.justification }), false);
      }
      // A concurrent verdict changed after our read: run the same parser,
      // then CAS once more only when it is still incompatible (no AI replay).
      if (claim?.claim_status === 'verdict_changed') {
        const next = await db.rpc('claim_publication_image_analysis_v2', { p_url: url, p_owner: owner, p_observed_reason: fresh?.reason ?? null });
        if (next.error) throw new ImageReviewInternalError(next.error.message);
        claimData = next.data;
        claim = (claimData?.[0] ?? null) as ClaimRow | null;
      }
      if (!claim?.claimed) {
        const detail = imageClaimFailure(claim?.claim_status);
        console.warn('[image-review]', JSON.stringify({ url, product_id: opts.productId, provider: 'none', call_id: null, ...detail }));
        return { clean: null, ...detail, provider: 'none', call_id: null };
      }
    }

    if (observedReasons.get(url)?.startsWith('[structured-pt-v3-')) console.info('[image-review]', JSON.stringify({ url, product_id: opts.productId, code: 'IMAGE_LEGACY_VERDICT_INCOMPATIBLE', provider: 'none', call_id: runId, action: 'analyze' }));

    let finished = false;
    let stage = 'download';
    const fail = async (cause: unknown) => {
      if (finished) return;
      const creditFailure = isCreditImageFailure(cause);
      const retry = imageFailureRetry(claim.inconclusive_attempts ?? 0, creditFailure);
      const detail = imageFailureDetails(cause, runId, stage === 'ai' ? 'lovable_gateway' : 'image_download');
      const { error: finishError } = await db.rpc('finish_publication_image_analysis', {
        p_url: url, p_owner: owner, p_provider: detail.provider,
        p_attempts: retry.attempts, p_retry_after: retry.retryAfter,
        p_error: JSON.stringify(detail),
      });
      finished = true;
      if (finishError) throw new ImageReviewInternalError(`Falha ao gravar tentativa: ${finishError.message}`);
    };
    try {
      if (input === undefined) throw downloadError;
      stage = 'ai';
      const response = await requestImageVision(input, runId, false, IMAGE_VISION_MODELS[0]);
      try { await recordImageUsage(db, response.creditCost, response.provider === 'gemini_direct'); }
      catch (usageError) { console.warn('[ml-image-vision] alerta de consumo não registrado:', String(usageError)); }
      const parsed = parseImageVerdict(response.raw, false);
      if (opts.productId && /^[0-9a-f-]{36}$/i.test(opts.productId)) {
        const { error: evidenceError } = await db.from('catalog_image_analysis_results').insert({
          run_id: runId, record_key: `${runId}:${url}:secondary`, product_id: opts.productId, product_title: opts.title ?? '',
          image_url: url, image_role: 'secondary', verdict: parsed.evidence.veredito, reason_code: parsed.evidence.codigo,
          evidence_location: parsed.evidence.localizacao, justification: parsed.evidence.justificativa,
          criterion_version: IMAGE_CRITERION_VERSION, model: IMAGE_VISION_MODELS[0], method: 'publication_single',
          analyzed_at: new Date().toISOString(),
          evidence: { raw: response.raw, pipeline_models: IMAGE_VISION_MODELS, provider: response.provider, call_id: response.id ?? runId },
        });
        if (evidenceError) throw new ImageReviewInternalError(`Falha ao guardar evidência: ${evidenceError.message}`);
      }
      if (parsed.clean === null) {
        await fail(new Error(parsed.reason));
        return parsed;
      }
      const current = roles.get(url) ?? {};
      current.secondary = {
        image_url: url, image_role: 'secondary', verdict: parsed.evidence.veredito, reason_code: parsed.evidence.codigo,
        evidence_location: parsed.evidence.localizacao, justification: parsed.evidence.justificativa,
        criterion_version: IMAGE_CRITERION_VERSION, model: IMAGE_VISION_MODELS[0], analyzed_at: new Date().toISOString(), run_id: runId,
      };
      roles.set(url, current);
      const cacheRoles: { secondary?: ImageVerdict; primary?: ImageVerdict } = {};
      for (const role of ['secondary', 'primary'] as const) {
        const row = current[role]; if (!row) continue;
        const evidence = parseImageVerdict(JSON.stringify({ veredito: row.verdict, codigo: row.reason_code, localizacao: row.evidence_location, justificativa: row.justification }), role === 'primary');
        if (evidence.clean !== null) cacheRoles[role] = evidence.evidence;
      }
      const reason = `[${IMAGE_CRITERION_VERSION}] roles: ${JSON.stringify(cacheRoles)}`;
      const { error: finishError } = await db.rpc('finish_publication_image_analysis', {
        p_url: url, p_owner: owner, p_reason: reason, p_clean: parsed.clean,
        p_provider: response.provider,
      });
      if (finishError) throw new ImageReviewInternalError(`Falha ao gravar veredito: ${finishError.message}`);
      finished = true;
      try { await recordImageSuccess(db); }
      catch (resumeError) { console.warn('[ml-image-vision] pausa de IA não liberada:', String(resumeError)); }
      return parsed;
    } catch (cause) {
      const detail = imageFailureDetails(cause, runId, stage === 'ai' ? 'lovable_gateway' : 'image_download');
      console.error('[image-review]', JSON.stringify({ url, product_id: opts.productId, ...detail }));
      if (stage === 'ai' && opts.productId && !(cause instanceof ImageReviewInternalError)) {
        const { error: evidenceError } = await db.from('catalog_image_analysis_results').insert({
          run_id: runId, record_key: `${runId}:${url}:failure`, product_id: opts.productId, product_title: opts.title ?? '',
          image_url: url, image_role: 'secondary', verdict: 'inconclusiva', reason_code: 'FALHA_TECNICA',
          evidence_location: 'DESCONHECIDA', justification: detail.reason.slice(0, 400),
          criterion_version: IMAGE_CRITERION_VERSION, model: IMAGE_VISION_MODELS[0], method: 'publication_provider_failure',
          analyzed_at: new Date().toISOString(), evidence: detail,
        });
        if (evidenceError) internalErrors.push({ url, error: evidenceError.message });
      }
      if (cause instanceof ImageReviewInternalError) internalErrors.push({ url, error: cause.message });
      try { await fail(cause); }
      catch (failError) { internalErrors.push({ url, error: failError instanceof Error ? failError.message : String(failError) }); }
      if (isCreditImageFailure(cause)) creditUnavailable = true;
      const soDestaFoto = falhaSoDestaFoto(input, cause);
      if (!opts.completa && !soDestaFoto && isTerminalImageFailure(cause)) await recordImageFailure(db, cause);
      if (stage === 'ai' && !soDestaFoto) halted = true;
      return { clean: null, ...detail };
    }
  }

  // Explicit primary-role review (one Gemini call per URL, saved as evidence).
  // Approval as secondary never proves or disproves primary eligibility.
  async function analyzePrimary(url: string): Promise<{ clean: boolean | null; reason: string; code?: string }> {
    if (dryRun) return { clean: null, reason: 'Foto ainda sem análise como principal; validação sem IA' };
    if (halted || !await imageCallAllowed(db, opts.background === true)) { halted = true; return { clean: null, reason: 'Conferência de fotos temporariamente indisponível' }; }
    const primaryRun = crypto.randomUUID();
    let input: string | undefined;
    try {
      input = await imageInput(url);
      const response = await requestImageVision(input, primaryRun, true, IMAGE_VISION_MODELS[0]);
      try { await recordImageUsage(db, response.creditCost, response.provider === 'gemini_direct'); }
      catch (usageError) { console.warn('[ml-image-vision] alerta de consumo não registrado:', String(usageError)); }
      try { await recordImageSuccess(db); }
      catch (resumeError) { console.warn('[ml-image-vision] pausa de IA não liberada:', String(resumeError)); }
      const parsed = parseImageVerdict(response.raw, true);
      if (parsed.clean === null) return { clean: null, reason: parsed.reason };
      const row: SavedImageRow = {
        image_url: url, image_role: 'primary', verdict: parsed.evidence.veredito, reason_code: parsed.evidence.codigo,
        evidence_location: parsed.evidence.localizacao, justification: parsed.evidence.justificativa,
        criterion_version: IMAGE_CRITERION_VERSION, model: IMAGE_VISION_MODELS[0], analyzed_at: new Date().toISOString(), run_id: primaryRun,
        method: opts.completa ? METODO_DEPOIS : 'publication_primary',
      };
      if (opts.productId && /^[0-9a-f-]{36}$/i.test(opts.productId)) {
        const { error: evidenceError } = await db.from('catalog_image_analysis_results').insert({
          ...row, record_key: `${primaryRun}:${url}:primary`, product_id: opts.productId, product_title: opts.title ?? '',
          method: opts.completa ? METODO_DEPOIS : 'publication_primary',
          evidence: { raw: response.raw, pipeline_models: IMAGE_VISION_MODELS, provider: response.provider, call_id: response.id ?? primaryRun },
        });
        if (evidenceError) internalErrors.push({ url, error: `Falha ao guardar evidência da principal: ${evidenceError.message}` });
      }
      const current = roles.get(url) ?? {};
      current.primary = row;
      roles.set(url, current);
      return { clean: parsed.clean, reason: parsed.evidence.justificativa, code: parsed.evidence.codigo };
    } catch (cause) {
      const detail = imageFailureDetails(cause, primaryRun, 'lovable_gateway');
      console.error('[image-review-primary]', JSON.stringify({ url, product_id: opts.productId, ...detail }));
      if (isCreditImageFailure(cause)) creditUnavailable = true;
      const soDestaFoto = falhaSoDestaFoto(input, cause);
      if (!opts.completa && !soDestaFoto && isTerminalImageFailure(cause)) await recordImageFailure(db, cause);
      if (input !== undefined && !soDestaFoto) halted = true;
      return { clean: null, reason: detail.reason };
    }
  }

  /** Depois de publicar: descobre quais outras fotos podem ser principal. */
  async function conferirComoPrincipal(url: string) {
    const current = roles.get(url);
    if (current?.primary || !CODIGOS_PARA_PRINCIPAL.includes(current?.secondary?.reason_code ?? '')) return;
    if (halted || opts.ate && Date.now() > opts.ate) return;
    if (await checkPrimarySize(url) !== 'eligible') return;
    await analyzePrimary(url);
  }

  const approved: string[] = [];
  let primaryUrl: string | undefined;
  // Aprovada na conferência, mas sem dar para medir: só vale se nenhuma outra servir.
  let primarySemMedida: string | undefined;
  // Fotos limpas que a conferência posterior não quis como principal: continuam
  // valendo quando não há outra, como antes (nunca viram motivo para criar foto).
  const reservas: string[] = [];
  const pending: string[] = [];
  const conhecida = (url: string) => !!roles.get(url)?.secondary || roles.get(url)?.primary?.verdict === 'aprovada';
  // As já respondidas primeiro: muitas vezes bastam e nenhuma IA é chamada.
  const ordem = [...candidates.filter(conhecida), ...candidates.filter(url => !conhecida(url))];
  for (const url of ordem) {
    const jaTemAsBoas = !opts.completa && approved.length >= MAXIMO_NO_ANUNCIO && !!(primaryUrl || primarySemMedida || reservas.length);
    if ((jaTemAsBoas || opts.ate && Date.now() > opts.ate) && !conhecida(url)) { pending.push(url); continue; }
    const secondary = await check(url);
    if (secondary.clean === null) { inconclusive.push({ url, reason: secondary.reason, ...('code' in secondary ? { code: secondary.code, provider: secondary.provider, call_id: secondary.call_id } : {}) }); continue; }
    if (!secondary.clean) { rejected.push({ url, reason: secondary.reason }); continue; }
    approved.push(url);
    if (opts.completa) { await conferirComoPrincipal(url); continue; }
    if (!primaryUrl) {
      const current = roles.get(url);
      const primarySaved = current?.primary;
      if (primarySaved?.verdict === 'aprovada') primaryUrl = url;
      else if (primarySaved?.verdict === 'reprovada' && primarySaved.method === METODO_DEPOIS && current?.secondary?.reason_code === 'OK') reservas.push(url);
      else if (primarySaved?.verdict === 'reprovada') {
        primaryRejected.push({ url, reason: primarySaved.justification, code: primarySaved.reason_code, explicit: true });
      } else if (current?.secondary?.reason_code === 'OK') {
        const size = await checkPrimarySize(url);
        if (size === 'eligible') primaryUrl = url;
        else if (size === 'too_small') primaryRejected.push({ url, reason: 'Foto principal menor que 500x500 pixels' });
        else primarySemMedida ??= url;
      } else {
        // Secondary codes such as SOBREPOSICAO_TEXTO may be physical print on
        // the product: only an explicit primary-role review decides.
        const primary = await analyzePrimary(url);
        if (primary.clean === true) {
          const size = await checkPrimarySize(url);
          if (size === 'eligible') primaryUrl = url;
          else if (size === 'too_small') primaryRejected.push({ url, reason: 'Foto principal menor que 500x500 pixels', code: 'RESOLUCAO_INSUFICIENTE', explicit: true });
          else primarySemMedida ??= url;
        } else if (primary.clean === false) primaryRejected.push({ url, reason: primary.reason, code: primary.code, explicit: true });
        else inconclusive.push({ url, reason: primary.reason });
      }
    }
  }
  // Não conseguir medir é falha nossa: quem confere o tamanho no fim é o ML.
  primaryUrl ??= primarySemMedida;
  if (!opts.completa) for (const url of reservas) {
    if (primaryUrl) break;
    if (await checkPrimarySize(url) === 'too_small') primaryRejected.push({ url, reason: 'Foto principal menor que 500x500 pixels' });
    else primaryUrl = url;
  }
  // Três aprovadas com uma principal bastam: foto sem resposta não vai no anúncio nem segura a publicação.
  const clean = primaryUrl && approved.length >= 3
    ? [primaryUrl, ...approved.filter(url => url !== primaryUrl)].slice(0, MAXIMO_NO_ANUNCIO)
    : [];
  const explicitas = approved.filter(url => url !== primaryUrl && roles.get(url)?.primary?.verdict === 'aprovada');
  return {
    clean, rejected, inconclusive, primaryRejected, secondaryApproved: approved,
    primaryApproved: primaryUrl ? [primaryUrl, ...explicitas] : explicitas,
    pending, creditUnavailable, internalErrors,
  };
}
