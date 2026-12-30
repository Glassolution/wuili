// Aviso no sino de todos os admins, no máximo um por dia para cada problema.

// deno-lint-ignore no-explicit-any -- cliente supabase: cada função usa uma versão diferente do supabase-js
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mesmo motivo
type Supa = any;

export const diaDeHoje = (agora = Date.now()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(agora));

/** Nunca derruba quem chamou: falhou o aviso, fica só no log. Devolve se avisou agora. */
export async function avisarAdminUmaVezPorDia(supa: Supa, problema: string, titulo: string, mensagem: string): Promise<boolean> {
  try {
    const type = `admin_${problema}`;
    const day = diaDeHoje();
    const { data: ja } = await supa.from("notifications").select("id").eq("type", type).eq("metadata->>day", day).limit(1);
    if (ja?.length) return false;
    const { data: admins } = await supa.from("user_roles").select("user_id").eq("role", "admin");
    const linhas = (admins ?? []).map((a: { user_id: string }) => ({
      user_id: a.user_id, type, title: titulo, message: mensagem, action_url: "/admin", metadata: { day },
    }));
    if (linhas.length === 0) return false;
    const { error } = await supa.from("notifications").insert(linhas);
    if (error) throw new Error(error.message);
    return true;
  } catch (e) {
    console.warn(`[avisoAdmin] ${problema}:`, (e as Error).message);
    return false;
  }
}
