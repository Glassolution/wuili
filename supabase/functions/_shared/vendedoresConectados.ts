// Quem tem a conta do Mercado Livre conectada com autorização válida. Sem ela a Velo
// não consegue ler, pausar nem corrigir anúncio: esses vendedores não entram nos lotes.

// deno-lint-ignore no-explicit-any -- cliente supabase: cada função usa uma versão diferente do supabase-js
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mesmo motivo
type Supa = any;

export async function vendedoresConectados(supa: Supa, ids: Iterable<string>): Promise<Set<string>> {
  const todos = [...new Set(ids)];
  const conectados = new Set<string>();
  for (let i = 0; i < todos.length; i += 150) {
    const { data, error } = await supa.from("user_integrations").select("user_id")
      .eq("platform", "mercadolivre").is("refresh_failed_at", null).not("access_token", "is", null)
      .in("user_id", todos.slice(i, i + 150));
    if (error) throw new Error(`contas conectadas: ${error.message}`);
    for (const l of data ?? []) conectados.add(l.user_id as string);
  }
  return conectados;
}
