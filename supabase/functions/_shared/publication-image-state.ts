import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { publicationFailurePolicy, IMAGE_QUEUE_MESSAGE } from './saved-publication-images.ts';
import { GatewayError } from 'npm:@lovable.dev/ai-gateway@0.1.11';
export async function imageCallAllowed(db: SupabaseClient, background: boolean): Promise<boolean> {
  const { data, error } = await db.rpc('publication_image_gate', { p_background: background });
  if (error) throw new Error(`Não foi possível conferir disponibilidade da IA: ${error.message}`);
  return data === true;
}
export async function recordImageFailure(db: SupabaseClient, error: unknown) {
  const gateway = error instanceof GatewayError ? error : undefined;
  // Outras chamadas de IA (ex.: Gemini que cria a foto) trazem o status no próprio erro.
  const other = error as { httpStatus?: number; status?: number; type?: string } | undefined;
  const kind = publicationFailurePolicy(gateway?.httpStatus ?? other?.httpStatus ?? other?.status, gateway?.remote?.type ?? other?.type);
  const message = gateway?.recovery?.message ?? (error instanceof Error ? error.message : 'Falha na conferência de fotos');
  const { error: writeError } = await db.rpc('publication_image_pause', {
    p_kind: kind, p_message: message.slice(0, 500), p_delay_seconds: kind === 'rate' ? Math.max(300, gateway?.retryAfter ?? 0) : 300,
  });
  if (writeError) throw new Error(`Não foi possível preservar pausa de IA: ${writeError.message}`);
}
export async function recordImageSuccess(db: SupabaseClient) {
  const { error } = await db.rpc('publication_image_resume_after_success');
  if (error) throw new Error(`Não foi possível concluir a conferência de IA: ${error.message}`);
}
export async function recordImageUsage(db: SupabaseClient, creditCost: number, direct: boolean) {
  const { error } = await db.rpc('record_publication_image_usage', { p_credit_cost: creditCost, p_direct: direct });
  if (error) throw new Error(`Não foi possível registrar o uso de IA: ${error.message}`);
}
export function isTerminalImageFailure(error: unknown): boolean {
  const gateway = error instanceof GatewayError ? error : undefined;
  const candidate = error as { status?: number; type?: string } | undefined;
  return publicationFailurePolicy(gateway?.httpStatus ?? candidate?.status, gateway?.remote?.type ?? candidate?.type) === 'terminal';
}
export async function queueImagePublication(db: SupabaseClient, userId: string, product: Record<string, unknown>, limit: number | null, monthlyLimit: number | null) {
  const { data, error } = await db.rpc('enqueue_image_publication', {
    p_user_id: userId, p_product_id: String(product.id ?? ''), p_title: String(product.title ?? ''),
    p_payload: { product }, p_active_limit: limit, p_monthly_limit: monthlyLimit,
  });
  if (error) throw new Error(error.message);
  // A pessoa pediu de novo: um item em espera volta a ser tentado já.
  const { error: resumeError } = await db.from('pending_publications').update({ retomar_em: null }).eq('id', data).eq('status', 'pending');
  if (resumeError) console.warn('[image-queue] espera do item não removida:', resumeError.message);
  return { queued: true, pending_publication_id: data, message: IMAGE_QUEUE_MESSAGE };
}