/** Server-owned, fail-closed test window; no timer or assistant session is required. */
export type JanelaTeste = {
  email: string;
  user_id: string;
  ml_item_id: string;
  started_at: string;
  expires_at: string;
};

export function lerJanelaTeste(valor: string): JanelaTeste | null {
  try {
    const p = JSON.parse(valor);
    if (!p || typeof p.email !== "string" || typeof p.user_id !== "string" ||
      typeof p.ml_item_id !== "string" || !/^MLB\d+$/.test(p.ml_item_id) ||
      typeof p.started_at !== "string" || typeof p.expires_at !== "string") return null;
    const inicio = Date.parse(p.started_at), fim = Date.parse(p.expires_at);
    if (!Number.isFinite(inicio) || !Number.isFinite(fim) || fim <= inicio || fim - inicio > 2 * 60 * 60 * 1000) return null;
    return p;
  } catch {
    return null;
  }
}

export function agenteLigadoPara(email: string | null, valor = Deno.env.get("TILO_AGENTE") ?? "", agora = Date.now()): boolean {
  const v = valor.trim();
  if (v.startsWith("{")) {
    const p = lerJanelaTeste(v);
    return Boolean(p && email && p.email.toLowerCase() === email.toLowerCase() &&
      agora >= Date.parse(p.started_at) && agora < Date.parse(p.expires_at));
  }
  const normal = v.toLowerCase();
  if (!normal || normal === "0" || normal === "false") return false;
  if (normal === "1" || normal === "true") return true;
  return Boolean(email) && normal.split(/[,\s]+/).includes(String(email).toLowerCase());
}

export function recusaDoTeste(userId: string, acao: string, itemId?: string,
  valor = Deno.env.get("TILO_AGENTE") ?? "", agora = Date.now()): string | null {
  if (!valor.trim() || ["0", "false"].includes(valor.trim().toLowerCase())) {
    return "O Tilo agente está desligado. Nenhuma alteração foi enviada.";
  }
  if (!valor.trim().startsWith("{")) return null;
  const p = lerJanelaTeste(valor);
  if (!p || p.user_id !== userId || agora < Date.parse(p.started_at) || agora >= Date.parse(p.expires_at)) {
    return "A janela deste teste está desligada ou terminou. Nenhuma alteração foi enviada.";
  }
  if (acao !== "pausar_anuncio" && acao !== "reativar_anuncio") {
    return "Neste teste, só posso pausar e reativar o anúncio escolhido por você.";
  }
  if (itemId !== undefined && itemId !== p.ml_item_id) {
    return "Esse não é o anúncio que você autorizou para este teste. Nenhuma alteração foi enviada.";
  }
  return null;
}