// ID E2E do PIX (comprovante): "E" + ISPB (8) + data/hora AAAAMMDDHHMM (12) + 11 letras/números.
// Normaliza o que o admin cola: espaços, hífens, pontos, quebras de linha e minúsculas
// (usado na tela da Carteira C7 e na c7-carteira-admin antes de c7_saque_marcar_pago).
export const E2E_RE = /^E\d{8}\d{12}[A-Z0-9]{11}$/;

export function normalizarE2e(texto: string | null | undefined): string {
  return String(texto ?? "").replace(/[\s\-\u2010-\u2015._/]/g, "").toUpperCase();
}

export const e2eValido = (texto: string | null | undefined) => E2E_RE.test(normalizarE2e(texto));
