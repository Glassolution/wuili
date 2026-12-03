import type { Db } from "./dados.ts";

export type Resultado = { ok: boolean; message: string; incerto?: boolean };
export type Proposta = {
  id: string;
  action: string;
  publication_id: string;
  params: Record<string, unknown>;
  snapshot: Record<string, unknown>;
  state: string;
  expires_at: string;
  result: Resultado | null;
};

/** Frozen on the server: the browser confirms only an opaque proposal ID. */
export async function guardarProposta(db: Db, userId: string, publicationId: string, action: string,
  params: Record<string, unknown>, snapshot: Record<string, unknown>): Promise<string> {
  const { data, error } = await db.from("tilo_action_confirmations").insert({
    user_id: userId, publication_id: publicationId, action, params, snapshot,
  }).select("id").single();
  if (error || !data?.id) throw new Error("Não consegui guardar a proposta. Nada foi alterado.");
  return data.id;
}

export function propostaPodeExecutar(proposta: Proposta | null, now = Date.now()): boolean {
  return Boolean(proposta && proposta.state === "pending" && new Date(proposta.expires_at).getTime() > now);
}

export async function confirmarProposta(db: Db, userId: string, id: string,
  executar: (proposta: Proposta) => Promise<Resultado>): Promise<Resultado> {
  const { data, error } = await db.from("tilo_action_confirmations").select("*")
    .eq("id", id).eq("user_id", userId).maybeSingle();
  if (error || !data) return { ok: false, message: "Essa confirmação não foi encontrada na sua conta." };
  const proposta = data as Proposta;
  if (proposta.result) return proposta.result;
  if (!propostaPodeExecutar(proposta)) return { ok: false, message: "Essa confirmação venceu ou já está em andamento. Nada foi reenviado." };

  // CAS + partial unique index serialize confirmations per publication. Unknown outcomes keep the lock.
  const { data: claimed, error: claimError } = await db.from("tilo_action_confirmations")
    .update({ state: "executing", updated_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", userId).eq("state", "pending")
    .gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
  if (claimError || !claimed) return { ok: false, message: "Já existe uma confirmação em andamento para esse anúncio. Nada foi reenviado." };
  let resultado: Resultado;
  let state: string;
  try {
    resultado = await executar(proposta);
    state = resultado.incerto ? "uncertain" : resultado.ok ? "completed" : "rejected";
  } catch {
    resultado = { ok: false, incerto: true, message: "Não consegui confirmar o resultado no Mercado Livre. Não vou repetir a alteração; confira o anúncio antes de continuar." };
    state = "uncertain";
  }
  const { error: saved } = await db.from("tilo_action_confirmations")
    .update({ state, result: resultado, updated_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", userId).eq("state", "executing");
  if (saved) throw new Error("O resultado precisa ser conferido. A alteração não será reenviada.");
  return resultado;
}