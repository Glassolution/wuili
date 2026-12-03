import type { Db } from "./dados.ts";

export type Resultado = { ok: boolean; message: string; incerto?: boolean; reconciliacao?: Record<string, unknown> };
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
  executar: (proposta: Proposta) => Promise<Resultado>,
  conferirIncerto?: (proposta: Proposta) => Promise<Resultado | null>): Promise<Resultado> {
  const { data, error } = await db.from("tilo_action_confirmations").select("*")
    .eq("id", id).eq("user_id", userId).maybeSingle();
  if (error || !data) return { ok: false, message: "Essa confirmação não foi encontrada na sua conta." };
  const proposta = data as Proposta;
  const reconciliar = async (antiga: Proposta): Promise<Resultado | null> => {
    if (!conferirIncerto) return null;
    const resultado = await conferirIncerto(antiga);
    if (!resultado) return null;
    const { data: salva, error: erro } = await db.from("tilo_action_confirmations")
      .update({ state: "completed", result: resultado, updated_at: new Date().toISOString() })
      .eq("id", antiga.id).eq("user_id", userId).eq("state", "uncertain").select("id").maybeSingle();
    if (erro) throw new Error("Não consegui guardar a conferência do resultado anterior.");
    if (!salva) {
      const { data: atual, error } = await db.from("tilo_action_confirmations").select("*")
        .eq("id", antiga.id).eq("user_id", userId).maybeSingle();
      if (error || atual?.state !== "completed") throw new Error("O resultado anterior mudou durante a conferência.");
      return atual.result as Resultado;
    }
    return resultado;
  };
  if (proposta.state === "uncertain") {
    if (!conferirIncerto && proposta.result) return proposta.result;
    try {
      return await reconciliar(proposta) ?? { ok: false, incerto: true,
        message: "A consulta ainda não confirma o resultado anterior. Nada está sendo reenviado; confira o anúncio antes de pedir uma nova alteração." };
    } catch {
      return { ok: false, incerto: true, message: "Não consegui conferir o resultado anterior no Mercado Livre. Nenhuma alteração foi reenviada." };
    }
  }
  if (proposta.result) return proposta.result;
  if (proposta.state === "executing") return { ok: false, message: "Uma alteração deste anúncio está sendo executada. Aguarde o resultado; nada foi reenviado." };
  if (!propostaPodeExecutar(proposta)) return { ok: false, message: "Essa confirmação venceu. Peça uma nova proposta; nada foi reenviado." };

  // Read uncertain outcomes before claiming a genuinely new proposal. They never execute again.
  if (conferirIncerto) {
    const { data: antigas, error } = await db.from("tilo_action_confirmations").select("*")
      .eq("user_id", userId).eq("publication_id", proposta.publication_id).eq("state", "uncertain");
    if (error) return { ok: false, message: "Não consegui conferir as alterações anteriores. Nenhuma alteração foi enviada." };
    try { for (const antiga of antigas ?? []) await reconciliar(antiga as Proposta); }
    catch { return { ok: false, message: "Não consegui conferir o resultado anterior no Mercado Livre. Nenhuma alteração foi enviada." }; }
  }

  // CAS + executing-only unique index serialize actual executions, not historical uncertainty.
  const { data: claimed, error: claimError } = await db.from("tilo_action_confirmations")
    .update({ state: "executing", updated_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", userId).eq("state", "pending")
    .gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
  if (claimError || !claimed) {
    const { data: rodando, error } = await db.from("tilo_action_confirmations").select("id")
      .eq("publication_id", proposta.publication_id).eq("user_id", userId).eq("state", "executing").maybeSingle();
    if (!error && rodando) return { ok: false, message: "Uma alteração deste anúncio está sendo executada. Aguarde o resultado; nada foi reenviado." };
    const { data: atual } = await db.from("tilo_action_confirmations").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
    return atual?.result ?? { ok: false, message: "Não consegui reservar esta alteração. Nenhuma ação foi reenviada; confira o anúncio e peça uma nova proposta." };
  }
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