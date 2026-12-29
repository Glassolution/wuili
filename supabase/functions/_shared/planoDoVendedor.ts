// Quem tem plano (ativo ou nos 3 dias para regularizar). A regra mora no banco: assinatura_situacao (migration 0116).
// Se a consulta falhar, lança: sem saber quem tem plano, nenhuma automação mexe em anúncio.

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados; cada função usa uma versão do SDK
type Supa = any;

export async function vendedoresComPlano(supa: Supa): Promise<Set<string>> {
  const { data, error } = await supa.rpc("usuarios_com_plano");
  if (error) throw new Error(`usuarios_com_plano: ${error.message}`);
  if (!Array.isArray(data)) throw new Error("usuarios_com_plano: resposta inesperada");
  return new Set(data as string[]);
}

export async function vendedorTemPlano(supa: Supa, userId: string): Promise<boolean> {
  const { data, error } = await supa.rpc("usuario_tem_plano", { p_user: userId });
  if (error) throw new Error(`usuario_tem_plano: ${error.message}`);
  return data === true;
}
