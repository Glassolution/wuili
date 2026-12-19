// Assinatura dos avisos (webhooks) da C7 Integra.
// Cabeçalho C7-Assinatura: "t=<unix>,v1=<hex>", v1 = HMAC-SHA256 de "<t>.<corpo cru>"
// com o segredo do webhook (secret C7_WEBHOOK_SECRET). Janela de 5 minutos.
// Testado em c7Webhook.test.ts (vitest; usa o crypto.subtle do Node).

export const JANELA_ASSINATURA_S = 300;

export function lerAssinatura(cabecalho: string | null | undefined): { t: number; v1: string[] } | null {
  if (!cabecalho) return null;
  let t = NaN;
  const v1: string[] = [];
  for (const parte of cabecalho.split(",")) {
    const i = parte.indexOf("=");
    if (i < 0) continue;
    const k = parte.slice(0, i).trim();
    const v = parte.slice(i + 1).trim();
    if (k === "t") t = Number(v);
    else if (k === "v1" && /^[0-9a-f]+$/i.test(v)) v1.push(v.toLowerCase());
  }
  return Number.isFinite(t) && v1.length > 0 ? { t, v1 } : null;
}

async function hmacHex(segredo: string, mensagem: string): Promise<string> {
  const enc = new TextEncoder();
  const chave = await crypto.subtle.importKey("raw", enc.encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const assinatura = new Uint8Array(await crypto.subtle.sign("HMAC", chave, enc.encode(mensagem)));
  return Array.from(assinatura, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Comparação em tempo constante (não vaza quantos caracteres bateram). */
function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

export type ResultadoAssinatura =
  | { ok: true }
  | { ok: false; motivo: "sem_assinatura" | "fora_da_janela" | "assinatura_invalida" };

export async function verificarAssinaturaC7(
  corpoCru: string,
  cabecalho: string | null | undefined,
  segredo: string,
  agoraS = Math.floor(Date.now() / 1000),
): Promise<ResultadoAssinatura> {
  const a = lerAssinatura(cabecalho);
  if (!a) return { ok: false, motivo: "sem_assinatura" };
  if (Math.abs(agoraS - a.t) > JANELA_ASSINATURA_S) return { ok: false, motivo: "fora_da_janela" };
  const esperado = await hmacHex(segredo, `${a.t}.${corpoCru}`);
  return a.v1.some((v) => iguais(v, esperado)) ? { ok: true } : { ok: false, motivo: "assinatura_invalida" };
}

/** Só para os testes: assina como a C7. */
export async function assinarComoC7(corpoCru: string, segredo: string, t: number): Promise<string> {
  return `t=${t},v1=${await hmacHex(segredo, `${t}.${corpoCru}`)}`;
}
