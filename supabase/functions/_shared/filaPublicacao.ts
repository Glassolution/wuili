// O que fazer com um item da fila automática depois de uma recusa. Só vale para
// a repetição automática: publicar pela tela continua sempre liberado.

export type DestinoNaFila =
  /** Instabilidade: tenta de novo na próxima volta. */
  | { acao: 'repetir' }
  /** Depende da conta ou do plano, que podem mudar fora da Velo: 1 vez por dia. */
  | { acao: 'esperar'; horas: number }
  /** Já existe anúncio deste produto: encerra sem incomodar ninguém. */
  | { acao: 'encerrar'; status: 'duplicate' }
  /** O mesmo envio daria o mesmo erro: sai da fila e a pessoa é avisada. */
  | { acao: 'parar'; status: 'needs_photo' | 'needs_fix' };

const FOTO = new Set([
  'PRIMARY_PHOTO_UNAVAILABLE', 'NO_ELIGIBLE_PRIMARY_IMAGE', 'INSUFFICIENT_COMPLIANT_IMAGES', 'IMAGE_GENERATION_UNCERTAIN',
]);
const CONTA = new Set([
  'ML_SELLER_CANNOT_LIST', 'ML_SHIPPING_NOT_ACCEPTED', 'ML_TOKEN_EXPIRED', 'ML_NOT_CONNECTED', 'IMAGE_GENERATION_LIMIT', 'IMAGE_GENERATION_FAILED', 'IMAGE_REFERENCE_UNAVAILABLE',
]);

export function destinoNaFila(httpStatus: number, code?: string | null): DestinoNaFila {
  if (code === 'DUPLICATE_PUBLICATION') return { acao: 'encerrar', status: 'duplicate' };
  if (code && FOTO.has(code)) return { acao: 'parar', status: 'needs_photo' };
  if (code && CONTA.has(code)) return { acao: 'esperar', horas: 24 };
  if (httpStatus === 0 || httpStatus === 408 || httpStatus === 429 || httpStatus >= 500) return { acao: 'repetir' };
  // 401/403: conexão, plano, limite do plano ou prazo depois de reembolso.
  if (httpStatus === 401 || httpStatus === 403) return { acao: 'esperar', horas: 24 };
  if (httpStatus >= 400) return { acao: 'parar', status: 'needs_fix' };
  return { acao: 'repetir' };
}
