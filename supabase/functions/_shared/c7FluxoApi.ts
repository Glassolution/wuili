// Quem já está no fluxo da compra pela API da C7 (botão "Pagar" no pedido).
// c7_sync_state.compra_api: 'todos' → todos; 'admin' → só admin; resto → ninguém.
// As IAs (support-assistant e atlas-chat) usam isto para falar do fluxo novo só com
// quem já o vê na tela: com compra_api desligada, nada muda para os vendedores, e a
// troca da Rodada 4 acontece sozinha ao virar 'todos'.

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

export async function fluxoApiLiberado(supa: Supa, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  try {
    const { data } = await supa.from("c7_sync_state").select("compra_api").eq("id", 1).maybeSingle();
    const modo = String(data?.compra_api ?? "desligada");
    if (modo === "todos") return true;
    if (modo !== "admin") return false;
    const { data: admin } = await supa.rpc("is_admin", { _user_id: userId });
    return admin === true;
  } catch {
    // Na dúvida, o texto de sempre.
    return false;
  }
}
